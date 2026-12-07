// 권역(시·도) 지도 묶음 받기 (2026-12-07, briefs/개발-지도공급-권역묶음-결과.md, 사용자 승인 12-07).
//
// 무엇을 하나
//   · 지금 위치가 어느 권역인지는 폰 안의 권역 범위표(mapdata/regions.js)로만 계산한다. 위치는 기기 밖으로 나가지 않는다.
//   · 서버로 가는 요청은 둘뿐이다: 모두가 같은 "판 목록"(<저장소>/maps.json)과 고른 권역의 묶음 조각
//     (<저장소>/maps/<권역>/<판>/<권역>-<n>.ndjson.gz). 주소에 좌표·칸 번호·이용자를 알아볼 값을 넣지 않는다.
//   · 받은 묶음은 칸(z13)마다 기기 안(IndexedDB)에 둔다. 지도 받는 순서는 mapstore.js: 폰에 받은 묶음 → 앱에 넣은 묶음 → 지도 없는 인증.
//   · 새 판은 "받은 권역만" 바꾼다. 새 판을 다 받고 검사가 끝난 뒤에 한꺼번에 바꾼다(그 전까지 옛 판을 그대로 쓴다).
//
// 흐름
//   regionAt(lat, lon)          그 자리의 권역 { id, name, bundled, bytes, installed } 또는 null(권역 밖: 해외·먼 바다·북쪽)
//   coverage(lat, lon, bundledHas)  { covered, region } — 받은 묶음이나 앱에 넣은 묶음(bundledHas(key))에 그 칸이 있는가
//   install(id, { signal, onProgress })  → { ok: true } | { ok: false, reason: 'offline'|'space'|'broken'|'missing'|'aborted'|'other' }
//   remove(id), list(), checkUpdates(), autoUpdate({ settings })
//   hasCell(key), readCell(key)  mapstore.js가 쓴다(받은 칸이면 러니 압축 꼴 지도 조각)
//   onChange(fn)                 권역이 새로 들어오거나 빠지면(화면 다시 그리기·합친 지도 버리기)
import TABLE from '../mapdata/regions.js';
import { PACK_BASE_URL } from '../../character/pack-config.js';
import { tileXY, unpackTile, TILE_Z } from './maptiles.js';

export const REGION_FORMAT = 1;
const UPDATE_EVERY_MS = 20 * 3600 * 1000;   // 자동 업데이트 확인은 하루 한 번쯤
const BATCH = 40;                            // 기기에 한 번에 적는 칸 수
const SAFE_ID = /^[a-z0-9-]{2,32}$/;
const SAFE_V = /^[a-f0-9]{6,40}$/;
const SAFE_HASH = /^[a-f0-9]{64}$/;
const SAFE_FILE = /^[a-z0-9-]{2,32}-\d{1,3}\.ndjson\.gz$/;

/** 저장소 주소(끝 '/' 없음). 옷 꾸러미와 같은 곳. 점검 도구는 globalThis.RUNEE_MAPS_BASE(없으면 RUNEE_PACK_BASE)로 덮어쓴다 */
export function mapsBaseUrl() {
  const v = globalThis.RUNEE_MAPS_BASE ?? globalThis.RUNEE_PACK_BASE ?? PACK_BASE_URL ?? '';
  return String(v).trim().replace(/\/+$/, '');
}

// ── 권역 범위표 ───────────────────────────────────────────────
/** regions.js 표를 풀어 { regions: Map(id → 권역), at(x, y) → 권역|null } */
export function decodeTable(table = TABLE) {
  const regions = new Map();
  const byCode = new Map();
  for (const r of table?.regions ?? []) {
    const region = Object.freeze({ id: r.id, name: r.name, bundled: Boolean(r.bundled), bytes: r.bytes ?? 0, cells: r.packCells ?? r.cells ?? 0 });
    regions.set(r.id, region);
    byCode.set(r.code, region);
  }
  const w = table?.w ?? 0;
  const h = table?.h ?? 0;
  const grid = new Array(w * h).fill(null);
  (table?.rows ?? []).forEach((row, dy) => {
    let dx = 0;
    for (const [, code, n] of row.matchAll(/(.)(\d+)/g)) {
      const region = byCode.get(code) ?? null;
      for (let k = 0; k < Number(n) && dx < w; k++, dx++) grid[dy * w + dx] = region;
    }
  });
  const at = (x, y) => {
    const dx = x - table.x0;
    const dy = y - table.y0;
    return dx >= 0 && dy >= 0 && dx < w && dy < h ? grid[dy * w + dx] : null;
  };
  return { regions, at, z: table?.z ?? TILE_Z };
}

