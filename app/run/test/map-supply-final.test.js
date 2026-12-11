// 지도 공급 마무리 시험(2026-12-11, briefs/개발-지도공급-마무리.md 2·3·4번).
// 한국 밖·안 받은 권역·옛 설정값에서도 바깥 서버로 자동 요청이 0건이고, 지도 없는 인증으로 끝난다는 것을 못 박는다.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMapStore, WAREHOUSE_URL } from '../lib/mapstore.js';
import { mapDownloadsOn, mapPolicy } from '../lib/map-consent.js';
import { createRegionMaps, memoryRegionStorage } from '../lib/region-maps.js';
import { regionAskPlan, regionOfferPlan } from '../lib/region-prompt.js';

const KUALA_LUMPUR = [{ lat: 3.1478, lon: 101.6953, d: 0 }, { lat: 3.1520, lon: 101.6990, d: 600 }];   // 앱에 시험용 지도가 든 한국 밖 한 곳(mapdata/tiles/index.json)
const TOKYO = [{ lat: 35.6595, lon: 139.7005, d: 0 }, { lat: 35.6640, lon: 139.7050, d: 600 }];   // 앱에도 권역에도 없는 한국 밖
const BUSAN = [{ lat: 35.1532, lon: 129.1186, d: 0 }, { lat: 35.1570, lon: 129.1230, d: 600 }];   // 부산(받지 않은 권역)
const JEJU = [{ lat: 33.4996, lon: 126.5312, d: 0 }, { lat: 33.5040, lon: 126.5360, d: 600 }];
const OCEAN = [{ lat: 34.0, lon: 135.0, d: 0 }, { lat: 34.01, lon: 135.01, d: 500 }];   // 바다 한가운데
const OLD_SETTINGS = [undefined, {}, { mapConsent: 'granted', mapRequests: true }, { mapConsent: 'later' }, { mapConsent: 'off', mapRequests: false },
  { mapRequests: false }, { mapConsent: 'granted', mapRegionAuto: false }];

/** 모든 요청을 적는다. 앱 안 파일(app.test)은 404로 답해 "묶음 없음"과 같게 둔다. */
function spy() {
  const urls = [];
  const fetchFn = async url => { urls.push(String(url)); return { ok: false, status: 404, json: async () => null, text: async () => '' }; };
  return { urls, fetchFn };
}

const outsideApp = urls => urls.filter(u => !u.startsWith('https://app.test/'));

test('옛 "지도 자료 받기" 칸은 우리 창고 주소가 비어 있는 동안 숨어 있고, 옛 저장값이 어떤 것이든 지도 받기에 영향이 없다', async () => {
  assert.equal(WAREHOUSE_URL, '', '우리 창고 칸 받기는 위치정보지원센터 회신 전까지 비워 둔다');
  assert.equal(mapDownloadsOn(), false, '설정의 옛 칸(자동/누를 때만/끄기)은 보이지 않는다');
  const settings = readFileSync(new URL('../../screens/settings.js', import.meta.url), 'utf8');
  assert.match(settings, /mapDownloadsOn\(\)\s*\?\s*mapSetting\(\)\s*:\s*null/);
  assert.match(settings, /sharedRegionMaps\(\)\?\.enabled\(\)\s*\?\s*mapRegionsSetting/, '새 "지도 받기" 칸은 그대로 보인다');
  for (const saved of OLD_SETTINGS) {
    assert.doesNotThrow(() => mapPolicy(saved));
    assert.doesNotThrow(() => mapPolicy(saved, { underFourteen: true }));
    // 예전 값(granted 등)이 있어도 권역 받기는 새 값(mapRegionAuto)으로만 정해진다
    for (const coverage of [{ covered: false, region: { id: 'busan', name: '부산', bytes: 1, bundled: false, installed: false }, canDownload: true }]) {
      const plan = regionAskPlan({ coverage, settings: saved });
      assert.ok(['ask', 'none'].includes(plan), `옛 값 ${JSON.stringify(saved)}이 묻지 않고 받기를 일으키면 안 된다: ${plan}`);
    }
    const store = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn: spy().fetchFn, storage: null, regions: null });
    assert.equal(store.canDownload(), false);
    const none = await store.getMapFor(BUSAN, { allowNetwork: true });
    assert.equal(none.reason, 'no-coverage');
  }
});

