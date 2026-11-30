import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runMapRoutes } from '../index.js';
import { computeStats, haversineM, playbackDistance, prepareRoute, timeAt } from '../lib/geo.js';
import { parseRouteFile } from '../lib/gpx.js';
import { createMapStore } from '../lib/mapstore.js';
import { loadSampleRoute, needsSampleRoute, pickSampleRoute } from '../lib/sample-route.js';
import { pickScene, sceneIsVisible } from '../lib/scenes.js';

const samples = JSON.parse(await readFile(new URL('../samples/index.json', import.meta.url), 'utf8'));
const mapdataUrl = new URL('../mapdata/', import.meta.url);
const bboxes = JSON.parse(await readFile(new URL('index.json', mapdataUrl), 'utf8')).map(entry => entry.bbox);
const run = Object.freeze({ id: 'run-s18', source: 'sample', route: null, distanceM: 5200, durationSec: 1930 });
const fetchLocal = async url => new Response(await readFile(new URL(url)));
// 앱에 넣은 지도 묶음(서울·쿠알라룸푸르) 밖의 길(부산). 2026-11-29: 서울 안은 이제 묶음 지도가 있어 대체 길이 필요 없다.
const temporaryRoute = [{ lat: 35.1, lon: 129.0 }, { lat: 35.101, lon: 129.003 }];
const bundledRoute = [{ lat: 37.518, lon: 126.904 }, { lat: 37.54, lon: 126.952 }];

test('기록 거리와 가장 가까운 견본을 고르고 동률이면 목록 앞쪽을 쓴다', () => {
  const cases = [
    [5200, 'riverside-5km'], [3200, 'park-loop-3km'], [9800, 'downtown-10km'],
    [3999, 'park-loop-3km'], [4000, 'riverside-5km'], [4001, 'riverside-5km'],
    [7499, 'riverside-5km'], [7500, 'riverside-5km'], [7501, 'downtown-10km'],
  ];
  for (const [distanceM, id] of cases) assert.equal(pickSampleRoute(distanceM, samples).id, id);
  assert.equal(pickSampleRoute(4000, [...samples].reverse()).id, 'park-loop-3km');
  assert.equal(pickSampleRoute(9800, samples).file, '도심-10km.gpx');
});

test('대체 길은 좌표를 유지하고 거리와 시간을 기록에 맞춘다', async () => {
  const sample = pickSampleRoute(run.distanceM, samples);
  const text = await readFile(new URL('../samples/' + sample.file, import.meta.url), 'utf8');
  const original = prepareRoute(parseRouteFile(sample.file, text).points);
  const route = await loadSampleRoute(run, { fetchFn: fetchLocal });
  assert.equal(route.pts.length, original.pts.length);
  for (const [i, point] of route.pts.entries()) {
    const source = original.pts[i];
    assert.equal(point.lat, source.lat);
    assert.equal(point.lon, source.lon);
    assert.ok(Math.abs(point.d - source.d * run.distanceM / original.totalM) < 1e-8);
    assert.ok(Math.abs(point.t - source.t * run.durationSec / original.durationSec) < 1e-8);
  }
  assert.equal(run.route, null);
  assert.equal(route.pts.at(-1).d, run.distanceM);
  assert.equal(route.pts.at(-1).t, run.durationSec);
  const stats = computeStats(route);
  assert.equal(stats.distanceM, run.distanceM);
  assert.equal(stats.durationSec, run.durationSec);
  assert.equal(stats.splits.at(-1).distM, 200);
  assert.equal(stats.splits.reduce((total, split) => total + split.sec, 0), run.durationSec);
  const { route: full, shared } = runMapRoutes(run, route, true);
  assert.equal(timeAt(route.pts, playbackDistance(full, 1)), run.durationSec);
  const scene = pickScene(stats, route, { visible: shared });
  assert.ok(sceneIsVisible(scene, shared));
});

test('길이 없거나 모든 점을 포함하는 내장 지도가 없는 견본은 대체한다', () => {
  for (const route of [null, [], temporaryRoute.slice(0, 1), temporaryRoute,
    [bundledRoute[0], temporaryRoute[0]], [bundledRoute[0], { lat: 37.52, lon: 127.12 }]]) {
    assert.equal(needsSampleRoute({ ...run, route }, bboxes), true);
  }
  assert.equal(needsSampleRoute({ ...run, route: bundledRoute }, bboxes), false);
});

