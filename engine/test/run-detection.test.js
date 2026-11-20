import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRun, newBody, rebuildBody, RUN_CADENCE_MIN_SHARE, RUN_CADENCE_SPM, STAT_KEYS } from '../index.js';

// 달리기 판정 세 겹: ① 종류 ② 기록 방식 ③ 달리는 발걸음의 몫. 값이 없는 겹은 건너뛴다.
// 빠른 걸음(시속 6km)을 "달리기"로 켜고 걸은 30분: 속도만으로는 달리기로 읽힌다.
const brisk = (extra = {}) => ({ id: 'brisk', startedAt: '2026-11-17T08:00:00+09:00', durationSec: 1800, distanceM: 3000,
  source: 'health', zones: [30, 0, 0, 0, 0], ...extra });
const now = { now: '2026-11-17T09:00:00+09:00' };
const zero = Object.fromEntries(STAT_KEYS.map((key) => [key, 0]));

test('값을 주지 않으면 예전과 같다(빠른 걸음도 달리기로 읽힌다)', () => {
  const plain = applyRun(newBody(), brisk(), [], now);
  assert.ok(plain.recognized.load > 0);
  for (const extra of [{ activity: 'run' }, { activity: 'treadmill' }, { recordingMethod: 'active' }, { recordingMethod: 'auto' },
    { recordingMethod: 'unknown' }, { runCadenceShare: 1 }, { runCadenceShare: RUN_CADENCE_MIN_SHARE }, { runCadenceShare: null }]) {
    assert.deepEqual(applyRun(newBody(), brisk(extra), [], now).body, plain.body, JSON.stringify(extra));
  }
  assert.equal(RUN_CADENCE_SPM, 140);
});

test('① 종류: 달리기·러닝머신이 아닌 운동은 성장에 넣지 않는다', () => {
  const other = applyRun(newBody(), brisk({ activity: 'other' }), [], now);
  assert.equal(other.recognized.load, 0);
  assert.equal(other.rewards.sweat, 0);
  assert.deepEqual(other.gains, zero);
  assert.deepEqual(other.reasons.map((reason) => reason.code), ['activity-other']);
  assert.deepEqual(applyRun(newBody(), brisk({ activity: 'walk' }), [], now).reasons.map((reason) => reason.code), ['activity-walk']);
});

test('② 기록 방식: 손으로 넣은 기록은 source가 무엇이든 성장에 넣지 않는다', () => {
  const manual = applyRun(newBody(), brisk({ recordingMethod: 'manual' }), [], now);
  assert.equal(manual.capped.manual, true);
  assert.equal(manual.recognized.load, 0);
  assert.equal(manual.rewards.sweat, 0);
  assert.deepEqual(manual.body, rebuildBody([], now));
});

test('③ 발걸음: 달리는 발걸음이 거의 없으면 "달리기"로 켠 기록도 걸음으로 본다', () => {
  const walked = applyRun(newBody(), brisk({ activity: 'run', runCadenceShare: 0.05 }), [], now);
  assert.equal(walked.recognized.load, 0);
  assert.equal(walked.rewards.sweat, 0);
  assert.deepEqual(walked.gains, zero);
  assert.deepEqual(walked.reasons, [{ code: 'cadence-walk', text: '걸음에 가까운 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }]);
  // 도장 날(쉼을 세는 기준)에도 들지 않는다: 28일 넘게 이런 기록만 있으면 쉰 것과 같다
  const ran = Array.from({ length: 12 }, (_, i) => brisk({ id: 'ran-' + i, startedAt: '2026-08-' + String(3 + i * 2).padStart(2, '0') + 'T07:00:00+09:00',
    distanceM: 4500, zones: [5, 20, 5, 0, 0] }));
  const walks = Array.from({ length: 20 }, (_, i) => brisk({ id: 'walk-' + i, runCadenceShare: 0,
    startedAt: new Date(Date.parse('2026-09-01T08:00:00+09:00') + i * 3 * 86_400_000).toISOString() }));
  const late = { now: '2026-11-17T09:00:00+09:00' };
  assert.deepEqual(rebuildBody([...ran, ...walks], late), rebuildBody(ran, late));
});

test('③ 달리다 걷다 하는 초보의 기록(달리는 발걸음 3분의 1)은 그대로 달리기다', () => {
  const plain = applyRun(newBody(), brisk(), [], now);
  const intervals = applyRun(newBody(), brisk({ runCadenceShare: 0.33 }), [], now);
  assert.deepEqual(intervals.body, plain.body);
  assert.deepEqual(intervals.reasons, plain.reasons);
});

test('잘못된 발걸음 몫은 받지 않는다', () => {
  for (const runCadenceShare of [-0.1, 1.2, NaN, '0.5']) {
    assert.throws(() => rebuildBody([brisk({ runCadenceShare })], now), RangeError);
  }
});
