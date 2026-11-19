import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bboxForRoute, fetchOsm, overpassQuery, toCompact } from '../lib/osmcompact.js';
import { parseRouteFile } from '../lib/gpx.js';

const bbox = [37.5, 126.9, 37.55, 127];
const xy = (lat, lon) => ({ lat, lon });
const a = xy(37.51, 126.91);
const b = xy(37.52, 126.91);
const c = xy(37.52, 126.92);
const d = xy(37.51, 126.92);
const way = (tags, geometry) => ({ type: 'way', tags, geometry });
const square = (lat, size) => [
  xy(lat, 126.92), xy(lat + size, 126.92), xy(lat + size, 126.92 + size), xy(lat, 126.92 + size), xy(lat, 126.92),
];

test('선 단순화, 겹친 점, 건물 면적·한도, 관계 고리, 길·장소 이름', () => {
  const raw = {
    elements: [
      way({ highway: 'primary', name: '큰길' }, [a, a, xy(37.5150123, 126.9100012), b]),
      way({ highway: 'footway', name: '짧은 길' }, [a, xy(37.5101, 126.91)]),
      way({ highway: 'service', service: 'driveway' }, [a, b]),
      way({ building: 'yes' }, square(37.53, 0.00002)),
      way({ building: 'yes' }, square(37.53, 0.00009)),
      way({ building: 'yes' }, square(37.54, 0.0002)),
      { type: 'relation', tags: { natural: 'water' }, members: [
        { role: 'outer', geometry: [a, b, c] }, { role: 'outer', geometry: [a, d, c] },
      ] },
      { type: 'node', tags: { place: 'suburb', name: '동네' }, ...a },
    ],
  };
  const compact = toCompact(raw, { bbox, name: '견본' });
  assert.equal(compact.v, 1);
  assert.deepEqual(compact.layers.road_major, [[a.lat, a.lon, b.lat, b.lon]]);
  assert.equal(compact.layers.road_minor.length, 0);
  assert.equal(compact.layers.path.length, 1);
  assert.equal(compact.layers.water.length, 1);
  assert.deepEqual(compact.layers.water[0].slice(0, 2), compact.layers.water[0].slice(-2));
  assert.equal(compact.layers.building.length, 2);
  assert.deepEqual(compact.names.roads.map(r => r.name), ['큰길']);
  assert.deepEqual(compact.names.places, [{ name: '동네', ...a, kind: 'suburb' }]);

  const smaller = JSON.stringify(compact.layers.building[1]).length + 1;
  const maxBytes = Buffer.byteLength(JSON.stringify(compact)) - smaller;
  const limited = toCompact(raw, { bbox, name: '견본', maxBytes });
  assert.ok(Buffer.byteLength(JSON.stringify(limited)) <= maxBytes);
  assert.deepEqual(limited.layers.building, [compact.layers.building[0]]);
});

test('도심 원본을 1.5MB 이하로 줄이고 실제 생성본과 견본 연결을 확인한다', async () => {
  const cache = new URL('../../../tools/minimap/cache/osm-37.564_126.950_37.580_127.058.json', import.meta.url);
  const mapsDir = new URL('../mapdata/', import.meta.url);
  const samplesDir = new URL('../samples/', import.meta.url);
  const [raw, mapIndex, sampleIndex] = await Promise.all([
    readFile(cache, 'utf8'),
    readFile(new URL('index.json', mapsDir), 'utf8').then(JSON.parse),
    readFile(new URL('index.json', samplesDir), 'utf8').then(JSON.parse),
  ]);
  const downtown = mapIndex.find(map => map.id === 'downtown-jongno');
  const produced = toCompact(JSON.parse(raw), { ...downtown, maxBytes: 1_499_999 });
  assert.ok(Buffer.byteLength(raw) > 17_000_000);
  assert.ok(Buffer.byteLength(JSON.stringify(produced)) <= 1_499_999);
  const saved = await readFile(new URL(downtown.file, mapsDir), 'utf8');
  assert.deepEqual(JSON.parse(saved), produced);
  assert.ok(produced.layers.building.length > 0);
  assert.ok(produced.names.roads.length > 0);
  assert.equal(sampleIndex.length, 4);
  for (const { file, mapId } of sampleIndex) {
    const map = mapIndex.find(item => item.id === mapId);
    assert.ok(map.samples.includes(file));
    const { points } = parseRouteFile(file, await readFile(new URL(file, samplesDir), 'utf8'));
    const [s, w, n, e] = map.bbox;
    assert.ok(points.every(({ lat, lon }) => lat >= s && lat <= n && lon >= w && lon <= e));
  }
});

test('보이는 길의 영역과 Overpass 질의, 순서대로 재시도', async () => {
  assert.deepEqual(bboxForRoute([xy(37.523, 126.921)]), [37.518, 126.916, 37.528, 126.926]);
  assert.equal(bboxForRoute([]), null);
  const query = overpassQuery(bbox);
  assert.match(query, /\[timeout:25\]/);
  assert.match(query, /node\["place"\]/);
  assert.match(query, /parking_aisle\|driveway/);
  assert.match(query, /out geom;/);
  const endpoints = ['first', 'second', 'third'];
  const called = [];
  const result = await fetchOsm(bbox, {
    endpoints, timeoutMs: 10,
    async fetchFn(endpoint, { body, signal }) {
      called.push(endpoint);
      assert.equal(body.get('data'), query);
      if (endpoint === 'first') return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      if (endpoint === 'second') return { ok: false };
      return { ok: true, json: async () => ({ elements: [] }) };
    },
  });
  assert.deepEqual(called, endpoints);
  assert.equal(result.ok, true);
  assert.deepEqual(result.data ?? result.json, { elements: [] });
  const failed = await fetchOsm(bbox, { endpoints, fetchFn: async () => { throw new Error('offline'); } });
  assert.equal(failed.ok, false);
  assert.match(failed.message, /지도 자료를 (?:받지|가져오지) 못했어요/);
});