test('한국 밖·안 받은 권역·바다에서 allowNetwork를 켜도 바깥 서버 요청은 0건이고 지도 없는 인증으로 끝난다', async () => {
  const realFetch = globalThis.fetch;
  const global = [];
  globalThis.fetch = async (...a) => { global.push(String(a[0])); throw new Error('network is off'); };
  try {
    const region = spy();
    const regions = createRegionMaps({ fetchFn: region.fetchFn, storage: memoryRegionStorage(), baseUrl: 'https://maps.example.test/v1' });
    const app = spy();
    const maps = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn: app.fetchFn, storage: null, regions });
    for (const [name, route] of [['도쿄', TOKYO], ['부산(안 받음)', BUSAN], ['제주(안 받음)', JEJU], ['바다', OCEAN]]) {
      for (const allowNetwork of [false, true]) {
        const result = await maps.getMapFor(route, { allowNetwork, coarsePoints: route });
        assert.equal(result.map, null, `${name}: 지도 없이 끝난다`);
        assert.equal(result.reason, 'no-coverage', `${name}: 막다른 곳 없이 "이 근처 지도 자료가 없어요"`);
        assert.ok(result.message, `${name}: 안내 문구가 있다`);
      }
    }
    // 위치 판정은 폰 안 범위표만 본다
    for (const [lat, lon] of [[35.6595, 139.7005], [35.1532, 129.1186], [33.4996, 126.5312]]) await maps.coverageAt(lat, lon);
    for (const [lat, lon] of [[3.1478, 101.6953], [35.6595, 139.7005]]) assert.equal((await maps.coverageAt(lat, lon)).canDownload, false, '한국 밖은 받기를 권하지 않는다');
    assert.equal((await maps.coverageAt(35.1532, 129.1186)).canDownload, true);
    assert.deepEqual(region.urls, [], '권역 저장소로 가는 요청 0건(받기 전에는 묻지도 않는다)');
    assert.deepEqual(outsideApp(app.urls), [], '앱 밖 주소(OpenFreeMap·Overpass·우리 창고 포함)로 가는 요청 0건');
    assert.deepEqual(global, [], 'globalThis.fetch로 가는 요청 0건');
    // 한국 밖은 권하는 카드도 없다
    const noOffer = regionOfferPlan({ result: await maps.getMapFor(TOKYO, { coarsePoints: TOKYO }), settings: {} });
    assert.equal(noOffer, 'none');
    // 비행기 모드에서 받기를 눌러도 던지지 않고 offline으로 알린다
    const offline = createRegionMaps({ fetchFn: async () => { throw new TypeError('Failed to fetch'); }, storage: memoryRegionStorage(), baseUrl: 'https://maps.example.test/v1' });
    const tried = await offline.install('busan');
    assert.equal(tried.ok, false);
    assert.equal(tried.reason, 'offline');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('앱 코드에는 OpenFreeMap 주소가 없고, 공개 Overpass는 되돌리기용 목록(osmcompact.js)에만 있다', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const files = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (name === 'test' || name === 'node_modules' || name === 'mapdata') continue;
      if (statSync(p).size > 2_000_000) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|html|css)$/.test(name)) files.push(p);
    }
  })(root);
  const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
  const hits = { openfreemap: [], overpass: [] };
  for (const file of files) {
    const text = stripComments(readFileSync(file, 'utf8'));
    if (/https?:\/\/[^\s'"`]*openfreemap/i.test(text)) hits.openfreemap.push(file);
    if (/https?:\/\/[^\s'"`]*overpass/i.test(text)) hits.overpass.push(file);
  }
  assert.deepEqual(hits.openfreemap, [], 'OpenFreeMap으로 자동 요청하는 주소가 앱에 없다(A14 11장: 누를 때만, 지금은 연결하지 않음)');
  assert.deepEqual(hits.overpass.map(f => f.replace(root, '').replace(/\\/g, '/')), ['run/lib/osmcompact.js']);
  const store = readFileSync(join(root, 'run/lib/mapstore.js'), 'utf8');
  assert.match(store, /overpass = false/, '공개 Overpass 자동 받기는 기본으로 꺼져 있다');
});

test('우리 창고 칸이 비어 있으면 allowNetwork를 켜도 창고로 가는 요청이 0건이다', async () => {
  const s = spy();
  const maps = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn: s.fetchFn, storage: null, regions: null });   // warehouseUrl 기본값 = ''
  const result = await maps.getMapFor(BUSAN, { allowNetwork: true });
  assert.equal(result.reason, 'no-coverage');
  assert.deepEqual(outsideApp(s.urls), []);
  // 주소를 일부러 넣었을 때만 창고로 간다(되돌리기 길이 살아 있다는 것 — 비어 있을 때와 대조)
  const t = spy();
  const withWarehouse = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn: t.fetchFn, storage: null, regions: null, warehouseUrl: 'https://warehouse.test/' });
  await withWarehouse.getMapFor(BUSAN, { allowNetwork: true });
  assert.ok(outsideApp(t.urls).every(u => u.startsWith('https://warehouse.test/')));
});

