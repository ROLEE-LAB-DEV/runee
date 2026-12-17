// 저장소: 이 브라우저 안(localStorage)에만 저장한다. 서버·계정은 없다.
// 사용: store.get(key), store.set(key, value), store.transaction(fn), store.subscribe(key, fn) → 해제 함수
// 키 목록: app(storeVersion 포함), character, body, runs, inventory, wallet, battles, certs, entries, settings, profile, gifts 등(app/README.md)
//
// 저장 칸 나누기(2026-12-13, briefs/개발-오래쓴사람-속도.md). 전에는 모든 키가 한 칸(runee.v1.__transaction)에 들어 있어서
// 무엇을 하나 고쳐도 약 2MB(1년치)를 통째로 다시 쓰고, 읽을 때마다 통째로 복사했다. 지금은 이렇게 나눠 둔다.
//   runee.v2.head                 목차 { v: 2, keys: { 키: 꼬리표 }, routes: { 달: 꼬리표 } }
//   runee.v2.k.<키>~<꼬리표>        키 하나의 값(JSON). runs는 달린 길을 뺀 기록이고, 길 자리에는 '@r:<달>'을 둔다
//   runee.v2.r.<달>~<꼬리표>        그 달(시작 시각의 'YYYY-MM')에 시작한 기록들의 달린 길 { 기록 id: 줄여 적은 길 }
//   runee.v2.r.p.<달>~<꼬리표>      좌표 대신 저장한 구간(pace). 값이 완전히 같은 구간은 첫 기록의 칸을 함께 쓴다.
// 고칠 때는 바뀐 키와 바뀐 달만 새 꼬리표의 칸으로 쓰고, 마지막에 목차를 한 번 바꾼다(목차 쓰기가 유일한 확정 지점).
// 중간에 실패하면(저장 공간 부족 등) 목차가 그대로라 앞 자료가 그대로 남고, 새로 쓴 칸은 지운다. 목차가 가리키지 않는 칸은 다음에 열 때 지운다.
// 읽을 때는 칸마다 한 번 읽은 글을 기억해 두고 JSON.parse만 한다. 달린 길은 달마다 한 번 읽어 얼린(바꿀 수 없는) 배열로 기억하고,
// store.get('runs')는 기록 본문만 새로 만들고 길은 그 얼린 배열을 함께 쓴다(계산 모듈도 같은 배열이면 다시 세지 않는다).
// 달린 길은 점마다 같은 이름표("lat","lon","t"…)를 되풀이하지 않게 이름표 목록 + 값 배열로 적는다(값과 순서는 그대로, 약 40% 작다).
//
// 옛 형식(runee.v1.__transaction 한 칸 + runee.v1.<키>)은 처음 열 때 한 번 옮긴다(migrateLegacy). 새 칸을 쓴 뒤 저장소에서 다시 읽어
// 옛 값과 글자 하나까지 같은지 확인하고, 같을 때만 목차를 쓰고 옛 칸을 지운다. 실패하면 옛 칸을 그대로 두고 옛 방식으로 계속 돈다(다음에 열 때 다시 해 본다).
import { storedSummaries } from './run-growth-replay.js';

const PREFIX = 'runee.v1.';
const SNAPSHOT = PREFIX + '__transaction';
const HEAD = 'runee.v2.head';
const V2 = 'runee.v2.';
const KEY_SLOT = 'runee.v2.k.';
const ROUTE_SLOT = 'runee.v2.r.';
const ROUTE_REF = '@r:';
const PACE_REF = '@p:';
const listeners = new Map(); // key → Set<fn>

// 저장 한도: 크롬·안드로이드 웹뷰는 주소(origin)마다 localStorage에 약 5MB(글자 약 5백만 개; 글자당 2바이트로 세는 10MiB 한도)까지 둔다.
// 이 값은 크롬 문서 기준의 가정이다(폰에서 [폰 확인]). 칸을 나눠도 한도는 주소 전체에 걸린다.
// 경로는 저장 전에 run/lib/route-slim.js로 줄이고(1시간 기록 약 300KB → 약 9KB), 저장소에서는 이름표를 한 번만 적는다.
export const STORAGE_LIMIT_CHARS = 5_000_000;
export const STORAGE_WARN_SHARE = 0.8;