export function cellKeyAt(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  const { x, y } = tileXY(lat, lon, TILE_Z);
  return `${Math.floor(x)}/${Math.floor(y)}`;
}

/** 길(점 목록)의 가운데 권역. 길이 여러 권역에 걸치면 점이 가장 많은 권역 */
export function routeRegionId(points, table) {
  const counts = new Map();
  for (const p of points ?? []) {
    const key = cellKeyAt(p?.lat, p?.lon);
    if (!key) continue;
    const [x, y] = key.split('/').map(Number);
    const region = table.at(x, y);
    if (region) counts.set(region.id, (counts.get(region.id) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ── 기기 안 저장 ──────────────────────────────────────────────
// 꼴: listMeta() · putMeta(meta) · deleteMeta(id) · putCells(prefix, [[key, cell]]) · getCell(prefix, key)
//     · deleteCells(prefix) · getState(name) · setState(name, value). prefix = '<권역>@<판>'
export function memoryRegionStorage() {
  const meta = new Map();
  const cells = new Map();
  const state = new Map();
  return {
    kind: 'memory',
    async listMeta() { return [...meta.values()]; },
    async putMeta(m) { meta.set(m.id, m); },
    async deleteMeta(id) { meta.delete(id); },
    async putCells(prefix, entries) { for (const [key, cell] of entries) cells.set(`${prefix}|${key}`, cell); },
    async getCell(prefix, key) { return cells.get(`${prefix}|${key}`) ?? null; },
    async deleteCells(prefix) { for (const k of [...cells.keys()]) if (k.startsWith(`${prefix}|`)) cells.delete(k); },
    async getState(name) { return state.get(name); },
    async setState(name, value) { state.set(name, value); },
    _cells: cells,
  };
}

export function indexedDbRegionStorage(idb = globalThis.indexedDB) {
  if (!idb) return null;
  let database;
  const open = () => (database ??= new Promise((resolve, reject) => {
    const request = idb.open('runee-regionmaps', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('meta', { keyPath: 'id' });
      db.createObjectStore('cells');
      db.createObjectStore('state');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Region map database is blocked'));
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => db.close(); resolve(db); };
  }));
  const run = async (tables, mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(tables, mode);
      let result;
      const request = work(tx, value => { result = value; });
      tx.oncomplete = () => resolve(result ?? request?.result);
      tx.onabort = () => reject(tx.error ?? new Error('Region map write failed'));
      tx.onerror = () => reject(tx.error ?? new Error('Region map write failed'));
    });
  };
  return {
    kind: 'indexeddb',
    listMeta: () => run('meta', 'readonly', tx => tx.objectStore('meta').getAll()),
    putMeta: m => run('meta', 'readwrite', tx => { tx.objectStore('meta').put(m); }),
    deleteMeta: id => run('meta', 'readwrite', tx => { tx.objectStore('meta').delete(id); }),
    putCells: (prefix, entries) => run('cells', 'readwrite', tx => {
      const store = tx.objectStore('cells');
      for (const [key, cell] of entries) store.put(cell, `${prefix}|${key}`);
    }),
    getCell: (prefix, key) => run('cells', 'readonly', tx => tx.objectStore('cells').get(`${prefix}|${key}`)),
    // '<prefix>|' 로 시작하는 열쇠 범위만 지운다('|' 다음 글자 '}'까지)
    deleteCells: prefix => run('cells', 'readwrite', tx => {
      tx.objectStore('cells').delete(globalThis.IDBKeyRange.bound(`${prefix}|`, `${prefix}}`, false, true));
    }),
    getState: name => run('state', 'readonly', tx => tx.objectStore('state').get(name)),
    setState: (name, value) => run('state', 'readwrite', tx => { tx.objectStore('state').put(value, name); }),
  };
}

// ── 받기 도우미 ───────────────────────────────────────────────
async function sha256Hex(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const fail = (reason, message) => Object.assign(new Error(message ?? reason), { reason });

export function reasonOf(error, signal) {
  if (signal?.aborted || error?.name === 'AbortError') return 'aborted';
  if (error?.reason && typeof error.reason === 'string') return error.reason;
  const s = String(error?.message ?? error ?? '');
  if (/QuotaExceeded|quota|No space|ENOSPC|저장 공간/i.test(s) || error?.name === 'QuotaExceededError') return 'space';
  if (/HTTP 404/.test(s)) return 'missing';
  if (/HTTP [45]\d\d|network|offline|Failed to fetch|fetch failed|timeout|timed out|Load failed|ERR_/i.test(s) || error instanceof TypeError) return 'offline';
  return 'other';
}

/** 응답 몸을 끝까지 읽는다(받은 바이트를 알려 가며) */
async function readBody(response, onBytes) {
  if (!response.body?.getReader) {
    const buf = new Uint8Array(await response.arrayBuffer());
    onBytes(buf.length);
    return buf;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** gzip이면 풀어 가며 한 줄씩 넘긴다(큰 글을 한꺼번에 들지 않는다). 이미 풀린 글(전송 단계에서 풀림)도 받는다 */
async function eachLine(bytes, onLine) {
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  let stream = new Blob([bytes]).stream();
  if (gz) stream = stream.pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    rest += value;
    let nl;
    while ((nl = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, nl);
      rest = rest.slice(nl + 1);
      if (line) await onLine(line);
    }
  }
  if (rest) await onLine(rest);
}

// ── 본체 ─────────────────────────────────────────────────────
export function createRegionMaps({ fetchFn = (...a) => globalThis.fetch(...a), storage, baseUrl, table = TABLE,
  now = () => Date.now(), network } = {}) {
  const decoded = decodeTable(table);
  let backing = storage;
  const installed = new Map();   // id → meta { id, v, name, bytes, raw, cells: [key], at, data }
  const cellOwner = new Map();   // key → id
  const listeners = new Set();
  let ready;
  let queue = Promise.resolve();
  let manifest = null;
  let manifestAt = 0;
  let generation = 0;
  const base = () => (typeof baseUrl === 'function' ? baseUrl() : baseUrl ?? mapsBaseUrl()).replace(/\/+$/, '');
  const enabled = () => Boolean(base());

  function rebuildOwners() {
    cellOwner.clear();
    for (const m of installed.values()) for (const key of m.cells) cellOwner.set(key, m.id);
    generation++;
  }

  const emit = () => { for (const fn of listeners) { try { fn(); } catch (e) { console.warn('[region-maps]', e); } } };

  async function init() {
    ready ??= (async () => {
      if (backing === undefined) {
        try { backing = indexedDbRegionStorage() ?? memoryRegionStorage(); } catch { backing = memoryRegionStorage(); }
      }
      try {
        for (const m of await backing.listMeta()) {
          if (SAFE_ID.test(m?.id) && SAFE_V.test(m?.v) && Array.isArray(m.cells)) installed.set(m.id, m);
        }
      } catch (error) {
        console.warn('[region-maps] read failed', error);
      }
      rebuildOwners();
    })();
    return ready;
  }

  function regionInfo(region) {
    if (!region) return null;
    const m = installed.get(region.id);
    const fresh = manifest?.regions?.[region.id];
    return { id: region.id, name: region.name, bundled: region.bundled, bytes: fresh?.bytes ?? region.bytes,
      installed: Boolean(m), v: m?.v ?? null, update: Boolean(m && fresh && fresh.v !== m.v) };
  }

  function regionAt(lat, lon) {
    const key = cellKeyAt(lat, lon);
    if (!key) return null;
    const [x, y] = key.split('/').map(Number);
    return regionInfo(decoded.at(x, y));
  }

  /** 그 자리에 지도가 있는가. bundledHas(key): 앱에 넣은 묶음에 그 칸이 있는가 */
  function coverage(lat, lon, bundledHas = () => false) {
    const key = cellKeyAt(lat, lon);
    const region = regionAt(lat, lon);
    const covered = Boolean(key && (cellOwner.has(key) || bundledHas(key) || region?.bundled));
    return { covered, key, region, canDownload: Boolean(!covered && region && !region.bundled && !region.installed && enabled()) };
  }

  function regionForRoute(points) {
    return regionInfo(decoded.regions.get(routeRegionId(points, decoded)));
  }

  async function loadManifest({ fresh = false, signal } = {}) {
    if (manifest && !fresh && now() - manifestAt < 300000) return manifest;
    // 모두가 같은 주소의 같은 파일. 위치·이용자 값은 넣지 않는다.
    const response = await fetchFn(`${base()}/maps.json`, { signal, cache: fresh ? 'no-cache' : 'default' });
    if (!response?.ok) throw fail(response?.status === 404 ? 'missing' : 'offline', `HTTP ${response?.status}`);
    const m = await response.json();
    if (m?.format !== 1 || !m.regions || typeof m.regions !== 'object') throw fail('broken', 'bad maps.json');
    manifest = m;
    manifestAt = now();
    return m;
  }

  async function freeBytes() {
    try {
      const e = await globalThis.navigator?.storage?.estimate?.();
      return e && Number.isFinite(e.quota) ? e.quota - (e.usage ?? 0) : null;
    } catch { return null; }
  }

  async function installNow(id, { signal, onProgress } = {}) {
    await init();
    if (!enabled()) return { ok: false, reason: 'missing' };
    const region = decoded.regions.get(id);
    if (!region || region.bundled || !SAFE_ID.test(id)) return { ok: false, reason: 'missing' };
    let prefix = null;
    try {
      const m = await loadManifest({ fresh: true, signal });
      const entry = m.regions[id];
      if (!entry || !SAFE_V.test(entry.v) || !Array.isArray(entry.files) || !entry.files.length) throw fail('missing');
      if (installed.get(id)?.v === entry.v) return { ok: true, same: true };
      for (const f of entry.files) if (!SAFE_FILE.test(f?.n) || !SAFE_HASH.test(f?.h)) throw fail('broken', 'bad file entry');
      const total = entry.files.reduce((s, f) => s + (f.b || 0), 0);
      const raw = entry.files.reduce((s, f) => s + (f.r || f.b || 0), 0);
      const free = await freeBytes();
      if (free != null && free < raw * 2.5 + total + 8 * 1048576) throw fail('space');
      prefix = `${id}@${entry.v}`;
      let done = 0;
      const tell = n => { done += n; try { onProgress?.({ done: Math.min(done, total), total }); } catch { /* 화면 오류는 받기를 멈추지 않는다 */ } };
      const keys = [];
      for (const f of entry.files) {
        signal?.throwIfAborted();
        const response = await fetchFn(`${base()}/maps/${id}/${entry.v}/${f.n}`, { signal });
        if (!response?.ok) throw fail(response?.status === 404 ? 'missing' : 'offline', `HTTP ${response?.status}`);
        const bytes = await readBody(response, tell);
        const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
        const hash = await sha256Hex(bytes);
        if (gz ? hash !== f.h : hash !== f.hr) throw fail('broken', `hash mismatch: ${f.n}`);
        let head = null;
        let batch = [];
        await eachLine(bytes, async line => {
          const obj = JSON.parse(line);
          if (!head) {
            head = obj;
            if (head.region !== id || head.fmt !== REGION_FORMAT) throw fail('broken', 'wrong pack header');
            return;
          }
          const key = `${obj?.tile?.x}/${obj?.tile?.y}`;
          if (obj?.fmt !== REGION_FORMAT || obj?.tile?.z !== TILE_Z || !/^\d+\/\d+$/.test(key)) throw fail('broken', 'bad cell');
          batch.push([key, obj]);
          keys.push(key);
          if (batch.length >= BATCH) { await backing.putCells(prefix, batch); batch = []; signal?.throwIfAborted(); }
        });
        if (batch.length) await backing.putCells(prefix, batch);
        if (!head) throw fail('broken', 'empty part');
      }
      // 모두 맞은 뒤에만 바꾼다: 새 판 목록 적기 → 옛 판 칸 지우기
      const old = installed.get(id);
      const meta = { id, v: entry.v, name: region.name, bytes: total, raw, cells: keys, at: now(), data: entry.data ?? m.data ?? null };
      await backing.putMeta(meta);
      installed.set(id, meta);
      rebuildOwners();
      if (old && old.v !== entry.v) await backing.deleteCells(`${id}@${old.v}`).catch(() => {});
      emit();
      return { ok: true };
    } catch (error) {
      const reason = reasonOf(error, signal);
      // 반쯤 받은 새 판은 지운다(옛 판은 그대로)
      if (prefix && installed.get(id)?.v !== prefix.split('@')[1]) await backing.deleteCells(prefix).catch(() => {});
      return { ok: false, reason };
    }
  }

  /** 한 번에 하나만 받는다(겹쳐 부르면 차례를 기다린다) */
  function install(id, options) {
    const job = queue.then(() => installNow(id, options));
    queue = job.catch(() => {});
    return job;
  }

  async function remove(id) {
    await init();
    const m = installed.get(id);
    if (!m) return false;
    installed.delete(id);
    rebuildOwners();
    await backing.deleteMeta(id).catch(() => {});
    await backing.deleteCells(`${id}@${m.v}`).catch(() => {});
    emit();
    return true;
  }

  /** 설정 화면 목록: 앱에 든 권역(서울)과 받을 수 있는 권역, 받은 것·크기·새 판 여부 */
  async function list({ refresh = false, signal } = {}) {
    await init();
    if (refresh && enabled()) await loadManifest({ signal }).catch(() => null);
    return [...decoded.regions.values()].map(r => {
      const info = regionInfo(r);
      const m = installed.get(r.id);
      return { ...info, diskBytes: m ? (m.raw ?? m.bytes) : 0, data: m?.data ?? null, at: m?.at ?? null };
    });
  }

  /** 받은 권역 가운데 새 판이 있는 것 */
  async function checkUpdates({ signal } = {}) {
    await init();
    if (!installed.size || !enabled()) return [];
    const m = await loadManifest({ fresh: true, signal });
    return [...installed.values()].filter(x => m.regions[x.id] && m.regions[x.id].v !== x.v).map(x => x.id);
  }

  /** 와이파이일 때(설정 켬, 하루 한 번) 받은 권역만 새 판으로. 결과: 바꾼 권역 id 목록 */
  async function autoUpdate({ settings, signal, force = false } = {}) {
    await init();
    if (settings?.mapAutoUpdate === false || !installed.size || !enabled()) return [];
    const net = (network ?? defaultNetwork)();
    if (net !== 'wifi') return [];
    const last = await backing.getState('lastUpdateCheck').catch(() => 0);
    if (!force && Number.isFinite(last) && now() - last < UPDATE_EVERY_MS) return [];
    await backing.setState('lastUpdateCheck', now()).catch(() => {});
    let ids;
    try { ids = await checkUpdates({ signal }); } catch { return []; }
    const done = [];
    for (const id of ids) {
      if ((network ?? defaultNetwork)() !== 'wifi') break;
      const result = await install(id, { signal });
      if (result.ok) done.push(id);
    }
    return done;
  }

  const hasCell = key => cellOwner.has(key);

  async function readCell(key) {
    const id = cellOwner.get(key);
    const m = id && installed.get(id);
    if (!m) return null;
    const raw = await backing.getCell(`${id}@${m.v}`, key).catch(() => null);
    const map = raw ? unpackTile(raw) : null;
    return map?.v === 1 && Array.isArray(map.bbox) && map.layers ? map : null;
  }

  return {
    init, enabled, regionAt, coverage, regionForRoute, install, remove, list, checkUpdates, autoUpdate,
    hasCell, readCell, installedIds: () => [...installed.keys()],
    generation: () => generation,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    regions: () => [...decoded.regions.values()],
  };
}

/** 지금 연결: 'wifi' | 'cellular' | 'unknown'. 안드로이드 크롬·웹뷰의 navigator.connection.type */
export function defaultNetwork(nav = globalThis.navigator) {
  const type = nav?.connection?.type;
  if (type === 'wifi' || type === 'ethernet') return 'wifi';
  if (type === 'cellular') return 'cellular';
  return 'unknown';
}

let shared = null;
/** 앱 안에서 함께 쓰는 하나(달리기 화면·달리는 중 지도·설정). 기기 저장소가 없으면(노드 시험) null */
export function sharedRegionMaps() {
  if (!globalThis.indexedDB) return null;
  shared ??= createRegionMaps();
  return shared;
}
