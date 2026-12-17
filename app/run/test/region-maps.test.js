// 권역 지도 묶음 받기 시험(2026-12-07). 가짜 저장소·가짜 fetch만 쓴다(바깥 요청 없음).
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { cellKeyAt, createRegionMaps, decodeTable, memoryRegionStorage, routeRegionId } from '../lib/region-maps.js';
import { createMapStore } from '../lib/mapstore.js';
import { cellBounds } from '../lib/maptiles.js';
import TABLE from '../mapdata/regions.js';

const BASE = 'https://maps.example.test/v1';
const BUSAN = { lat: 35.1796, lon: 129.0756 };   // 부산시청
const sha = b => createHash('sha256').update(b).digest('hex');

function cell(key, tag = 'a') {
  const [x, y] = key.split('/').map(Number);
  const bbox = cellBounds(x, y);
  return { v: 1, fmt: 1, tile: { z: 13, x, y }, bbox, name: '부산', tag, attribution: '© OpenMapTiles © OpenStreetMap contributors',
    layers: { water: [], waterway: [], park: [], building: [], road_major: [[bbox[0], bbox[1], bbox[2], bbox[3]]], road_minor: [], path: [] },
    holes: {}, names: { roads: [], places: [] } };
}

function packFile(region, cells) {
  const text = [JSON.stringify({ fmt: 1, region, cells: cells.length }), ...cells.map(c => JSON.stringify(c))].join('\n') + '\n';
  const gz = gzipSync(text);
  return { gz, entry: { b: gz.length, h: sha(gz), r: Buffer.byteLength(text), hr: sha(Buffer.from(text)) } };
}

/** 가짜 저장소: 판 목록 + 권역 조각. 받은 주소를 모두 적는다 */
function fakeServer() {
  const files = new Map();
  const calls = [];
  const manifest = { format: 1, regions: {} };
  const publish = (region, v, cells, { corrupt = false } = {}) => {
    const { gz, entry } = packFile(region, cells);
    const n = `${region}-1.ndjson.gz`;
    files.set(`${BASE}/maps/${region}/${v}/${n}`, corrupt ? Buffer.concat([gz, Buffer.from('x')]) : gz);
    manifest.regions[region] = { v, name: region, bytes: entry.b, cells: cells.length, files: [{ n, ...entry }] };
  };
  const fetchFn = async (url, options = {}) => {
    calls.push(String(url));
    options.signal?.throwIfAborted();
    if (url === `${BASE}/maps.json`) return new Response(JSON.stringify(manifest), { status: 200 });
    if (files.has(url)) return new Response(files.get(url), { status: 200 });
    return new Response('no', { status: 404 });
  };
  return { fetchFn, calls, publish, manifest, files };
}

test('권역 범위표: 시청·도청 자리는 제 권역, 나라 밖·북쪽은 권역 없음', () => {
  const t = decodeTable(TABLE);
  const at = (lat, lon) => { const [x, y] = cellKeyAt(lat, lon).split('/').map(Number); return t.at(x, y)?.id ?? null; };
  assert.equal(at(37.5665, 126.978), 'seoul');
  assert.equal(t.regions.get('seoul').bundled, true);
  assert.equal(at(35.1796, 129.0756), 'busan');
  assert.equal(at(35.1595, 126.8526), 'gwangju');
  assert.equal(at(35.016, 126.711), 'jeonnam');          // 나주(광주 옆)
  assert.equal(at(37.2636, 127.0286), 'gyeonggi-south'); // 수원
  assert.equal(at(37.6584, 126.832), 'gyeonggi-north');  // 고양
  assert.equal(at(37.4563, 126.7052), 'incheon');
  assert.equal(at(33.4996, 126.5312), 'jeju');
  assert.equal(at(37.484, 130.905), 'gyeongbuk');        // 울릉도
  assert.equal(at(35.8714, 128.6014), 'daegu');
  assert.equal(at(39.03, 125.75), null);                  // 평양
  assert.equal(at(35.68, 139.76), null);                  // 도쿄(표 밖)
  assert.equal(at(3.15, 101.7), null);                    // 쿠알라룸푸르(표 밖)
  assert.equal(routeRegionId([BUSAN, { lat: 35.18, lon: 129.08 }, { lat: 37.5665, lon: 126.978 }], t), 'busan');
});

