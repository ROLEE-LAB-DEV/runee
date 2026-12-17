import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRuns, toRun } from '../health-import.js';
import { consolidate } from '../run-merge.js';
import { isWaitingRun } from '../run-eligibility.js';
import { runTotals } from '../record-summary.js';
import { displayRunTiming } from '../fast-baseline.js';
import { growthRun } from '../run-growth-replay.js';
import { runDisplayDistanceM } from '../../run/lib/auto-pause.js';
import { addRunOnce, buildRun } from '../../run/lib/geo.js';
import { fastTrackPoints } from '../../run/lib/track.js';

const start = Date.parse('2026-12-12T10:00:00Z');
const at = sec => new Date(start + sec * 1000).toISOString();
const watch = { platformId: 'watch', startedAt: at(0), durationSec: 2500, distanceM: 6000, recordingMethod: 'active' };
const phone = (id, sec) => ({
  id, startedAt: at(sec), source: 'gps', recordingMethod: 'active', durationSec: 1200, distanceM: 3000,
  route: [{ lat: 37, lon: 127, t: 0 }, { lat: 37.027, lon: 127, t: 1200 }], applied: true, appliedAt: at(sec + 1200),
});
function memory(runs = []) {
  const data = { app: { onboarded: true }, profile: { joinedAt: at(-86400) }, runs,
    history: runs.filter(r => r.applied).map(r => ({ runId: r.id })) };
  return { get: key => data[key], set: (key, value) => { data[key] = value; } };
}

function route(phases) {
  let sec = 0, meters = 0;
  const point = () => ({ lat: 37 + meters / 111195.0802335, lon: 127, ts: start + sec * 1000, acc: 5 });
  const points = [point()];
  for (const [duration, speed, interval] of phases) {
    for (let i = 0; i < duration; i += interval) {
      sec += interval;
      meters += speed * interval;
      points.push(point());
    }
  }
  return points;
}

for (const withRoute of [false, true]) {
  test('3번 ' + (withRoute ? '경로 있는' : '경로 없는') + ' 워치 6km를 가져와도 반영한 폰 3km 두 건을 유지한다', () => {
    const store = memory([phone('b', 1300), phone('a', 0)]);
    const item = { ...watch, routePoints: withRoute ? route([[2500, 2.4, 10]]) : null };
    const result = mergeRuns(store, [item]);
    assert.equal(runTotals(store.get('runs')).totalDistance, 6000);
    assert.deepEqual(store.get('runs').map(r => r.id), ['b', 'a']);
    assert.deepEqual(store.get('history'), [{ runId: 'b' }, { runId: 'a' }]);
    assert.ok(store.get('runs').every(r => r.applied && !isWaitingRun(r)));
    assert.equal(result.merged, 1);
    assert.deepEqual(result.ids, []);
    assert.equal(mergeRuns(store, [item]).merged, 0);
    assert.equal(runTotals(store.get('runs')).totalDistance, 6000);
  });
}

test('3번 세 구간 중 아직 반영하지 않은 구간만 보상 대상으로 남긴다', () => {
  const parts = [phone('a', 0), phone('b', 1300), phone('c', 2600)];
  parts[1].applied = false;
  delete parts[1].appliedAt;
  const long = toRun({ ...watch, durationSec: 3800, distanceM: 9000 });
  const out = consolidate([long, ...parts]);
  assert.equal(runTotals(out.runs).totalDistance, 9000);
  assert.deepEqual(out.runs.filter(r => isWaitingRun(r)).map(r => r.id), ['b']);
  const paid = consolidate([...parts, { ...long, applied: true }]);
  assert.equal(runTotals(paid.runs).totalDistance, 9000);
  assert.ok(!paid.runs.some(r => isWaitingRun(r)));
});

const late = { ...watch, platformId: 'lateroute', durationSec: 1200, distanceM: 4400 };
const withPath = { ...late, routePoints: route([[1000, 3, 10], [200, 7, 5]]) };

