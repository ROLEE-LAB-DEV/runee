import { nonnegative, sum, zeros, clamp } from './constants.js';
import { calculationDays, dateLabel, joinedOf, localDay, offsetMs, timestamp } from './dates.js';
import { RUN_CADENCE_MIN_SHARE } from './constants.js';

/** @typedef {{lat: number, lon: number, t?: number, movingM?: number, segBreak?: boolean, est?: boolean}} Point */
/** @typedef {{v: 1, td: (number | '-0')[] | null} | {v: 2, d: string | null, t?: string}} GrowthRoute */
/** @typedef {{id: string, startedAt: string, utcOffsetMinutes?: number, durationSec: number, distanceM: number, deleted?: boolean, climbM?: number, elevGainM?: number, source?: string, recordingMethod?: 'active' | 'auto' | 'manual' | 'unknown', activity?: 'walk' | 'run' | 'treadmill' | 'other', runCadenceShare?: number, zones?: number[] | Record<string, number> | null, route?: Point[] | null, growthRoute?: GrowthRoute | null}} Run */
/** @typedef {{id: string, start: number, end: number, day: number, seconds: number, distance: number, climb: number, zones: number[] | null, route: Point[] | null, growthRoute?: GrowthRoute, edges: {seconds: number, distance: number}[] | null, manual: boolean, activity: 'walk' | 'run' | undefined, notRun: 'walk' | 'other' | 'cadence' | undefined}} RunPart */
/** @typedef {{start: number, end: number, day: number, parts: RunPart[]}} Session */

const LAST_KOREA_MS = Date.parse('9999-12-31T23:59:59.999+09:00');

/**
 * 기록의 날짜는 그 기록에 적힌 시간대(`utcOffsetMinutes`)로, 없으면 넘겨받은 시간대(기본 한국 시간)로 정한다.
 * 기록에 시간대가 적혀 있으면 이용자가 나중에 다른 시간대로 옮겨도 지난 기록의 날짜와 주가 바뀌지 않는다.
 * 둘째 인자는 `{ offset }`(밀리초) 객체다. 숫자를 그대로 받지 않는다(`runs.map(readRun)`의 배열 번호가 시간대로 읽히지 않게).
 * @param {Run} run @param {{offset?: number}} [zone] @returns {RunPart}
 */
export function readRun(run, zone) {
  const offset = zone !== null && typeof zone === 'object' ? zone.offset : undefined;
  return parseRun(run, offset);
}

function copyZones(provided) {
  if (Array.isArray(provided)) return [...provided];
  return zeros().map((_, i) => {
    const key = 'z' + (i + 1);
    return Object.hasOwn(provided, key) ? provided[key] : 0;
  });
}

// 기억할 수 있는 기록은 열쇠를 만들 때 읽은 심박 사본을 그대로 쓴다. 보정 전 값은 바꾸지 않는다.
function parseRun(run, offset, snapshot) {
  if (typeof run?.id !== 'string' || !run.id || !Number.isFinite(run.durationSec)) {
    throw new RangeError('Invalid run');
  }
  const start = timestamp(run.startedAt);
  const seconds = Math.max(0, run.durationSec);
  const end = start + seconds * 1000;
  const climb = run.climbM === undefined ? run.elevGainM : run.climbM;
  if (!nonnegative(run.distanceM) || (climb !== undefined && !nonnegative(climb))) {
    throw new RangeError('Invalid run');
  }
  if ((seconds > 0 && end <= start) || end > LAST_KOREA_MS) throw new RangeError('Invalid run end');
  let zones = null;
  const provided = snapshot ? snapshot.values : run.zones;
  if (provided != null) {
    if (typeof provided !== 'object') throw new RangeError('Invalid run zones');
    zones = snapshot ? provided : copyZones(provided);
    if (zones.length !== 5 || !zones.every(nonnegative)) throw new RangeError('Invalid run zones');
    const total = sum(zones);
    if (!Number.isFinite(total * 5)) throw new RangeError('Invalid run zones');
    if (total === 0) zones = null;
    else if (total > seconds / 60) {
      const scale = (seconds / 60) / total;
      zones = zones.map((minutes) => minutes * scale);
    }
  }
  const input = routeInput(run);
  const route = Array.isArray(input) ? input : null;
  const edges = edgesOf(input, seconds);
  // 달리기 판정 세 겹: ① 종류(달리기·러닝머신만 달리기) ② 기록 방식(손 입력은 뺀다) ③ 달리는 발걸음의 몫.
  // 값이 없는 겹은 건너뛴다(예전 기록과 결과가 같다). 발걸음은 '달리기'로 표시된 기록도 걸음으로 돌린다.
  const share = run.runCadenceShare;
  if (share !== undefined && share !== null && !(Number.isFinite(share) && share >= 0 && share <= 1)) throw new RangeError('Invalid run cadence share');
  const notRun = run.activity === 'walk' ? 'walk' : run.activity === 'other' ? 'other'
    : Number.isFinite(share) && share < RUN_CADENCE_MIN_SHARE ? 'cadence' : undefined;
  const activity = notRun ? 'walk' : run.activity === 'run' || run.activity === 'treadmill' ? 'run' : undefined;
  const part = { id: run.id, start, end, day: localDay(start, run.utcOffsetMinutes === undefined ? offset : offsetMs(run.utcOffsetMinutes)), seconds, edges, activity,
    distance: edges ? edges.reduce((total, edge) => total + edge.distance, 0) : run.distanceM,
    climb: climb ?? 0, zones, route, notRun, manual: run.source === 'manual' || run.recordingMethod === 'manual' };
  if (input && !route) part.growthRoute = input;
  return part;
}