const isQuotaError = e => e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014 || /quota/i.test(String(e?.message ?? ''));
/** 저장이 한도 때문에 실패하면 앱이 사용자에게 알릴 수 있게 알리고(runee:storage-full), 오류는 그대로 호출자에게 던진다. 이전 값은 바뀌지 않는다. */
function guard(write) {
  try { return write(); } catch (e) {
    if (isQuotaError(e)) { try { globalThis.dispatchEvent?.(new CustomEvent('runee:storage-full')); } catch { /* 알림 실패는 무시 */ } }
    throw e;
  }
}

// localStorage 접근이 막힌 환경(node 시험 등)에서 쓰는 같은 꼴의 메모리 저장소
function memoryBackend() {
  const values = new Map();
  return {
    memory: true,
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => { values.set(key, String(value)); },
    removeItem: key => { values.delete(key); },
  };
}
let fallback;
function storage() {
  let backend;
  try { backend = globalThis.localStorage; } catch { backend = undefined; }
  return backend ?? (fallback ??= memoryBackend());
}
const read = (backend, key) => { try { return backend.getItem(key); } catch { return null; } };
const drop = (backend, key) => { try { backend.removeItem(key); } catch { /* 다음에 열 때 다시 지운다 */ } };
const allKeys = backend => { const out = []; for (let i = 0; i < backend.length; i++) { const k = backend.key(i); if (k) out.push(k); } return out; };

// ───── 달린 길 줄여 적기(값·순서는 그대로) ─────
// 한 길: { k: [이름표 목록...], p: [[값...], ...], i?: [점마다 이름표 목록 번호] }. 점이 객체가 아니면 { raw: 길 }.
// 점의 이름표는 JSON.stringify가 적는 것과 같은 것만(값이 undefined·함수·심볼이면 뺀다), 같은 순서로 둔다.
const routeJson = new WeakMap(); // 얼린 길 배열 → 줄여 적은 글
const writable = v => v !== undefined && typeof v !== 'function' && typeof v !== 'symbol';
function packRoute(route) {
  const sets = [];
  const setIndex = new Map();
  const index = [];
  const points = [];
  for (const point of route) {
    if (point === null || typeof point !== 'object' || Array.isArray(point) || typeof point.toJSON === 'function') return JSON.stringify({ raw: route });
    const keys = Object.keys(point).filter(key => writable(point[key]));
    const name = JSON.stringify(keys);
    let n = setIndex.get(name);
    if (n === undefined) { n = sets.length; sets.push(keys); setIndex.set(name, n); }
    index.push(n);
    points.push(keys.map(key => point[key]));
  }
  return JSON.stringify(sets.length <= 1 ? { k: sets[0] ?? [], p: points } : { k: sets, p: points, i: index });
}
function unpackRoute(packed) {
  // 옛 구간은 {raw: [[시각, 거리], ...]}, 새 구간은 엔진 요약 자체다.
  if (Object.hasOwn(packed, 'v')) return packed;
  if (Object.hasOwn(packed, 'raw')) return packed.raw;
  const multi = Array.isArray(packed.i);
  // 점을 푸는 동안 안쪽 값까지 얼리면, 길 전체의 키를 다시 나열할 필요가 없다.
  return Object.freeze(packed.p.map((values, j) => {
    const keys = multi ? packed.k[packed.i[j]] : packed.k;
    const point = {};
    for (let n = 0; n < keys.length; n++) point[keys[n]] = freezeDeep(values[n]);
    return Object.freeze(point);
  }));
}
/** 길을 얼린다(점과 그 안의 값까지). 얼린 길은 고칠 수 없어서 여러 곳이 함께 써도 안전하다. */
function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) freezeDeep(value[key]);
  }
  return value;
}
/** 줄여 적은 글 → 얼린 길(글도 함께 기억해 다시 쓸 때 견주는 데 쓴다) */
function thawRoute(json, packed = JSON.parse(json)) {
  const route = freezeDeep(unpackRoute(packed));
  if (Array.isArray(route) || route?.v === 2) routeJson.set(route, json);
  return route;
}
/** 저장할 길: 이미 얼린 길(저장소가 준 것)이면 그대로, 아니면 줄여 적고 얼린 사본(받은 쪽이 나중에 고쳐도 저장값은 그대로) */
function storedRoute(route) {
  const known = routeJson.get(route);
  if (known !== undefined) return { route, json: known };
  const json = Array.isArray(route) ? packRoute(route) : JSON.stringify(route);
  return { route: thawRoute(json), json };
}

