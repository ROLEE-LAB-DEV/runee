import assert from 'node:assert/strict';
import test from 'node:test';
import * as engine from '../../../engine/index.js';
import { readRun, summaryValues } from '../../../engine/lib/runs.js';
import { battleSweatState } from '../../game/lib/data.js';
import { addRunOnce, buildRun, prepareRoute } from '../../run/lib/geo.js';
import { shareWeek } from '../../run/lib/share-history.js';
import { applyRunToStore, weeklyStreakFor } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { bodyInputKey, rebuildStoredBody } from '../growth-profile.js';
import { mergeRuns } from '../health-import.js';
import { STORE_VERSION } from '../migrate.js';
import { growthRun } from '../run-growth-replay.js';
import { consolidateStore } from '../run-merge.js';
import { store, STORAGE_LIMIT_CHARS } from '../store.js';

const now = new Date('2026-12-15T21:00:00+09:00');
const start = '2026-12-14T19:00:00+09:00';
const point = (m, t) => ({ lat: 37 + m / 111195.0802335, lon: 127, t });
const short = { id: 'next', startedAt: '2026-12-15T18:00:00+09:00', source: 'health',
  distanceM: 1500, durationSec: 600, applied: false };

function account(runs = [], joinedAt = '2026-12-07T09:00:00+09:00') {
  store.clearAll();
  store.set('app', { onboarded: true, storeVersion: STORE_VERSION });
  store.set('character', { name: '새벽', stage: 1 });
  store.set('profile', { joinedAt, userId: 'me' });
  store.set('gifts', { since: joinedAt, entries: [] });
  store.set('runs', runs);
}

function restore(at = now) {
  const backup = readBackup(JSON.stringify(makeBackup(store, { now: at })));
  store.clearAll();
  restoreBackup(store, engine, backup, { now: at });
}

const apply = id => applyRunToStore(store, engine, id, { now });
const daily = () => store.get('gifts').entries.filter(g => g.kind === 'daily').length;

for (const [metres, seconds, turn, sweat] of [[3000, 1080, 500, 15], [5000, 1800, 2500, 26]]) {
  test('① 1초 GPX를 줄여 저장해도 왕복 거리와 보상을 지킨다 ' + metres + 'm', () => {
    account();
    const points = Array.from({ length: seconds + 1 }, (_, t) =>
      point(turn - Math.abs(t * metres / seconds % (2 * turn) - turn), t));
    const run = buildRun({ source: 'gpx', startedAt: start, points });
    assert.ok(addRunOnce(store, run).added);
    const [saved] = store.get('runs');
    assert.ok(saved.route.length < points.length);
    const app = prepareRoute(saved.route);
    const distance = readRun(saved).distance;
    const result = apply(run.id);
    assert.deepEqual([Math.round(app.totalM), Math.round(distance), result.sweat, store.get('character').stage, daily()],
      [metres, metres, sweat, 2, 1]);
    assert.ok(Math.abs(distance - app.totalM * (6371000 / 6371008.8)) < 1e-6);
  });
}

function longHistory() {
  const route = Array.from({ length: 181 }, (_, i) => point(i * 5000 / 180, i * 10));
  return Array.from({ length: 600 }, (_, i) => ({
    id: 'r' + i, startedAt: new Date(Date.parse('2023-09-01T19:00:00+09:00') + i * 2 * 86400000).toISOString(),
    source: 'health', applied: true, distanceM: 5000, durationSec: 1800, route,
  }));
}

// 실제 저장소처럼 새 칸을 쓴 뒤 옛 칸을 지우는 동안의 사용량도 센다.
function storage(limit = STORAGE_LIMIT_CHARS) {
  const data = new Map();
  let peak = 0;
  return {
    get peak() { return peak; },
    resetPeak() { peak = 0; },
    get length() { return data.size; },
    key: i => [...data.keys()][i],
    getItem: key => data.get(key) ?? null,
    setItem(key, value) {
      const chars = [...data].reduce((n, [k, v]) => k === key ? n : n + k.length + v.length, key.length + value.length);
      peak = Math.max(peak, chars);
      if (chars > limit) throw new Error('quota ' + chars);
      data.set(key, value);
    },
    removeItem: key => data.delete(key),
  };
}

test('② 600개를 복원하고 다음 기록을 저장해도 한도 안이고 같은 구간을 다시 쓴다', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const backend = storage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: backend });
  account(longHistory(), '2023-08-01T09:00:00+09:00');
  restore(new Date('2026-12-22T12:00:00+09:00'));
  const used = store.usage().chars;
  backend.resetPeak();
  const runs = store.get('runs');
  store.set('runs', [...runs, short]);
  assert.equal(store.get('runs').length, 601);
  assert.ok(used < 200000, String(used));
  assert.ok(backend.peak < 400000, String(backend.peak));
  const first = growthRun(runs[0]);
  assert.equal(summaryValues(first.growthRoute).length, 362);
  assert.equal(growthRun(store.get('runs')[0]).growthRoute, first.growthRoute);
  // 새로 열어도 달별로 저장한 값이 한 자리까지 같다.
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { ...backend } });
  assert.deepEqual(store.get('runs')[0].pace, runs[0].pace);

  // 전부 다른 구간이면 함께 쓸 수 없다. 그래도 저장할 때 두 벌이 필요하지 않다.
  const distinct = runs.map((run, i) => {
    const td = summaryValues(run.pace);
    td[2] = 10;
    td[3] = 25 + i / 1000;
    return { ...run, pace: engine.growthRoute({ growthRoute: { v: 1, td } }) };
  });
  store.set('runs', distinct);
  backend.resetPeak();
  store.set('runs', [...store.get('runs'), short]);
  assert.ok(backend.peak < STORAGE_LIMIT_CHARS);
  assert.deepEqual(store.get('runs').at(-2).pace, distinct.at(-1).pace);
});

