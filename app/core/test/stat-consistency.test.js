import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { engineOptions, rebuildStoredBody, withGrowthStart } from '../growth-profile.js';
import { store } from '../store.js';
import { playerData } from '../../game/lib/data.js';
import { growthMomentValues } from '../../run/lib/growth-moment.js';

const now = new Date('2026-11-30T20:00:00+09:00');
const profile = withGrowthStart({
  joinedAt: '2026-11-30T12:00:00+09:00',
  onboarding: { lean: { cardio: 0.17, tempo: 0.22, endurance: 0.26, sprint: 0.19, legs: 0.16 } },
});
const fiveStats = stats => engine.STAT_KEYS.map(key => stats[key]);

for (const [label, startedAt] of [
  ['이미 끝난 기록', '2026-11-30T19:35:00+09:00'],
  ['끝이 20분 미래인 기록', '2026-11-30T20:00:00+09:00'],
]) {
  test(`3km ${label}: 성장 결과·홈·성장·대결과 다시 열기의 능력치 다섯 개가 같다`, t => {
    store.clearAll();
    t.after(() => store.clearAll());
    store.set('app', { onboarded: true });
    store.set('profile', profile);
    store.set('character', { id: 'me', name: '새벽바람', stage: 1 });
    store.set('runs', [{ id: 'training', startedAt, distanceM: 3000, durationSec: 1200, source: 'gpx' }]);
    rebuildStoredBody(store, engine, now);
    const before = engine.displayStats(store.get('body'));
    assert.equal(fiveStats(before).reduce((sum, value) => sum + value, 0), 55);
    assert.ok(new Set(fiveStats(before)).size > 1);

    const result = applyRunToStore(store, engine, 'training');
    assert.ok(Object.values(result.gains).some(gain => gain > 0));
    const body = store.get('body');
    const stats = engine.displayStats(body); // 홈과 성장의 화면 값
    const moment = growthMomentValues(engine, body, result.gains);
    for (const key of engine.STAT_KEYS) {
      assert.equal(moment[key].total, stats[key], key);
      assert.equal(moment[key].before.toFixed(1), before[key].toFixed(1), key);
    }
    assert.deepEqual(fiveStats(playerData({ store, engine }).me.stats), fiveStats(stats));

    rebuildStoredBody(store, engine, now);
    assert.deepEqual(fiveStats(engine.displayStats(store.get('body'))), fiveStats(stats));
    assert.deepEqual(fiveStats(playerData({ store, engine }).me.stats), fiveStats(stats));
  });
}

test('성장 다시 계산 기준 시각은 반영 대기·가입 전·견본·걷기 기록으로 늦춰지지 않는다', t => {
  store.clearAll();
  t.after(() => store.clearAll());
  store.set('app', { onboarded: true });
  store.set('profile', profile);
  const run = { id: 'real', startedAt: '2026-11-30T19:35:00+09:00', distanceM: 3000, durationSec: 1200, source: 'gpx', applied: true };
  const later = { ...run, startedAt: '2026-12-01T07:00:00+09:00' };
  store.set('runs', [
    run, { ...later, id: 'waiting', applied: false },
    { ...later, id: 'sample', source: 'sample' },
    { ...later, id: 'walk', activity: 'walk' },
    { ...later, id: 'cadence', runCadenceShare: 0.1 },
    { ...later, id: 'manual', recordingMethod: 'manual' },
    { ...later, id: 'baseline', past: true, applied: false },
  ]);
  rebuildStoredBody(store, engine, now);
  const expected = engine.rebuildBody([run], engineOptions(profile, now));
  assert.deepEqual(engine.displayStats(store.get('body')), engine.displayStats(expected));
  assert.equal(store.get('body').asOf, expected.asOf);
});

test('결과 창의 간이 계산은 시작 몫과 현재 기본기를 쓰고 옛 몸의 값도 읽는다', () => {
  const body = { start: { cardio: 1.2 }, base: { cardio: 2 }, mastery: { cardio: 4 }, training: { cardio: 0.3 } };
  assert.deepEqual(growthMomentValues(null, body, { cardio: 0.5 }).cardio, { total: 13.5, before: 13 });
  assert.deepEqual(growthMomentValues(null, { mastery: body.mastery, training: body.training }).cardio,
    { total: 14.3, before: 14.3 });
});