test('7번 반영 전 워치에 경로가 붙으면 상세와 누적 모두 3km 1000초가 된다', () => {
  const store = memory();
  mergeRuns(store, [late]);
  const [before] = store.get('runs');
  store.set('runs', [{ ...before, pending: true, mergedFrom: [{ id: 'other' }] }]);
  assert.equal(mergeRuns(store, [withPath]).updated, 1);
  const [saved] = store.get('runs');
  const timing = displayRunTiming(saved, store);
  assert.equal(Math.round(saved.distanceM), 3000);
  assert.equal(saved.durationSec, 1000);
  assert.equal(saved.id, before.id);
  assert.equal(saved.pending, true);
  assert.deepEqual(saved.mergedFrom, [{ id: 'other' }]);
  assert.equal(runDisplayDistanceM(saved, timing), saved.distanceM);
  assert.equal(timing.movingSec, saved.durationSec);
  assert.equal(runTotals([saved]).totalDistance, saved.distanceM);
  assert.deepEqual(saved.fastSegments, [{ from: 1000, to: 1200 }]);
  assert.equal(saved.rawDistanceM, 4400);
  assert.equal(saved.elapsedSec, 1200);
  assert.equal(mergeRuns(store, [withPath]).updated, 0);
  assert.deepEqual(store.get('runs'), [saved]);
});

test('7번 이미 반영한 워치에는 경로를 채우고 성장에 쓰는 거리와 시간은 그대로 둔다', () => {
  const paid = { ...toRun(late), applied: true, appliedAt: at(1200) };
  const store = memory([paid]);
  assert.deepEqual(mergeRuns(store, [withPath]).ids, []);
  const [saved] = store.get('runs');
  assert.ok(saved.route?.length);
  assert.deepEqual(growthRun(saved), paid);
});

test('③ 전부 차량인 GPS와 같은 워치 기록은 성장과 선물에 쓰지 않는다', async () => {
  const { applyRunToStore } = await import('../app.js');
  const engine = await import('../../../engine/index.js');
  const store = memory();
  store.transaction = fn => fn(store);
  const gps = buildRun({ source: 'gps', recordingMethod: 'active', startedAt: at(0),
    points: fastTrackPoints(route([[600, 5, 30]])), durationSec: 600, elapsedSec: 600 });
  assert.equal(addRunOnce(store, gps).added, true);
  assert.equal(gps.fastSec, 600);
  assert.equal(Math.round(gps.rawDistanceM), 3000);
  const item = { ...watch, durationSec: 600, distanceM: 3000 };
  const result = mergeRuns(store, [item]);
  assert.deepEqual(result.ids, []);
  const [saved] = store.get('runs');
  assert.equal(saved.id, gps.id);
  assert.deepEqual([saved.distanceM, saved.durationSec, saved.fastSec], [0, 0, 600]);
  assert.equal(isWaitingRun(saved), false);
  assert.equal(applyRunToStore(store, engine, saved.id, { now: new Date(at(700)) }), null);
  assert.deepEqual(store.get('history'), []);
  assert.equal(store.get('gifts'), undefined);
  assert.equal(store.get('wallet'), undefined);
  // 워치 오차는 허용하되 원래 거리나 시간이 크게 다르면 정상 워치를 살린다.
  for (const [distanceM, durationSec, keepGps] of [[2980, 599, true], [1800, 600, false], [3000, 1200, false]]) {
    const other = toRun({ ...item, distanceM, durationSec });
    assert.equal(consolidate([other, gps]).runs[0].id, keepGps ? gps.id : other.id);
  }
  const copy = toRun(item), real = toRun({ ...item, platformId: 'watch2', distanceM: 1600 });
  for (const runs of [[gps, copy, real], [gps, real, copy], [real, copy, gps]]) {
    assert.deepEqual(consolidate(runs).runs.map(r => r.id), [real.id]);
  }
});

test('④ 워치 6km 두 건을 함께 가져와도 폰 3km 두 건과 성장 내역을 유지한다', () => {
  for (const withRoute of [false, true]) {
    const a = { ...watch, platformId: 'A', routePoints: withRoute ? route([[2500, 2.4, 10]]) : null };
    const b = { ...watch, platformId: 'B', durationSec: 2499 };
    for (const items of [[a, b], [b, a]]) {
      const store = memory([phone('a', 0), phone('b', 1300)]);
      const result = mergeRuns(store, items);
      const runs = store.get('runs');
      assert.equal(runTotals(runs).totalDistance, 6000);
      assert.deepEqual(runs.map(r => r.id), ['a', 'b']);
      assert.deepEqual(store.get('history'), [{ runId: 'a' }, { runId: 'b' }]);
      assert.ok(runs.every(r => r.applied && !isWaitingRun(r)));
      assert.equal(result.merged, 2);
      assert.deepEqual(result.ids, []);
      assert.deepEqual(store.get('mergedRuns').map(m => m.into), ['a', 'a']);
      assert.equal(mergeRuns(store, items).merged, 0);
    }
  }
});