test('③ 앞쪽만 빠른 달리기는 복원 뒤에도 선물·이어 달리기·첫 공식 대결까지 같다', () => {
  const run = { ...short, startedAt: start, durationSec: 2700, distanceM: 3500,
    route: [point(0, 0), point(2850, 1350), point(3500, 2700)] };
  function play(backup) {
    account([run]);
    if (backup) restore();
    const result = apply(run.id);
    const state = battleSweatState({ store, engine }, now.toISOString(), 'me');
    const reward = engine.battleReward({ meId: 'me', todayCount: 0, ranRecently: state.ranRecently,
      weekPaid: state.weekPaid, weekOfficial: state.weekOfficial,
      result: { course: engine.COURSES[0], places: [{ id: 'me', rank: 1 }, { id: 'other', rank: 2 }] } });
    return [store.get('character').stage, result.sweat, daily(), weeklyStreakFor(store, engine, now).current,
      shareWeek(store, now).streak, reward.sweat];
  }
  const direct = play(false);
  assert.deepEqual(direct, [2, 16, 1, 1, 1, 5]);
  assert.deepEqual(play(true), direct);
});

test('⑧ 겹친 폰과 GPX 기록은 기본 백업 복원 후 다시 열어도 두 개다', () => {
  account();
  for (const [source, startedAt, seconds] of [['gps', start, 600], ['gpx', '2026-12-14T19:05:00+09:00', 1800]]) {
    const run = buildRun({ source, startedAt, durationSec: seconds, recordingMethod: 'active',
      points: [0, seconds / 2, seconds].map(t => point(t * 2.5, t)) });
    assert.ok(addRunOnce(store, run).added);
    assert.ok(apply(run.id).gains);
  }
  rebuildStoredBody(store, engine, now);
  const body = store.get('body');
  restore();
  assert.equal(store.get('runs').length, 2);
  consolidateStore(store);
  rebuildStoredBody(store, engine, now);
  assert.equal(store.get('runs').length, 2);
  assert.deepEqual(store.get('body'), body);
});

test('⑩ 반영한 워치에 다른 속도의 길이 다시 와도 첫 구간으로 센다', () => {
  account();
  const startedAt = '2026-12-12T19:00:00+09:00';
  const watch = metres => ({ platformId: 'watch', startedAt, durationSec: 1200, distanceM: 3600,
    recordingMethod: 'active', routePoints: Array.from({ length: 241 }, (_, i) => ({
      ...point(metres(i * 5), i * 5), ts: Date.parse(startedAt) + i * 5000, acc: 5,
    })) });
  const { ids } = mergeRuns(store, [watch(t => 3 * t)], { now });
  assert.ok(apply(ids[0]).gains);
  restore();
  const body = store.get('body');
  const pace = store.get('runs')[0].pace;
  mergeRuns(store, [watch(t => t <= 600 ? t * 4 : 2400 + (t - 600) * 2)], { now });
  assert.ok(store.get('runs')[0].route.length);
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), body);
  restore();
  assert.deepEqual(store.get('runs')[0].pace, pace);
  assert.deepEqual(store.get('body'), body);
});

for (const bad of [{ pace: 'bad' }, { growthBeforeRoute: {} },
  { growthBeforeRoute: { distanceM: 1500, durationSec: 1e100 } }, { pace: [[0, 0], [1, 100]] }]) {
  test('⑬ 기기에 남은 값이 망가져도 다음 기록을 반영한다 ' + JSON.stringify(bad), () => {
    const old = { ...short, id: 'old', startedAt: '2026-12-09T18:00:00+09:00', applied: true };
    account([old, short]);
    assert.ok(apply(short.id).gains);
    const body = store.get('body');
    account([{ ...old, ...bad }, short]);
    assert.ok(apply(short.id).gains);
    assert.deepEqual(store.get('body'), body);
  });
}

test('② 양 끝이 같아도 중간 속도가 바뀌면 몸을 다시 센다', () => {
  const run = { ...short, applied: true, pace: [[0, 0], [200, 500], [400, 500], [600, 500]] };
  account([run]);
  const key = bodyInputKey(store, engine, now);
  assert.equal(bodyInputKey(store, engine, now), key);
  store.set('runs', [{ ...run, pace: [[0, 0], [200, 650], [400, 350], [600, 500]] }]);
  assert.notEqual(bodyInputKey(store, engine, now), key);
});

test('② 함께 쓰던 구간의 첫 기록을 지워도 다른 달의 구간과 좌표가 남는다', () => {
  const pace = [[0, 0], [600, 1500.123456789]];
  const second = { ...short, applied: true, route: [point(0, 0), point(1500, 600)], pace };
  account([{ ...short, id: 'first:1', startedAt: '2026-11-30T18:00:00+09:00', pace }, second]);
  store.set('runs', store.get('runs').slice(1));
  assert.deepEqual(store.get('runs'), [{ ...second, pace: engine.growthRoute({ growthRoute: { v: 1, td: pace.flat() } }) }]);
});

test('⑬ 구간이 망가져도 좌표가 있으면 좌표로 센다', () => {
  const run = { ...short, applied: true, route: [point(0, 0), point(1350, 600)] };
  const expected = readRun(run).edges;
  for (const bad of [{ pace: 'bad' }, { growthBeforeRoute: {} }]) {
    assert.deepEqual(readRun(growthRun({ ...run, ...bad })).edges, expected);
  }
});
