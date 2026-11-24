import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRun, baselineFrom, checkRun, giftDays, growthBattery, newBody, officialEntry, rebuildBody, STAT_KEYS, weeklyStreak } from '../index.js';

// 2026-11-22 사용자 결정: 성장은 가입한 뒤에 달린 기록으로만. 지난 기록은 "나에게 힘든 정도"의 기준과 알림의 기준으로만 쓴다.
const day = (i, time = '07:00:00') => new Date(Date.parse('2026-10-01T' + time + '+09:00') + i * 86_400_000).toISOString();
const run = (id, i, { minutes = 30, speed = 2, ...extra } = {}) => ({ id, startedAt: day(i), durationSec: minutes * 60,
  distanceM: minutes * 60 * speed, source: 'health', zones: null, ...extra });
// 가입 전 4주: 주 3회 30분, 1km에 8분 20초(2m/s)로 달리는 느린 러너
const past = Array.from({ length: 12 }, (_, i) => run('past-' + i, Math.floor(i / 3) * 7 + [0, 2, 4][i % 3]));
const joinedAt = day(28, '12:00:00');
const profile = { joinedAt };
const zero = Object.fromEntries(STAT_KEYS.map((key) => [key, 0]));

test('가입 전 기록은 몸에 0이다: 기본기·폼·능력치·리그·도장·선물·공식 판 어디에도 들어가지 않는다', () => {
  const now = { now: day(28, '13:00:00'), profile };
  const body = rebuildBody(past, now);
  assert.deepEqual(body, rebuildBody([], now));
  assert.deepEqual(body.mastery, zero);
  assert.deepEqual(giftDays(past, now), []);
  assert.deepEqual(officialEntry(past, now), { open: false, lastRunDay: null, openUntil: null });
  assert.equal(weeklyStreak(past, now).totalWeeks, 0);
  assert.equal(growthBattery(past, now).todayMinutes, 0);
  // joinedAt을 주지 않으면 전과 같다(모든 기록이 성장에 들어간다)
  assert.ok(rebuildBody(past, { now: now.now }).mastery.endurance > 0);
  assert.throws(() => rebuildBody(past, { profile: { joinedAt: '2026-10-29' } }), RangeError);
});

test('가입 전 기록을 넣으면 이유를 알려 주고 아무것도 주지 않는다', () => {
  const result = applyRun(newBody(), past[11], past.slice(0, 11), { now: day(28, '13:00:00'), profile });
  assert.deepEqual(result.reasons, [{ code: 'before-join', text: '가입하기 전의 기록이라 성장에 넣지 않았어요. 내 평소 달리기를 아는 데만 써요.' }]);
  assert.deepEqual(result.gains, zero);
  assert.deepEqual(result.recognized, { minutes: 0, load: 0, ratio: 0 });
  assert.equal(result.rewards.sweat, 0);
  assert.equal(result.capped.past, true);
  assert.equal(result.capped.duplicate, false);
  assert.equal(result.stageUp, false);
});

test('가입 뒤 기록만 성장하고, 지난 기록이 있든 없든 가입 뒤에 쌓는 양의 규칙은 같다', () => {
  const first = run('first', 29);
  const now = { now: day(29, '09:00:00'), profile };
  const withPast = applyRun(null, first, past, now);
  assert.ok(withPast.recognized.load > 0);
  assert.ok(withPast.rewards.sweat > 0);
  assert.equal(withPast.capped.past, false);
  assert.deepEqual(rebuildBody([...past, first], now), withPast.body);
  assert.deepEqual(giftDays([...past, first], now), ['2026-10-30']);
  assert.equal(officialEntry([...past, first], now).open, true);
  // 몸에는 가입 뒤의 한 번만 들어 있다: 지난 기록이 없는 사람이 같은 강도로 한 번 달린 것과 같다
  const alone = applyRun(null, first, [], now);
  assert.deepEqual(withPast.body.mastery, alone.body.mastery);
});

