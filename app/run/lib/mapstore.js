import { coarseBboxForRoute, fetchOsm, toCompact } from './osmcompact.js';
import { release as COPY } from '../../copy/release.js';

const CACHE_LIMIT = 8;
// 지도가 없는 까닭(reason)마다 문구를 따로 쓴다(2026-11-29). "받지 못했어요"는 실제로 요청했다가 못 받은 때만.
export const MAP_MESSAGES = {
  failed: COPY.mapFailed,
  'needs-consent': COPY.mapNeedsConsent,
  'no-route': COPY.mapNoRoute,
  'too-wide': COPY.mapTooWide,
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
export function createMapStore({ baseUrl = './mapdata/', fetchFn = globalThis.fetch, storage, osm = defaultOsm } = {}) {
  let backing = storage;
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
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

  // 돌려주는 값: { map, source: 'bundled'|'cache'|'network'|'none', message, reason? }
  // reason(지도가 없을 때만): 'needs-consent'(받아 둔 지도가 없고 받기를 아직 안 함) · 'failed'(요청했는데 못 받음)
  //   · 'no-route'(요청할 위치가 없음) · 'too-wide'(범위가 너무 넓어 요청하지 않음) · 'aborted'
  async function getMapFor(visiblePoints, { allowNetwork = false, signal, coarsePoints } = {}) {
    if (signal?.aborted) return none('aborted');
    const area = requestArea(visiblePoints, coarsePoints);
    if (!area.bbox || !area.bounds) return none(area.reason ?? 'no-route');
    const { bounds } = area;
    try {
      cacheReady ??= loadCache();
      await cacheReady;
      signal?.throwIfAborted();
      const bundled = await getBundled(bounds, signal);
      signal?.throwIfAborted();
      if (bundled) return { map: bundled, source: 'bundled', message: '' };
      const cached = cachedMap(bounds);
      if (cached) return { map: cached, source: 'cache', message: '' };
      if (allowNetwork !== true) return none('needs-consent');
      const bbox = area.request();
      if (!contains(bbox, bounds)) return none('too-wide');
      const result = await getNetwork(bounds, bbox, signal);
      signal?.throwIfAborted();
      if (result) return result;
    } catch {
      // An unavailable provider or a failed conversion leaves the grid and route usable.
      if (signal?.aborted) return none('aborted');
    }
    return none(allowNetwork === true ? 'failed' : 'needs-consent');
  }

  return { getMapFor, getBundledBboxes };
}
