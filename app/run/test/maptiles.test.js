// 지도 공급 1단계(2026-11-29): 앱에 넣은 지도 묶음, 구멍 고리, 군사 구역 빼기, 출처, 바깥 요청 0건
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { cellBounds, cellsAround, pickCells, tileXY, unpackTile } from '../lib/maptiles.js';
import { createMapStore } from '../lib/mapstore.js';
import { creditOf, drawScene, fitView, onTileEdge, unproject } from '../lib/mapdraw.js';
import { css, themes } from '../lib/theme.js';
import { release as COPY } from '../../copy/release.js';
import { convertTile, assembleCell, packCell, tileBounds, insideZones } from '../../../tools/maptiles/convert.js';

const mapdataUrl = new URL('../mapdata/', import.meta.url);

// ── 작은 벡터 타일 만들기(시험용) ──
function varint(n) {
  const out = [];
  while (n >= 0x80) { out.push((n % 128) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
}
const zz = n => (n < 0 ? -2 * n - 1 : 2 * n);
const field = (num, bytes) => [...varint(num * 8 + 2), ...varint(bytes.length), ...bytes];
const fieldVarint = (num, v) => [...varint(num * 8), ...varint(v)];
const str = s => [...Buffer.from(s, 'utf8')];

function geometry(type, parts) {
  const out = [];
  let x = 0;
  let y = 0;
  const move = ([px, py]) => { out.push(zz(px - x), zz(py - y)); x = px; y = py; };
  if (type === 1) {
    out.push(1 | (parts.length << 3));
    for (const p of parts) move(p);
    return out;
  }
  for (const part of parts) {
    const pts = type === 3 ? part.slice(0, -1) : part;
    out.push(1 | (1 << 3)); move(pts[0]);
    out.push(2 | ((pts.length - 1) << 3)); for (const p of pts.slice(1)) move(p);
    if (type === 3) out.push(7 | (1 << 3));
  }
  return out;
}

function layer(name, features) {
  const keys = [];
  const values = [];
  const index = (list, v) => { let i = list.indexOf(v); if (i < 0) { i = list.length; list.push(v); } return i; };
  const feats = features.map(({ type, props, parts }) => {
    const tags = Object.entries(props).flatMap(([k, v]) => [index(keys, k), index(values, v)]);
    const g = geometry(type, parts);
    return field(2, [...field(2, tags.flatMap(varint)), ...fieldVarint(3, type), ...field(4, g.flatMap(varint))]);
  });
  return field(3, [...fieldVarint(15, 2), ...field(1, str(name)), ...feats.flat(),
    ...keys.flatMap(k => field(3, str(k))), ...values.flatMap(v => field(4, field(1, str(String(v))))), ...fieldVarint(5, 4096)]);
}
const tileOf = layers => Buffer.from(layers.flat());
const square = (x0, y0, x1, y1, clockwise = true) => clockwise
  ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
  : [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]];

const T = { z: 14, x: 13970, y: 6344 };
const synthetic = tileOf([
  layer('water', [
    { type: 3, props: { class: 'river' }, parts: [square(100, 100, 3000, 3000), square(1000, 1000, 2000, 2000, false)] },
    { type: 3, props: { class: 'lake' }, parts: [square(-200, 3300, 600, 3900)] },   // 칸 밖으로 넘친 면
    { type: 3, props: { class: 'swimming_pool' }, parts: [square(2500, 3500, 2600, 3600)] },
  ]),
  layer('landuse', [{ type: 3, props: { class: 'military' }, parts: [square(3200, 200, 4000, 1000)] }]),
  layer('building', [
    { type: 3, props: {}, parts: [square(3500, 500, 3540, 540)] },   // 군사 구역 안
    { type: 3, props: {}, parts: [square(500, 3500, 540, 3540)] },
    { type: 3, props: {}, parts: [square(-60, 3500, -20, 3540)] },   // 가운데가 칸 밖(이웃 칸 몫)
  ]),
  layer('transportation', [
    { type: 2, props: { class: 'primary' }, parts: [[[3000, 600], [3300, 600], [3600, 600], [3900, 600], [4090, 600]]] },
    { type: 2, props: { class: 'minor', brunnel: 'tunnel' }, parts: [[[100, 3200], [900, 3200]]] },
    { type: 2, props: { class: 'rail' }, parts: [[[100, 3300], [900, 3300]]] },
  ]),
  layer('place', [
    { type: 1, props: { class: 'quarter', name: '비밀기지' }, parts: [[3600, 700]] },
    { type: 1, props: { class: 'quarter', name: 'Jongno', 'name:ko': '종로' }, parts: [[1500, 3200]] },
    { type: 1, props: { class: 'quarter', name: '여백동네' }, parts: [[-10, 500]] },
  ]),
  layer('poi', [{ type: 1, props: { class: 'cafe', name: '안 쓰는 층' }, parts: [[10, 10]] }]),
]);

test('제작 도구: 구멍 고리를 지키고, 칸 밖으로 넘친 면은 칸 테두리에 맞게 자른다', () => {
  const part = convertTile(synthetic, T);
  assert.equal(part.layers.water.length, 2, '강과 호수(수영장은 뺌)');
  assert.equal(part.holes.water.length, 1, '강 안의 섬');
  const [s, w, n, e] = tileBounds(14, T.x, T.y);
  const lake = part.layers.water[1];
  for (let i = 0; i < lake.length; i += 2) {
    assert.ok(lake[i] >= s - 1e-5 && lake[i] <= n + 1e-5 && lake[i + 1] >= w - 1e-5 && lake[i + 1] <= e + 1e-5);
  }
  let edges = 0;
  for (let i = 2; i < lake.length; i += 2) if (onTileEdge(lake[i - 2], lake[i - 1], lake[i], lake[i + 1])) edges++;
  assert.equal(edges, 1, '잘린 변 하나가 칸 테두리 위에 놓인다');
  const river = part.layers.water[0];
  for (let i = 2; i < river.length; i += 2) assert.ok(!onTileEdge(river[i - 2], river[i - 1], river[i], river[i + 1]));
  assert.equal(part.layers.road_minor.length, 0, '땅속 길은 그리지 않는다');
  assert.equal(part.names.places.some(p => p.name === '여백동네'), false, '여백의 곳 이름은 이웃 칸 몫');
  assert.ok(part.names.places.some(p => p.name === '종로'), '한국어 이름을 먼저 쓴다');
});

test('제작 도구: 군사 구역 안의 건물·길·이름을 빼고 뺀 수를 남긴다', () => {
  const part = convertTile(synthetic, T);
  assert.equal(part.security.zones, 1);
  assert.equal(part.security.removed.building, 1);
  assert.equal(part.security.removed.place, 1);
  assert.ok(part.security.removed.road >= 2);
  assert.equal(part.layers.building.length, 1, '군사 구역 밖 건물 하나만(가운데가 칸 밖인 건물은 이웃 칸 몫)');
  assert.ok(!part.names.places.some(p => p.name === '비밀기지'));
  const [s, w, n, e] = tileBounds(14, T.x, T.y);
  const lat = py => s + (n - s) * (1 - py / 4096);   // 시험 범위에서는 거의 곧은 비례
  const lon = px => w + (e - w) * px / 4096;
  const zone = { outer: square(3200, 200, 4000, 1000).map(([x, y]) => ({ lat: lat(y), lon: lon(x) })), holes: [], box: [lat(1000), lon(3200), lat(200), lon(4000)] };
  for (const p of part.layers.road_major) {
    for (let i = 0; i < p.length; i += 2) assert.ok(!insideZones([zone], p[i], p[i + 1]), '남은 길의 점은 군사 구역 밖');
  }
  const cell = assembleCell(T.x >> 1, T.y >> 1, [part], { data: '2026-11-16', build: 'test' });
  assert.equal(cell.security.removed.building, 1);
  assert.match(cell.security.rule, /military/);
  assert.equal(cell.attribution, '© OpenMapTiles © OpenStreetMap contributors');
  assert.equal(cell.partial, true);
  assert.deepEqual(unpackTile(packCell(cell)).layers.water[0], cell.layers.water[0], '묶음 꼴로 줄였다 되돌려도 같다');
});

test('묶음 고르기: 같은 꼭짓점 둘레(z13 한 칸 넓이) 안 어디서 뛰어도 같은 2×2 파일 목록', () => {
  const vertex = tileXY(37.57, 126.98);
  const X = Math.round(vertex.x);
  const Y = Math.round(vertex.y);
  const expected = [`${X - 1}/${Y - 1}`, `${X}/${Y - 1}`, `${X - 1}/${Y}`, `${X}/${Y}`];
  const [south, west, north, east] = [cellBounds(X, Y)[2], cellBounds(X, Y)[1], cellBounds(X, Y)[2], cellBounds(X, Y)[1]];
  // 꼭짓점 둘레 ±0.49칸 안의 여러 점(작은 길)
  const n = 2 ** 13;
  const at = (fx, fy) => {
    const lon = (X + fx) / n * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (Y + fy) / n))) * 180 / Math.PI;
    return [lat - 0.0005, lon - 0.0005, lat + 0.0005, lon + 0.0005];
  };
  for (const [fx, fy] of [[0, 0], [-0.45, -0.45], [0.45, 0.45], [-0.45, 0.4], [0.3, -0.48], [0.01, 0.2]]) {
    assert.deepEqual(cellsAround(at(fx, fy)), expected);
  }
  assert.notDeepEqual(cellsAround(at(0.55, 0)), expected, '꼭짓점 둘레를 벗어나면 다른 목록');
  assert.ok(south === north && west === east);
  const available = Object.fromEntries(expected.map(k => [k, {}]));
  assert.deepEqual(pickCells(at(0.2, 0.2), available), expected);
  assert.deepEqual(pickCells(at(0.2, 0.2), {}), []);
});