// 미니맵용으로 줄인 길도 route에 넣으면 그 길이 우선한다. 요약을 쓸 때는 route를 비워야 한다.
function routeInput(run) {
  if (run.route != null) return Array.isArray(run.route) ? run.route : null;
  const summary = run.growthRoute;
  if (summary == null) return null;
  if ((summary.v !== 1 && summary.v !== 2) || Array.isArray(summary)) throw new RangeError('알 수 없는 길 요약 판');
  return summary;
}

/** 기록 시간은 나중에 고칠 수 있어 마지막 점이 그 안에 드는지는 읽을 때만 본다.
 * @param {Run} run @returns {GrowthRoute}
 */
export function growthRoute(run) {
  const input = routeInput(run);
  if (!Array.isArray(input)) return packSummary(input && summaryValues(input));
  if (!timedRoute(input, Infinity)) return packSummary(null);
  const td = [];
  visitRoute(input, (t, seconds, distance) => td.push(t, distance));
  return packSummary(td);
}

// 시각 첫 바이트의 맨 위 비트는 거리 +0(여덟 바이트가 전부 0) 표시다.
// -0은 부호가 있으므로 다른 거리처럼 Float64로 남긴다.
const ZERO_DISTANCE = 128, MILLIS = 126, ABSOLUTE = 127;
const invalidSummary = () => new RangeError('잘못된 길 요약');

function base64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
}

function binary(value) {
  if (typeof value !== 'string' || value.length % 4) throw invalidSummary();
  let text;
  try { text = atob(value); } catch { throw invalidSummary(); }
  if (btoa(text) !== value) throw invalidSummary();
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return new DataView(bytes.buffer);
}

// 거리와 시각은 리틀 엔디언. 정수 초 차는 한 바이트, 기록기의 밀리초 차는 세 바이트.
// 차로 되살린 시각의 부호나 끝자리가 다르면 그 점만 원래 Float64를 쓴다.
function packSummary(td) {
  if (!td) return { v: 2, d: null };
  const count = td.length / 2;
  const distances = new DataView(new ArrayBuffer(count * 8));
  const times = new DataView(new ArrayBuffer(count * 9));
  let previous = 0, pos = 0, bytes = 0;
  for (let i = 0; i < count; i++) {
    const distance = td[2 * i + 1];
    const flag = Object.is(distance, 0) ? ZERO_DISTANCE : 0;
    if (!flag) {
      distances.setFloat64(bytes, distance, true);
      bytes += 8;
    }
    const time = td[2 * i];
    const delta = time - previous;
    if (Number.isInteger(delta) && delta >= 0 && delta < MILLIS && Object.is(previous + delta, time)) {
      times.setUint8(pos++, flag | delta);
    } else {
      const start = Math.round(previous * 1000);
      const ms = Math.round(time * 1000) - start;
      if (ms >= 0 && ms <= 65535 && Object.is((start + ms) / 1000, time)) {
        times.setUint8(pos++, flag | MILLIS);
        times.setUint16(pos, ms, true);
        pos += 2;
      } else {
        times.setUint8(pos++, flag | ABSOLUTE);
        times.setFloat64(pos, time, true);
        pos += 8;
      }
    }
    previous = time;
  }
  return { v: 2, d: base64(new Uint8Array(distances.buffer, 0, bytes)), t: base64(new Uint8Array(times.buffer, 0, pos)) };
}

function unpackSummary(summary) {
  if (summary.v === 1) {
    const td = summary.td;
    if (td === null) return null;
    if (!Array.isArray(td)) throw invalidSummary();
    const copy = [];
    for (let i = 0; i < td.length; i++) {
      const value = td[i];
      copy.push(i % 2 === 0 && value === '-0' ? -0 : value);
    }
    return copy;
  }
  if (summary.v !== 2 || Array.isArray(summary)) throw new RangeError('알 수 없는 길 요약 판');
  if (summary.d === null && summary.t === undefined) return null;
  const distances = binary(summary.d);
  const times = binary(summary.t);
  if (distances.byteLength % 8) throw invalidSummary();
  const td = [];
  let previous = 0, pos = 0, bytes = 0;
  while (pos < times.byteLength) {
    const code = times.getUint8(pos++);
    const delta = code & 127;
    if (delta === ABSOLUTE) {
      if (pos + 8 > times.byteLength) throw invalidSummary();
      previous = times.getFloat64(pos, true);
      pos += 8;
    } else if (delta === MILLIS) {
      if (pos + 2 > times.byteLength) throw invalidSummary();
      previous = (Math.round(previous * 1000) + times.getUint16(pos, true)) / 1000;
      pos += 2;
    } else {
      previous += delta;
    }
    if (!nonnegative(previous) || (td.length && previous < td.at(-2))) throw invalidSummary();
    let distance = 0;
    if (!(code & ZERO_DISTANCE)) {
      if (bytes >= distances.byteLength) throw invalidSummary();
      distance = distances.getFloat64(bytes, true);
      bytes += 8;
    }
    td.push(previous, distance);
  }
  if (bytes !== distances.byteLength || td.length < 4 || previous <= td[0]) throw invalidSummary();
  return td;
}