test('실제 기록과 sample- ID 견본에는 대체 길을 요청하지 않는다', async () => {
  let requests = 0;
  const fetchFn = async () => {
    requests++;
    return new Response(null, { status: 404 });
  };
  const records = [
    ...['gpx', 'gps', 'health'].flatMap(source => [null, temporaryRoute].map(route => ({ ...run, source, route }))),
    { ...run, id: 'sample-riverside-5km' },
    { ...run, route: temporaryRoute, id: 'sample-riverside-5km' },
  ];
  for (const record of records) {
    assert.equal(needsSampleRoute(record, bboxes), false);
    assert.equal(await loadSampleRoute(record, { bboxes, fetchFn }), null);
  }
  assert.equal(requests, 0);
});

test('지도 인덱스를 받지 못하면 길이 없는 견본만 대체한다', async () => {
  const maps = createMapStore({ fetchFn: async () => new Response(null, { status: 503 }) });
  const unavailableBboxes = await maps.getBundledBboxes();
  assert.equal(unavailableBboxes, null);
  assert.equal(needsSampleRoute(run), true);
  assert.equal(needsSampleRoute({ ...run, route: temporaryRoute }), false);
  const options = { bboxes: unavailableBboxes, fetchFn: fetchLocal };
  assert.equal(await loadSampleRoute({ ...run, route: temporaryRoute }, options), null);
  assert.ok((await loadSampleRoute(run, options)).pts.length >= 2);
});

test('세 견본에 내장 지도가 있고 대체 길에 출발·도착 가리기가 적용된다', async () => {
  let indexRequests = 0;
  const maps = createMapStore({
    baseUrl: mapdataUrl.href,
    fetchFn: url => {
      if (url === new URL('index.json', mapdataUrl).href) indexRequests++;
      return fetchLocal(url);
    },
  });
  for (const distanceM of [3200, 5200, 9800]) {
    const record = Object.freeze({ ...run, distanceM, route: temporaryRoute });
    const bboxes = await maps.getBundledBboxes();
    const prepared = await loadSampleRoute(record, { bboxes, fetchFn: fetchLocal });
    assert.equal(record.route, temporaryRoute);
    const { route, shared, requestPoints, coarsePoints } = runMapRoutes(record, prepared, true);
    const [start, end] = [prepared.pts[0], prepared.pts.at(-1)];
    assert.equal(route.pts[0], start);
    assert.ok(shared.hiddenM > 0 && requestPoints.length === 0 && coarsePoints === route.pts);
    assert.equal(shared.adjusted, false);
    for (const point of shared.pts) {
      assert.ok(haversineM(point, start) >= 200);
      assert.ok(haversineM(point, end) >= 200);
    }
    for (const points of [route.pts, shared.pts]) {
      const result = await maps.getMapFor(points, { coarsePoints });
      assert.equal(result.source, 'bundled');
      assert.equal(result.needsConsent, undefined);
    }
  }
  assert.equal(indexRequests, 1);
});

import { fixFutureSampleRun, sampleStartMs } from '../lib/sample-route.js';

test('견본 기록의 시작 시각은 지금 − 달린 시간이다', () => {
  assert.equal(sampleStartMs(10_000_000, 1812), 10_000_000 - 1812_000);
  assert.equal(sampleStartMs(10_000_000, undefined), 10_000_000);
});

test('끝나는 시각이 미래인 견본 기록만 바로잡고 실제 기록은 건드리지 않는다', () => {
  const now = Date.parse('2026-11-19T10:00:00Z');
  const future = { source: 'sample', startedAt: '2026-11-19T10:00:00Z', durationSec: 1800 };
  const fixed = fixFutureSampleRun(future, now);
  assert.equal(Date.parse(fixed.startedAt) + 1800_000, now);
  assert.equal(fixFutureSampleRun({ ...future, startedAt: '2026-11-19T09:00:00Z' }, now), null);
  assert.equal(fixFutureSampleRun({ ...future, source: 'gpx' }, now), null);
  assert.equal(fixFutureSampleRun({ source: 'sample', startedAt: 'x', durationSec: 10 }, now), null);
});