// 실제 앱에 넣은 묶음으로 확인한다. 모든 요청을 기록해서 바깥으로 나가는 것이 없는지 본다.
function localStore(extra = {}) {
  const urls = [];
  const fetchFn = async (url, options) => {
    urls.push(String(url));
    if (!String(url).startsWith('file:')) throw new Error('바깥 요청: ' + url);
    try { return new Response(await readFile(new URL(url))); } catch { return new Response(null, { status: 404 }); }
  };
  return { store: createMapStore({ baseUrl: mapdataUrl.href, fetchFn, storage: null, ...extra }), urls };
}
const route = (s, w, n, e) => [{ lat: s, lon: w, d: 0 }, { lat: n, lon: e, d: 1000 }];
const yeouido = route(37.521, 126.918, 37.531, 126.94);
const kl = route(3.145, 101.69, 3.16, 101.71);
const busan = route(35.15, 129.05, 35.16, 129.06);

function windingAt(map, kind, lat, lon) {
  const inside = p => {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if ((p[i] > lat) !== (p[j] > lat) && lon < (p[j + 1] - p[i + 1]) * (lat - p[i]) / (p[j] - p[i]) + p[i + 1]) c = !c;
    }
    return c;
  };
  return map.layers[kind].filter(inside).length - (map.holes?.[kind] ?? []).filter(inside).length;
}

