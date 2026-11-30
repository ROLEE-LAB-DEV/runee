import assert from 'node:assert/strict';
import test from 'node:test';
import { createMapStore } from '../lib/mapstore.js';
import { prepareRoute, visibleRoute } from '../lib/geo.js';
import { bboxForRoute, coarseBboxForRoute } from '../lib/osmcompact.js';

const area = [37.51, 126.9, 37.55, 126.96];
const points = [
  { lat: 37.52, lon: 126.92, d: 200 },
  { lat: 37.54, lon: 126.94, d: 1800 },
];
const fallback = { map: null, source: 'none', reason: 'failed', message: '지도 자료를 받지 못해 격자와 길만 보여 드려요. 잠시 뒤 다시 받아 볼 수 있어요.' };
const consent = { map: null, source: 'none', reason: 'needs-consent', needsConsent: true, message: '이 근처 지도 자료가 없어요. 격자와 길로 보여 드려요.' };
const noRoute = { map: null, source: 'none', reason: 'no-route', message: '이 기록에는 위치가 없어 지도 없이 보여 드려요.' };
const aborted = { map: null, source: 'none', reason: 'aborted', message: '' };

function compact(bbox = area, name = '견본') {
  return { v: 1, bbox, name, source: 'osm', fetchedAt: '2026-11-18T00:00:00Z',
    attribution: '© OpenStreetMap contributors', layers: {}, names: { roads: [], places: [] } };
}

function fakeFetch(files) {
  const calls = [];
  const fetchFn = async url => {
    calls.push(url);
    return { ok: Object.hasOwn(files, url), status: 404, json: async () => files[url] };
  };
  return { fetchFn, calls };
}

function fakeStorage(entries = []) {
  const saved = new Map(entries.map(entry => [entry.key, entry]));
  const removed = [];
  const storage = {
    list: async () => [...saved.values()],
    put: async entry => saved.set(entry.key, entry),
    delete: async key => { removed.push(key); saved.delete(key); },
  };
  return { storage, saved, removed };
}

function fakeOsm(bboxForRoute = () => area, read = async () => ({ ok: true, data: { elements: [] } })) {
  return { coarseBboxForRoute: bboxForRoute, fetchOsm: read, toCompact: (_, { bbox }) => compact(bbox, '새 지도') };
}

// 받는 순서(2026-11-29): 폰에 저장해 둔 지도가 먼저, 없으면 앱에 넣은 지도(묶음 → 예전 견본).
test('a phone-saved map comes first; without one the bundled map must contain every visible point', async () => {
  const sample = compact();
  const older = compact(area, '이전 지도');
  const { storage } = fakeStorage([{ key: 'older', savedAt: 1, map: older }]);
  const { fetchFn, calls } = fakeFetch({
    '/local/index.json': [
      { file: 'partial.json', bbox: [37.51, 126.91, 37.53, 126.95] },
      { file: 'sample.json', bbox: area },
    ],
    '/local/sample.json': sample,
  });
  const saved = createMapStore({ baseUrl: '/local', fetchFn, storage });
  assert.deepEqual(await saved.getMapFor(points), { map: older, source: 'cache', message: '' });
  assert.deepEqual(calls, []);
  const store = createMapStore({ baseUrl: '/local', fetchFn, storage: null });
  assert.deepEqual(await store.getMapFor(points), { map: sample, source: 'bundled', message: '' });
  assert.equal((await store.getMapFor(points)).source, 'bundled');
  assert.deepEqual(calls, ['/local/tiles/index.json', '/local/index.json', '/local/sample.json']);
});

test('stored map is found by coverage without an OSM request', async () => {
  const map = compact();
  const { storage } = fakeStorage([{ key: 'cached', savedAt: 1, map }]);
  const { fetchFn } = fakeFetch({ './mapdata/index.json': [] });
  const osm = fakeOsm(() => assert.fail('OSM should be skipped'));
  const store = createMapStore({ overpass: true, fetchFn, storage, osm });
  assert.deepEqual(await store.getMapFor(points), { map, source: 'cache', message: '' });
});