test('받기: 서버로 가는 주소에 좌표·칸 번호가 없고, 받은 칸을 읽을 수 있다', async () => {
  const server = fakeServer();
  const key = cellKeyAt(BUSAN.lat, BUSAN.lon);
  const [x, y] = key.split('/').map(Number);
  const keys = [key, `${x + 1}/${y}`, `${x}/${y + 1}`];
  server.publish('busan', 'aaaaaa01', keys.map(k => cell(k)));
  const regions = createRegionMaps({ fetchFn: server.fetchFn, storage: memoryRegionStorage(), baseUrl: BASE });
  // 위치 판정은 통신 없이
  const before = regions.coverage(BUSAN.lat, BUSAN.lon);
  await regions.init();
  const here = regions.coverage(BUSAN.lat, BUSAN.lon);
  assert.equal(server.calls.length, 0);
  assert.equal(here.covered, false);
  assert.equal(here.canDownload, true);
  assert.equal(here.region.id, 'busan');
  assert.ok(before.region);
  const progress = [];
  const result = await regions.install('busan', { onProgress: p => progress.push(p) });
  assert.deepEqual(result, { ok: true });
  assert.ok(progress.length && progress.at(-1).done === progress.at(-1).total);
  assert.deepEqual(server.calls, [`${BASE}/maps.json`, `${BASE}/maps/busan/aaaaaa01/busan-1.ndjson.gz`]);
  for (const url of server.calls) {
    assert.doesNotMatch(url, /35\.|129\.|\d{4}\/\d{4}|lat|lon/);
    assert.match(url, /^https:\/\/maps\.example\.test\/v1\/(maps\.json|maps\/[a-z-]+\/[a-f0-9]+\/[a-z-]+-\d+\.ndjson\.gz)$/);
  }
  assert.equal(regions.coverage(BUSAN.lat, BUSAN.lon).covered, true);
  assert.equal(regions.hasCell(key), true);
  const map = await regions.readCell(key);
  assert.equal(map.v, 1);
  assert.deepEqual(map.tile, { z: 13, x, y });
  const listed = (await regions.list()).find(r => r.id === 'busan');
  assert.equal(listed.installed, true);
  assert.ok(listed.diskBytes > 0);
  assert.equal(await regions.remove('busan'), true);
  assert.equal(regions.hasCell(key), false);
});