// 옛 요약을 옮기거나 앱에서 백업을 확인할 때도 구간을 같은 기준으로 검사한다.
export function summaryValues(summary) {
  const td = unpackSummary(summary);
  return summaryEdges(td, Infinity) ? td : null;
}

function summaryEdges(td, duration) {
  if (td === null) return null;
  if (!Array.isArray(td) || td.length < 4 || td.length % 2 || td[1] !== 0) {
    throw new RangeError('잘못된 길 요약');
  }
  const edges = [];
  let previous = 0;
  for (let i = 0; i < td.length; i += 2) {
    const t = td[i];
    const distance = td[i + 1];
    if (!nonnegative(t) || t > duration || t < previous) return null;
    const seconds = i === 0 ? t : t - previous;
    if (!nonnegative(distance) || distance > 10 * seconds) throw new RangeError('잘못된 길 요약 거리');
    // ⑫(2026-12-18): 옛 요약·지운 기록 구간에 남은 50km 넘는 한 걸음도 원본 길처럼 0으로 센다.
    edges.push({ seconds, distance: distance > BREAK_M ? 0 : distance });
    previous = t;
  }
  if (previous <= edges[0].seconds) return null;
  edges.push({ seconds: duration - previous, distance: 0 });
  return edges;
}

// 길과 요약은 한 번 검사한 뒤 같은 객체에 같은 번호를 준다. 얼려도 접근자나 상속값은 바뀔 수 있다.
const inputIds = new WeakMap();
let nextInputId = 1;
let edgeMemo = new WeakMap();

function ownData(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  return descriptor !== undefined && Object.hasOwn(descriptor, 'value');
}

function frozenPoints(route) {
  // 배열에 따로 붙은 끊김 목록은 길을 얼려도 달라질 수 있다.
  if ('segBreaks' in route) return false;
  for (let i = 0; i < route.length; i++) {
    const slot = Object.getOwnPropertyDescriptor(route, i);
    if (!slot || !Object.hasOwn(slot, 'value')) return false;
    const point = slot.value;
    if (!point || typeof point !== 'object' || !Object.isFrozen(point)) return false;
    const prototype = Object.getPrototypeOf(point);
    if ((prototype !== Object.prototype && prototype !== null) ||
        !ownData(point, 'lat') || !ownData(point, 'lon') || !ownData(point, 't') ||
        ('movingM' in point && !ownData(point, 'movingM')) ||
        ('segBreak' in point && !ownData(point, 'segBreak')) || ('est' in point && !ownData(point, 'est'))) return false;
  }
  return true;
}

export function frozenSummary(summary) {
  if (!Object.isFrozen(summary)) return false;
  if (!plainRecord(summary) || !ownData(summary, 'v')) return false;
  if (summary.v === 2) return ownData(summary, 'd') && (ownData(summary, 't') || !('t' in summary));
  if (summary.v !== 1 || !ownData(summary, 'td')) return false;
  const td = summary.td;
  if (td === null) return true;
  if (!Array.isArray(td) || !Object.isFrozen(td)) return false;
  for (let i = 0; i < td.length; i++) if (!ownData(td, i)) return false;
  return true;
}

function inputId(input) {
  const known = inputIds.get(input);
  if (known !== undefined) return known;
  if (!input || typeof input !== 'object' || !Object.isFrozen(input)) return 0;
  const safe = Array.isArray(input) ? frozenPoints(input) : frozenSummary(input);
  const id = safe ? nextInputId++ : 0;
  inputIds.set(input, id);
  return id;
}

/** @param {Point[] | GrowthRoute | null} input @param {number} seconds */
function edgesOf(input, seconds) {
  if (!input) return null;
  const compute = () => Array.isArray(input)
    ? (timedRoute(input, seconds) ? routeEdges(input, seconds) : null)
    : summaryEdges(unpackSummary(input), seconds);
  if (!inputId(input)) return compute();
  let bySeconds = edgeMemo.get(input);
  if (!bySeconds) {
    bySeconds = new Map();
    edgeMemo.set(input, bySeconds);
  }
  // 같은 길에서 최근에 읽은 두 시간만 남긴다. 구간이 없다는 결과도 한 칸이다.
  let edges = bySeconds.get(seconds);
  if (edges === undefined) {
    edges = compute();
    if (edges) {
      for (const edge of edges) Object.freeze(edge);
      Object.freeze(edges);
    }
    if (bySeconds.size === 2) bySeconds.delete(bySeconds.keys().next().value);
  } else {
    if (bySeconds.size === 1) return edges;
    bySeconds.delete(seconds);
  }
  bySeconds.set(seconds, edges);
  return edges;
}