test('a miss without consent never fetches from Overpass; consent sends only the coarse 1km bbox', async () => {
  const prepared = prepareRoute([{ lat: 37.51, lon: 126.92 }, { lat: 37.53, lon: 126.92 }]);
  const visible = visibleRoute(prepared).pts;
  const bounds = coarseBboxForRoute(prepared.pts);
  assert.notDeepEqual(bounds, bboxForRoute(prepared.pts));

  const external = [];
  const local = [];
  const store = createMapStore({ overpass: true, storage: null, async fetchFn(url, options) {
    if (url.startsWith('./mapdata/')) {
      local.push(url);
      return { ok: true, json: async () => [] };
    }
    external.push({ url, options });
    return { ok: true, json: async () => ({ elements: [] }) };
  } });
  assert.deepEqual(await store.getMapFor(visible, { coarsePoints: prepared.pts }), consent);
  assert.deepEqual(local, ['./mapdata/tiles/index.json', './mapdata/index.json']);
  assert.deepEqual(external, []);

  assert.equal((await store.getMapFor(visible, { allowNetwork: true, coarsePoints: prepared.pts })).source, 'network');
  assert.equal(external.length, 1);
  const { url, options } = external[0];
  assert.match(url, /\/api\/interpreter$/);
  assert.equal(options.method, 'POST');
  assert.deepEqual([...options.body.keys()], ['data']);
  const query = options.body.get('data');
  const rectangles = [...query.matchAll(/\((-?\d+(?:\.\d+)?(?:,-?\d+(?:\.\d+)?){3})\)/g)];
  assert.ok(rectangles.length > 0);
  assert.deepEqual([...new Set(rectangles.map(match => match[1]))], [bounds.join(',')]);
  const coordinates = rectangles[0][1].split(',').map(Number);
  assert.ok(!coordinates.includes(prepared.pts[0].lat) && !coordinates.includes(prepared.pts.at(-1).lat));
  assert.equal((await store.getMapFor(visible)).source, 'cache');
  assert.equal(external.length, 1);
});

test('network receives only the chosen bbox and saves the compact result', async () => {
  const { fetchFn } = fakeFetch({});
  const { storage, saved } = fakeStorage();
  const raw = { elements: [] };
  let requests = 0;
  const osm = {
    coarseBboxForRoute(visiblePoints) {
      assert.deepEqual(visiblePoints, points);
      return area;
    },
    async fetchOsm(bbox, options) {
      requests += 1;
      assert.deepEqual(bbox, area);
      assert.equal(options.fetchFn, fetchFn);
      assert.equal(options.signal.aborted, false);
      return { ok: true, data: raw };
    },
    toCompact(response, options) {
      assert.equal(response, raw);
      assert.deepEqual(options.bbox, area);
      return compact(area, '새 지도');
    },
  };
  const store = createMapStore({ overpass: true, fetchFn, storage, osm });
  assert.deepEqual(await store.getMapFor(points, { allowNetwork: true }),
    { map: compact(area, '새 지도'), source: 'network', message: '' });
  assert.equal(saved.size, 1);
  assert.equal((await store.getMapFor(points.slice(1))).source, 'cache');
  assert.equal((await createMapStore({ overpass: true, fetchFn, storage, osm }).getMapFor(points)).source, 'cache');
  assert.equal(requests, 1);
});

test('unavailable maps fall back to the grid and an empty route makes no request', async () => {
  const { fetchFn, calls } = fakeFetch({});
  const osm = fakeOsm(undefined, async () => ({ ok: false, message: 'offline' }));
  const store = createMapStore({ overpass: true, fetchFn, osm, storage: null });
  assert.deepEqual(await store.getMapFor([]), noRoute);
  assert.deepEqual(calls, []);
  assert.deepEqual(await store.getMapFor(points), consent);
  assert.deepEqual(await store.getMapFor(points, { allowNetwork: true }), fallback);
});

