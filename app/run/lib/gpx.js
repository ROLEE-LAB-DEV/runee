import { prepareRoute } from './geo.js';

const NO_GPX = '이 파일에서 달린 길을 찾지 못했어요. GPX 파일(.gpx)인지 확인해 주세요.';
const NO_CSV = 'CSV 파일을 읽을 수 없어요. 위도, 경도, 시간 순서인지 확인해 주세요.';
const BAD_TIME = '시간을 읽을 수 없어요.';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_POINTS = 20_000;
const TOO_MANY_POINTS = '기록된 위치가 너무 많아요. 더 짧은 기록으로 시도해 주세요.';
const XML_TOKEN = /<!--[^]*?-->|<\?[^]*?\?>|<!\[CDATA\[([^]*?)\]\]>|<(\/?)([\w:.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*)>|([^<]+)/gy;

function seconds(value, allowNumber = false) {
  const input = value.trim();
  if (!input) return null;
  if (allowNumber && Number.isFinite(Number(input))) return Number(input);
  const match = /^(\d{4}-\d{2}-\d{2})(?:[Tt ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)([Zz]|[+-]\d{2}:?\d{2})?)?$/.exec(input);
  if (!match) throw new Error(BAD_TIME);
  const [, date, clock = '00:00', zone = 'Z'] = match;
  const day = new Date(date);
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) throw new Error(BAD_TIME);
  const ms = Date.parse(`${date}T${clock}${zone}`);
  if (!Number.isFinite(ms)) throw new Error(BAD_TIME);
  return ms / 1000;
}

function decodeXml(input) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return input.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_, entity) => {
    if (entity in entities) return entities[entity];
    const code = entity.startsWith('#x') ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD';
  });
}

// 파일의 종류 이름 → 기록의 활동. 모르는 이름은 넣지 않는다(엔진이 속도로 판정한다).
const ACTIVITY_BY_TYPE = {
  running: 'run', run: 'run', trail_running: 'run', trailrunning: 'run',
  walking: 'walk', walk: 'walk', hiking: 'walk',
  treadmill: 'treadmill', treadmill_running: 'treadmill', indoor_running: 'treadmill',
  cycling: 'other', biking: 'other', swimming: 'other', rowing: 'other', other: 'other',
};
// 달리는 발걸음으로 보는 문턱(분당). engine/lib/constants.js의 RUN_CADENCE_SPM과 같은 값(시험이 맞는지 확인한다).
export const RUN_CADENCE_SPM = 140;

