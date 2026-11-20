import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineM, bearingDeg, prepareRoute, computeStats, visibleRoute,
  formatPace, formatDuration, formatKm, makeRunId, buildRun, addRunOnce, estimateZones,
} from '../lib/geo.js';

const DEG_PER_M = 180 / (Math.PI * 6371008.8);
const point = (north, east = 0, t = null) => ({ lat: north * DEG_PER_M, lon: east * DEG_PER_M, t });
const close = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≈ ${expected}`);

test('북쪽 1km와 반지름 500m 원의 거리와 방위', () => {
  close(haversineM(point(0), point(1000)), 1000);
  assert.equal(bearingDeg(point(0), point(1000)), 0);
  close(bearingDeg(point(0), point(0, 1000)), 90);
  const ring = Array.from({ length: 361 }, (_, i) =>
    point(500 * Math.cos(i * Math.PI / 180), 500 * Math.sin(i * Math.PI / 180)));
  close(prepareRoute(ring).totalM, 1000 * Math.PI, 0.05);
});

test('튀는 점은 빠지고 구간 경계에서는 거리를 더하지 않으며 시간은 이어진다', () => {
  const route = prepareRoute([
    point(0, 0, 100), point(900, 100, 105), point(20, 0, null),
    { ...point(2500, 0, 130), segBreak: true }, point(2520, 0, 140),
  ]);
  close(route.totalM, 40);
  assert.equal(route.durationSec, 40);
  assert.equal(route.pts.length, 4);
  close(route.pts[1].t, 30);
  assert.equal(route.pts[2].segBreak, true);
  assert.equal(prepareRoute([point(0, 0, 2), point(100, 0, 1)]).ok, false);
});

test('5km 30분의 구간 기록과 마지막 남은 거리', () => {
  const route = prepareRoute([point(0, 0, 0), point(5000, 0, 1800)]);
  const stats = computeStats(route);
  assert.equal(stats.splits.length, 5);
  for (const [index, split] of stats.splits.entries()) {
    assert.equal(split.km, index + 1);
    assert.equal(formatPace(split.sec), `6'00"`);
    assert.equal(split.partial, false);
  }
  close(stats.avgPaceSecPerKm, 360);
  close(estimateZones(route).z3, 30);
  const partial = computeStats(prepareRoute([point(0, 0, 0), point(1250, 0, 500)])).splits.at(-1);
  assert.equal(partial.partial, true);
  close(partial.distM, 250);
  close(partial.sec, 100);
  close(partial.paceSecPerKm, 400);
  assert.equal(computeStats(prepareRoute([point(0), point(1049.9)])).splits.length, 1);
  close(computeStats(prepareRoute([point(0), point(1050)])).splits.at(-1).distM, 50);
});

test('정지 시간과 시간 없는 길, 기록 표시', () => {
  const timed = prepareRoute([point(0, 0, 100), point(1000, 0, 460), point(1000, 0, 500)]);
  assert.equal(computeStats(timed).splits[0].sec, 400);
  const untimed = prepareRoute([point(0), point(1500)]);
  assert.ok(untimed.pts.every(p => p.t === null));
  assert.equal(computeStats(untimed).durationSec, null);
  assert.equal(computeStats(untimed).splits[1].sec, null);
  assert.equal(estimateZones(untimed), null);
  assert.equal(formatPace(372), `6'12"`);
  assert.equal(formatDuration(1900), '31:40');
  assert.equal(formatDuration(3735), '1:02:15');
  assert.equal(formatKm(5010), '5.01');
});

test('가린 좌표 없이 경계를 보간하고 짧으면 가리기를 줄인다', () => {
  const route = prepareRoute([0, 100, 1000, 1300, 1400].map(d => point(d, 0, d)));
  const visible = visibleRoute(route);
  assert.equal(visible.pts.length, 3);
  assert.equal(visible.startHidden, true);
  assert.equal(visible.endHidden, true);
  assert.equal(visible.adjusted, false);
  assert.ok(visible.pts.every(p => p.d >= 200 && p.d <= 1200 + 1e-6));
  close(visible.pts[0].lat, point(200).lat);
  close(visible.pts[0].t, 200);
  close(visible.pts.at(-1).lat, point(1200).lat);
  const short = visibleRoute(prepareRoute([point(0), point(100)]));
  assert.equal(short.adjusted, true);
  close(short.pts[0].d, 20);
  close(short.pts.at(-1).d, 80);
  close(short.hiddenM, 40);
  const hidden = visibleRoute(route, { hideAll: true });
  assert.deepEqual(hidden.pts, []);
  assert.deepEqual(hidden.segments, []);
  assert.equal(hidden.hideAll, true);
  assert.equal(hidden.hiddenM, route.totalM);
});