const monthOf = run => (typeof run?.startedAt === 'string' && /^\d{4}-\d\d/.test(run.startedAt) ? run.startedAt.slice(0, 7) : '0000-00');

// ───── 값 ↔ 칸 ─────
function forStorage(key, value) {
  return (key === 'runs' || key === 'deletedRuns') && Array.isArray(value) ? value.map(storedSummaries) : value;
}

// 값 하나를 저장할 꼴(entry): { raw } 또는 runs면 { raw, routes: Map(달 → Map(id → { route, json })) }
function encode(key, value) {
  value = forStorage(key, value);
  if (key !== 'runs' || !Array.isArray(value)) return { raw: JSON.stringify(value) };
  const count = new Map();
  for (const run of value) if (typeof run?.id === 'string') count.set(run.id, (count.get(run.id) ?? 0) + 1);
  const routes = new Map();
  const paceRefs = new Map();
  function put(month, id, item) {
    if (!routes.has(month)) routes.set(month, new Map());
    routes.get(month).set(id, item);
  }
  const body = value.map(run => {
    if (typeof run?.id !== 'string' || !run.id || count.get(run.id) !== 1) return run;
    const month = monthOf(run);
    const saved = { ...run };
    if (Array.isArray(run.route) && run.route.length) {
      put(month, run.id, storedRoute(run.route));
      saved.route = ROUTE_REF + month;
    }
    if (run.pace?.v === 2) {
      // 완전히 같은 요약은 여러 달에 걸쳐 한 번만 쓴다.
      const item = storedRoute(run.pace);
      if (!paceRefs.has(item.json)) {
        put('p.' + month, run.id, item);
        paceRefs.set(item.json, PACE_REF + month + ':' + run.id);
      }
      saved.pace = paceRefs.get(item.json);
    }
    return saved;
  });
  return { raw: JSON.stringify(body), routes };
}
/** entry → 새 값(받은 쪽이 고쳐도 저장값은 그대로). 달린 길은 얼린 배열을 함께 쓴다. */
function decode(entry, routeOf) {
  if (!entry) return undefined;
  let value;
  try { value = JSON.parse(entry.raw); } catch { return undefined; }
  if (Array.isArray(value) && (entry.routes || routeOf)) {
    const load = entry.routes ? (month, id) => entry.routes.get(month)?.get(id)?.route : routeOf;
    for (const run of value) {
      if (typeof run?.route === 'string' && run.route.startsWith(ROUTE_REF)) {
        run.route = load(run.route.slice(ROUTE_REF.length), run.id) ?? null;
      }
      if (typeof run?.pace === 'string' && run.pace.startsWith(PACE_REF)) {
        const ref = run.pace.slice(PACE_REF.length);
        const pace = load('p.' + ref.slice(0, 7), ref.slice(8));
        if (pace) run.pace = pace;
        else delete run.pace;
      }
    }
  }
  return value;
}

