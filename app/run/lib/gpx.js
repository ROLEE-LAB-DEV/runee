import { prepareRoute } from './geo.js';

const NO_GPX = '이 파일에서 달린 길을 찾지 못했어요. GPX 파일(.gpx)인지 확인해 주세요.';
const NO_CSV = 'CSV 파일을 읽을 수 없어요. 위도, 경도, 시간 순서인지 확인해 주세요.';
const BAD_TIME = '시간을 읽을 수 없어요.';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_POINTS = 20_000;
const TOO_MANY_POINTS = '점이 너무 많아요';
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

  function close(element) {
    const parent = stack.at(-1);
    const value = element.text.trim();
    if (parent?.point && element.tag === 'time') parent.point.t = seconds(value);
    if (parent?.point && element.tag === 'ele' && Number.isFinite(coordinate(value))) {
      parent.point.ele = Number(value);
    }
    if (element.tag === 'type' && stack.length === 2 && ['trk', 'rte'].includes(parent?.tag)) {
      const type = value.toLowerCase();
      if (type === 'running' || type === 'walking') activity ??= type === 'running' ? 'run' : 'walk';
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
  return { points, name: name || metadataName, segBreaks, ...(activity && { activity }) };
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
    const title = parsed.name || String(name).replace(/\.[^.]+$/, '');
    return { ok: true, points, title, ...(parsed.activity && { activity: parsed.activity }) };
  } catch (error) {
    return { ok: false, message: error.message };
  }
}

export async function readRouteFile(file) {
  if (/\.(gpx|csv)$/i.test(file.name) && file.size > MAX_FILE_BYTES) {
    return { ok: false, message: '파일이 너무 커요(5MB 이하)' };
  }
  let text;
  try {
    text = await file.text();
  } catch {
    return { ok: false, message: '파일을 열지 못했어요. 다시 골라 주세요.' };
  }
  return parseRouteFile(file.name, text);
}