const RUN_LIMIT = 4096;
let runMemo = new WeakMap();
// 기록 본문이 달라져도 길은 공유한다. 쓰지 않는 길과 그 구간은 함께 수거할 수 있게 둔다.
const NO_PATH = {};
let partsByPath = new WeakMap();
let memoSize = 0;
let lastSessions = new WeakMap();

function clearParts() {
  runMemo = new WeakMap();
  partsByPath = new WeakMap();
  memoSize = 0;
}

export function clearRunCache() {
  clearParts();
  lastSessions = new WeakMap();
  edgeMemo = new WeakMap();
}

function plainRecord(run) {
  if (!run || typeof run !== 'object') return false;
  const prototype = Object.getPrototypeOf(run);
  if (prototype !== Object.prototype && prototype !== null) return false;
  for (const key of Reflect.ownKeys(run)) if (!ownData(run, key)) return false;
  return true;
}

const MISSING = Symbol('없음');
const NO_ZONES = { kind: MISSING, values: null };
const NULL_ZONES = { kind: null, values: null };
const UNDEFINED_ZONES = { kind: undefined, values: null };

// 배열은 다섯 칸 모두 자체 데이터여야 한다. 객체는 빠진 칸과 직접 적은 0을 구별한다.
function zoneSnapshot(run) {
  if (!Object.hasOwn(run, 'zones')) return 'zones' in run ? null : NO_ZONES;
  const zones = run.zones;
  if (zones === undefined) return UNDEFINED_ZONES;
  if (zones === null) return NULL_ZONES;
  if (Array.isArray(zones)) {
    if (zones.length !== 5 || Object.getPrototypeOf(zones) !== Array.prototype ||
        Object.hasOwn(zones, Symbol.iterator) || zones[Symbol.iterator] !== Array.prototype.values) return null;
    const values = [];
    for (let i = 0; i < 5; i++) {
      const descriptor = Object.getOwnPropertyDescriptor(zones, i);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return null;
      values.push(descriptor.value);
    }
    return { kind: 'array', values };
  }
  if (!plainRecord(zones)) return null;
  let mask = 0;
  const values = zeros();
  for (let i = 0; i < 5; i++) {
    const key = 'z' + (i + 1);
    if (Object.hasOwn(zones, key)) {
      mask |= 1 << i;
      values[i] = zones[key];
    }
  }
  return { kind: mask, values };
}