// ───── 열린 저장소 상태 ─────
// state: { backend, mode: 'v2' | 'legacy', headRaw, head, slots: Map(칸 이름 → 글), months: Map(칸 이름 → Map(id → { route, json })) }
let state = null;
const emptyHead = () => ({ v: 2, keys: {}, routes: {} });
const keySlot = (key, tag) => `${KEY_SLOT}${key}~${tag}`;
const routeSlot = (month, tag) => `${ROUTE_SLOT}${month}~${tag}`;
let tagSeq = 0;
const newTag = () => `${Date.now().toString(36)}${(tagSeq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function parseHead(raw) {
  try {
    const head = JSON.parse(raw);
    if (head && head.v === 2 && head.keys && typeof head.keys === 'object' && head.routes && typeof head.routes === 'object') return head;
  } catch { /* 아래 */ }
  return null;
}

function referenced(head) {
  const names = new Set([HEAD]);
  for (const [key, tag] of Object.entries(head.keys)) names.add(keySlot(key, tag));
  for (const [month, tag] of Object.entries(head.routes)) names.add(routeSlot(month, tag));
  return names;
}

function useHead(s, raw, head) {
  s.headRaw = raw;
  s.head = head;
  const live = referenced(head);
  for (const name of s.slots.keys()) if (!live.has(name)) s.slots.delete(name);
  for (const name of s.months.keys()) if (!live.has(name)) s.months.delete(name);
}

/** 목차가 가리키지 않는 칸(실패한 쓰기의 찌꺼기)과, 옮기기를 마친 옛 칸을 지운다 */
function sweep(s) {
  const live = referenced(s.head);
  for (const key of allKeys(s.backend)) if (key.startsWith(V2) && !live.has(key)) drop(s.backend, key);
  if (Array.isArray(s.head.legacy)) {
    // 옮기기는 확인을 마친 뒤 목차를 썼으므로, 목차에 적어 둔 옛 칸은 지워도 된다(지우기 전에 앱이 꺼진 경우)
    for (const key of s.head.legacy) drop(s.backend, key);
    const { legacy: _done, ...head } = s.head;
    const raw = JSON.stringify(head);
    try { s.backend.setItem(HEAD, raw); useHead(s, raw, head); } catch { /* 다음에 다시 */ }
  }
}

const hasLegacy = backend => allKeys(backend).some(key => key.startsWith(PREFIX));

function open(backend) {
  const s = { backend, mode: 'v2', headRaw: null, head: emptyHead(), slots: new Map(), months: new Map(), cachedRaw: undefined, cachedSnapshot: undefined };
  const raw = read(backend, HEAD);
  if (raw !== null) {
    const head = parseHead(raw);
    if (head) { useHead(s, raw, head); sweep(s); return s; }
    // 목차가 망가졌으면 아무것도 지우지 않는다. 옛 칸이 있으면 옛 방식으로 돈다.
    if (hasLegacy(backend)) s.mode = 'legacy';
    s.headRaw = raw;
    return s;
  }
  if (hasLegacy(backend) && !migrateLegacy(s)) s.mode = 'legacy';
  return s;
}

/** 지금 저장소 상태. 저장소가 바뀌었거나(시험·다른 탭) 목차가 바뀌었으면 다시 읽는다. */
function ready() {
  const backend = storage();
  if (!state || state.backend !== backend) state = open(backend);
  else if (state.mode === 'v2') {
    const raw = read(backend, HEAD);
    if (raw !== state.headRaw) {
      const head = raw === null ? emptyHead() : parseHead(raw);
      if (head) useHead(state, raw, head);
      else state = open(backend);
    }
  }
  return state;
}

function slotText(s, name) {
  let raw = s.slots.get(name);
  if (raw === undefined) {
    raw = read(s.backend, name);
    if (raw === null) return null;
    s.slots.set(name, raw);
  }
  return raw;
}

/** 그 달의 길들(Map id → { route, json }). 한 번 읽으면 기억한다. */
function monthRoutes(s, month, head = s.head) {
  const tag = head.routes[month];
  if (tag === undefined) return null;
  const name = routeSlot(month, tag);
  let map = s.months.get(name);
  if (!map) {
    const raw = read(s.backend, name);
    if (raw === null) return null;
    map = new Map();
    try {
      for (const [id, packed] of Object.entries(JSON.parse(raw))) {
        // 옛 칸도 메모리에서는 v:2로 비교한다. 같은 달은 원래 칸을 유지하고
        // 구간을 더하거나 바꾼 달만 commit에서 v:2로 쓴다.
        if (month.startsWith('p.') && (packed.v === 1 || Array.isArray(packed.raw))) {
          const { pace } = storedSummaries({ pace: packed.raw ?? packed });
          if (pace?.v === 2) { map.set(id, storedRoute(pace)); continue; }
        }
        const json = JSON.stringify(packed);
        map.set(id, { route: thawRoute(json, packed), json });
      }
    } catch { return null; }
    s.months.set(name, map);
  }
  return map;
}

/** 지금 저장된 키의 entry(없으면 undefined) */
function currentEntry(s, key) {
  const tag = s.head.keys[key];
  if (tag === undefined) return undefined;
  const raw = slotText(s, keySlot(key, tag));
  return raw === null ? undefined : { raw };
}
const routeReader = s => (month, id) => monthRoutes(s, month)?.get(id)?.route;

function readValue(s, key) {
  const entry = currentEntry(s, key);
  return entry && decode(entry, key === 'runs' ? routeReader(s) : null);
}

/**
 * 바뀐 키들을 칸에 쓰고 목차를 바꾼다. changes: Map(key → entry | undefined(지우기)).
 * 실패하면 새로 쓴 칸을 지우고 오류를 던진다(목차·앞 자료는 그대로).
 */
function commit(s, changes) {
  const backend = s.backend;
  const head = { v: 2, keys: { ...s.head.keys }, routes: { ...s.head.routes } };
  const writes = [];      // [이름, 글]
  const newMonths = [];   // [이름, Map]
  for (const [key, entry] of changes) {
    if (entry === undefined) { delete head.keys[key]; if (key === 'runs') head.routes = {}; continue; }
    const tag = newTag();
    head.keys[key] = tag;
    writes.push([keySlot(key, tag), entry.raw]);
    if (key === 'runs') {
      // 달마다 묶어, 지금 저장된 그 달과 같으면 그대로 두고 달라진 달만 새로 쓴다
      const routes = {};
      for (const [month, items] of entry.routes ?? []) {
        const old = monthRoutes(s, month);
        const same = old && old.size === items.size && [...items].every(([id, item]) => old.get(id)?.json === item.json);
        if (same) { routes[month] = s.head.routes[month]; continue; }
        const monthTag = newTag();
        routes[month] = monthTag;
        const name = routeSlot(month, monthTag);
        writes.push([name, `{${[...items].map(([id, item]) => `${JSON.stringify(id)}:${item.json}`).join(',')}}`]);
        newMonths.push([name, new Map([...items].map(([id, item]) => [id, { route: item.route, json: item.json }]))]);
      }
      head.routes = routes;
    }
  }
  const headRaw = JSON.stringify(head);
  const written = [];
  guard(() => {
    try {
      for (const [name, raw] of writes) { backend.setItem(name, raw); written.push(name); }
      backend.setItem(HEAD, headRaw);   // 유일한 확정 지점
    } catch (e) {
      for (const name of written) drop(backend, name);
      throw e;
    }
  });
  const oldLive = referenced(s.head);
  const live = referenced(head);
  for (const [name, raw] of writes) if (name.startsWith(KEY_SLOT)) s.slots.set(name, raw);
  for (const [name, map] of newMonths) s.months.set(name, map);
  useHead(s, headRaw, head);
  for (const name of oldLive) if (!live.has(name)) drop(backend, name);
}

// ───── 옛 형식(한 칸) ─────
function legacySnapshot(s) {
  const raw = read(s.backend, SNAPSHOT);
  if (raw !== s.cachedRaw) {
    s.cachedSnapshot = raw === null ? {} : JSON.parse(raw);
    s.cachedRaw = raw;
  }
  return s.cachedSnapshot;
}
function legacyRead(s, key, saved = legacySnapshot(s)) {
  if (Object.hasOwn(saved, key)) return saved[key][0];
  const raw = read(s.backend, PREFIX + key);
  if (raw === null) return undefined;
  try { return JSON.parse(raw); } catch { return undefined; }
}
function legacyKeys(s) {
  const out = new Set();
  for (const k of allKeys(s.backend)) if (k !== SNAPSHOT && k.startsWith(PREFIX)) out.add(k.slice(PREFIX.length));
  for (const [key, entry] of Object.entries(legacySnapshot(s))) {
    if (entry.length) out.add(key);
    else out.delete(key);
  }
  return [...out];
}
function legacyCommit(s, changes) {
  const next = { ...legacySnapshot(s) };
  for (const [key, value] of changes) {
    Object.defineProperty(next, key, { enumerable: true, configurable: true, value: value === undefined ? [] : [value] });
  }
  const raw = JSON.stringify(next);
  guard(() => s.backend.setItem(SNAPSHOT, raw));
  s.cachedRaw = raw;
  s.cachedSnapshot = next;
  for (const key of changes.keys()) drop(s.backend, PREFIX + key);
}
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * 옛 형식 → 칸 나누기. 새 칸을 쓰고, 저장소에서 다시 읽어 옛 값과 같은지(JSON 글자 그대로) 본 뒤에만 목차를 쓴다.
 * 그다음 옛 칸을 지운다(목차에 지울 목록을 적어 두어, 지우는 중에 꺼져도 다음에 마저 지운다). 옮겼으면 true.
 */
function migrateLegacy(s) {
  const backend = s.backend;
  const written = [];
  let head;
  const removable = [];
  try {
    const keys = legacyKeys(s);
    const values = new Map();
    for (const key of keys) {
      const value = legacyRead(s, key);
      if (value !== undefined) values.set(key, value);
    }
    head = emptyHead();
    const writes = [];
    for (const [key, value] of values) {
      const entry = encode(key, value);
      const tag = newTag();
      head.keys[key] = tag;
      writes.push([keySlot(key, tag), entry.raw]);
      if (entry.routes?.size) {
        for (const [month, items] of entry.routes) {
          const parts = [...items].map(([id, item]) => JSON.stringify(id) + ':' + item.json);
          const monthTag = newTag();
          head.routes[month] = monthTag;
          writes.push([routeSlot(month, monthTag), `{${parts.join(',')}}`]);
        }
      }
    }
    // 지울 옛 칸: 한 칸(__transaction)과, 읽어서 옮긴 runee.v1.<키>(읽지 못한 칸은 남긴다)
    //   한 칸에 더 새 값(또는 지움 표시)이 있어 가려진 runee.v1.<키>도 지운다
    const snap = legacySnapshot(s);
    for (const k of allKeys(backend)) {
      if (k === SNAPSHOT) { removable.push(k); continue; }
      if (!k.startsWith(PREFIX)) continue;
      const key = k.slice(PREFIX.length);
      if (values.has(key) || Object.hasOwn(snap, key)) removable.push(k);
    }
    head.legacy = removable;
    // 목차를 확정하기 전에는 원본과 새 칸이 함께 있어야 한다.
    // 둘 다 들어가지 않으면 쓰기 전에 멈춘다. 다음 저장은 옛 한 칸을 제자리에서 교체한다.
    const headRaw = JSON.stringify(head);
    const used = allKeys(backend).reduce((n, k) => n + k.length + (read(backend, k)?.length ?? 0), 0);
    const added = writes.reduce((n, [k, raw]) => n + k.length + raw.length, HEAD.length + headRaw.length);
    if (used + added > STORAGE_LIMIT_CHARS) return false;
    for (const [name, raw] of writes) { backend.setItem(name, raw); written.push(name); }
    // 확인: 기억 없이 저장소에서 다시 읽어 옛 값과 견준다
    const check = { backend, head, slots: new Map(), months: new Map() };
    for (const [key, value] of values) {
      const back = readValue(check, key);
      if (JSON.stringify(back) !== JSON.stringify(forStorage(key, value))) throw new Error(`store migrate mismatch: ${key}`);
    }
    backend.setItem(HEAD, headRaw);   // 확정
  } catch (e) {
    for (const name of written) drop(backend, name);
    try { console.warn('[store] migrate to v2 failed, staying on v1', e?.message ?? e); } catch { /* 없음 */ }
    return false;
  }
  s.mode = 'v2';
  const raw = read(backend, HEAD);
  useHead(s, raw, parseHead(raw));
  sweep(s);   // 옛 칸 지우기 + 목차에서 지울 목록 빼기
  return true;
}

function notify(key) {
  if (!listeners.get(key)?.size && !listeners.get('*')?.size) return;
  const value = store.get(key, undefined);
  for (const fn of [...(listeners.get(key) || [])]) {
    try { fn(value); } catch (e) { console.error('[store] 구독 함수 오류', key, e); }
  }
  for (const fn of [...(listeners.get('*') || [])]) {
    try { fn(value, key); } catch (e) { console.error('[store] 구독 함수 오류', key, e); }
  }
}

export const store = {
  /** 값을 읽는다. 새 값을 돌려주므로 고쳐도 저장되지 않는다(기록의 달린 길만은 얼린 배열이라 고칠 수 없다). 없으면 fallback(기본 null). */
  get(key, fallback = null) {
    const s = ready();
    const v = s.mode === 'legacy' ? clone(legacyRead(s, key)) : readValue(s, key);
    return v === undefined ? fallback : v;
  },
  /** 값을 저장하고 구독자에게 알린다. undefined를 주면 지운다. */
  set(key, value) {
    const s = ready();
    if (s.mode === 'legacy') legacyCommit(s, new Map([[key, clone(forStorage(key, value))]]));
    else commit(s, new Map([[key, value === undefined ? undefined : encode(key, value)]]));
    notify(key);
    return value;
  },
  /** 동기 콜백의 쓰기를 하나로 저장하고, 성공한 뒤에만 구독자에게 알린다. */
  transaction(change) {
    const s = ready();
    const changes = new Map();
    const legacy = s.mode === 'legacy';
    const saved = legacy ? legacySnapshot(s) : null;
    const result = change({
      get(key, fallback = null) {
        let value;
        if (legacy) value = clone(changes.has(key) ? changes.get(key) : legacyRead(s, key, saved));
        else if (changes.has(key)) value = decode(changes.get(key), null);
        else value = readValue(s, key);
        return value === undefined ? fallback : value;
      },
      set(key, value) {
        changes.set(key, legacy ? clone(forStorage(key, value)) : value === undefined ? undefined : encode(key, value));
        return value;
      },
    });
    if (changes.size) {
      if (legacy) legacyCommit(s, changes);
      else commit(s, changes);
    }
    for (const key of changes.keys()) notify(key);
    return result;
  },
  /** 현재 값을 고쳐서 저장한다. store.update('wallet', w => { w.sweat += 5; return w; }) */
  update(key, fn, fallback = null) {
    const next = fn(this.get(key, fallback));
    this.set(key, next === undefined ? this.get(key, fallback) : next);
  },
  /** 값이 바뀌면 fn(value)을 부른다. 돌려받은 함수를 부르면 해제된다. '*' 키는 fn(value, key). */
  subscribe(key, fn) {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key).add(fn);
    return () => listeners.get(key)?.delete(fn);
  },
  has(key) {
    const s = ready();
    return s.mode === 'legacy' ? legacyRead(s, key) !== undefined : s.head.keys[key] !== undefined && currentEntry(s, key) !== undefined;
  },
  keys() {
    const s = ready();
    return s.mode === 'legacy' ? legacyKeys(s) : Object.keys(s.head.keys);
  },
  /** 저장한 글자 수와 한도 대비 비율. 한도를 못 읽는 환경(메모리 대체)은 null */
  usage() {
    const backend = storage();
    if (backend.memory) return null;
    let chars = 0;
    for (const key of allKeys(backend)) if (key.startsWith('runee')) chars += key.length + (read(backend, key)?.length ?? 0);
    return { chars, limit: STORAGE_LIMIT_CHARS, share: chars / STORAGE_LIMIT_CHARS, warn: chars / STORAGE_LIMIT_CHARS >= STORAGE_WARN_SHARE };
  },
  /** 모든 자료를 지운다(설정 > 자료 지우기). 저장 칸·목차·옛 칸과 runee로 시작하는 다른 칸까지. */
  clearAll() {
    const keys = this.keys();
    const backend = storage();
    for (const key of allKeys(backend)) if (key.startsWith('runee')) drop(backend, key);
    state = null;
    for (const k of keys) notify(k);
  },
};

/** 저장 칸 목록과 글자 수(걷기 도구·진단용): [{ name, chars }] 큰 것부터 */
export function storageSlots() {
  const backend = storage();
  return allKeys(backend).filter(key => key.startsWith('runee')).map(name => ({ name, chars: name.length + (read(backend, name)?.length ?? 0) }))
    .sort((a, b) => b.chars - a.chars);
}

export default store;
