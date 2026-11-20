import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growthBattery, rebuildBody, weeklyStreak } from '../index.js';

// 하루·주의 경계는 한 곳(lib/dates.js)에서 정한다. 기본은 한국 시간이고, options.utcOffsetMinutes 나 기록의 utcOffsetMinutes 로 바꾼다.
// 2026-03-01(일) 15:30 UTC = 한국 3월 2일(월) 00:30
const run = (extra = {}) => ({ id: 'tz-1', startedAt: '2026-03-01T15:30:00+00:00', durationSec: 1500, distanceM: 3750,
  zones: [2, 20, 3, 0, 0], source: 'health', ...extra });
const earlier = { id: 'tz-0', startedAt: '2026-02-25T06:00:00+09:00', durationSec: 1500, distanceM: 3750, zones: [2, 20, 3, 0, 0], source: 'health' };

test('시간대를 주지 않으면 한국 시간이고, 540분을 준 것과 같다', () => {
  const runs = [earlier, run()];
  const now = '2026-03-08T12:00:00+09:00';
  assert.deepEqual(rebuildBody(runs, { now }), rebuildBody(runs, { now, utcOffsetMinutes: 540 }));
  assert.deepEqual(weeklyStreak(runs, { now }), weeklyStreak(runs, { now, utcOffsetMinutes: 540 }));
  assert.equal(weeklyStreak(runs, { now }).weekStart, '2026-03-02');
  assert.equal(weeklyStreak(runs, { now }).thisWeekRan, true);          // 한국에서는 월요일 새벽 달리기
});

test('이용자의 시간대를 바꾸면 하루와 주의 경계가 따라 바뀐다', () => {
  const runs = [earlier, run()];
  const utc = weeklyStreak(runs, { now: '2026-03-08T03:00:00+00:00', utcOffsetMinutes: 0 });
  assert.equal(utc.weekStart, '2026-03-02');
  assert.equal(utc.thisWeekRan, false);                                 // UTC에서는 지난주 일요일 달리기
  assert.equal(utc.current, 1);
  // 날짜만 주면 그 시간대의 하루 전체를 본다
  assert.ok(growthBattery(runs, { now: '2026-03-01', utcOffsetMinutes: 0 }).todayMinutes > 0);
  assert.equal(growthBattery(runs, { now: '2026-03-01' }).todayMinutes, 0);
  assert.ok(growthBattery(runs, { now: '2026-03-02' }).todayMinutes > 0);
  assert.equal(growthBattery(runs, { now: '2026-03-01', utcOffsetMinutes: 0 }).resetsAt, '2026-03-02T00:00:00.000Z');
  assert.equal(growthBattery(runs, { now: '2026-03-02' }).resetsAt, '2026-03-02T15:00:00.000Z');
});

test('기록에 시간대가 적혀 있으면 그 기록의 날짜는 그것으로 정한다(이사·여행 뒤에도 지난 주가 바뀌지 않는다)', () => {
  const stamped = [earlier, run({ utcOffsetMinutes: 0 })];
  const now = '2026-03-08T12:00:00+09:00';
  const korea = weeklyStreak(stamped, { now });
  assert.equal(korea.thisWeekRan, false);                               // 기록은 UTC의 일요일로 남는다
  assert.deepEqual(weeklyStreak(stamped, { now, utcOffsetMinutes: -480 }).totalWeeks, korea.totalWeeks);
  assert.equal(rebuildBody(stamped, { now }).asOf, '2026-03-08');
});

test('잘못된 시간대는 받지 않는다', () => {
  for (const utcOffsetMinutes of [0.5, 900, -721, '540', NaN]) {
    assert.throws(() => rebuildBody([run()], { utcOffsetMinutes }), RangeError);
    assert.throws(() => rebuildBody([run({ utcOffsetMinutes })]), RangeError);
  }
});