// "+09:00" 같이 시간대가 적힌 시각에서만 UTC와의 차이(분)를 읽는다. Z나 시간대 없음은 모른다.
function zoneOffsetMinutes(value) {
  const match = /[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([+-])(\d{2}):?(\d{2})$/.exec(value);
  if (!match) return undefined;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

/**
 * 발걸음 수(cad) 표본에서 분당 RUN_CADENCE_SPM 이상인 시간의 몫(0~1). 알 수 없으면 undefined.
 * 한쪽 발만 세는 기기(가민 등, 값이 분당 걸음의 절반)는 값이 낮은데 빠르게 움직인 기록으로 가려 두 배로 본다.
 * speedMps: 평균 속도(없으면 한쪽 발 판정을 하지 않는다).
 */
export function runCadenceShare(points, speedMps, excluded = []) {
  const samples = [];
  let segment = 0, next = 1;
  for (let i = 0; i < points.length; i++) {
    const { cad, t } = points[i];
    if (!Number.isFinite(cad) || !Number.isFinite(t)) continue;
    next = Math.max(next, i + 1);
    while (next < points.length && !Number.isFinite(points[next].t)) next++;
    const nextT = points[next]?.t;
    const dt = nextT - t;
    if (!(dt > 0 && dt <= 60)) continue;
    while (excluded[segment]?.to <= t) segment++;
    if (excluded[segment]?.from <= t && nextT <= excluded[segment].to) continue;
    samples.push({ cad, dt });
  }
  const total = samples.reduce((sum, item) => sum + item.dt, 0);
  if (!total) return undefined;
  const moving = samples.filter(item => item.cad > 0).map(item => item.cad).sort((a, b) => a - b);
  const median = moving[Math.floor(moving.length / 2)] ?? 0;
  const oneFoot = median > 0 && median < 100 && speedMps >= 2.0;
  const factor = oneFoot ? 2 : 1;
  const running = samples.reduce((sum, item) => sum + (item.cad * factor >= RUN_CADENCE_SPM ? item.dt : 0), 0);
  return Math.min(1, running / total);
}

function coordinate(value) {
  return value?.trim() ? Number(value) : NaN;
}

export function parseGpx(text) {
  const input = String(text).trim();
  const tokens = new RegExp(XML_TOKEN);
  const stack = [];
  const points = [];
  const segBreaks = [];
  let hasRoot = false;
  let newSegment = false;
  let name = '';
  let metadataName = '';
  let activity;
  let utcOffsetMinutes;

  function close(element) {
    const parent = stack.at(-1);
    const value = element.text.trim();
    if (parent?.point && element.tag === 'time') {
      parent.point.t = seconds(value);
      utcOffsetMinutes ??= zoneOffsetMinutes(value);
    }
    if (element.tag === 'cad' && value && Number.isFinite(Number(value))) {
      const point = stack.findLast(item => item.point)?.point;
      if (point) point.cad = Number(value);
    }
    if (parent?.point && element.tag === 'ele' && Number.isFinite(coordinate(value))) {
      parent.point.ele = Number(value);
    }
    if (element.tag === 'type' && stack.length === 2 && ['trk', 'rte'].includes(parent?.tag)) {
      const type = value.toLowerCase();
      const kind = ACTIVITY_BY_TYPE[type] ?? (/^treadmill/.test(type) ? 'treadmill' : undefined);
      if (kind) activity ??= kind;
    }
    if (element.tag !== 'name' || !value) return;
    if (['trk', 'rte'].includes(parent?.tag)) name ||= value;
    if (['metadata', 'gpx'].includes(parent?.tag)) metadataName ||= value;
  }

  let offset = 0;
  while (offset < input.length) {
    const token = tokens.exec(input);
    if (!token) throw new Error(NO_GPX);
    const [, cdata, closing, qualified, attrs, plain] = token;
    offset = tokens.lastIndex;
    if (!qualified) {
      const value = cdata ?? (plain === undefined ? '' : decodeXml(plain));
      const current = stack.at(-1);
      if (current) current.text += value;
      else if (value.trim()) throw new Error(NO_GPX);
      continue;
    }
    const tag = qualified.split(':').at(-1);
    if (closing) {
      const element = stack.pop();
      if (element?.qualified !== qualified) throw new Error(NO_GPX);
      close(element);
      continue;
    }
    if (!stack.length) {
      if (tag !== 'gpx' || hasRoot) throw new Error(NO_GPX);
      hasRoot = true;
    }
    const element = { tag, qualified, text: '' };
    const inTrack = stack[1]?.tag === 'trk';
    const inRoute = stack[1]?.tag === 'rte';
    if ((stack.length === 2 && inTrack && tag === 'trkseg') ||
        (stack.length === 1 && tag === 'rte')) newSegment = true;
    if ((stack.length === 3 && inTrack && stack[2].tag === 'trkseg' && tag === 'trkpt') ||
        (stack.length === 2 && inRoute && tag === 'rtept')) {
      if (points.length >= MAX_POINTS) throw new Error(TOO_MANY_POINTS);
      const fields = Object.fromEntries(Array.from(
        attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g),
        ([, key, double, single]) => [key, double ?? single],
      ));
      element.point = { lat: coordinate(fields.lat), lon: coordinate(fields.lon), t: null };
      if (newSegment && points.length) {
        segBreaks.push(points.length);
        element.point.segBreak = true;
      }
      points.push(element.point);
      newSegment = false;
    }
    if (attrs.trimEnd().endsWith('/')) close(element);
    else stack.push(element);
  }
  if (!hasRoot || stack.length || !points.length) throw new Error(NO_GPX);
  return {
    points, name: name || metadataName, segBreaks,
    ...(activity && { activity }),
    ...(utcOffsetMinutes !== undefined && { utcOffsetMinutes }),
  };
}

export function parseCsv(text) {
  const points = [];
  let first = true;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const cells = line.split(',').map((cell) => cell.trim().replace(/^"(.*)"$/, '$1'));
    const [lat, lon, time = ''] = cells;
    const header = first && /^(?:lat(?:itude)?|위도)$/i.test(lat) &&
      /^(?:lon(?:gitude)?|lng|경도)$/i.test(lon ?? '');
    first = false;
    if (header) continue;
    if (cells.length < 2 || cells.length > 3) throw new Error(NO_CSV);
    if (points.length >= MAX_POINTS) throw new Error(TOO_MANY_POINTS);
    points.push({ lat: coordinate(lat), lon: coordinate(lon), t: seconds(time, true) });
  }
  return points;
}

export function parseRouteFile(name, text) {
  const extension = String(name).match(/\.[^.]+$/)?.[0].toLowerCase();
  if (extension !== '.gpx' && extension !== '.csv') {
    return { ok: false, message: '아직 읽지 못하는 형식이에요. GPX로 내보내 주세요.' };
  }
  try {
    const parsed = extension === '.gpx' ? parseGpx(text) : { points: parseCsv(text) };
    const { points } = parsed;
    const prepared = prepareRoute(points);
    if (!prepared.ok) return { ok: false, message: prepared.message };
    if (!prepared.totalM) return { ok: false, message: '이 파일에서 움직인 거리를 찾지 못했어요.' };
    const share = runCadenceShare(points, prepared.totalM / (prepared.durationSec || NaN));
    const title = parsed.name || String(name).replace(/\.[^.]+$/, '');
    return {
      ok: true, points, title,
      ...(parsed.activity && { activity: parsed.activity }),
      ...(share !== undefined && { runCadenceShare: share }),
      ...(parsed.utcOffsetMinutes !== undefined && { utcOffsetMinutes: parsed.utcOffsetMinutes }),
    };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

export async function readRouteFile(file) {
  if (/\.(gpx|csv)$/i.test(file.name) && file.size > MAX_FILE_BYTES) {
    return { ok: false, message: '파일이 너무 커요. 5MB 이하 파일만 읽을 수 있어요.' };
  }
  let text;
  try {
    text = await file.text();
  } catch {
    return { ok: false, message: '파일을 열지 못했어요. 다시 골라 주세요.' };
  }
  return parseRouteFile(file.name, text);
}