test('새 판 비교: 내용이 같으면 판이 그대로이고, 바뀐·새로 생긴·빠진 권역만 표시된다', async () => {
  const { compareManifests, renderTable } = await import('../../../tools/maptiles/refresh.mjs');
  const before = { regions: { busan: { v: 'aaa', name: '부산', bytes: 100, cells: 5 }, jeju: { v: 'bbb', name: '제주', bytes: 50, cells: 2 }, old: { v: 'ccc', name: '옛', bytes: 1, cells: 1 } } };
  const after = { regions: { busan: { v: 'aaa', name: '부산', bytes: 100, cells: 5 }, jeju: { v: 'ddd', name: '제주', bytes: 60, cells: 3 }, daegu: { v: 'eee', name: '대구', bytes: 70, cells: 4 } } };
  const rows = Object.fromEntries(compareManifests(before, after).map(r => [r.id, r.status]));
  assert.deepEqual(rows, { busan: '그대로', jeju: '바뀜', old: '빠짐', daegu: '새로' });
  assert.match(renderTable(compareManifests(before, after)), /바뀐 권역 3\/4/);
  assert.ok(compareManifests(after, after).every(r => r.status === '그대로'));
});

test('앱에 든 진짜 지도 파일로: 서울·쿠알라룸푸르는 앱에 든 지도, 도쿄·부산·제주는 지도 없는 인증(권역 안내만), 바깥 요청 0건', async () => {
  const dir = fileURLToPath(new URL('../mapdata/', import.meta.url));
  const urls = [];
  const fetchFn = async url => {
    urls.push(String(url));
    const file = String(url).replace('https://app.test/mapdata/', dir);
    try { const text = readFileSync(file, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(text) }; } catch { return { ok: false, status: 404, json: async () => null }; }
  };
  const regions = createRegionMaps({ fetchFn: async u => { urls.push(String(u)); throw new TypeError('offline'); }, storage: memoryRegionStorage(), baseUrl: 'https://maps.example.test/v1' });
  const maps = createMapStore({ baseUrl: 'https://app.test/mapdata/', fetchFn, storage: null, regions });
  const seoul = [{ lat: 37.5285, lon: 126.934, d: 0 }, { lat: 37.53, lon: 126.94, d: 500 }];
  for (const route of [seoul, KUALA_LUMPUR]) {
    const r = await maps.getMapFor(route, { allowNetwork: true, coarsePoints: route });
    assert.equal(r.source, 'bundled');
    assert.ok(r.map);
  }
  for (const route of [TOKYO, BUSAN, JEJU]) {
    const r = await maps.getMapFor(route, { allowNetwork: true, coarsePoints: route });
    assert.equal(r.map, null);
    assert.equal(r.reason, 'no-coverage');
  }
  assert.deepEqual(outsideApp(urls), [], '앱 밖으로 나간 요청 0건(권역 저장소 포함)');
});