test('지난 기록이 강도의 기준이 된다: 첫 달리기부터 "내 평소 속도"로 본다', () => {
  const now = { now: day(29, '09:00:00'), profile };
  // 평소(2m/s)보다 8% 넘게 느리면 쉬운 강도, 평소와 같으면 보통, 평소보다 4% 넘게 빠르면 조금 센 강도
  const load = (speed, history) => applyRun(null, run('first', 29, { speed }), history, now).recognized.load;
  assert.ok(load(1.8, past) < load(2, past));
  assert.ok(load(2.15, past) > load(2, past));
  // 지난 기록이 없으면(기준을 모르면) 느려도 보통 강도다(엔진 2.8의 규칙)
  assert.equal(load(1.8, []), load(2, []));
  assert.equal(load(2, []), load(2, past));
  // 빠른 구간은 기준이 다섯 번 넘게 쌓여야 빠른 것으로 본다: 지난 기록 12번이면 첫날부터, 없으면 아직
  assert.ok(load(2.5, past) > load(2.5, []));
});

test('지난 기록이 알림의 기준이 된다: 평소 30분인 사람이 가입한 날 90분을 달리면 "평소보다 많이"', () => {
  const now = { now: day(29, '12:00:00'), profile };
  const long = run('long', 29, { minutes: 90 });
  const known = checkRun(long, past, now);
  assert.equal(known.curve.usualMinutes, 30);
  assert.ok(known.notices.length > 0);
  assert.ok(!known.notices.some((notice) => notice.code === 'first-record'));
  const unknown = checkRun(long, [], now);
  assert.ok(unknown.notices.some((notice) => notice.code === 'first-record'));
  // 평소 거리(4km 남짓)보다 30% 넘게 달린 것도 지난 기록으로 안다
  assert.equal(applyRun(null, long, past, now).capped.distance, true);
  assert.equal(applyRun(null, long, [], now).capped.distance, false);
});

test('가입한 날: 가입 전에 달린 것과 가입 뒤에 달린 것이 섞여도 뒤의 것만 센다', () => {
  const morning = run('morning', 28, { startedAt: day(28, '07:00:00') });     // 가입(12시) 전
  const evening = run('evening', 28, { startedAt: day(28, '19:00:00') });     // 가입 뒤
  const now = { now: day(28, '21:00:00'), profile };
  const both = rebuildBody([morning, evening], now);
  assert.deepEqual(both, rebuildBody([evening], now));
  assert.deepEqual(giftDays([morning], now), []);
  assert.deepEqual(giftDays([morning, evening], now), ['2026-10-29']);
});

test('baselineFrom: 가입 전 기록에서 평소 속도·시간·거리를 읽는다(걷기·손 입력·10분 미만은 뺀다)', () => {
  const noise = [run('walk', 20, { activity: 'walk' }), run('manual', 21, { recordingMethod: 'manual' }), run('short', 22, { minutes: 5 }),
    run('after', 30)];
  const base = baselineFrom([...past, ...noise], { before: joinedAt });
  assert.deepEqual(base, { count: 12, known: true, from: '2026-10-01', to: '2026-10-26', days: 12, paceSecPerKm: 500,
    usualMinutes: 30, usualKm: 3.6, longestKm: 3.6, runsPerWeek: 3.2, stale: false });
  assert.deepEqual(baselineFrom([], { before: joinedAt }), { count: 0, known: false, from: null, to: null, days: 0, paceSecPerKm: null,
    usualMinutes: null, usualKm: null, longestKm: null, runsPerWeek: null, stale: false });
  assert.equal(baselineFrom(past.slice(0, 2), { before: joinedAt }).known, false);
  // 쉬다 돌아온 사람: 여섯 달 전의 기록도 요약에는 쓰지만 오래됐다고 알린다. 1년 넘은 것은 쓰지 않는다
  const old = past.map((r) => ({ ...r, startedAt: new Date(Date.parse(r.startedAt) - 180 * 86_400_000).toISOString() }));
  assert.deepEqual([baselineFrom(old, { before: joinedAt }).count, baselineFrom(old, { before: joinedAt }).stale], [12, true]);
  const ancient = past.map((r) => ({ ...r, startedAt: new Date(Date.parse(r.startedAt) - 400 * 86_400_000).toISOString() }));
  assert.equal(baselineFrom(ancient, { before: joinedAt }).count, 0);
  assert.throws(() => baselineFrom(past, {}), RangeError);
});