test('시험 지역 안에서는 통신 없이 앱에 넣은 지도가 나오고, 여의도는 물이 아닌 섬으로 남는다', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => assert.fail('전역 fetch를 부르면 안 된다');
  try {
    const { store, urls } = localStore();
    for (const points of [yeouido, kl]) {
      const result = await store.getMapFor(points, { allowNetwork: true });
      assert.equal(result.source, 'bundled');
      assert.equal(result.map.attribution, '© OpenMapTiles © OpenStreetMap contributors');
      assert.equal(result.map.detail, 'detail');
      assert.ok(result.map.data && result.map.cells.length >= 4);
    }
    const map = (await store.getMapFor(yeouido)).map;
    assert.ok(map.holes.water.length > 0);
    assert.ok(windingAt(map, 'water', 37.5257, 126.9246) <= 0, '여의도 가운데는 물이 아니다');
    assert.ok(windingAt(map, 'water', 37.535, 126.93) > 0, '한강은 물이다');
    assert.ok(urls.every(url => url.startsWith(mapdataUrl.href)), '앱 안 파일만 읽었다');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('범위 밖에서는 바깥 요청 0건으로 지도 없는 인증(길·캐릭터만)이 되고, 받기 동의를 묻지 않는다', async () => {
  const { store, urls } = localStore();
  for (const allowNetwork of [false, true]) {
    const result = await store.getMapFor(busan, { allowNetwork });
    assert.deepEqual(result, { map: null, source: 'none', reason: 'no-coverage', message: COPY.mapNoCoverage });
  }
  assert.equal(store.canDownload(), false);
  assert.ok(urls.every(url => url.startsWith(mapdataUrl.href)));
  assert.ok(!urls.some(url => /overpass|openfreemap|https?:/.test(url)));
});

test('같은 길이면 같은 얼린 지도: 인증을 내보내는 동안 지도 판이 바뀌지 않는다', async () => {
  const { store } = localStore();
  const a = (await store.getMapFor(yeouido)).map;
  const b = (await store.getMapFor(yeouido)).map;
  assert.equal(a, b);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.layers) && Object.isFrozen(a.layers.water[0]));
  assert.throws(() => { 'use strict'; a.layers.water.push([]); });
});