test('왕복 경로는 출발과 도착에서 200m씩, 중간에 돌아온 길은 양쪽 200m를 가린다', () => {
  const north = [0, 250, 500, 750, 1000, 750, 500, 250, 0, -250, -500, -750, -1000,
    -750, -500, -250, 0];
  const prepared = prepareRoute(north.map((m, i) => point(m, 0, i * 100)));
  const route = visibleRoute(prepared);
  assert.equal(route.adjusted, false);
  assert.equal(route.segments.length, 2);
  const [out, back] = route.segments;
  close(out[0].d, 200);
  close(out.at(-1).d, 1800);
  close(back[0].d, 2200);
  close(back.at(-1).d, 3800);
  close(route.hiddenM, 800);
  assert.ok(route.pts.every(p => haversineM(prepared.pts[0], p) >= 200 - 1e-6));
});

test('기록 id마다 출발·도착 가림이 고정되고 기본 200m에서 300m 사이에 든다', () => {
  const prepared = prepareRoute([point(0), point(3000)]);
  const cuts = new Set();
  let independentEnds = 0;
  for (let i = 0; i < 100; i++) {
    const options = { hideEndsM: 200, seed: `기록-${i}` };
    const route = visibleRoute(prepared, options);
    assert.deepEqual(route, visibleRoute(prepared, options));
    assert.equal(route.adjusted, false);
    const start = route.pts[0].d;
    const end = prepared.totalM - route.pts.at(-1).d;
    assert.ok(start >= 200 && start <= 300);
    assert.ok(end >= 200 && end <= 300);
    cuts.add(start);
    if (start !== end) independentEnds++;
  }
  assert.ok(cuts.size > 95);
  assert.ok(independentEnds > 95);
});

test('같은 출발·도착점의 큰 반경으로 되돌아오는 선까지 자르고 각 경계에 페이드를 둔다', () => {
  const north = [0, 250, 500, 750, 1000, 750, 500, 250, 0, -250, -500, -750, -1000,
    -750, -500, -250, 0];
  const prepared = prepareRoute(north.map(m => point(m)));
  const route = visibleRoute(prepared, { seed: '왕복-기록' });
  const radius = route.pts[0].d;
  assert.ok(radius > 200 && radius <= 300);
  assert.equal(route.segments.length, 2);
  for (const segment of route.segments) {
    for (const edge of segment.slice(1).map((p, i) => [segment[i], p])) {
      for (let i = 0; i <= 10; i++) {
        const lat = edge[0].lat + (edge[1].lat - edge[0].lat) * i / 10;
        assert.ok(haversineM(prepared.pts[0], { lat, lon: 0 }) >= radius - 1e-6);
      }
    }
  }
  assert.deepEqual(route.segmentFades, [
    { startFadeM: 120, endFadeM: 120 }, { startFadeM: 120, endFadeM: 120 },
  ]);
  assert.equal(route.startFadeM, 120);
  assert.equal(route.endFadeM, 120);
});

test('짧은 길은 두 가림 반경을 같은 비율로 줄이고 페이드는 각 구간의 25% 이하다', () => {
  const seed = '짧은-기록';
  const long = visibleRoute(prepareRoute([point(0), point(2500)]), { seed });
  const prepared = prepareRoute([point(0), point(100)]);
  const short = visibleRoute(prepared, { seed });
  const start = short.pts[0].d;
  const end = prepared.totalM - short.pts.at(-1).d;
  assert.equal(short.adjusted, true);
  assert.ok(short.hiddenM <= prepared.totalM * 0.4 + 1e-6);
  close(start / end, long.pts[0].d / (long.totalM - long.pts.at(-1).d));
  const visibleM = prepared.totalM - short.hiddenM;
  close(short.startFadeM, visibleM / 4);
  close(short.endFadeM, visibleM / 4);
  assert.ok(short.startFadeM + short.endFadeM < visibleM);

  const split = prepareRoute([point(0), point(350), { ...point(2200), segBreak: true }, point(2600)]);
  const visible = visibleRoute(split, { seed });
  const [first, last] = visible.segments;
  close(visible.startFadeM, (first.at(-1).d - first[0].d) * 0.25);
  close(visible.endFadeM, (last.at(-1).d - last[0].d) * 0.25);
  assert.equal(visible.segmentFades[0].endFadeM, 0);
  assert.equal(visible.segmentFades[1].startFadeM, 0);
  for (const options of [{ hideEndsM: 0, seed }, { hideAll: true, seed }]) {
    const route = visibleRoute(prepared, options);
    assert.equal(route.startFadeM, 0);
    assert.equal(route.endFadeM, 0);
  }
});

