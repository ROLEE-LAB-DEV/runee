import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { readRun, summaryValues } from '../../../engine/lib/runs.js';
import { FAST_RULE } from '../../run/lib/fast-segments.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { STORE_VERSION } from '../migrate.js';
import { deleteRun } from '../run-delete.js';
import { growthRun, growthReplayOf } from '../run-growth-replay.js';
import { rebuildFromRuns, rebuildStoredBody, stageWithLookFloor } from '../growth-profile.js';

const profile = { joinedAt: '2026-11-30T09:00:00+09:00' };
const now = new Date('2026-12-01T12:00:00+09:00');
const point = (m, t) => ({ lat: 0, lon: m / 111195, t });
const run = {
  id: 'jump', startedAt: '2026-12-01T08:00:00+09:00', applied: true, source: 'health',
  activity: 'run', durationSec: 600, distanceM: 760,
  route: [0, 180, 360, 1860, 400, 580, 760].map((m, i) => point(m, i * 100)),
};
// 예전에 2단계가 열린 저장값은 그대로 쓴다(당시 300초 지점은 860m).
// 다시 읽을 길은 양쪽 모두 초속 10m가 넘도록 300초 지점만 1860m로 옮겼다.
const pace33 = [
  [0, 0], [100, 179.9998812538385], [200, 179.9998812538385],
  [300, 499.9996701495514], [400, 459.9996965375873],
  [500, 179.99988125383857], [600, 179.99988125383848],
];
const saved33 = { ...run, route: null, pace: pace33 };
const bodyOf = record => rebuildFromRuns(engine, [record], profile, now);
const before = bodyOf(saved33);
const after = bodyOf({ ...run, route: run.route.filter(p => p.t !== 300) });

function account(record = run, character = {}, body = before) {
  const data = { app: { onboarded: true, storeVersion: STORE_VERSION }, profile, body, runs: [record],
    character: { name: '새벽', stage: 2, stageEngine: 'runee-engine/3.3', ...character } };
  return {
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set(key, value) {
      if (value === undefined) delete data[key];
      else data[key] = structuredClone(value);
    },
    keys: () => Object.keys(data),
    transaction(fn) { return fn(this); },
  };
}

function restore(store) {
  const saved = readBackup(JSON.stringify(makeBackup(store, { now })));
  const restored = account();
  restoreBackup(restored, engine, saved, { now });
  return restored;
}

for (const version of ['3.3', '3.2']) {
  test(version + '에서 3.4로 올리면 저장된 2단계만 지키고 능력치는 다시 센다', () => {
    const store = account(run, { stageEngine: 'runee-engine/' + version });
    assert.equal(before.visibleStage, 2);
    assert.equal(after.visibleStage, 1);
    assert.notDeepEqual(engine.displayStats(before), engine.displayStats(after));
    rebuildStoredBody(store, engine, now);
    const ch = store.get('character');
    assert.equal(ch.stageEngine, engine.VERSION);   // 3.5부터는 지금 판(2026-12-18)
    assert.deepEqual(ch.lookFloor, { stage: 2, day: before.asOf });
    assert.equal(ch.stage, 2);
    assert.equal(stageWithLookFloor(engine, store.get('body'), ch, [run], profile, now), 2);
    assert.deepEqual(store.get('body'), after);
    rebuildStoredBody(store, engine, now);
    assert.deepEqual(store.get('character'), ch);
  });
}

test('3.3에서 이미 둔 바닥은 날짜도 그대로 둔다', () => {
  const lookFloor = { stage: 3, day: '2026-11-30' };
  const store = account(run, { stage: 3, lookFloor });
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('character').lookFloor, lookFloor);
  assert.equal(store.get('character').stage, 3);
  assert.deepEqual(store.get('body'), after);
});

test('옛 단계 바닥과 3.3 바닥이 함께 있으면 높은 쪽 하나만 쓴다', () => {
  const store = account(run, { stage: 4, stageFloor: 3, lookFloor: { stage: 4, day: '2026-11-30' } });
  rebuildStoredBody(store, engine, now);
  const ch = store.get('character');
  assert.equal(ch.stageFloor, 4);
  assert.equal(ch.stage, 4);
  assert.equal(ch.lookFloor, undefined);
  assert.deepEqual(store.get('body'), after);
});

test('튐 없는 기록은 판을 올려도 바닥이 생기지 않는다', () => {
  const straight = { ...run, distanceM: 1500, route: run.route.map((p, i) => point(i * 250, p.t)) };
  const body = bodyOf(straight);
  const store = account(straight, {}, body);
  rebuildStoredBody(store, engine, now);
  assert.equal(store.get('character').stage, 2);
  assert.equal(store.get('character').lookFloor, undefined);
  assert.deepEqual(store.get('body'), body);
});

test('튄 점을 뺀 시각과 거리가 백업과 삭제 뒤에도 짝을 이룬다', () => {
  const store = account();
  rebuildStoredBody(store, engine, now);
  const restored = restore(store);
  const [saved] = restored.get('runs');
  assert.deepEqual(summaryValues(saved.pace).filter((_, i) => i % 2 === 0), [0, 100, 200, 400, 500, 600]);
  assert.deepEqual(readRun(growthRun(saved)).edges, readRun(run).edges);
  assert.deepEqual(restored.get('body'), after);
  for (const s of [store, restored]) {
    deleteRun(s, run.id, now);
    assert.deepEqual(s.get('deletedRuns')[0].pace, saved.pace);
    assert.deepEqual(restore(s).get('body'), after);
  }
});

test('3.3 백업과 지운 기록에 좌표가 없으면 저장한 구간을 다시 거르지 않는다', () => {
  const store = restore(account(saved33));
  assert.deepEqual(summaryValues(store.get('runs')[0].pace), pace33.flat());
  assert.deepEqual(store.get('body'), before);
  deleteRun(store, run.id, now);
  const restored = restore(store);
  assert.deepEqual(summaryValues(restored.get('deletedRuns')[0].pace), pace33.flat());
  assert.deepEqual(restored.get('body'), before);
});

test('차량을 한 번 뺀 뒤 300m가 넘는 양쪽 달리기는 백업에도 남는다', () => {
  const car = { ...run, durationSec: 1200, elapsedSec: 1400, distanceM: 3000,
    fastRule: FAST_RULE, fastSec: 200, fastSegments: [{ from: 600, to: 800 }],
    route: [point(0, 0), point(1800, 600), point(4800, 800), point(6000, 1400)] };
  const input = readRun(growthRun(car));
  assert.ok(Math.abs(input.distance - 3000) < 1e-6);
  assert.equal(input.edges.filter(e => e.distance > 300).length, 2);
  const saved = { id: car.id, ...growthReplayOf(car) };
  assert.deepEqual(readRun(growthRun(saved)).edges, input.edges);
  assert.deepEqual(bodyOf(saved), bodyOf(car));
});
