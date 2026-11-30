// 지도 받기 고침(2026-11-29): 처음 한 번 묻기, 받기 정책, 1km로 뭉갠 요청 범위(2차: 모든 달리기에 같은 규칙).
// 근거: briefs/점검-실기기-2026-11-29.md "지도 받기 단추가 안 뜬 까닭", 결과 briefs/개발-지도받기-고침-결과.md
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMapStore } from '../lib/mapstore.js';
import { prepareRoute } from '../lib/geo.js';
import { bboxForRoute, coarseBboxForRoute } from '../lib/osmcompact.js';
import { canFetchByButton, mapDownloadsOn, mapPolicy, mapRequestPlan, mapSettings, shouldAutoFetch, shownMapPolicy } from '../lib/map-consent.js';
import { runMapRoutes } from '../index.js';
import { fitView } from '../lib/mapdraw.js';

const BASE = { lat: 37.5665, lon: 126.978 };
const M_LAT = 1 / 111320;
const M_LON = 1 / (111320 * Math.cos(BASE.lat * Math.PI / 180));
const at = (x, y, base = BASE) => ({ lat: base.lat + y * M_LAT, lon: base.lon + x * M_LON });

// 한 변 side m인 네모를 laps바퀴 도는 길(출발 = 도착)
function squareLoop(side, laps, base = BASE, step = 10) {
  const pts = [];
  const per = Math.round(side / step);
  for (let lap = 0; lap < laps; lap++) {
    for (let i = 0; i < per; i++) pts.push(at(i * step, 0, base));
    for (let i = 0; i < per; i++) pts.push(at(side, i * step, base));
    for (let i = 0; i < per; i++) pts.push(at(side - i * step, side, base));
    for (let i = 0; i < per; i++) pts.push(at(0, side - i * step, base));
  }
  pts.push(at(0, 0, base));
  return pts;
}

function oneWay(meters, dx = 0.6, dy = 0.8, base = BASE) {
  const pts = [];
  for (let d = 0; d <= meters; d += 20) pts.push(at(d * dx, d * dy, base));
  return pts;
}

const inside = (box, pts) => pts.every(p => p.lat >= box[0] && p.lat <= box[2] && p.lon >= box[1] && p.lon <= box[3]);

function recordingStore() {
  const requests = [];
  const osm = {
    bboxForRoute,
    coarseBboxForRoute,
    async fetchOsm(bbox) { requests.push(bbox); return { ok: true, data: { elements: [] } }; },
    toCompact: (_, { bbox }) => ({ v: 1, bbox, layers: {}, names: { roads: [], places: [] } }),
  };
  const fetchFn = async () => ({ ok: true, json: async () => [] });
  return { store: createMapStore({ overpass: true, storage: null, fetchFn, osm }), requests };
}

test('이번 사례: 100m 안을 맴돈 0.8km 길은 가리면 남는 길이 없어 길 전체를 1km 격자로 뭉갠 범위로 받는다', async () => {
  const pts = squareLoop(100, 2);   // 한 변 100m, 두 바퀴 = 0.8km
  const prepared = prepareRoute(pts);
  assert.ok(prepared.totalM > 780 && prepared.totalM < 820, `길이 ${prepared.totalM}`);
  const run = { id: 'case-11-29' };
  const plan = runMapRoutes(run, prepared, true);
  assert.equal(plan.shared.allHidden, true);
  assert.deepEqual(plan.requestPoints, []);
  assert.equal(plan.coarsePoints, plan.route.pts);

  const { store, requests } = recordingStore();
  // 받기 전: "받지 못했어요"가 아니라 "받아 둔 지도가 없어요"
  const before = await store.getMapFor(plan.requestPoints, { coarsePoints: plan.coarsePoints });
  assert.equal(before.reason, 'needs-consent');
  assert.doesNotMatch(before.message, /받지 못/);
  assert.equal(requests.length, 0);

  const got = await store.getMapFor(plan.requestPoints, { coarsePoints: plan.coarsePoints, allowNetwork: true });
  assert.equal(got.source, 'network');
  assert.equal(requests.length, 1);
  const [box] = requests;
  assert.deepEqual(box, coarseBboxForRoute(pts));
  // 2×2칸(약 2.2km × 2.2km): 위도 0.02°, 경도 0.025°
  assert.ok(Math.abs(box[2] - box[0] - 0.02) < 1e-9 && Math.abs(box[3] - box[1] - 0.025) < 1e-9, String(box));
  assert.ok(inside(box, pts));
  // 받아 둔 지도는 내 화면(전체 길)과 다음 조회에서 그대로 쓴다
  assert.equal((await store.getMapFor([], { coarsePoints: pts })).source, 'cache');
  assert.equal(requests.length, 1);
});