test('창고(자리만): 주소가 비면 요청 0건, 켜면 받기를 고른 때만 꼭짓점 둘레 2×2 칸만 묻는다', async () => {
  const urls = [];
  const fetchFn = async url => {
    urls.push(String(url));
    return new Response(null, { status: 404 });
  };
  const store = createMapStore({ baseUrl: '/none/', fetchFn, storage: null, warehouseUrl: 'https://maps.example.test/v1/' });
  assert.equal((await store.getMapFor(busan)).reason, 'needs-consent');
  assert.ok(!urls.some(url => url.startsWith('https:')), '동의 전에는 창고에 묻지 않는다');
  const result = await store.getMapFor(busan, { allowNetwork: true });
  assert.equal(result.reason, 'failed');
  const remote = urls.filter(url => url.startsWith('https:'));
  const [s, w, n, e] = [35.15, 129.05, 35.16, 129.06];
  assert.deepEqual(remote, cellsAround([s, w, n, e]).map(key => `https://maps.example.test/v1/13/${key}.json`));
});

test('출처는 지도별: 지도 그림·오늘의 훈련·인증 카드가 지도에 적힌 출처를 쓴다', async () => {
  assert.equal(creditOf({ attribution: '© OpenMapTiles © OpenStreetMap contributors' }), '© OpenMapTiles © OpenStreetMap contributors');
  assert.equal(creditOf({}), '© OpenStreetMap contributors');
  const texts = [];
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), measureText: v => ({ width: v.length * 7 }),
    fillText: v => texts.push(v) }, { get: (t, k) => t[k] ?? (() => {}) });
  const pts = yeouido;
  const view = fitView(pts, 390, 420, 30);
  const map = { v: 1, bbox: [37.5, 126.9, 37.55, 126.96], attribution: '© 시험 지도', layers: {}, names: { roads: [], places: [] } };
  drawScene(ctx, { w: 390, h: 420, view, map, route: { pts, totalM: 1000 }, options: { credit: true, km: false, frame: false } });
  assert.ok(texts.includes('© 시험 지도'));
  const index = await readFile(new URL('../index.js', import.meta.url), 'utf8');
  assert.ok(index.includes('credit.textContent = creditOf(map)'));
  const card = await readFile(new URL('../lib/card.js', import.meta.url), 'utf8');
  assert.ok(card.includes('const credit = creditOf(spec.map)'));
});

test('구멍 고리는 면과 반대 방향으로 그려 한 번의 채우기에서 뚫리고, 칸 테두리 변에는 물가 선을 긋지 않는다', () => {
  const ops = [];
  const ctx = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }),
    beginPath: () => ops.push(['begin']), moveTo: (x, y) => ops.push(['M', x, y]), lineTo: (x, y) => ops.push(['L', x, y]),
    closePath: () => ops.push(['Z']), fill: () => ops.push(['fill']), stroke: () => ops.push(['stroke']) },
  { get: (t, k) => t[k] ?? (() => {}) });
  const [s, w, n, e] = tileBounds(14, T.x, T.y).map(v => Number(v.toFixed(5)));
  const mid = (a, b) => Number(((a + b) / 2).toFixed(5));
  // 바깥: 칸의 서쪽 반(동쪽 변이 아닌 서쪽 변 w가 칸 테두리). 구멍: 가운데 작은 네모
  const outer = [s, w, s, mid(w, e), n, mid(w, e), n, w, s, w];
  const hole = [mid(s, n) - 0.001, mid(w, e) - 0.004, mid(s, n) + 0.001, mid(w, e) - 0.004, mid(s, n) + 0.001, mid(w, e) - 0.002, mid(s, n) - 0.001, mid(w, e) - 0.002, mid(s, n) - 0.001, mid(w, e) - 0.004];
  const map = { v: 1, clip: 14, bbox: [s, w, n, e], layers: { water: [outer] }, holes: { water: [hole] }, names: { roads: [], places: [] } };
  const pts = [{ lat: s + 0.002, lon: w + 0.002, d: 0 }, { lat: n - 0.002, lon: e - 0.002, d: 2000 }];
  drawScene(ctx, { w: 400, h: 400, view: fitView(pts, 400, 400, 20), map, route: null,
    options: { grid: false, credit: false, compass: false, scaleBar: false, frame: false, names: false } });
  const firstFill = ops.findIndex(op => op[0] === 'fill');
  const fillPath = ops.slice(ops.lastIndexOf(ops.slice(0, firstFill).findLast(op => op[0] === 'begin'), firstFill), firstFill);
  const rings = [];
  for (const op of fillPath) if (op[0] === 'M') rings.push([[op[1], op[2]]]); else if (op[0] === 'L') rings.at(-1).push([op[1], op[2]]);
  const area = r => r.reduce((sum, [x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; return sum + x * y2 - x2 * y; }, 0);
  assert.equal(rings.length, 2);
  assert.ok(Math.sign(area(rings[0])) === -Math.sign(area(rings[1])), '구멍은 반대 방향');
  // 물가 선: 채우기 뒤의 길에서 서쪽 칸 테두리(x가 같은 두 점)를 잇는 L이 없다
  const strokePath = ops.slice(firstFill + 1, ops.findIndex((op, i) => i > firstFill && op[0] === 'stroke'));
  const westX = strokePath.find(op => op[0] === 'M')[1];
  for (let i = 1; i < strokePath.length; i++) {
    const [kind, x] = strokePath[i];
    const prev = strokePath[i - 1];
    if (kind === 'L' && (prev[0] === 'M' || prev[0] === 'L')) assert.ok(!(Math.abs(x - westX) < 1e-6 && Math.abs(prev[1] - westX) < 1e-6), '칸 테두리 변은 긋지 않는다');
  }
  assert.ok(strokePath.filter(op => op[0] === 'L').length >= 2 + 3, '나머지 물가 선은 그대로');
});