test('순환 경로를 여러 번 지나는 두 원으로 자르고 원을 가로지르는 선분도 남기지 않는다', () => {
  const pairs = [[0, 0], [0, 250], [300, 400], [500, 100], [150, 60], [-50, 30],
    [-330, 80], [-550, 400], [-250, 720], [0, 800], [220, 780], [430, 690],
    [450, 410], [170, 140], [-240, 50], [-500, 350], [-380, 620], [-180, 750], [0, 800]];
  const prepared = prepareRoute(pairs.map(([north, east]) => point(north, east)));
  const visible = visibleRoute(prepared);
  assert.equal(visible.adjusted, false);
  assert.equal(visible.segments.length, 4);
  assert.deepEqual(visible.pts, visible.segments.flat());
  let visibleM = 0;
  for (const [index, segment] of visible.segments.entries()) {
    if (index) assert.ok(segment[0].d > visible.segments[index - 1].at(-1).d);
    visibleM += segment.at(-1).d - segment[0].d;
    for (const [j, p] of segment.entries()) {
      const next = segment[j + 1] ?? p;
      for (let step = 0; step <= 10; step++) {
        const f = step / 10;
        const sample = { lat: p.lat + (next.lat - p.lat) * f, lon: p.lon + (next.lon - p.lon) * f };
        for (const center of [prepared.pts[0], prepared.pts.at(-1)]) {
          assert.ok(haversineM(center, sample) >= 200 - 1e-6);
        }
      }
    }
  }
  close(visible.hiddenM, prepared.totalM - visibleM);
});

test('반복 통과로 가린 길이 40%를 넘으면 반경을 줄이고 실제로 가린 거리를 기록한다', () => {
  const prepared = prepareRoute([0, 250, 350, 250, 0, -250, -350, -250, 0].map(m => point(m)));
  const visible = visibleRoute(prepared);
  assert.equal(visible.adjusted, true);
  assert.equal(visible.segments.length, 2);
  assert.ok(visible.hiddenM <= prepared.totalM * 0.4);
  close(visible.hiddenM, 560, 0.01);
});

test('반경 안만 반복한 경로는 그릴 길이 없음을 알린다', () => {
  const prepared = prepareRoute(Array.from({ length: 13 }, (_, i) => point(i % 2 ? 100 : 0)));
  const visible = visibleRoute(prepared);
  assert.equal(visible.hideAll, false);
  assert.equal(visible.allHidden, true);
  assert.deepEqual(visible.pts, []);
  assert.deepEqual(visible.segments, []);
  close(visible.hiddenM, prepared.totalM);
});

test('가리기를 끈 경로도 원본 기록의 구간 단절을 유지한다', () => {
  const prepared = prepareRoute([point(0), point(300), { ...point(700), segBreak: true }, point(1000)]);
  const visible = visibleRoute(prepared, { hideEndsM: 0 });
  assert.deepEqual(visible.segments, [prepared.pts.slice(0, 2), prepared.pts.slice(2)]);
  assert.equal(visible.hiddenM, 0);
  assert.equal(visible.startHidden, false);
  assert.equal(visible.endHidden, false);
});

test('기록 ID와 저장 중복 방지, 시간 없는 길의 입력 시간', () => {
  const startedAt = '2026-11-18T06:32:00+09:00';
  const run = buildRun({ source: 'gpx', startedAt, points: [point(0), point(500)], durationSec: 200 });
  assert.match(run.id, /^gpx-route-[\da-f]+$/);
  assert.equal(makeRunId('sample', 'park-loop-3km'), 'sample-park-loop-3km');
  assert.equal(run.durationSec, 200);
  assert.equal(run.route[0].t, null);
  const backing = new Map();
  const store = { get: key => backing.get(key), set: (key, value) => backing.set(key, value) };
  assert.deepEqual(addRunOnce(store, run), { added: true, run });
  assert.deepEqual(addRunOnce(store, { ...run, title: '다른 이름' }), { added: false, run });
  assert.strictEqual(backing.get('runs')[0], run);
  assert.equal(backing.get('runs').length, 1);
});

test('저장 후 다시 읽어 기록이 없으면 실패로 보고 같은 GPS 기록을 다시 저장할 수 있다', () => {
  const run = buildRun({ source: 'gps', startedAt: '2026-11-18T06:32:00+09:00', points: [point(0), point(500)] });
  let runs = [{ id: 'previous-run' }];
  const store = { get: () => runs, set() {} };
  const failure = addRunOnce(store, run);
  assert.equal(failure.added, false);
  assert.match(failure.error, /^저장 공간이 부족해서 저장하지 못했어요/);
  assert.deepEqual(runs, [{ id: 'previous-run' }]);
  store.set = () => { throw new Error('QuotaExceededError'); };
  assert.deepEqual(addRunOnce(store, run), failure);
  store.set = (_, value) => { runs = structuredClone(value); };
  assert.deepEqual(addRunOnce(store, run), { added: true, run });
  assert.deepEqual(runs, [{ id: 'previous-run' }, run]);
});