test('2차: 3km 동네 한 바퀴와 한 방향 5km도 길 전체를 1km로 뭉갠 범위로 받는다(가린 길로 범위를 잡지 않음)', async () => {
  for (const pts of [squareLoop(750, 1), oneWay(5000)]) {
    const prepared = prepareRoute(pts);
    const plan = runMapRoutes({ id: 'normal' }, prepared, true);
    assert.deepEqual(plan.requestPoints, []);
    assert.equal(plan.coarsePoints, plan.route.pts);
    const { store, requests } = recordingStore();
    await store.getMapFor(plan.requestPoints, { coarsePoints: plan.coarsePoints, allowNetwork: true });
    assert.deepEqual(requests, [coarseBboxForRoute(pts)]);
    assert.ok(inside(requests[0], pts));
    // 인증(가린 길)도 같은 지도를 다시 받지 않고 쓴다
    assert.equal((await store.getMapFor(plan.shared.pts)).source, 'cache');
    assert.equal(requests.length, 1);
  }
});

test('좌표가 없는 기록은 요청하지 않고 "위치가 없어요"로 사실대로 말한다', async () => {
  const { store, requests } = recordingStore();
  const plan = mapRequestPlan([]);
  const result = await store.getMapFor(plan.requestPoints, { coarsePoints: plan.coarsePoints, allowNetwork: true });
  assert.equal(result.reason, 'no-route');
  assert.match(result.message, /위치가 없어/);
  assert.equal(requests.length, 0);
});

test('실제로 요청했다가 못 받았을 때만 "받지 못했어요"', async () => {
  const osm = { bboxForRoute, coarseBboxForRoute, fetchOsm: async () => ({ ok: false }), toCompact: () => null };
  const store = createMapStore({ overpass: true, storage: null, fetchFn: async () => ({ ok: true, json: async () => [] }), osm });
  const pts = oneWay(2000);
  assert.equal((await store.getMapFor(pts)).reason, 'needs-consent');
  const failed = await store.getMapFor(pts, { allowNetwork: true });
  assert.equal(failed.reason, 'failed');
  assert.match(failed.message, /받지 못/);
});

test('지도 자료 받기는 창고 주소가 있을 때만 켜진다', () => {
  assert.equal(mapDownloadsOn(''), false);
  assert.equal(mapDownloadsOn('  '), false);
  assert.equal(mapDownloadsOn('https://maps.example.test/'), true);
  assert.equal(mapDownloadsOn(null), false);
  assert.equal(mapDownloadsOn(), false);
});

test('받기 정책: 처음엔 묻고, 받기 → 자동, 나중에 → 단추만, 끄기 → 아무것도 없음', () => {
  assert.equal(mapPolicy(undefined), 'ask');
  assert.equal(mapPolicy({}), 'ask');
  // 기존 이용자: 예전 스위치가 켜져 있었지만 묻는 칸을 본 적 없음 → 처음 한 번 묻는다
  assert.equal(mapPolicy({ mapRequests: true }), 'ask');
  assert.equal(mapPolicy({ mapRequests: false }), 'off');
  const now = new Date('2026-11-29T12:00:00Z');
  const granted = mapSettings({ hideRouteEnds: true }, 'auto', now);
  assert.deepEqual(granted, { hideRouteEnds: true, mapRequests: true, mapConsent: 'granted', mapConsentAt: now.toISOString() });
  assert.equal(mapPolicy(granted), 'auto');
  assert.equal(mapPolicy(mapSettings({}, 'manual')), 'manual');
  const off = mapSettings(granted, 'off');
  assert.equal(mapPolicy(off), 'off');
  assert.equal(off.mapRequests, false);
  assert.equal(mapPolicy(mapSettings(off, 'auto')), 'auto');   // 설정에서 다시 켜면 자동
  // 만 14세 미만에게는 묻지도 보내지도 않는다(받아 둔 지도만)
  assert.equal(mapPolicy({}, { underFourteen: true }), 'off');
  assert.equal(mapPolicy(granted, { underFourteen: true }), 'off');
  assert.equal(mapPolicy(off, { underFourteen: true }), 'off');
  // 설정 화면에는 아직 안 물은 사람을 지금 실제로 되는 것(누를 때만)으로 보인다
  assert.equal(shownMapPolicy({}), 'manual');
  assert.throws(() => mapSettings({}, 'ask'));
});