test('공원 면을 물 면과 물길 선보다 먼저 그린다', () => {
  const ops = [];
  const ctx = new Proxy({
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop() {} }),
    fill() { ops.push(['fill', this.fillStyle]); },
    stroke() { ops.push(['stroke', this.strokeStyle]); },
  }, { get: (t, k) => t[k] ?? (() => {}) });
  const map = {
    layers: {
      park: [[-0.001, -0.001, -0.001, 0.001, 0.001, 0.001, 0.001, -0.001, -0.001, -0.001]],
      water: [[-0.0005, -0.0005, -0.0005, 0, 0, 0, 0, -0.0005, -0.0005, -0.0005]],
      waterway: [[0, 0, 0.0006, 0.0006]],
    },
  };
  drawScene(ctx, { w: 400, h: 400, view: { lat: 0, lon: 0, mpp: 1 }, map,
    options: { grid: false, credit: false, compass: false, scaleBar: false, frame: false } });
  const { park, park_edge, water, water_edge } = themes.game.osm;
  assert.deepEqual(ops, [
    ['fill', css(park)],
    ['stroke', css(park_edge, 0.8)],
    ['fill', css(water)],
    ['stroke', css(water_edge, 0.8)],
    ['stroke', css(water_edge, 0.7)],
    ['stroke', css(water)],
  ]);
});

test('가장자리 여백에 상자가 걸리는 곳 이름은 빼고 가운데 이름은 그린다', () => {
  for (const { w, h, edgeX } of [{ w: 600, h: 400, edgeX: 42 }, { w: 260, h: 200, edgeX: 35 }]) {
    const labels = [];
    const ctx = new Proxy({
      globalAlpha: 1,
      createLinearGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 40 }),
      fillText: name => labels.push(name),
    }, { get: (t, k) => t[k] ?? (() => {}) });
    const view = { lat: 0, lon: 0, mpp: 1 };
    const map = { layers: {}, names: { places: [
      { name: '가장자리 동네', ...unproject(view, w, h, edgeX, h / 2) },
      { name: '가운데 동네', ...unproject(view, w, h, w / 2, h / 2) },
    ] } };
    drawScene(ctx, { w, h, view, map,
      options: { grid: false, credit: false, compass: false, scaleBar: false, frame: false } });
    assert.deepEqual(labels, ['가운데 동네'], `${w}×${h}`);
  }
});

function contrastRatio(first, second) {
  const luminance = rgb => {
    const [r, g, b] = rgb.map(value => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('모든 지도 테마의 건물 윗면은 땅·길·물·공원과 대비된다', () => {
  for (const [name, { osm }] of Object.entries(themes)) {
    const roofAlpha = 0.7; // drawOsm에서 건물 몸 위에 윗면을 덮는 투명도
    const roof = osm.building.map((channel, i) => channel * (1 - roofAlpha) + osm.building_top[i] * roofAlpha);
    const landContrast = contrastRatio(roof, osm.land);
    assert.ok(landContrast >= 1.35, `${name} land 대비 ${landContrast.toFixed(3)} < 1.35`);
    for (const layer of ['road_minor', 'road_major', 'water', 'park']) {
      const ratio = contrastRatio(roof, osm[layer]);
      assert.ok(ratio >= 1.1, `${name} ${layer} 대비 ${ratio.toFixed(3)} < 1.10`);
    }
  }
});
