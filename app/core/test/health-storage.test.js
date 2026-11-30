import test from 'node:test';
import assert from 'node:assert/strict';
import { importHealthRuns, mergeRuns, toRun } from '../health-import.js';
import { resultText } from '../health-ui.js';
import { SLIM_FROM_POINTS } from '../../run/lib/geo.js';
import { slimRoute } from '../../run/lib/route-slim.js';

const now = new Date('2026-11-30T00:00:00Z');
const workout = {
  startedAt: '2026-11-25T00:00:00Z',
  durationSec: 600,
  distanceM: 1800,
  workoutType: 'running',
  avgHeartRate: 150,
  recordingMethod: 'active',
  platformId: 'watch-1',
};
const routeOf = length => Array.from({ length }, (_, i) => ({
  lat: 37 + i * 0.00003, lon: 127, ts: Date.parse(workout.startedAt) + i * 1000, acc: 6,
}));

function limitedStore(limit = Infinity) {
  let data = new Map();
  return {
    limit, writes: 0,
    get: key => structuredClone(data.get(key)),
    transaction(change) {
      const draft = new Map(data);
      let changed = false;
      const result = change({
        get: key => structuredClone(draft.get(key)),
        set(key, value) { draft.set(key, structuredClone(value)); changed = true; },
      });
      if (changed) {
        this.writes++;
        if (JSON.stringify([...draft]).length > this.limit) throw new DOMException('저장 공간 부족', 'QuotaExceededError');
        data = draft;
      }
      return result;
    },
  };
}

test('긴 워치 경로는 처음 넣을 때와 기존 기록에 채울 때 모두 줄여 저장한다', () => {
  const item = { ...workout, routePoints: routeOf(SLIM_FROM_POINTS + 41) };
  const original = toRun(item).route;
  assert.ok(original.length > SLIM_FROM_POINTS);

  for (const backfill of [false, true]) {
    const store = limitedStore();
    if (backfill) mergeRuns(store, [workout], { now });
    const result = mergeRuns(store, [item], { now });
    const [saved] = store.get('runs');
    assert.deepEqual(saved.route, slimRoute(original));
    assert.ok(saved.route.length < original.length);
    assert.equal(result.routesDropped, 0);
    assert.equal(result.added, backfill ? 0 : 1);
    assert.equal(result.updated, backfill ? 1 : 0);
  }
});

test('저장 한도에 닿으면 워치 요약을 남기고 빠진 길의 수를 알린다', () => {
  const store = limitedStore(1200);
  const items = [
    { ...workout, routePoints: routeOf(40) },
    { ...workout, platformId: undefined, startedAt: '2026-11-26T00:00:00Z', routePoints: routeOf(40) },
    { ...workout, platformId: 'watch-3', startedAt: '2026-11-27T00:00:00Z' },
  ];
  const result = mergeRuns(store, items, { now });
  assert.equal(store.writes, 2);
  assert.equal(result.added, 3);
  assert.equal(result.routesDropped, 2);
  assert.deepEqual(store.get('runs'), items.map(item => ({ ...toRun(item), route: null, past: true })));
  assert.match(resultText(result, false), /기록은 저장됐어요\. 공간이 모자라 달린 길 2개는 빠졌어요\./);
});

test('공간을 비우고 다시 가져오면 워치 ID가 있든 없든 같은 기록에 길을 채운다', () => {
  for (const platformId of [workout.platformId, undefined]) {
    const store = limitedStore(700);
    const item = { ...workout, platformId, routePoints: routeOf(40) };
    assert.equal(mergeRuns(store, [item], { now }).routesDropped, 1);
    const [saved] = store.get('runs');
    assert.equal(saved.route, null);
    assert.equal(saved.id, toRun({ ...item, routePoints: null }).id);

    store.limit = Infinity;
    const result = mergeRuns(store, [item], { now });
    assert.equal(result.added, 0);
    assert.equal(result.updated, 1);
    assert.equal(result.routesDropped, 0);
    assert.deepEqual(store.get('runs'), [{ ...saved, route: toRun(item).route }]);
  }
});

test('기존 워치 기록에 길을 채울 공간이 없으면 요약은 그대로 둔다', () => {
  const store = limitedStore(700);
  mergeRuns(store, [workout], { now });
  const before = structuredClone(store.get('runs'));
  const result = mergeRuns(store, [{ ...workout, routePoints: routeOf(40) }], { now });
  assert.deepEqual(store.get('runs'), before);
  assert.equal(result.updated, 0);
  assert.equal(result.routesDropped, 1);
  assert.ok(resultText(result, true).startsWith('기록은 저장됐어요.'));
});

