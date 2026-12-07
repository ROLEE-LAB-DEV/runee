import { coarseBboxForRoute, fetchOsm, toCompact } from './osmcompact.js';
import { cellBounds, cellsAround, cellsCovering, mergeTiles, pickCells, unpackTile } from './maptiles.js';
import { release as COPY } from '../../copy/release.js';
import { sharedRegionMaps } from './region-maps.js';

// 지도 받는 순서(2026-11-29, research/61 12장; 2026-12-07 권역 묶음 더함):
//   ① 폰에 저장해 둔 지도·폰에 받은 권역 묶음(region-maps.js, 칸마다 먼저 봄) → ② 앱에 넣은 묶음(mapdata/tiles/, z13 칸 파일)
//   → (예전 견본 3곳 mapdata/*.json)
//   → ③ [자리만] 우리 창고(warehouseUrl이 비어 있으면 요청 0건) → ⑤ 지도 없이 길·캐릭터만.
// 공개 Overpass 자동 받기는 껐다(overpass: false). fetchOsm·ENDPOINTS는 되돌리기용으로 osmcompact.js에 남겨 두었다.
export const WAREHOUSE_URL = '';

const CACHE_LIMIT = 8;
// 지도가 없는 까닭(reason)마다 문구를 따로 쓴다(2026-11-29). "받지 못했어요"는 실제로 요청했다가 못 받은 때만.
export const MAP_MESSAGES = {
  failed: COPY.mapFailed,
  'needs-consent': COPY.mapNeedsConsent,
  'no-route': COPY.mapNoRoute,
  'too-wide': COPY.mapTooWide,
  'no-coverage': COPY.mapNoCoverage,
};
const defaultOsm = { coarseBboxForRoute, fetchOsm, toCompact };
const none = reason => ({ map: null, source: 'none', reason, ...(reason === 'needs-consent' && { needsConsent: true }),
  message: MAP_MESSAGES[reason] ?? '' });

function isBbox(bbox) {
  return Array.isArray(bbox) && bbox.length === 4 && bbox.every(Number.isFinite)
    && bbox[0] <= bbox[2] && bbox[1] <= bbox[3];
}

function contains(outer, inner) {
  return isBbox(outer) && outer[0] <= inner[0] && outer[1] <= inner[1]
    && outer[2] >= inner[2] && outer[3] >= inner[3];
}

function routeBounds(points) {
  if (!points?.length) return null;
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lat, lon } of points) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return null;
    }
    bbox[0] = Math.min(bbox[0], lat);
    bbox[1] = Math.min(bbox[1], lon);
    bbox[2] = Math.max(bbox[2], lat);
    bbox[3] = Math.max(bbox[3], lon);
  }
  return bbox;
}

function isMap(map) {
  return map?.v === 1 && isBbox(map.bbox) && map.layers && typeof map.layers === 'object';
}

function overlaps(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function indexedDbStorage() {
  if (!globalThis.indexedDB) return null;
  const table = 'maps';
  let database;

  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open('runee-mapdata', 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(table, { keyPath: 'key' });
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Map cache database is blocked'));
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        if (blocked) db.close();
        else resolve(db);
      };
    });
    return database;
  }

  async function run(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(table, mode);
      const request = operation(transaction.objectStore(table));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
    });
  }

  return {
    list: () => run('readonly', store => store.getAll()),
    put: entry => run('readwrite', store => store.put(entry)),
    delete: key => run('readwrite', store => store.delete(key)),
  };
}