function sameValues(a, b) {
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

function sameZones(a, b) {
  return a === b || (a.kind === b.kind && sameValues(a.values, b.values));
}

// id로 후보만 좁힌다. 문자열로 합치지 않고 원래 타입과 값(-0·NaN 포함)을 그대로 대조한다.
// 속성을 검사할 때 얻은 값으로 바로 열쇠를 채운다. 기록마다 필드 순서가 달라도 같은 자리에 놓인다.
const FIELDS = ['startedAt', 'durationSec', 'distanceM', 'climbM', 'elevGainM', 'source',
  'recordingMethod', 'activity', 'runCadenceShare', 'utcOffsetMinutes', 'route', 'growthRoute'];
const fieldIndex = new Map(FIELDS.map((field, i) => [field, i + 1]));
const emptyKey = Array(FIELDS.length + 1).fill(MISSING);
function runKey(run, offset) {
  if (!run || typeof run !== 'object' || (offset != null && typeof offset !== 'number')) return null;
  const prototype = Object.getPrototypeOf(run);
  if (prototype !== Object.prototype && prototype !== null) return null;
  if (!Object.hasOwn(run, 'id') || (prototype && FIELDS.some((field) => field in prototype))) return null;
  for (const symbol of Object.getOwnPropertySymbols(run)) if (!ownData(run, symbol)) return null;
  const key = emptyKey.slice();
  key[0] = offset;
  for (const field of Object.getOwnPropertyNames(run)) {
    const desc = Object.getOwnPropertyDescriptor(run, field);
    if (!desc || !Object.hasOwn(desc, 'value')) return null;
    const index = fieldIndex.get(field);
    if (index === undefined) continue;
    const value = desc.value;
    if (value != null && (field === 'route' || field === 'growthRoute')) {
      if (Array.isArray(value) !== (field === 'route')) return null;
      const id = inputId(value);
      if (!id) return null;
      key[index] = id;
    } else {
      if (value !== null && (typeof value === 'object' || typeof value === 'function')) return null;
      key[index] = value;
    }
  }
  return key;
}

function rememberPart(path, entry) {
  if (memoSize >= RUN_LIMIT) clearParts();
  let partsById = partsByPath.get(path);
  if (!partsById) {
    partsById = new Map();
    partsByPath.set(path, partsById);
  }
  const id = entry.part.id;
  const candidates = partsById.get(id);
  if (candidates) candidates.push(entry);
  else partsById.set(id, [entry]);
  memoSize++;
}

/** @param {Run} run @param {number} offset */
export function growthRun(run, offset) {
  const cached = runMemo.get(run);
  // 얼린 기록의 필드는 그대로여도 심박은 고칠 수 있다. 접근자는 원래 읽는 경로에서만 부른다.
  const key = cached && Object.is(cached.key[0], offset) ? cached.key : runKey(run, offset);
  if (!key) return parseRun(run, offset);
  const zones = zoneSnapshot(run);
  if (!zones) return parseRun(run, offset);
  if (cached && cached.key === key && sameZones(cached.zones, zones)) return cached.part;

  const path = run.route ?? run.growthRoute ?? NO_PATH;
  const candidates = partsByPath.get(path)?.get(run.id);
  let entry = candidates?.find((item) => sameValues(item.key, key) && sameZones(item.zones, zones));
  if (!entry) {
    const part = parseRun(run, offset, zones);
    if (part.zones) Object.freeze(part.zones);
    entry = { key, zones, part: Object.freeze(part) };
    rememberPart(path, entry);
  }
  if (Object.isFrozen(run)) runMemo.set(run, entry);
  return entry.part;
}

// 바로 앞 한 벌만 보관한다. 기록과 순서, 마감 시각, 가입 경계를 모두 확인한다.
// 세션 배열은 성장 계산 안에서 읽기만 하며 공개 함수의 반환값에는 넣지 않는다.
export function growthSessions(records, cutoff, since = -Infinity) {
  const first = records[0];
  const previous = lastSessions.get(first);
  if (previous && previous.cutoff === cutoff && previous.since === since && previous.records.length === records.length &&
      records.every((part, i) => part === previous.records[i])) return previous.sessions;
  const sessions = sessionsThrough(records, cutoff, since);
  if (first && records.length <= RUN_LIMIT && records.every(Object.isFrozen)) {
    lastSessions = new WeakMap([[first, { records: records.slice(), cutoff, since, sessions }]]);
  }
  return sessions;
}

/**
 * 묶음에 남은 원래 기록 → 세는 날. 같은 id로 탈락한 기록에는 날짜를 주지 않는다.
 * 걷기도 묶음에는 들어가며, 성장·도장 여부는 별도로 가린다.
 * @param {Run[]} runs @param {{now?: string, utcOffsetMinutes?: number, profile?: {joinedAt?: string}}} [options] @returns {Map<Run, string>}
 */
export function runDays(runs, options = {}) {
  return sessionValues(runs, options, session => dateLabel(session.day));
}

// 앱은 각 달력의 기존 날짜 기준을 묶음 첫 기록에 적용한다.
export function firstRunByPart(runs) {
  return sessionValues(runs, {}, (session, originals) => originals.get(session.first ?? session.parts[0]));
}

function sessionValues(runs, options, valueOf) {
  const offset = offsetMs(options.utcOffsetMinutes);
  const { cutoff } = calculationDays(options.now, undefined, offset);
  const originals = new Map();
  const values = new Map();
  for (const session of calendarSessions(runs, offset, cutoff, joinedOf(options), { originals })) {
    const value = valueOf(session, originals);
    for (const part of session.parts) values.set(originals.get(part), value);
  }
  return values;
}

// 날짜를 셀 때도 살아 있는 기록끼리 먼저 겹침을 가린다. 지운 기록은 빈 구간에서만
// 앞 묶음의 날짜를 잇는다. 성장 계산과 공유하는 묶음의 시각·내용은 바꾸지 않는다.
export function calendarSessions(runs, offset, cutoff, since, { originals, links = [] } = {}) {
  const live = [], deleted = [];
  for (const run of runs) {
    const part = growthRun(run, offset);
    if (run.deleted === true) deleted.push(part);
    else live.push(part);
    // 내용이 같은 삭제본과 원본은 파싱 결과를 공유할 수 있다.
    if (originals && (!originals.has(part) || originals.get(part).deleted === true)) originals.set(part, run);
  }
  const sessions = growthSessions(live, cutoff, since);
  if (!sessions.length || (!deleted.length && !links.length)) return sessions;

  const ids = new Set(live.map(part => part.id));
  // 이어 달린 주를 셀 때 걷기는 달리기와 겹치지 않는 경우에만 날짜를 잇는다.
  const walks = [];
  for (const run of links) {
    if (ids.has(run.id)) continue;
    // 날짜만 잇는 옛 기록이 잘못돼도 정상 달리기의 주 계산을 막지 않는다.
    let part;
    try { part = growthRun(run, offset); } catch (error) {
      if (error instanceof RangeError) continue;
      throw error;
    }
    if (run.deleted === true) deleted.push(part);
    else walks.push(part);
  }
  for (const walk of walks) ids.add(walk.id);
  const timeline = keepParts(walks, cutoff, sessions.slice());
  keepParts(deleted.filter(part => !ids.has(part.id)), cutoff, timeline);
  const counted = [];
  let previous, first;
  for (const item of timeline) {
    if (!previous || !joins(previous, item, since)) first = item.parts?.[0] ?? item;
    if (item.parts) counted.push(first === item.parts[0] ? item : { ...item, first, day: first.day });
    previous = item;
  }
  return counted;
}

/** @param {RunPart} a @param {RunPart} b */
function compare(a, b) {
  return a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** @param {RunPart} run @param {boolean} byEdges */
function detailKey(run, byEdges) {
  const path = byEdges ? run.edges : run.route?.map((p) => [p?.lat, p?.lon, p?.t]);
  return JSON.stringify([run.distance, run.climb, run.zones, path,
    run.activity === 'walk' ? 0 : run.activity === 'run' ? 1 : 2]);
}

// 먼저 남겨 둔 구간이 있으면 그 사이에 들어갈 수 있는 기록만 보탠다.
function keepParts(records, cutoff, kept = []) {
  const byId = new Map();
  let ties;
  for (const run of records) {
    if (run.manual || run.seconds === 0 || run.end > cutoff) continue;
    const previous = byId.get(run.id);
    if (!previous || run.seconds > previous.seconds || (run.seconds === previous.seconds && run.start < previous.start)) {
      byId.set(run.id, run);
      ties?.delete(run.id);
    } else if (run.seconds === previous.seconds && run.start === previous.start) {
      ties ??= new Map();
      if (!ties.has(run.id)) ties.set(run.id, [previous]);
      ties.get(run.id).push(run);
    }
  }
  // 요약에는 좌표가 없다. 동률인 후보 중 하나라도 요약이면 모두 구간으로, 길만 있으면 예전 좌표 순서로 고른다.
  if (ties) for (const [id, group] of ties) {
    const byEdges = group.some((part) => part.growthRoute);
    byId.set(id, group.reduce((a, b) => detailKey(b, byEdges) < detailKey(a, byEdges) ? b : a));
  }
  // 긴 기록부터 넣는다. 겹칠 수 있는 양옆 기록만 이진 탐색으로 찾는다.
  for (const run of [...byId.values()].sort((a, b) => b.seconds - a.seconds || compare(a, b))) {
    let low = 0;
    let high = kept.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (kept[middle].start < run.start) low = middle + 1;
      else high = middle;
    }
    if ((low > 0 && kept[low - 1].end > run.start) || (low < kept.length && kept[low].start < run.end)) continue;
    kept.splice(low, 0, run);
  }

  return kept;
}

// 가입 전 달리기는 기준으로만 쓴다. 가입 뒤 첫 기록은 자기 날에 새로 시작한다.
function joins(previous, run, since) {
  return run.start - previous.end <= 15 * 60_000 && !(previous.start < since && run.start >= since);
}

/** @param {RunPart[]} records @param {number} cutoff @param {number} [since] @returns {Session[]} */
export function sessionsThrough(records, cutoff, since = -Infinity) {
  const sessions = [];
  for (const run of keepParts(records, cutoff)) {
    const previous = sessions.at(-1);
    if (previous && joins(previous, run, since)) {
      previous.end = run.end;
      previous.parts.push(run);
    } else {
      sessions.push({ start: run.start, end: run.end, day: run.day, parts: [run] });
    }
  }
  return sessions;
}

/** @param {Point} a @param {Point} b */
function halfAngle(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return Math.asin(Math.sqrt(clamp(h, 0, 1)));
}

/** @param {Point[] | null | undefined} route @param {number} duration */
function timedRoute(route, duration) {
  if (route.length < 2) return false;
  let previous = 0;
  for (let i = 0; i < route.length; i++) {
    const p = route[i];
    if (!Number.isFinite(p?.lat) || Math.abs(p.lat) > 90 ||
        !Number.isFinite(p.lon) || Math.abs(p.lon) > 180 ||
        !nonnegative(p.t) || p.t > duration || p.t < previous) return false;
    previous = p.t;
  }
  return previous > route[0].t;
}

/** @param {number} speed @param {number} baseline */
function intensity(speed, baseline) {
  const ratio = speed / baseline;
  if (ratio < 0.92) return 0;
  if (ratio < 1.04) return 1;
  if (ratio < 1.10) return 2;
  if (ratio < 1.18) return 3;
  return 4;
}

// 앱의 반지름(6,371,008.8m)으로 정한 문턱만 환산한다. 기존 엔진 거리 자체는 바꾸지 않는다.
const BREAK_M = 50000 * 6371000 / 6371008.8;
const APP_DIAMETER = 2 * 6371008.8;

// 앱과 엔진에서 함께 쓴다. 길을 줄여 적으면 정상 왕복도 회전점만 남을 수 있다.
// 양쪽 모두 엔진이 거리 0으로 세는 초속 10m를 넘을 때만 뺀다. 시각이 빠진 걸음은 기존 거리 조건만 본다.
export function isRouteSpike(previous, point, next) {
  const tooFast = (angle, a, b) => !Number.isFinite(a.t) || !Number.isFinite(b.t) || angle * 12_742_000 > 10 * (b.t - a.t);
  const out = halfAngle(previous, point);
  const back = halfAngle(point, next);
  return out * APP_DIAMETER > 300 && back * APP_DIAMETER > 300 &&
    tooFast(out, previous, point) && tooFast(back, point, next) &&
    halfAngle(previous, next) < 0.3 * Math.min(out, back);
}

// 저장된 점의 표시를 쓴다. 끊김(segBreak, 추정 구간 est 제외)과 50km 넘는 한 걸음(est여도)은 앱 geo.js처럼 시간만 남긴다.
function visitRoute(route, visit) {
  const breaks = route.segBreaks ? new Set(route.segBreaks) : null;
  const useMovingDistance = route.every(point => Number.isFinite(point.movingM));
  let previous = route[0];
  visit(previous.t, previous.t, 0);
  for (let i = 1; i < route.length; i++) {
    const p = route[i];
    const angle = (p.segBreak || breaks?.has(i)) && !p.est ? 0 : halfAngle(previous, p);
    // 앱과 같은 반지름으로 튐을 판정한다. 건너뛰면 앞서 남긴 점에서 시간과 거리를 잇는다.
    const next = route[i + 1];
    if (!useMovingDistance && angle * APP_DIAMETER > 300 && next && !next.segBreak && !breaks?.has(i + 1) &&
        isRouteSpike(previous, p, next)) continue;
    const step = angle * 12_742_000;
    const seconds = p.t - previous.t;
    // 2026-12-18 결정(⑫): 50km 넘는 한 걸음은 추정 표시(est)가 있어도 0. 길 요약 재생·앱 geo.js와 같다.
    visit(p.t, seconds, step > 10 * seconds || step > BREAK_M ? 0 : step);
    previous = p;
  }
}

function routeEdges(route, duration) {
  const edges = [];
  visitRoute(route, (t, seconds, distance) => edges.push({ seconds, distance }));
  edges.push({ seconds: duration - route[route.length - 1].t, distance: 0 });
  return edges;
}

function routeSplits(edges) {
  const splits = [];
  let metres = 0;
  let elapsed = 0;
  for (const edge of edges) {
    let { distance, seconds } = edge;
    while (metres + distance >= 1000) {
      const step = 1000 - metres;
      const time = seconds * (step / distance);
      splits.push({ seconds: elapsed + time, distance: 1000 });
      distance -= step;
      seconds -= time;
      metres = 0;
      elapsed = 0;
    }
    metres += distance;
    elapsed += seconds;
  }
  if (metres > 0 || elapsed > 0) splits.push({ seconds: elapsed, distance: metres });
  return splits;
}

/** @param {number[]} speeds */
export function median(speeds) {
  const ordered = speeds.toSorted((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}

// Work in active time. Join adjacent heart-rate blocks before mixing their zones.
// Classify the minute by its midpoint so a short final minute stays inside the run.
/** @param {Session} session @param {number} baseline @param {boolean} allowHard */
export function minuteProfile(session, baseline, allowHard, paceKnown = true) {
  const speedLimit = allowHard ? Math.min(6, baseline * 1.5) : 6;
  const isRunning = (speed) => speed >= 1.4 && speed <= speedLimit;
  const parts = session.parts.map((part) => {
    const speed = part.distance / part.seconds;
    const usable = part.activity !== 'walk' && speed <= speedLimit;
    const splits = usable && part.edges ? routeSplits(part.edges) : null;
    const runningByAverage = usable && (part.activity === 'run' || isRunning(speed));
    const runningSeconds = splits ? sum(splits.filter((split) => isRunning(split.distance / split.seconds))
      .map((split) => split.seconds)) : runningByAverage ? part.seconds : 0;
    const contributes = Boolean(splits) ? isRunning(speed) || runningSeconds > 0 : runningByAverage;
    return { part, speed, splits, timed: Boolean(splits) && contributes, contributes, runningSeconds };
  });
  // A whole walking record uses up daily time, but cannot warm up, set the pace of,
  // or supply heart-rate and climb credit to a neighboring running record.
  const valid = parts.filter(({ contributes }) => contributes);
  const untimed = valid.filter(({ timed }) => !timed);
  const average = untimed.length ? sum(untimed.map(({ part }) => part.distance)) / sum(untimed.map(({ part }) => part.seconds)) : 0;
  const distances = [];
  const measurements = [];
  const boundaries = new Set([0]);
  let seconds = 0;
  for (const { part, contributes } of parts) {
    if (!contributes) boundaries.add(seconds);
    seconds += part.seconds;
    if (!contributes) boundaries.add(seconds);
    const zones = contributes && part.zones ? part.zones : null;
    const previous = measurements.at(-1);
    if (previous && Boolean(previous.zones) === Boolean(zones)) {
      previous.end = seconds;
      if (zones) for (let z = 0; z < 5; z++) previous.zones[z] += zones[z];
    } else measurements.push({ end: seconds, zones: zones?.slice() ?? null });
  }

  // Do not restart a kilometer when a device splits the same timed route into two records.
  let elapsed = 0;
  for (let index = 0; index < parts.length;) {
    const { part, speed, contributes, timed, splits: ownSplits } = parts[index++];
    if (!timed) {
      elapsed += part.seconds;
      distances.push({ end: elapsed, speed: contributes ? average : speed, running: contributes, advancesPhase: contributes });
      continue;
    }
    const joined = [part];
    let end = elapsed + part.seconds;
    while (parts[index]?.timed) {
      joined.push(parts[index].part);
      end += parts[index++].part.seconds;
    }
    const splits = joined.length === 1 ? ownSplits : routeSplits(joined.flatMap((part) => part.edges));
    for (const [i, split] of splits.entries()) {
      elapsed += split.seconds;
      const pace = split.distance / split.seconds;
      distances.push({ end: i === splits.length - 1 ? end : elapsed, speed: pace,
        running: isRunning(pace), advancesPhase: true });
    }
    elapsed = end;
  }

  const climbMinutes = Math.ceil(sum(session.parts.filter((part) => part.activity !== 'walk')
    .map((part) => part.seconds)) / 60);
  for (const { end } of measurements) boundaries.add(end);
  const times = [...boundaries].sort((a, b) => a - b);
  let runningSeconds = 0;
  let previousEnd = 0;
  for (const distance of distances) {
    if (distance.running) runningSeconds += distance.end - previousEnd;
    previousEnd = distance.end;
  }
  // 심박 몫을 먼저 나누고 각 몫 안에서 고강도 한도를 적용한다. 심박이 없으면 unordered 키도 넣지 않는다.
  function emit(visit, measured, loadZone, part, running, advancesPhase, paceFast, fraction) {
    visit(measured !== null
      ? { zone: measured, loadZone, fraction: part, running, advancesPhase, paceFast: paceFast * (part / fraction), unordered: true }
      : { zone: loadZone, loadZone, fraction: part, running, advancesPhase, paceFast: paceFast * (part / fraction) });
  }
  function forEachMinute(visit) {
    if (!runningSeconds) return;
    let split = 0;
    let boundary = 0;
    let hardLeft = 20;
    let fastNoticeLeft = 20;
    let blockStart = 0;
    for (const { end, zones } of measurements) {
      const slots = [];
      while (times[boundary] < end) {
        const start = times[boundary++];
        const stop = times[boundary];
        for (let left = start; left < stop; left += 60) {
          const right = Math.min(left + 60, stop);
          slots.push({ center: (left + right) / 2, fraction: (right - left) / 60 });
        }
      }
      const blockMinutes = (end - blockStart) / 60;
      const targets = zones && [...zones, Math.max(0, blockMinutes - sum(zones))];
      const seen = targets?.map(() => 0);
      blockStart = end;
      for (let i = 0; i < slots.length; i++) {
        const { center, fraction } = slots[i];
        while (split + 1 < distances.length && distances[split].end < center) split++;
        const { speed, running, advancesPhase } = distances[split];
        // 내 기준 속도를 아직 모를 때(10분 이상 기록이 셋 모이기 전)는 시작값(2.5m/s)보다 느려도 보통 강도로 본다.
        // 느린 초보의 첫 달리기들이 가장 낮은 강도로 깎이지 않게 한다.
        const paceZone = running ? Math.min(Math.max(intensity(speed, baseline), paceKnown ? 0 : 1), allowHard ? 4 : 2) : 0;
        const paceFast = paceZone === 4 ? Math.min(fastNoticeLeft, fraction) : 0;
        if (paceZone >= 3) fastNoticeLeft = Math.max(0, fastNoticeLeft - fraction);
        // 총량(인정 부하·땀방울)을 정하는 강도. 누구나 내주는 기록(시간·거리)에서만 나온다: 심박을 내준 사람과 아닌 사람이 같다(A4 결정 7).
        let left = fraction;
        while (left) {
          let bucket = -1;
          if (targets && left > 1e-9) {
            let largest = -Infinity;
            for (let z = 0; z < targets.length; z++) {
              if (targets[z] - seen[z] <= 1e-9) continue;
              const shortfall = targets[z] * (i + 1) / slots.length - seen[z];
              if (shortfall > largest) {
                largest = shortfall;
                bucket = z;
              }
            }
          }
          // 심박 구간이 없거나 아주 작게 남은 시간도 마지막에 그대로 내보낸다.
          let time = left;
          if (bucket < 0) left = 0;
          else {
            time = Math.min(left, targets[bucket] - seen[bucket]);
            seen[bucket] += time;
            left -= time;
          }
          const measured = bucket < 0 || bucket === 5 ? null : bucket;
          if (paceZone >= 3) {
            const hard = Math.min(hardLeft, time);
            hardLeft -= hard;
            if (hard) emit(visit, measured, paceZone, hard, running, advancesPhase, paceFast, fraction);
            if (hard < time) emit(visit, measured, 2, time - hard, running, advancesPhase, paceFast, fraction);
          } else emit(visit, measured, paceZone, time, running, advancesPhase, paceFast, fraction);
        }
      }
    }
  }
  return { seconds, climbMinutes, forEachMinute, runningMinutes: runningSeconds / 60, metres: sum(valid.map(({ part }) => part.distance)),
    climb: sum(valid.map(({ part }) => part.climb)),
    paceSamples: valid.filter(({ part, runningSeconds }) => part.seconds >= 600 && runningSeconds > 0)
      .map(({ part, speed }) => ({ start: part.start, speed })),
    speedLimit };
}