test('공간이 모자라도 경로를 채운 1.8km와 겹치는 5km 기록은 같은 ID와 거리로 남는다', () => {
  const items = [
    { ...workout, routePoints: routeOf(40) },
    { ...workout, platformId: 'watch-5k', distanceM: 5000, durationSec: 1500, routePoints: routeOf(40) },
  ];
  const results = [Infinity, 1700].map(limit => {
    const store = limitedStore(limit);
    mergeRuns(store, [workout], { now });
    const result = mergeRuns(store, items, { now });
    return { result, runs: store.get('runs'), writes: store.writes };
  });
  const [full, retry] = results;
  const summaries = runs => runs.map(({ id, distanceM }) => ({ id, distanceM }));
  assert.deepEqual(summaries(full.runs), items.map(item => ({ id: toRun(item).id, distanceM: item.distanceM })));
  assert.deepEqual(summaries(retry.runs), summaries(full.runs));
  assert.ok(full.runs.every(run => run.route?.length > 0));
  assert.ok(retry.runs.every(run => run.route === null));
  assert.equal(retry.result.merged, full.result.merged);
  assert.equal(retry.result.routesDropped, 2);
  assert.equal(retry.writes, 3);
});

function watchEnv() {
  return {
    readHeartRate: false,
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      registerPlugin: () => ({
        queryWorkouts: async () => ({
          workouts: [{
            platformId: workout.platformId,
            workoutType: workout.workoutType,
            startDate: workout.startedAt,
            endDate: '2026-11-25T00:10:00Z',
            duration: workout.durationSec,
            totalDistance: workout.distanceM,
            recordingMethod: workout.recordingMethod,
            route: routeOf(40).map(({ ts, ...point }) => ({ ...point, t: ts })),
          }],
        }),
      }),
    },
  };
}

test('워치 요약만으로도 저장 한도를 넘으면 오류를 전하고 일부도 저장하지 않는다', async () => {
  const store = limitedStore(100);
  const result = await importHealthRuns({ store }, { env: watchEnv(), weeks: 8, now: now.getTime() });
  assert.deepEqual(result, { error: '저장 공간 부족' });
  assert.equal(store.writes, 2);
  assert.equal(store.get('runs'), undefined);
});

test('요약을 저장한 뒤 성장 반영에 공간이 모자라도 가져온 결과를 알린다', async () => {
  const store = limitedStore(700);
  store.transaction(draft => {
    draft.set('app', { onboarded: true });
    draft.set('profile', { joinedAt: '2026-11-01T00:00:00Z' });
  });
  const ctx = {
    store,
    applyRun: id => store.transaction(draft => draft.set('history', [{ runId: id, extra: 'x'.repeat(700) }])),
  };
  const result = await importHealthRuns(ctx, { env: watchEnv(), weeks: 8, now: now.getTime() });
  assert.equal(store.writes, 4);
  assert.equal(result.added, 1);
  assert.equal(result.routesDropped, 1);
  assert.equal(result.applied, 0);
  assert.equal(result.applyDeferred, true);
  assert.equal(store.get('runs')[0].applied, false);
  assert.equal(store.get('runs')[0].route, null);
  assert.equal(store.get('history'), undefined);
});

test('길까지 저장하고 성장 반영에서만 공간이 모자라면 홈에서 반영하도록 안내한다', async () => {
  const store = limitedStore(20_000);
  store.transaction(draft => {
    draft.set('app', { onboarded: true });
    draft.set('profile', { joinedAt: '2026-11-01T00:00:00Z' });
  });
  const ctx = {
    store,
    applyRun: id => store.transaction(draft => draft.set('history', [{ runId: id, extra: 'x'.repeat(store.limit) }])),
  };
  const result = await importHealthRuns(ctx, { env: watchEnv(), weeks: 8, now: now.getTime() });
  assert.equal(result.error, undefined);
  assert.equal(result.added, 1);
  assert.equal(result.routesDropped, 0);
  assert.equal(result.applied, 0);
  assert.equal(result.applyDeferred, true);
  assert.ok(store.get('runs')[0].route?.length > 0);
  assert.equal(store.get('runs')[0].applied, false);
  assert.equal(store.get('history'), undefined);
  assert.ok(resultText(result, true).endsWith('기록은 저장됐어요. 공간을 비운 뒤 홈에서 성장에 반영할 수 있어요.'));
});