// An injected storage adapter implements list(), put({ key, map, savedAt }) and delete(key).
// IndexedDB is used in browsers by default. Passing null selects memory storage directly.
export function createMapStore({ baseUrl = './mapdata/', fetchFn = globalThis.fetch, storage, osm = defaultOsm,
  tilesUrl, warehouseUrl = WAREHOUSE_URL, overpass = false, regions = sharedRegionMaps() } = {}) {
  let backing = storage;
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const tilesBase = tilesUrl ? (tilesUrl.endsWith('/') ? tilesUrl : `${tilesUrl}/`) : `${base}tiles/`;
  const warehouse = typeof warehouseUrl === 'string' && warehouseUrl.trim()
    ? (warehouseUrl.endsWith('/') ? warehouseUrl : `${warehouseUrl}/`) : '';
  const tileFiles = new Map();
  const merged = new Map();
  let tileIndex;
  const samples = new Map();
  const cache = new Map();
  const pending = new Map();
  let bundledIndex;
  let cacheReady;
  let writes = Promise.resolve();
  let lastSavedAt = 0;

  function sharedRequest(key, signal, work) {
    signal?.throwIfAborted();
    let entry = pending.get(key);
    if (!entry) {
      const controller = new AbortController();
      entry = { controller, users: 0, promise: null };
      pending.set(key, entry);
      entry.promise = Promise.resolve().then(() => work(controller.signal)).finally(() => {
        if (pending.get(key) === entry) pending.delete(key);
      });
    }
    entry.users++;
    return new Promise((resolve, reject) => {
      function release() {
        signal?.removeEventListener('abort', cancel);
        if (--entry.users === 0 && pending.get(key) === entry) {
          pending.delete(key);
          entry.controller.abort();
        }
      }
      function cancel() {
        release();
        reject(signal.reason);
      }
      signal?.addEventListener('abort', cancel, { once: true });
      entry.promise.then(value => {
        if (signal?.aborted) return;
        release();
        resolve(value);
      }, error => {
        if (signal?.aborted) return;
        release();
        reject(error);
      });
    });
  }

  async function readJson(file, signal) {
    signal.throwIfAborted();
    const response = await fetchFn(`${base}${file}`, { signal });
    if (!response.ok) throw new Error(`Map data request failed (${response.status})`);
    return response.json();
  }

  async function getBundledIndex(signal) {
    return bundledIndex ?? await sharedRequest('index', signal, async requestSignal => {
      const index = await readJson('index.json', requestSignal);
      requestSignal.throwIfAborted();
      if (!Array.isArray(index)) throw new Error('Invalid map index');
      bundledIndex = index;
      return index;
    }).catch(() => null);
  }

  async function getBundledBboxes({ signal } = {}) {
    const index = await getBundledIndex(signal);
    return index?.map(entry => entry?.bbox).filter(isBbox) ?? null;
  }

  async function getBundled(bounds, signal) {
    const index = await getBundledIndex(signal) ?? [];
    for (const entry of index) {
      signal?.throwIfAborted();
      if (typeof entry?.file !== 'string' || !contains(entry.bbox, bounds)) continue;
      const map = samples.get(entry.file) ?? await sharedRequest(`sample:${entry.file}`, signal,
        async requestSignal => {
          const map = await readJson(entry.file, requestSignal);
          requestSignal.throwIfAborted();
          if (!isMap(map)) return null;
          samples.set(entry.file, map);
          return map;
        }).catch(() => null);
      if (map && contains(map.bbox, bounds)) return map;
    }
    return null;
  }

  async function readFrom(url, signal) {
    signal.throwIfAborted();
    const response = await fetchFn(url, { signal });
    if (!response.ok) throw new Error(`Map data request failed (${response.status})`);
    return response.json();
  }

  // ② 앱에 넣은 묶음의 목록(mapdata/tiles/index.json). 없으면 묶음 없이 간다.
  async function getTileIndex(signal) {
    if (tileIndex !== undefined) return tileIndex;
    return sharedRequest('tiles:index', signal, async requestSignal => {
      const index = await readFrom(`${tilesBase}index.json`, requestSignal).catch(() => null);
      requestSignal.throwIfAborted();
      tileIndex = index && typeof index.tiles === 'object' && index.tiles ? index : null;
      return tileIndex;
    }).catch(() => null);
  }

  async function readCell(root, key, signal) {
    const id = `${root}${key}`;
    if (tileFiles.has(id)) return tileFiles.get(id);
    const file = await sharedRequest(`cell:${id}`, signal, async requestSignal => {
      const raw = await readFrom(`${root}13/${key}.json`, requestSignal);
      requestSignal.throwIfAborted();
      const map = unpackTile(raw);
      return isMap(map) ? map : null;
    }).catch(() => null);
    if (file) tileFiles.set(id, file);
    return file;
  }

  // 같은 칸 묶음이면 같은(얼린) 지도 객체를 돌려준다. 인증을 내보내는 동안 지도 판이 바뀌지 않는다.
  async function mergedCells(root, keys, signal, index) {
    const id = `${root}|${keys.join(',')}`;
    if (merged.has(id)) return merged.get(id);
    const files = [];
    for (const key of keys) {
      signal?.throwIfAborted();
      files.push(await readCell(root, key, signal));
    }
    signal?.throwIfAborted();
    const map = mergeTiles(files, { index });
    if (map) merged.set(id, map);
    return map;
  }

  // 받은 권역 묶음을 기기에서 읽어 둔다(없으면 그냥 앱 묶음만)
  async function regionsReady() {
    if (!regions) return null;
    try { await regions.init(); return regions; } catch { return null; }
  }

  // 칸마다: 폰에 받은 권역 묶음이 있으면 그것, 없으면 앱에 넣은 묶음. 둘이 섞인 지도도 한 장으로 합친다.
  async function getTiles(bounds, signal) {
    const index = await getTileIndex(signal);
    const reg = await regionsReady();
    if (!index && !reg?.installedIds().length) return null;
    const has = key => Boolean(reg?.hasCell(key) || index?.tiles?.[key]);
    const available = new Proxy({}, { get: (_, key) => typeof key === 'string' && has(key) });
    const around = cellsAround(bounds);
    const keys = pickCells(bounds, available)
      .filter(key => around.includes(key) || overlaps(cellBounds(...key.split('/').map(Number)), bounds));
    if (!keys.length) return null;
    if (!keys.some(key => reg?.hasCell(key))) return { map: await mergedCells(tilesBase, keys, signal, index), source: 'bundled' };
    const id = `region:${reg.generation()}|${keys.join(',')}`;
    if (merged.has(id)) return { map: merged.get(id), source: 'cache' };
    const files = [];
    for (const key of keys) {
      signal?.throwIfAborted();
      let file = reg.hasCell(key) ? await reg.readCell(key) : null;
      if (!file && index?.tiles?.[key]) file = await readCell(tilesBase, key, signal);
      files.push(file);
    }
    signal?.throwIfAborted();
    const map = mergeTiles(files, { index });
    if (map) merged.set(id, map);
    return { map, source: 'cache' };
  }

  // 지도가 없을 때: 길이 지나는 권역을 받을 수 있으면 알려 준다(폰 안에서만 계산, 서버에 묻지 않음)
  async function withRegion(result, points) {
    const reg = await regionsReady();
    const region = reg?.regionForRoute(points);
    if (!region || region.bundled || region.installed || !reg.enabled()) return result;
    return { ...result, region };
  }

  /** 그 자리에 지도가 있는가(달리기 전 묻기 카드). { covered, region, canDownload } — 위치는 기기 밖으로 나가지 않는다 */
  async function coverageAt(lat, lon, { signal } = {}) {
    const index = await getTileIndex(signal);
    const reg = await regionsReady();
    if (!reg) {
      const key = cellsCovering([lat, lon, lat, lon])[0];
      return { covered: Boolean(key && index?.tiles?.[key]), region: null, canDownload: false };
    }
    return reg.coverage(lat, lon, key => Boolean(index?.tiles?.[key]));
  }

  // ③ 우리 창고(2월 출시 전에 켬). 주소가 비어 있으면 아무 요청도 하지 않는다. 창고에는 꼭짓점 둘레 2×2 칸만 묻는다.
  async function getWarehouse(bounds, signal) {
    if (!warehouse) return null;
    const map = await mergedCells(warehouse, cellsAround(bounds), signal);
    if (map) {
      writes = writes.then(() => save(`warehouse:${map.cells.join(',')}`, map));
      await writes;
    }
    return map;
  }

  async function persist(operation) {
    try {
      if (backing) await operation(backing);
    } catch {
      backing = null;
    }
  }

  async function trimCache() {
    const sorted = [...cache.values()].sort((a, b) => a.savedAt - b.savedAt);
    for (const { key } of sorted.slice(0, Math.max(0, sorted.length - CACHE_LIMIT))) {
      cache.delete(key);
      await persist(store => store.delete(key));
    }
  }

  async function loadCache() {
    if (backing === undefined) {
      try {
        backing = indexedDbStorage();
      } catch {
        backing = null;
      }
    }
    await persist(async store => {
      for (const entry of await store.list()) {
        if (typeof entry?.key !== 'string' || !isMap(entry.map)) continue;
        const savedAt = Number.isFinite(entry.savedAt) ? entry.savedAt : 0;
        cache.set(entry.key, { ...entry, savedAt });
        lastSavedAt = Math.max(lastSavedAt, savedAt);
      }
    });
    await trimCache();
  }

  async function save(key, map) {
    lastSavedAt = Math.max(Date.now(), lastSavedAt + 1);
    const entry = { key, map, savedAt: lastSavedAt };
    cache.set(key, entry);
    await persist(store => store.put(entry));
    await trimCache();
  }

  async function getNetwork(bounds, bbox, signal) {
    signal?.throwIfAborted();
    const cached = cachedMap(bounds);
    if (cached) return { map: cached, source: 'cache', message: '' };
    // The rectangle comes from requestArea(): the whole route snapped to a ~1km grid. The network request receives only the rectangle, never the route points.
    const key = bbox.join(',');
    const map = await sharedRequest(`osm:${key}`, signal, async requestSignal => {
      requestSignal.throwIfAborted();
      const response = await osm.fetchOsm(bbox, { fetchFn, signal: requestSignal });
      requestSignal.throwIfAborted();
      if (!response?.ok) return null;
      const map = osm.toCompact(response.data, { bbox });
      if (!isMap(map) || !contains(map.bbox, bbox)) return null;
      writes = writes.then(() => save(key, map));
      await writes;
      return map;
    });
    return map && { map, source: 'network', message: '' };
  }

  function cachedMap(bounds) {
    for (const { map } of cache.values()) {
      if (contains(map.bbox, bounds)) return map;
    }
    return null;
  }

  // 무엇을 서버에 보낼지 정한다(2026-11-29 2차). 서버로 가는 것은 사각 범위뿐이고 길의 점은 가지 않는다.
  // 요청 범위는 늘 길 전체(coarsePoints, 없으면 visiblePoints)를 약 1km 격자로 뭉갠 사각형(coarseBboxForRoute)이다.
  // 받아 둔 지도를 찾을 때는 화면에 그릴 길(visiblePoints, 없으면 coarsePoints)의 범위가 지도 안에 드는지 본다.
  // 시험에서 osm을 바꿔 끼우면 실제 요청 범위만 그 함수로 만든다(받을 수 있는지 판단은 늘 실제 규칙).
  function requestArea(visiblePoints, coarsePoints) {
    const visible = visiblePoints ?? [];
    const whole = coarsePoints?.length ? coarsePoints : visible;
    if (!whole.length) return { reason: 'no-route' };
    const bbox = coarseBboxForRoute(whole);
    const bounds = routeBounds(visible.length ? visible : whole);
    if (!bbox || !bounds) return { reason: 'too-wide' };
    return { bbox, bounds, request: () => (osm.coarseBboxForRoute ?? coarseBboxForRoute)(whole) };
  }

  // 돌려주는 값: { map, source: 'bundled'|'cache'|'network'|'none', message, reason?, region? }
  //   source 'cache'는 폰에 받은 권역 묶음이 섞인 지도도 뜻한다. region(지도가 없을 때만): 받을 수 있는 권역 { id, name, bytes }
  // reason(지도가 없을 때만): 'needs-consent'(받아 둔 지도가 없고 받기를 아직 안 함) · 'failed'(요청했는데 못 받음)
  //   · 'no-route'(요청할 위치가 없음) · 'too-wide'(범위가 너무 넓어 요청하지 않음) · 'aborted'
  // 바깥으로 받을 곳이 하나라도 켜져 있는가. 없으면 '받기 동의'를 묻지 않고 '앱에 없는 지역'으로 알린다.
  const canDownload = () => Boolean(warehouse) || overpass === true;

  async function getMapFor(visiblePoints, { allowNetwork = false, signal, coarsePoints } = {}) {
    if (signal?.aborted) return none('aborted');
    const area = requestArea(visiblePoints, coarsePoints);
    if (!area.bbox || !area.bounds) return none(area.reason ?? 'no-route');
    const { bounds } = area;
    const whole = routeBounds(coarsePoints?.length ? coarsePoints : visiblePoints) ?? bounds;
    const missing = () => (canDownload() ? 'needs-consent' : 'no-coverage');
    try {
      cacheReady ??= loadCache();
      await cacheReady;
      signal?.throwIfAborted();
      const cached = cachedMap(bounds);
      if (cached) return { map: cached, source: 'cache', message: '' };
      const tiles = await getTiles(whole, signal);
      signal?.throwIfAborted();
      if (tiles?.map) return { map: tiles.map, source: tiles.source, message: '' };
      const bundled = await getBundled(bounds, signal);
      signal?.throwIfAborted();
      if (bundled) return { map: bundled, source: 'bundled', message: '' };
      if (!canDownload()) return withRegion(none('no-coverage'), coarsePoints?.length ? coarsePoints : visiblePoints);
      if (allowNetwork !== true) return none('needs-consent');
      if (warehouse) {
        const stored = await getWarehouse(whole, signal);
        signal?.throwIfAborted();
        if (stored) return { map: stored, source: 'network', message: '' };
      }
      if (overpass === true) {
        const bbox = area.request();
        if (!contains(bbox, bounds)) return none('too-wide');
        const result = await getNetwork(bounds, bbox, signal);
        signal?.throwIfAborted();
        if (result) return result;
      }
    } catch {
      // An unavailable provider or a failed conversion leaves the grid and route usable.
      if (signal?.aborted) return none('aborted');
    }
    return none(allowNetwork === true && canDownload() ? 'failed' : missing());
  }

  // 견본 길을 놓을 수 있는 범위: 예전 견본 지도 + 앱에 넣은 묶음의 지역들
  async function getAllBboxes({ signal } = {}) {
    const old = await getBundledBboxes({ signal });
    const index = await getTileIndex(signal);
    const areas = (index?.areas ?? []).map(a => a?.bbox).filter(isBbox);
    return old || areas.length ? [...(old ?? []), ...areas] : null;
  }

  // 이미 화면에서 불러온 지도는 달리는 중 다시 읽을 필요가 없다.
  function peekLocalMap(point) {
    const bounds = routeBounds([point]);
    if (!bounds) return null;
    return cachedMap(bounds) ??
      [...merged.values(), ...samples.values()].find(map => contains(map.bbox, bounds)) ?? null;
  }

  // 권역을 새로 받거나 지우면 합친 지도를 버린다(다음 그리기에서 새 칸으로)
  regions?.onChange?.(() => { for (const key of [...merged.keys()]) if (key.startsWith('region:')) merged.delete(key); });

  return { getMapFor, getBundledBboxes: getAllBboxes, canDownload, peekLocalMap, coverageAt, regions };
}