test('업데이트: 와이파이·설정 켬일 때만 받은 권역을 새 판으로, 검사가 틀리면 옛 판 유지', async () => {
  const server = fakeServer();
  const key = cellKeyAt(BUSAN.lat, BUSAN.lon);
  server.publish('busan', 'aaaaaa01', [cell(key, 'old')]);
  const storage = memoryRegionStorage();
  let net = 'cellular';
  let clock = 1_000_000;
  const regions = createRegionMaps({ fetchFn: server.fetchFn, storage, baseUrl: BASE, network: () => net, now: () => clock });
  assert.equal((await regions.install('busan')).ok, true);
  server.publish('busan', 'bbbbbb02', [cell(key, 'new')]);
  server.publish('jeju', 'cccccc03', [cell(cellKeyAt(33.4996, 126.5312), 'jeju')]);   // 받지 않은 권역은 업데이트하지 않는다
  assert.deepEqual(await regions.autoUpdate({ settings: {} }), []);                    // 모바일 데이터
  net = 'wifi';
  assert.deepEqual(await regions.autoUpdate({ settings: { mapAutoUpdate: false } }), []);   // 설정 끔
  const calls = server.calls.length;
  assert.deepEqual(await regions.autoUpdate({ settings: {} }), ['busan']);
  assert.equal((await regions.readCell(key)).tag, 'new');
  assert.ok(server.calls.slice(calls).every(u => !u.includes('/jeju/')));
  assert.deepEqual(regions.installedIds(), ['busan']);
  assert.ok(![...storage._cells.keys()].some(k => k.startsWith('busan@aaaaaa01|')), '옛 판 칸은 지운다');
  // 하루가 안 지났으면 다시 확인하지 않는다
  const n = server.calls.length;
  assert.deepEqual(await regions.autoUpdate({ settings: {} }), []);
  assert.equal(server.calls.length, n);
  // 깨진 새 판: 쓰지 않고 옛 판 그대로
  clock += 24 * 3600 * 1000;
  server.publish('busan', 'dddddd04', [cell(key, 'broken')], { corrupt: true });
  assert.deepEqual(await regions.autoUpdate({ settings: {} }), []);
  assert.equal((await regions.readCell(key)).tag, 'new');
  assert.ok(![...storage._cells.keys()].some(k => k.startsWith('busan@dddddd04|')), '반쯤 받은 판은 지운다');
});

test('받기 실패: 연결이 없으면 offline, 없는 권역은 missing, 서울(앱에 있음)은 받지 않음', async () => {
  const offline = createRegionMaps({ fetchFn: async () => { throw new TypeError('Failed to fetch'); }, storage: memoryRegionStorage(), baseUrl: BASE });
  assert.deepEqual(await offline.install('busan'), { ok: false, reason: 'offline' });
  const server = fakeServer();
  const regions = createRegionMaps({ fetchFn: server.fetchFn, storage: memoryRegionStorage(), baseUrl: BASE });
  assert.deepEqual(await regions.install('busan'), { ok: false, reason: 'missing' });
  assert.deepEqual(await regions.install('seoul'), { ok: false, reason: 'missing' });
  const off = createRegionMaps({ fetchFn: server.fetchFn, storage: memoryRegionStorage(), baseUrl: '' });
  await off.init();
  assert.equal(off.coverage(BUSAN.lat, BUSAN.lon).canDownload, false);   // 저장소 주소가 비면 묻지 않는다
});

test('mapstore: 받은 권역 칸을 먼저 쓰고, 없으면 지도 없는 인증 + 받을 권역 안내', async () => {
  const server = fakeServer();
  const key = cellKeyAt(BUSAN.lat, BUSAN.lon);
  const [x, y] = key.split('/').map(Number);
  const around = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) around.push(`${x + dx}/${y + dy}`);
  server.publish('busan', 'aaaaaa01', around.map(k => cell(k)));
  const regions = createRegionMaps({ fetchFn: server.fetchFn, storage: memoryRegionStorage(), baseUrl: BASE });
  const mapFetches = [];
  const fetchFn = async url => { mapFetches.push(url); return { ok: false, status: 404, json: async () => null }; };
  const maps = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn, storage: null, regions });
  const route = [BUSAN, { lat: BUSAN.lat + 0.004, lon: BUSAN.lon + 0.004 }];
  const before = await maps.getMapFor(route, { coarsePoints: route });
  assert.equal(before.map, null);
  assert.equal(before.reason, 'no-coverage');
  assert.equal(before.region.id, 'busan');
  assert.equal(before.region.installed, false);
  const here = await maps.coverageAt(BUSAN.lat, BUSAN.lon);
  assert.equal(here.canDownload, true);
  assert.equal(server.calls.length, 0, '받기 전에는 저장소에 묻지 않는다');
  assert.ok(mapFetches.every(u => u.startsWith('https://app.test/')), '앱 안 파일만 읽는다');
  assert.equal((await regions.install('busan')).ok, true);
  const after = await maps.getMapFor(route, { coarsePoints: route });
  assert.ok(after.map, '받은 뒤에는 지도가 있다');
  assert.equal(after.source, 'cache');
  assert.ok(after.map.cells.includes(key));
  assert.equal(after.region, undefined);
  assert.equal((await maps.coverageAt(BUSAN.lat, BUSAN.lon)).covered, true);
  // 지우면 다시 지도 없는 인증
  await regions.remove('busan');
  const gone = await maps.getMapFor(route, { coarsePoints: route });
  assert.equal(gone.map, null);
  assert.equal(gone.region.id, 'busan');
});