test('정식 판 묶음(복사본)에서는 쿠알라룸푸르 시험 지도가 빠지고 서울만 남으며, 시험 판 원본은 그대로다', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, existsSync, copyFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { trimBundledMaps } = await import('../../../mobile/scripts/public-maps.mjs');
  const src = fileURLToPath(new URL('../mapdata/tiles/index.json', import.meta.url));
  const original = JSON.parse(readFileSync(src, 'utf8'));
  assert.deepEqual(original.areas.map(a => a.id), ['seoul', 'kuala-lumpur'], '시험 판(원본)은 해외 시험용 지도를 그대로 둔다');
  const www = mkdtempSync(join(tmpdir(), 'runee-public-maps-'));
  try {
    const tiles = join(www, 'app', 'run', 'mapdata', 'tiles');
    mkdirSync(join(tiles, '13'), { recursive: true });
    copyFileSync(src, join(tiles, 'index.json'));
    for (const key of Object.keys(original.tiles)) {   // 칸 파일은 빈 모양만(지우는지 보려고)
      mkdirSync(join(tiles, '13', key.split('/')[0]), { recursive: true });
      writeFileSync(join(tiles, '13', `${key}.json`), '{}');
    }
    const result = await trimBundledMaps(www, { log: () => {} });
    assert.deepEqual(result.removedAreas, ['kuala-lumpur']);
    assert.equal(result.removedTiles, 16);
    const index = JSON.parse(readFileSync(join(tiles, 'index.json'), 'utf8'));
    assert.deepEqual(index.areas.map(a => a.id), ['seoul']);
    assert.equal(Object.keys(index.tiles).length, 126);
    assert.ok(Object.keys(index.tiles).every(key => Number(key.split('/')[0]) > 6900), '서울 칸만 남는다');
    assert.ok(Object.keys(index.tiles).every(key => existsSync(join(tiles, '13', `${key}.json`))), '남은 칸 파일은 모두 있다');
    assert.equal(existsSync(join(tiles, '13', '6408')), false, '쿠알라룸푸르 칸 폴더가 묶음에 없다');
    assert.ok(readdirSync(join(tiles, '13')).every(name => Number(name) > 6900));
    // 이 묶음을 앱처럼 읽으면 쿠알라룸푸르는 지도 없음(권역에도 없음), 서울은 앱에 든 지도
    const maps = createMapStore({ baseUrl: 'https://app.test/mapdata/', storage: null, regions: null,
      fetchFn: async url => {
        const file = String(url).replace('https://app.test/mapdata/', join(www, 'app', 'run', 'mapdata') + '/');
        try { const text = readFileSync(file, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(text) }; } catch { return { ok: false, status: 404, json: async () => null }; }
      } });
    const kl = await maps.getMapFor(KUALA_LUMPUR, { allowNetwork: true, coarsePoints: KUALA_LUMPUR });
    assert.equal(kl.map, null);
    assert.equal(kl.reason, 'no-coverage');
    assert.equal((await maps.coverageAt(3.1478, 101.6953)).covered, false);
  } finally { rmSync(www, { recursive: true, force: true }); }
  const build = readFileSync(fileURLToPath(new URL('../../../mobile/scripts/build-release.mjs', import.meta.url)), 'utf8');
  assert.match(build, /edition === 'public'\)\s*await[^\n]*trimBundledMaps/, '정식 판 빌드에서만 부른다');
});
