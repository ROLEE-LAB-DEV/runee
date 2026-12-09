import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRun, displayStats, stageOf } from '../lib/engine-lite.js';

const body = { mastery: {}, training: {}, condition: 50 };
const run = (id, durationSec, options = {}) => ({
  id, startedAt: '2026-11-18T08:00:00+09:00', durationSec, distanceM: durationSec * 1000 / 400,
  source: 'gps', applied: false, ...options,
});

test('하루 60분 한도에서 이미 반영한 같은 날 시간을 한 번만 뺀다', () => {
  const before = run('morning', 3000, { applied: true });
  const result = applyRun(body, run('evening', 1800), [
    before, before, run('pending', 1200), run('yesterday', 600, {
      startedAt: '2026-11-17T23:58:00+09:00', applied: true,
    }),
  ]);
  assert.equal(result.capped.day, true);
  assert.deepEqual(result.gains, applyRun(body, run('short', 600)).gains);
  assert.ok(result.gains.cardio > 0);
  assert.equal(displayStats(result.body).cardio, 10 + result.gains.cardio);
  assert.equal(result.body.condition, 50);
  assert.deepEqual(body.mastery, {});
  assert.ok(result.reasons.some(reason => (reason.text ?? reason).includes('60분')));
});

test('하루 한도를 채웠거나 이미 적용한 기록은 성장량이 0이다', () => {
  const past = run('past', 3700, { applied: true });
  const capped = applyRun(body, run('now', 800), [past]);
  assert.equal(capped.capped.day, true);
  assert.ok(Object.values(capped.gains).every(value => value === 0));
  const duplicate = applyRun(body, { ...past, applied: false }, [past]);
  assert.equal(duplicate.capped.duplicate, true);
  assert.ok(Object.values(duplicate.gains).every(value => value === 0));
});

test('숙련 평균이 9단계 문턱(첫 달리기·2·5·8·12·16·22·30)에 닿을 때 외형 단계가 오른다', () => {
  for (const [average, stage] of [[0, 1], [0.005, 1], [0.01, 2], [1.9, 2], [2, 3], [5, 4], [8, 5], [12, 6], [16, 7], [22, 8], [29.9, 8], [30, 9]]) {
    const mastery = Object.fromEntries(Object.keys(displayStats(body)).map(key => [key, average]));
    assert.equal(stageOf({ ...body, mastery }), stage);
  }
});