test('동의 전·나중에·스위치 끔에서는 알아서 받지 않고, 동의 뒤에만 지도가 없을 때 알아서 받는다', () => {
  const missing = { map: null, reason: 'needs-consent' };
  assert.equal(shouldAutoFetch('ask', missing), false);
  assert.equal(shouldAutoFetch('manual', missing), false);
  assert.equal(shouldAutoFetch('off', missing), false);
  assert.equal(shouldAutoFetch('auto', missing), true);
  assert.equal(shouldAutoFetch('auto', { map: {}, source: 'cache' }), false);
  assert.equal(shouldAutoFetch('auto', { map: null, reason: 'no-route' }), false);
  assert.equal(shouldAutoFetch('auto', { map: null, reason: 'failed' }), false);   // 실패한 뒤 되풀이해 조르지 않는다
  assert.equal(canFetchByButton('ask'), false);
  assert.equal(canFetchByButton('off'), false);
  assert.equal(canFetchByButton('manual'), true);
  assert.equal(canFetchByButton('auto'), true);
});

// 같은 모양의 길을 남북·동서로 10m씩 옮겨 가며, 같은 사각형이 나오는 출발 지점들의 폭(m)을 잰다(양 끝 묶음은 잘려서 뺀다).
function sameBoxSpans(makeRoute, toBox, range = 3000) {
  const spans = [];
  for (const axis of ['lat', 'lon']) {
    const groups = new Map();
    for (let shift = 0; shift <= range; shift += 10) {
      const key = toBox(makeRoute(axis === 'lat' ? at(0, shift) : at(shift, 0))).join(',');
      groups.set(key, [...(groups.get(key) ?? []), shift]);
    }
    spans.push(...[...groups.values()].slice(1, -1).map(list => list.at(-1) - list[0] + 10));
  }
  return spans;
}

test('뭉갠 요청 범위로는 출발 지점을 한 칸(약 1km)보다 좁게 짐작할 수 없다: 0.8km 맴돌기·3km 한 바퀴·한 방향 5km', () => {
  const shapes = {
    '0.8km 맴돌기': base => squareLoop(100, 2, base, 25),
    '3km 한 바퀴': base => squareLoop(750, 1, base, 50),
    '한 방향 5km': base => oneWay(5000, 0.6, 0.8, base),
  };
  for (const [name, make] of Object.entries(shapes)) {
    const spans = sameBoxSpans(make, coarseBboxForRoute);
    assert.ok(spans.length >= 2, name);
    for (const span of spans) assert.ok(span >= 1000, `${name} 폭 ${span}m`);
  }
  // 견줌: 예전 방식(약 220m 격자)으로 길 전체 범위를 만들면 같은 사각형 묶음의 폭이 230m 이하로 좁혀진다
  const oldSpans = sameBoxSpans(shapes['0.8km 맴돌기'], bboxForRoute);
  assert.ok(Math.max(...oldSpans) <= 230, `예전 폭 ${Math.max(...oldSpans)}m`);
});