test('묻기·권하기 규칙: 달리기 전 한 번, 달린 뒤 한 번, 묻지 않고 받기, 만 14세 미만은 없음', async () => {
  const { regionAskPlan, regionOfferPlan } = await import('../lib/region-prompt.js');
  const region = { id: 'busan', name: '부산', bytes: 1000, installed: false, bundled: false };
  const coverage = { covered: false, canDownload: true, region };
  assert.equal(regionAskPlan({ coverage, settings: {} }), 'ask');
  assert.equal(regionAskPlan({ coverage, settings: {}, asked: new Set(['busan']) }), 'none');
  assert.equal(regionAskPlan({ coverage, settings: { mapRegionAuto: true } }), 'auto');
  assert.equal(regionAskPlan({ coverage, settings: {}, underFourteen: true }), 'none');
  assert.equal(regionAskPlan({ coverage: { covered: true, canDownload: false, region }, settings: {} }), 'none');
  const result = { map: null, reason: 'no-coverage', region };
  assert.equal(regionOfferPlan({ result, settings: {} }), 'offer');
  assert.equal(regionOfferPlan({ result, settings: {}, offered: true }), 'none');
  assert.equal(regionOfferPlan({ result, settings: { mapRegionAuto: true } }), 'auto');
  assert.equal(regionOfferPlan({ result: { map: {}, region }, settings: {} }), 'none');
  assert.equal(regionOfferPlan({ result: { map: null, reason: 'no-coverage' }, settings: {} }), 'none');   // 해외 등 권역 밖
});

test('받은 지도 합계: 아무것도 안 받았으면 0.1MB가 아니라 "없어요"로 적는다', async () => {
  const { mb, regionMaps } = await import('../../copy/region-maps.js');
  const S = regionMaps.settings ?? Object.values(regionMaps).find(v => v && typeof v.total === 'function');
  assert.equal(mb(0), '0MB');
  assert.equal(mb(undefined), '0MB');
  assert.equal(mb(2000), '0.1MB');
  assert.equal(mb(3 * 1048576), '3.0MB');
  assert.equal(S.total(0), '아직 받은 지도가 없어요.');
  assert.equal(S.total(5 * 1048576), '받은 지도 합계 5.0MB');
});

test('만 14세 미만은 설정을 펼쳐도 지도 목록을 새로 받지 않고 자동 받기를 켤 수 없다', async t => {
  const { mapRegionsSetting } = await import('../../screens/map-regions.js');
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  const inputs = [];
  globalThis.document = {
    querySelectorAll: () => [], head: { append() {} }, createTextNode: text => text,
    createElement(tag) {
      if (tag === 'input') inputs.push(tag);
      return { nodeType: 1, setAttribute() {}, append() {}, replaceChildren() {},
        addEventListener(name, handler) { this[name] = handler; } };
    },
  };
  const refreshes = [];
  const regions = { enabled: () => true, onChange() {}, async list({ refresh }) { refreshes.push(refresh); return []; } };
  for (const underFourteen of [true, false]) {
    const element = mapRegionsSetting({ store: { get() {}, subscribe() {} }, regions, underFourteen });
    element.open = true;
    element.toggle();
    assert.equal(inputs.length, underFourteen ? 0 : 2);
  }
  assert.deepEqual(refreshes, [false, true]);
});