test('concurrent routes in the same request bbox share the in-flight fetch', async () => {
  const { fetchFn } = fakeFetch({ './mapdata/index.json': [] });
  const { resolve: finish, promise: waiting } = Promise.withResolvers();
  let requests = 0;
  const osm = fakeOsm(undefined, async () => {
    requests += 1;
    return waiting;
  });
  const store = createMapStore({ overpass: true, fetchFn, osm, storage: null });
  const one = store.getMapFor(points, { allowNetwork: true });
  const two = store.getMapFor([{ lat: 37.53, lon: 126.93 }], { allowNetwork: true });
  await new Promise(resolve => setImmediate(resolve));
  const inFlight = requests;
  assert.deepEqual(await store.getMapFor(points), consent);
  finish({ ok: true, data: { elements: [] } });
  const results = await Promise.all([one, two]);
  assert.equal(inFlight, 1);
  assert.deepEqual(results.map(result => result.source), ['network', 'network']);
  assert.equal(results[0].map, results[1].map);
  assert.equal((await store.getMapFor(points)).source, 'cache');
  assert.equal(requests, 1);
});

test('cancellation during cache or bundled lookup blocks new requests, and the last caller stops retries', { timeout: 2000 }, async () => {
  const duringCache = new AbortController();
  const delayed = Promise.withResolvers();
  let cacheFetches = 0;
  const cacheStore = createMapStore({ overpass: true, storage: { list: () => delayed.promise },
    fetchFn() { cacheFetches++; } });
  const cached = cacheStore.getMapFor(points, { signal: duringCache.signal });
  duringCache.abort();
  delayed.resolve([]);
  assert.deepEqual(await cached, aborted);
  assert.equal(cacheFetches, 0);

  const duringIndex = new AbortController();
  const calls = [];
  const bundledStore = createMapStore({ overpass: true, storage: null, async fetchFn(url) {
    calls.push(url);
    return { ok: true, async json() {
      duringIndex.abort();
      return [{ file: 'sample.json', bbox: area }];
    } };
  } });
  assert.deepEqual(await bundledStore.getMapFor(points, { signal: duringIndex.signal }), aborted);
  assert.deepEqual(calls, ['./mapdata/tiles/index.json']);   // 앱에 넣은 묶음 목록을 읽는 중에 멈추면 그다음은 읽지 않는다

  const first = new AbortController();
  const second = new AbortController();
  const started = Promise.withResolvers();
  const done = Promise.withResolvers();
  const attempts = [];
  const store = createMapStore({ overpass: true, storage: null, async fetchFn(url, { signal }) {
    if (url === './mapdata/index.json') return { ok: true, json: async () => [] };
    attempts.push(url);
    started.resolve(signal);
    return done.promise;
  } });
  const one = store.getMapFor(points, { allowNetwork: true, signal: first.signal });
  const two = store.getMapFor(points, { allowNetwork: true, signal: second.signal });
  const requestSignal = await started.promise;
  first.abort();
  assert.deepEqual(await one, aborted);
  assert.equal(requestSignal.aborted, false);
  second.abort();
  assert.deepEqual(await two, aborted);
  assert.equal(requestSignal.aborted, true);
  done.resolve({ ok: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts.length, 1);
});

test('a failed persistent read or write still allows subsequent memory hits', async () => {
  for (const method of ['list', 'put']) {
    const { storage } = fakeStorage();
    storage[method] = async () => { throw new Error('Storage unavailable'); };
    const { fetchFn } = fakeFetch({ './mapdata/index.json': [] });
    const store = createMapStore({ overpass: true, fetchFn, storage, osm: fakeOsm() });
    assert.equal((await store.getMapFor(points, { allowNetwork: true })).source, 'network');
    assert.equal((await store.getMapFor(points)).source, 'cache');
  }
});

test('the oldest saved area is evicted when the cache exceeds eight entries', async () => {
  const { storage, saved, removed } = fakeStorage();
  const { fetchFn } = fakeFetch({ './mapdata/index.json': [] });
  const bounds = ([{ lat, lon }]) => [lat - 0.01, lon - 0.01, lat + 0.01, lon + 0.01];
  const store = createMapStore({ overpass: true, fetchFn, storage, osm: fakeOsm(bounds) });
  const routes = Array.from({ length: 9 }, (_, i) => [{ lat: 37, lon: 126 + i / 10 }]);
  for (const route of routes) assert.equal((await store.getMapFor(route, { allowNetwork: true })).source, 'network');
  assert.equal(saved.size, 8);
  assert.deepEqual(removed, [bounds(routes[0]).join(',')]);
  assert.equal((await store.getMapFor(routes[1])).source, 'cache');
});