test('지도 가장자리가 길에 붙지 않는다: 오늘의 훈련 지도와 인증 세 비율에서 길과 그 둘레 테두리가 받은 범위 안에 든다', () => {
  // 화면이 길 둘레에 남기는 테두리(fitView의 여백)만큼 넓힌 길 범위가 요청 범위 안에 들어야 한다.
  const frames = {
    today: [343, 357, (w, h) => Math.min(84, w * 0.23, h * 0.24)],   // 375px 폰의 지도 칸(index.js todayMap)
    story: [1080, 1920 * 0.52], feed: [1080, 1350 * 0.64], square: [1080, 1080 * 0.62],   // card-layout.js mapBox
  };
  const routes = {
    '0.8km 맴돌기': squareLoop(100, 2), '3km 한 바퀴': squareLoop(750, 1),
    '5km 남북': oneWay(5000, 0, 1), '5km 동서': oneWay(5000, 1, 0), '5km 대각': oneWay(5000),
    '10km 남북': oneWay(10000, 0.05, 1), '21km 대각': oneWay(21000),
  };
  for (const [name, pts] of Object.entries(routes)) {
    const plan = runMapRoutes({ id: name }, prepareRoute(pts), true);
    const box = coarseBboxForRoute(plan.coarsePoints);
    for (const [frame, [w, h, padOf]] of Object.entries(frames)) {
      const pad = padOf ? padOf(w, h) : Math.min(160, w * 0.22, h * 0.22);   // card.js fittedView
      for (const shown of [plan.route.pts, plan.shared.pts]) {
        if (!shown.length) continue;
        const view = fitView(shown, w, h, pad);
        const latR = view.mpp * pad * M_LAT;
        const lonR = view.mpp * pad / (111320 * Math.cos(view.lat * Math.PI / 180));
        const need = [Math.min(...shown.map(p => p.lat)) - latR, Math.min(...shown.map(p => p.lon)) - lonR,
          Math.max(...shown.map(p => p.lat)) + latR, Math.max(...shown.map(p => p.lon)) + lonR];
        assert.ok(box[0] <= need[0] && box[1] <= need[1] && box[2] >= need[2] && box[3] >= need[3], `${name} ${frame}`);
      }
    }
  }
});

test('뭉갠 범위도 넓이 한도(0.25제곱도)를 지키고, 받아 둔 지도 재사용(contains)이 맞다', async () => {
  const wide = [at(0, 0), at(60000, 60000)];   // 남북·동서 60km
  assert.equal(coarseBboxForRoute(wide), null);
  const { store, requests } = recordingStore();
  assert.equal((await store.getMapFor([], { coarsePoints: wide, allowNetwork: true })).reason, 'too-wide');
  assert.equal(requests.length, 0);
  // 뭉갠 범위로 받은 지도 안에 드는 다른 짧은 달리기도 받아 둔 지도를 다시 쓴다
  const tiny = squareLoop(100, 2);
  await store.getMapFor([], { coarsePoints: tiny, allowNetwork: true });
  assert.equal(requests.length, 1);
  const nearby = squareLoop(200, 1, at(150, 150));
  assert.ok(inside(requests[0], nearby));
  assert.equal((await store.getMapFor(nearby)).source, 'cache');
  assert.equal(requests.length, 1);
});

test('뭉갠 범위 숫자: 짧은 길은 2×2칸(약 2.2km 네모), 변은 반 칸(0.005°·0.00625°) 배수, 퍼진 길은 여백까지 반 칸씩 더 넓힌다', () => {
  const box = coarseBboxForRoute(squareLoop(100, 2));
  for (const [value, cell] of [[box[0], 0.005], [box[2], 0.005], [box[1], 0.00625], [box[3], 0.00625]]) {
    assert.ok(Math.abs(value / cell - Math.round(value / cell)) < 1e-6, `${value}`);
  }
  assert.ok(Math.abs(box[2] - box[0] - 0.02) < 1e-9 && Math.abs(box[3] - box[1] - 0.025) < 1e-9);
  // 남북으로 1.5km 퍼진 길: 반 폭 750m + 여백(긴 쪽의 40% = 600m) = 1,350m → 반 칸(약 556m) 3개 → 위·아래 1.5칸씩 = 4칸
  const tall = [at(0, 0), at(0, 1500)];
  const t = coarseBboxForRoute(tall);
  assert.ok(Math.abs(t[2] - t[0] - 0.04) < 1e-9, String(t));
  assert.ok(inside(t, tall));
  // 길 끝에서 사각형 변까지 늘 여백(600m) 이상
  assert.ok((tall[0].lat - t[0]) / M_LAT >= 600 - 1 && (t[2] - tall[1].lat) / M_LAT >= 600 - 1);
  for (let shift = 0; shift < 3000; shift += 37) {
    const pts = squareLoop(400, 1, at(shift, shift * 0.7));
    assert.ok(inside(coarseBboxForRoute(pts), pts));
  }
});
