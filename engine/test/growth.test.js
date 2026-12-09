import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRun, checkRun, displayStats, growthBattery, newBody, rebuildBody, stageOf, stageProgress, STAT_KEYS, weeklyStreak } from '../index.js';
import { FORM, FORM_MAX } from '../lib/body.js';

const at = (date, time = '06:00:00') => '2026-11-' + String(date).padStart(2, '0') + 'T' + time + '+09:00';
function run(id, date, { minutes = 30, zone = 2, distance = 3000, time, ...extra } = {}) {
  return { id, startedAt: at(date, time), durationSec: 60 * minutes, distanceM: distance,
    source: 'sample', zones: STAT_KEYS.map((_, i) => i + 1 === zone ? minutes : 0), ...extra };
}
const stats = (score) => Object.fromEntries(STAT_KEYS.map((key) => [key, score]));
const close = (first, second, tolerance = 1e-9) => assert.ok(Math.abs(first - second) <= tolerance, first + ' vs ' + second);
const warmup = (i) => 0.6 + 0.4 * Math.min(1, i / 6);
const minuteSum = (minutes, factor) => Array.from({ length: minutes }, (_, i) => factor(i)).reduce((a, b) => a + b, 0);

test('manual records affect neither growth nor sweat', () => {
  const manual = run('manual', 17, { source: 'manual' });
  const options = { now: at(17) };
  const result = applyRun(newBody(), manual, [], options);
  assert.deepEqual(result.body, rebuildBody([], options));
  assert.deepEqual(result.gains, stats(0));
  assert.equal(result.capped.manual, true);
  assert.equal(result.rewards.sweat, 0);
  assert.equal(result.recognized.load, 0);
});

test('duplicate ids count once and cannot pay twice', () => {
  const first = run('same', 17);
  const options = { now: at(17, '06:30:00') };
  assert.deepEqual(rebuildBody([first, { ...first }], options), rebuildBody([first], options));
  const result = applyRun(newBody(), first, [first], options);
  assert.equal(result.capped.duplicate, true);
  assert.equal(result.rewards.sweat, 0);
  assert.deepEqual(result.gains, stats(0));
});

test('late delivery and overlap resolution are independent of input order', () => {
  const short = run('short', 17, { minutes: 15, time: '06:05:00' });
  const long = run('long', 17);
  const later = run('later', 19);
  const options = { now: at(22) };
  assert.deepEqual(rebuildBody([short, later, long], options), rebuildBody([later, long, short], options));
  assert.deepEqual(rebuildBody([short, later, long], options), rebuildBody([long, later], options));
  assert.equal(applyRun(newBody(), short, [long], options).reasons[0].code, 'overlap');
});

test('midnight continuations use the Korea date of the first start', () => {
  const whole = run('whole', 17, { time: '23:45:00' });
  const start = run('start', 17, { time: '23:45:00', minutes: 15, distance: 1500 });
  const end = run('end', 18, { time: '00:00:00', minutes: 15, distance: 1500 });
  const options = { now: '2026-11-17T16:00:00Z' };
  const original = rebuildBody([whole], options);
  assert.equal(original.asOf, '2026-11-18');
  assert.deepEqual(rebuildBody([end, start], options), original);
  assert.equal(applyRun(newBody(), whole, []).body.asOf, '2026-11-18');
  assert.deepEqual(rebuildBody([end, start], options), rebuildBody([end, start]));
});

test('a sprint after a long run still earns growth at a much lower rate', () => {
  // A3 replaces the old 300-load cutoff with a smooth curve and separate XP caps.
  const long = run('long', 17, { minutes: 150, distance: 18_000 });
  const sprint = run('sprint', 17, { zone: 5, minutes: 12, distance: 2000, time: '08:40:00' });
  const options = { now: at(17, '09:00:00') };
  const result = applyRun(newBody(), sprint, [long], options);
  assert.equal(result.capped.day, true);
  assert.ok(result.capped.soft > 0.8);
  assert.ok(result.recognized.load > 0 && result.recognized.load < 0.2 * applyRun(null, sprint).recognized.load);
  assert.deepEqual(result.body, rebuildBody([long, sprint], options));
});

test('distance only raises a notice and hard XP caps trim credit and sweat', () => {
  // A3 moves distance to notices and caps XP per stat before capping the total.
  const recent = [run('distance-history', 15, { distance: 5000 })];
  const atThreshold = applyRun(null, run('threshold', 16, { distance: 6500 }), recent);
  assert.equal(atThreshold.capped.distance, true);
  assert.ok(atThreshold.notices.some((notice) => notice.code === 'distance_spike'));
  const far = applyRun(null, run('far', 16, { distance: 6600 }), recent);
  const near = applyRun(null, run('near', 16, { distance: 5000 }), recent);
  assert.equal(far.capped.distance, true);
  assert.deepEqual(far.recognized, near.recognized);
  assert.deepEqual(far.body, near.body);
  const history = [9, 11, 13].map((day) => run('habit-' + day, day, { minutes: 60, distance: 9000 }));
  const long = run('long', 16, { minutes: 240, distance: 36_000, climbM: 30 });
  const capped = applyRun(null, long, history);
  assert.equal(capped.capped.day, true);
  assert.equal(capped.capped.dayCap, true);
  assert.equal(capped.curve.dayCapHit, true);
  assert.ok(capped.recognized.load < 190 / 1.05);
  assert.ok(capped.rewards.sweat < Math.round(capped.recognized.load * 0.3));
});

test('three minutes of easy running on day seven preserve growth at the weekly ceiling', () => {
  // A3 changes daily credit. Use long enough days with an established 60-minute baseline to fill the weekly tiers.
  const history = [2, 4, 6, 8, 10, 13].map((day) => run('habit-' + day, day, { minutes: 90, distance: 13_500 }));
  const week = [...history, ...Array.from({ length: 6 }, (_, i) => run('easy-' + i, 16 + i, { minutes: 90, distance: 13_500 }))];
  const sunday = run('sunday', 22, { minutes: 3, distance: 450 });
  const options = { now: at(22, '07:00:00') };
  const before = rebuildBody(week, options);
  const result = applyRun(before, sunday, week, options);
  assert.equal(result.capped.week, true);
  assert.equal(result.rewards.sweat, 0);
  assert.ok(displayStats(result.body).average >= displayStats(before).average);
  // The new phase shares can shift where the same weekly credit goes by a small amount.
  for (const key of STAT_KEYS) close(result.body.mastery[key], before.mastery[key], 0.02);
  const monday = rebuildBody([...week, sunday], { now: at(23, '00:00:00') });
  for (const key of STAT_KEYS) assert.ok(monday.mastery[key] > result.body.mastery[key]);
});

test('weekly ratio is shared and moving tempo within the week changes stats by at most 0.05 in this schedule', () => {
  // A3 changes the XP distribution and when catch-up applies. Use a lighter schedule to isolate weekly sharing.
  const week = Array.from({ length: 7 }, (_, i) => run('r-' + i, 16 + i, { minutes: 21 }));
  const tempo = run('tempo', 16, { zone: 3, minutes: 21 });
  const early = [tempo, ...week.slice(1)];
  const late = [...week.slice(0, 6), { ...tempo, startedAt: at(22) }];
  const options = { now: at(22, '07:00:00') };
  const a = rebuildBody(early, options);
  const b = rebuildBody(late, options);
  for (const key of STAT_KEYS) {
    close(a.mastery[key] + a.training[key], b.mastery[key] + b.training[key], 0.05);
  }
  const ratios = early.map((current, i) => applyRun(newBody(), current, early.filter((_, j) => i !== j), options).recognized.ratio);
  assert.ok(ratios[0] < 1);
  ratios.forEach((ratio) => close(ratio, ratios[0]));
});

test('the easy bonus settles after Sunday, and mastery survives rest while training falls', () => {
  const history = [run('a', 16), run('b', 19), run('c', 21)];
  const saturday = rebuildBody(history, { now: at(21, '07:00:00') });
  const sunday = rebuildBody(history, { now: at(22) });
  const monday = rebuildBody(history, { now: at(23) });
  const rested = rebuildBody(history, { now: at(29) });
  for (const key of STAT_KEYS) {
    assert.equal(sunday.mastery[key], saturday.mastery[key]);
    assert.ok(monday.mastery[key] > sunday.mastery[key]);
    assert.equal(monday.mastery[key], rested.mastery[key]);
    assert.ok(rested.training[key] < sunday.training[key]);
    // 한 주 쉰 것으로는 지금 기본기가 줄지 않는다(28일이 지나야 줄기 시작한다)
    assert.equal(rested.base[key], rested.mastery[key]);
  }
  // 컨디션은 없앴다(A4 2-4). 칸은 남기고 늘 가운데 값이다.
  assert.equal(saturday.condition, 50);
  assert.equal(rested.condition, 50);
});

test('appearance thresholds use unrounded mastery and display stats cap at 100', () => {
  for (const [i, threshold] of [0.01, 2, 5, 8, 12, 16, 22, 30].entries()) {
    const body = { ...newBody(), stamped: true };   // 10분 이상 달린 날이 있는 몸(2단계 조건, 3.0)
    body.mastery = stats(threshold - 0.01);
    assert.equal(stageOf(body), i + 1);
    body.mastery = stats(threshold);
    assert.equal(stageProgress(body).stage, i + 2);
  }
  const body = { ...newBody(), stamped: true, mastery: stats(100), base: stats(100), training: stats(FORM_MAX) };
  assert.deepEqual(stageProgress(body), { stage: 9, average: 100, next: null, toNext: 0 });
  assert.deepEqual(displayStats(body), { ...stats(100), average: 100 });
});

test('timed kilometers change the estimate, and estimated hard minutes cap at 20', () => {
  const history = Array.from({ length: 5 }, (_, i) =>
    run('pace-' + i, 10 + i, { minutes: 2000 / 60, distance: 5000 }));
  const mixedRoute = [{ lat: 0, lon: 0, t: 0 }, { lat: 0, lon: 0.009, t: 300 }, { lat: 0, lon: 0.018, t: 800 }];
  const withRoute = run('route', 16, { minutes: 800 / 60, zones: null, distance: 2000, route: mixedRoute });
  const mixed = applyRun(newBody(), withRoute, history);
  const flat = applyRun(newBody(), { ...withRoute, route: null }, history);
  assert.ok(mixed.recognized.load > flat.recognized.load);
  const hard = run('hard', 16, { minutes: 25, distance: 5000, zones: null });
  // A3 applies preparation and Z5 overflow to the first 20 minutes, then assigns Z3.
  close(applyRun(newBody(), hard, history).recognized.load,
    minuteSum(20, (i) => 5 * warmup(i) * 6 / Math.max(6, i)) + 5 * 3);
});

test('pace inference uses the median of the recent accepted sessions', () => {
  const history = [run('a', 16, { minutes: 20, distance: 4000 }), run('b', 17, { minutes: 20, distance: 4200 }),
    run('c', 18, { minutes: 20, distance: 4400 })];
  const current = run('d', 19, { minutes: 20, distance: 4200, zones: null });
  // The Z2/Z3 assignments are unchanged, and each now includes the A3 warm-up.
  close(applyRun(newBody(), current, history).recognized.load, 2 * minuteSum(20, warmup));
  close(applyRun(newBody(), current, []).recognized.load, 3 * minuteSum(20, warmup));
});

test('a return after 14 days rebuilds training faster up to its pre-rest level', () => {
  // 총량은 속도로 정한다. 모든 기록을 시작 기준 속도(2.5m/s)로 두어 매번 같은 부하가 되게 한다.
  const history = Array.from({ length: 7 }, (_, i) => run('rest-' + i, 1 + i, { distance: 4500 }));
  const before = rebuildBody(history, { now: at(7, '07:00:00') });
  const rested = rebuildBody(history, { now: at(20) });
  const back = rebuildBody([...history, run('return', 21, { distance: 4500 })], { now: at(21, '07:00:00') });
  for (const key of STAT_KEYS) {
    const unscale = (training) => FORM.full / 7 * (training / FORM.scale) ** (1 / FORM.power);   // 뚜껑 아래에서의 거꾸로 식
    const dailyEarned = 100 * ((1 + back.mastery[key] / 13) ** 2.5 - (1 + rested.mastery[key] / 13) ** 2.5);
    const normal = unscale(rested.training[key]) + (dailyEarned - unscale(rested.training[key])) / 42;
    assert.ok(back.training[key] <= before.training[key] + 1e-9);
    assert.ok(unscale(back.training[key]) > normal);
  }
});

test('growth rejects invalid input with RangeError', () => {
  assert.throws(() => rebuildBody(null), RangeError);
  assert.throws(() => rebuildBody([run('bad', 31)]), RangeError);
  assert.throws(() => rebuildBody([run('bad', 16, { zones: [1] })]), RangeError);
  assert.throws(() => rebuildBody([], { now: 'today' }), RangeError);
});

test('in the slow zone the front favors cardio and the back favors endurance', () => {
  // A3 replaces the 60-minute transfer with the 30% and 80% points of the usual time (30 minutes here).
  // 총량은 속도로 본 강도로 정한다. 기준 속도를 아직 모르는 첫 기록은 느려도(1.67m/s) 보통 강도(2배)다.
  // 심박 구간(여기서는 Z1)은 그 부하를 능력치로 나누는 데만 쓰인다.
  const first = run('long', 16, { zone: 1, minutes: 30, distance: 3000 });
  const body = rebuildBody([first]);
  assert.equal(applyRun(null, first, []).recognized.load, 57.2);
  // 기준 속도(2.5m/s)가 정해진 뒤에는 같은 느린 달리기가 가장 낮은 강도(1배)다.
  const usual = Array.from({ length: 3 }, (_, i) => run('usual-' + i, 1 + i, { distance: 4500 }));
  assert.equal(applyRun(null, first, usual).recognized.load, 28.6);
  const mastery = (xp) => 13 * ((1 + xp / 100) ** 0.4 - 1);
  close(body.mastery.cardio, mastery(2 * 1.05 * .95 * ((9 - 1.4) * .22 + 15 * .14 + 6 * .10)));
  close(body.mastery.endurance, mastery(2 * 1.05 * .65 * ((9 - 1.4) * .40 + 15 * .44 + 6 * .54)));
});

test('the second consecutive hard day discounts only the minutes after 10', () => {
  // 빠른 구간은 속도로 판정한다(심박이 아니라): 기준 속도 2.5m/s를 만든 다섯 번 뒤에 3.1m/s로 12분.
  const usual = Array.from({ length: 5 }, (_, i) => run('usual-' + i, 9 + i, { distance: 4500 }));
  const first = run('hard-first', 16, { zone: 5, minutes: 12, distance: 2232 });
  const second = run('hard-second', 17, { zone: 5, minutes: 12, distance: 2232, climbM: 100 });
  const result = applyRun(newBody(), second, [...usual, first]);
  // The A2 consecutive-day reduction still halves only the excess, after A3 warm-up and overflow.
  const fresh = applyRun(newBody(), second, usual).curve.perMinute;
  const consecutive = result.curve.perMinute;
  for (let i = 0; i < 12; i++) close(consecutive[i], fresh[i] * (i < 10 ? 1 : .5));
  close(result.recognized.load, 5 * consecutive.reduce((a, b) => a + b, 0));
});

test('reported zones are scaled proportionally to the actual duration', (t) => {
  // A3 counts the partial minute with preparation and respects the available time in each zone.
  const oneSecond = run('one-second', 16, { minutes: 60, zone: 5, durationSec: 1, distance: 2.5 });
  const result = applyRun(newBody(), oneSecond, []);
  assert.equal(result.rewards.sweat, 0);
  close(result.recognized.minutes, .6 / 60);
  // 총량은 속도로 본 강도(여기서는 기준 속도와 같아 2)로 정한다. 심박 구간이 무엇이든 같다.
  close(result.recognized.load, .6 * 2 / 60);
  const mixed = applyRun(newBody(), { ...oneSecond, zones: { z1: 15, z5: 45 } }, []);
  close(mixed.recognized.load, .6 * 2 / 60);
  const accurate = applyRun(null, { ...oneSecond, zones: { z1: 0.25 / 60, z5: 0.75 / 60 } });
  assert.deepEqual(mixed, accurate);
  t.diagnostic(`1-second run: ${result.rewards.sweat} sweat, ${result.recognized.load} load`);
});

test('nonpositive durations are ignored and cannot hide a valid record with the same id', () => {
  const good = run('run', 16);
  const options = { now: at(16, '07:00:00') };
  for (const durationSec of [0, -10]) {
    const empty = { ...good, durationSec };
    const result = applyRun(newBody(), empty, [], options);
    assert.equal(result.reasons[0].text, '기록 시간이 비어 있어 반영하지 않았어요');
    assert.equal(result.rewards.sweat, 0);
    assert.deepEqual(result.body, rebuildBody([], options));
    assert.deepEqual(rebuildBody([empty, good], options), rebuildBody([good], options));
    assert.equal(applyRun(newBody(), good, [empty], options).capped.duplicate, false);
  }
});

test('only runs that have ended by now count, including one ending exactly then', () => {
  const finished = run('finished', 16);
  const ongoing = run('ongoing', 16, { time: '06:10:00', minutes: 40 });
  const future = run('future', 16, { time: '09:00:00' });
  const options = { now: at(16, '06:30:00') };
  const expected = rebuildBody([finished], options);
  assert.notDeepEqual(expected, rebuildBody([], options));
  assert.deepEqual(rebuildBody([finished, ongoing, future], options), expected);
  for (const excluded of [ongoing, future]) {
    const result = applyRun(newBody(), excluded, [finished], options);
    assert.deepEqual(result.body, expected);
    assert.equal(result.rewards.sweat, 0);
    assert.equal(result.capped.duplicate, false);
  }
});

test('sweat rounds the period total once, including across week boundaries', (t) => {
  const whole = applyRun(newBody(), run('whole', 16, { minutes: 10, distance: 1500 }), []);
  const parts = Array.from({ length: 10 }, (_, i) =>
    run('part-' + i, 16, { minutes: 1, distance: 150, time: `06:0${i}:00` }));
  const split = parts.reduce((total, part, i) => total + applyRun(newBody(), part, parts.slice(0, i)).rewards.sweat, 0);
  // A3 lowers the total earned during preparation. Splitting still cannot round it up.
  assert.equal(whole.rewards.sweat, 5);
  assert.equal(split, whole.rewards.sweat);
  // 1분 30초(부하 1.87, 땀방울 0.56): 한 번은 1로 올림되고, 두 주를 더하면 1.12라 둘째 주는 0이다.
  const first = run('first-week', 16, { minutes: 1.5, distance: 225, zone: 3 });
  const second = run('second-week', 23, { minutes: 1.5, distance: 225, zone: 3 });
  assert.equal(applyRun(newBody(), first, []).rewards.sweat, 1);
  assert.equal(applyRun(newBody(), second, [first]).rewards.sweat, 0);
  t.diagnostic(`10 minutes whole: ${whole.rewards.sweat} sweat, ten 1-minute parts: ${split} sweat`);
});

test('speed inference needs five baseline sessions for hard zones and keeps the 90-day floor', () => {
  const slow = Array.from({ length: 5 }, (_, i) =>
    run('slow-' + i, 10 + i, { minutes: 2000 / 60, distance: 4000 }));
  // Stay under the new GPS spike threshold. The 90-day floor still brings Z5 back to Z3.
  const fast = run('fast', 16, { minutes: 20, distance: 3480, zones: null });
  close(applyRun(newBody(), fast, slow.slice(1)).recognized.load, 3 * minuteSum(20, warmup));
  close(applyRun(newBody(), fast, slow).recognized.load, 5 * minuteSum(20, (i) => warmup(i) * 6 / Math.max(6, i)));
  const older = Array.from({ length: 7 }, (_, i) => run('older-' + i, 10,
    { startedAt: `2026-10-${10 + i}T06:00:00+09:00`, minutes: 26, distance: 4750 }));
  close(applyRun(newBody(), fast, [...older, ...slow]).recognized.load, 3 * minuteSum(20, warmup));
});

test('app elevation gain is used when climbM is absent and an explicit zero takes precedence', () => {
  const flat = run('flat', 16);
  const hill = { ...flat, elevGainM: 100 };
  const body = rebuildBody([hill]);
  assert.ok(body.mastery.legs > rebuildBody([flat]).mastery.legs);
  assert.deepEqual(body, rebuildBody([{ ...flat, climbM: 100 }]));
  assert.deepEqual(rebuildBody([{ ...hill, climbM: 0 }]), rebuildBody([flat]));
});

test('splitting fast running cannot reset same-day overflow or create sweat', () => {
  const options = { now: at(17, '10:00:00') };
  // 빠른 구간은 속도로 판정한다: 기준 속도 2.5m/s를 만든 다섯 번 뒤에 2.85m/s(Z4) · 3.1m/s(Z5)로 달린다.
  const usual = Array.from({ length: 5 }, (_, i) => run('usual-' + i, 9 + i, { distance: 4500 }));
  for (const zone of [4, 5]) {
    const metres = (minutes) => Math.round(minutes * 60 * (zone === 4 ? 2.85 : 3.1));
    const first = run('start-' + zone, 17, { zone, minutes: 20, distance: metres(20) });
    const whole = applyRun(null, run('whole-' + zone, 17, { zone, minutes: 30, distance: metres(30) }), usual, options);
    const joined = run('joined-' + zone, 17, { zone, minutes: 10, distance: metres(10), time: '06:35:00' });
    const separate = { ...joined, startedAt: at(17, '06:36:00') };
    const initial = applyRun(null, first, usual, options);
    const next = applyRun(null, joined, [...usual, first], options);
    const later = applyRun(null, separate, [...usual, first], options);
    assert.deepEqual(next.body, whole.body);
    assert.equal(initial.rewards.sweat + next.rewards.sweat, whole.rewards.sweat);
    assert.ok(initial.rewards.sweat + later.rewards.sweat <= whole.rewards.sweat);
    const threshold = zone === 4 ? 15 : 6;
    close(later.curve.perMinute[0], .6 * threshold / 20);
    // 이어 달린 기록은 한 번의 달리기로 본다. 속도로 본 빠른 구간은 한 번에 20분까지만 빠른 것으로 치므로 21분째부터는 보통 강도다.
    close(next.curve.perMinute[0], 1);
  }
});

test('short repeated runs earn less daily load than one continuous run', () => {
  const whole = run('whole', 17, { minutes: 40, distance: 6000 });
  const parts = Array.from({ length: 10 }, (_, i) => run('short-' + i, 17, {
    minutes: 4, distance: 600, startedAt: new Date(Date.parse(whole.startedAt) + i * 20 * 60_000).toISOString(),
  }));
  const total = parts.reduce((load, part, i) => load + applyRun(null, part, parts.slice(0, i)).recognized.load, 0);
  assert.ok(total < applyRun(null, whole).recognized.load);
  assert.deepEqual(rebuildBody(parts), rebuildBody(parts.toReversed()));
});

test('walking adds elapsed time and earns no load, XP or hill credit', () => {
  const walk = run('walk', 17, { minutes: 40, distance: 3000, climbM: 100 });
  const current = run('current', 17, { time: '07:00:00' });
  const walkResult = applyRun(null, walk);
  assert.equal(walkResult.recognized.load, 0);
  assert.equal(walkResult.rewards.sweat, 0);
  assert.deepEqual(walkResult.body.mastery, stats(0));
  assert.deepEqual(walkResult.curve.perMinute, Array(40).fill(0));
  const mixed = applyRun(null, current, [walk]);
  assert.equal(mixed.curve.todayMinutes, 70);
  assert.ok(mixed.recognized.load < applyRun(null, current).recognized.load);
  const running = { ...current, zones: null, distanceM: 4500 };
  const attached = { ...walk, zones: null, startedAt: at(17, '07:30:00') };
  const baseline = applyRun(null, running);
  const joined = applyRun(null, attached, [running]);
  assert.equal(joined.recognized.load, 0);
  assert.ok(displayStats(joined.body).average <= displayStats(baseline.body).average);
  assert.deepEqual(joined.body, rebuildBody([running, { ...attached, climbM: 0 }]));

  const prepWalk = run('prep-walk', 17, { minutes: 6, distance: 500, climbM: 100 });
  const shortRun = run('short-run', 17, { minutes: 4, distance: 600, time: '06:06:00' });
  const shortAlone = applyRun(null, shortRun);
  const afterWalk = applyRun(null, shortRun, [prepWalk]);
  assert.equal(afterWalk.curve.todayMinutes, 10);
  close(afterWalk.recognized.load, shortAlone.recognized.load);
  assert.deepEqual(afterWalk.body, shortAlone.body);
});

test('activity walk contributes only daily time, even with a fast pace, zones and climb', () => {
  const walk = run('declared-walk', 17, { activity: 'walk', minutes: 6, distance: 3000, zone: 5, climbM: 100 });
  const result = applyRun(null, walk);
  assert.deepEqual(result.gains, stats(0));
  assert.deepEqual(result.body.mastery, stats(0));
  assert.equal(result.recognized.load, 0);
  assert.equal(result.rewards.sweat, 0);
  assert.equal(result.curve.todayMinutes, 6);
  assert.deepEqual(result.curve.perMinute, Array(6).fill(0));
  assert.deepEqual(result.notices, []);
  assert.deepEqual(result.reasons, [{ code: 'activity-walk', text: '걷기 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }]);

  const nearby = run('nearby', 17, { minutes: 10, distance: 1800, time: '06:06:00', climbM: 30 });
  const past = [1, 3, 5, 7, 9].map((day) =>
    run('walk-' + day, day, { activity: 'walk', minutes: 60, distance: 5400 }));
  const alone = applyRun(null, nearby);
  const afterWalk = applyRun(null, nearby, [...past, walk]);
  assert.equal(afterWalk.curve.todayMinutes, 16);
  assert.equal(afterWalk.curve.usualMinutes, alone.curve.usualMinutes);
  assert.deepEqual(afterWalk.curve.perMinute, alone.curve.perMinute);
  assert.deepEqual(afterWalk.body, alone.body);
  assert.deepEqual(afterWalk.notices, alone.notices);
});

test('activity run keeps a slow record while timed walking splits and speed spikes still earn zero', () => {
  const slow = run('slow', 17, { minutes: 20, distance: 1560, zones: null });
  assert.equal(applyRun(null, slow).recognized.load, 0);
  const declared = applyRun(null, { ...slow, activity: 'run' });
  assert.ok(declared.recognized.load > 0);
  assert.ok(Object.values(declared.gains).some((gain) => gain > 0));
  const longitude = (metres) => metres / 6_371_000 * 180 / Math.PI;
  const point = (metres, t) => ({ lat: 0, lon: longitude(metres), t });
  const mixed = run('mixed', 17, { activity: 'run', minutes: 25, distance: 1950, zones: null,
    route: [point(0, 0), point(1010, 500), point(1950, 1500)] });
  const splits = applyRun(null, mixed);
  assert.ok(splits.recognized.load > 0);
  assert.ok(splits.curve.perMinute.slice(0, 8).every((weight) => weight > 0));
  assert.ok(splits.curve.perMinute.slice(9).every((weight) => weight === 0));
  const walkedRoute = { ...slow, activity: 'run', route: [point(0, 0), point(1560, 1200)] };
  assert.equal(applyRun(null, walkedRoute).recognized.load, 0);
  const spike = { ...slow, activity: 'run', distanceM: 8400 };
  assert.equal(applyRun(null, spike).reasons[0].code, 'check-record');
  assert.equal(applyRun(null, spike).recognized.load, 0);
});

test('a timed route retains kilometer boundaries when records split it mid-kilometer', () => {
  const longitude = (metres) => metres / 6_371_000 * 180 / Math.PI;
  const point = (metres, t) => ({ lat: 0, lon: longitude(metres), t });
  const whole = run('whole', 17, { minutes: 8, distance: 1200, zones: null,
    route: [point(0, 0), point(600, 180), point(1200, 480)] });
  const first = run('first', 17, { minutes: 3, distance: 600, zones: null, route: [point(0, 0), point(600, 180)] });
  const second = run('second', 17, { time: '06:03:00', minutes: 5, distance: 600, zones: null,
    route: [point(600, 0), point(1200, 300)] });
  assert.deepEqual(rebuildBody([first, second]), rebuildBody([whole]));
});

test('the minute curve rises during warm-up and then falls while total load grows', () => {
  const results = [30, 60, 75].map((minutes) => applyRun(null, run('curve', 17, { minutes, distance: minutes * 150 })));
  const [first, second, third] = results;
  assert.ok(first.recognized.load < second.recognized.load && second.recognized.load < third.recognized.load);
  assert.ok(first.recognized.load / 30 > second.recognized.load / 60 && second.recognized.load / 60 > third.recognized.load / 75);
  const { perMinute, softFrom, warmupMinutes } = third.curve;
  assert.equal(softFrom, 30);
  assert.equal(warmupMinutes, 6);
  close(perMinute[0], .6);
  close(perMinute[6], 1);
  close(perMinute[30], 1);
  close(perMinute[60], 1 / (1 + (30 / 22.5) ** 1.5));
  assert.ok(perMinute[31] > perMinute[32]);
  const long = checkRun(run('long-graph', 17, { minutes: 250.5, distance: 37_575 }));
  assert.equal(long.curve.perMinute.length, 240);
  assert.equal(long.curve.todayMinutes, 250.5);
  close(long.curve.perMinute[239], .1);
});

test('a usual 140-minute run has no level 2 notice', () => {
  const history = [1, 8, 15].map((day) => run(`prior-${day}`, day, { minutes: 140, distance: 21000 }));
  const current = run('current', 22, { minutes: 140, distance: 21000 });
  const result = applyRun(null, current, history);

  assert.equal(result.curve.usualMinutes, 60);
  assert.ok(!result.notices.some(({ level }) => level === 2));
  assert.deepEqual(result.notices.find(({ code }) => code === 'daily_time_soft')?.values,
    { usualMinutes: 140, todayMinutes: 140, ratio: 1, battery: 30 });
});

test('live check and saved run return the same feedback at notice boundaries', () => {
  for (const [minutes, levels] of [[45, []], [45.5, [1]], [60, [2, 1]], [90, [3, 2, 1]]]) {
    const current = run('live', 17, { minutes, distance: minutes * 100 });
    // Seed a recent longest distance so the separate distance notice does not affect time thresholds.
    const prior = [13, 14, 15].map((date) => run('prior-' + date, date, { distance: 7200 }));
    const result = applyRun(null, current, prior);
    assert.deepEqual([...new Set(result.notices.map(({ level }) => level))], levels);
    assert.deepEqual(checkRun(current, prior), { notices: result.notices, curve: result.curve });
    assert.ok(result.reasons.length >= 1 && result.reasons.length <= 3);
  }
  const current = run('live', 17, { minutes: 7.5, distance: 750 });
  assert.deepEqual(checkRun(current).curve.perMinute, Array.from({ length: 8 }, (_, i) => warmup(i)));
  assert.deepEqual(checkRun(current, [], { now: at(17, '06:07:00') }).curve.perMinute, []);
});

test('the remaining daily cap preserves earlier XP and stops new load at the total cap', () => {
  const history = [2, 5, 8, 11, 14].map((date) =>
    run('prior-' + date, date, { minutes: 60, distance: 9000 }));
  const first = run('first', 17, { minutes: 90, distance: 13_500 });
  const early = applyRun(null, first, history);
  assert.ok(early.notices.some(({ code, values }) => code === 'stat-cap' && values.stat === 'endurance'));
  const second = run('second', 17, { minutes: 120, distance: 18_000, time: '10:00:00' });
  const later = applyRun(null, second, [...history, first]);
  assert.equal(growthBattery([...history, first, second], { now: at(17, '12:00:00') }).dayCapHit, true);
  const saved = '달린 기록과 인증은 그대로 저장돼요.';
  for (const [result, key, text] of [
    [early, 'stat-cap', '오늘 지구력에 더할 몫이 찼어요.'],
    [later, 'day-cap', '오늘은 여기까지 자랐어요. 내일 또 자랄 수 있어요.'],
    [later, 'growth-enough', '오늘 성장은 충분히 쌓였어요. 이 뒤로는 조금씩만 더해져요.'],
  ]) {
    const notice = result.notices.find((item) => item.key === key);
    assert.equal(notice.text, text + ' ' + saved);
    assert.doesNotMatch(notice.text, /부상|위험|측정|근력|쉬세요|줄이세요|달리세요|운동하세요|상점|결제/);
    assert.equal(notice.values.battery, result.curve.battery.after);
  }
  assert.equal(later.body.mastery.endurance, early.body.mastery.endurance);
  assert.ok(later.notices.some(({ code }) => code === 'day-cap'));
  assert.ok(later.recognized.load > 0);
  const third = run('third', 17, { minutes: 30, distance: 4500, time: '15:00:00' });
  const full = applyRun(null, third, [...history, first, second]);
  assert.equal(full.recognized.load, 0);
  assert.deepEqual(full.body, later.body);
});

test('the home and run batteries use the same daily multiplier as growth', () => {
  for (const [minutes, percent, step] of [[30, 100, 4], [45, 65, 3], [60, 39, 2], [120, 11, 1], [150, 10, 1]]) {
    const prior = run('earlier', 17, { minutes, distance: minutes * 150 });
    const options = { now: at(17, '10:00:00') };
    const home = growthBattery([prior], options);
    assert.deepEqual(home, { percent, step, fullMinutesLeft: 0, usualMinutes: 30, todayMinutes: minutes,
      dayCapHit: false, resetsAt: '2026-11-17T15:00:00.000Z' });
    assert.deepEqual(applyRun(null, prior, [], options).curve.battery,
      { before: 100, after: percent, fullMinutesLeft: 0, floor: 10, step });
    const next = checkRun(run('next', 17, { minutes: 1, distance: 150, time: '11:00:00' }), [prior]);
    assert.equal(next.curve.battery.before, percent);
    assert.equal(Math.round(100 * next.curve.perMinute[0] / warmup(0)), percent);
  }
  const first = run('part-one', 17, { minutes: 20, distance: 3000 });
  const second = run('part-two', 17, { minutes: 25, distance: 3750, time: '06:25:00' });
  assert.deepEqual(checkRun(first).curve.battery, { before: 100, after: 100, fullMinutesLeft: 10, floor: 10, step: 4 });
  assert.deepEqual(checkRun(second, [first]).curve.battery, { before: 100, after: 65, fullMinutesLeft: 0, floor: 10, step: 3 });
});

test('the battery resets at Korean midnight, does not carry over and keeps the usual time', () => {
  const history = [10, 12, 14].map((date) => run('history-' + date, date, { minutes: 60, distance: 9000 }));
  const long = run('long', 17, { minutes: 90, distance: 13_500 });
  const records = [...history, long];
  const late = growthBattery(records, { now: '2026-11-17T14:59:59Z' });
  assert.equal(late.percent, 65);
  assert.equal(late.usualMinutes, 60);
  assert.deepEqual(growthBattery(records, { now: '2026-11-17T15:00:00Z' }),
    { percent: 100, step: 4, fullMinutesLeft: 60, usualMinutes: 60, todayMinutes: 0,
      dayCapHit: false, resetsAt: '2026-11-18T15:00:00.000Z' });
  const rested = growthBattery(records, { now: at(19) });
  assert.equal(rested.percent, 100);
  assert.equal(rested.todayMinutes, 0);
  assert.equal(rested.fullMinutesLeft, 60);
});

test('weekly streak follows Korean Mondays and only counts recognized running days', () => {
  const records = [
    run('two-weeks-ago', 3), run('last-week', 10), run('last-week-again', 15),
    run('manual', 17, { source: 'manual' }), run('empty', 18, { minutes: 0 }),
    run('walk-only', 19, { distance: 1200 }), run('speed-error', 20, { distance: 40_000 }),
    run('future', 23, { time: '00:00:00' }),
  ];
  assert.deepEqual(weeklyStreak(records, { now: '2026-11-15T15:00:00Z' }),
    { current: 2, best: 2, totalWeeks: 2, thisWeekRan: false, weekStart: '2026-11-16' });
  assert.deepEqual(weeklyStreak(records.toReversed(), { now: '2026-11-22T15:00:00Z' }),
    { current: 0, best: 2, totalWeeks: 2, thisWeekRan: false, weekStart: '2026-11-23' });
  assert.deepEqual(weeklyStreak(records, { now: '2026-11-22T15:30:00Z' }),
    { current: 1, best: 2, totalWeeks: 3, thisWeekRan: true, weekStart: '2026-11-23' });
  assert.deepEqual(weeklyStreak([...records, run('this-week', 16)], { now: at(21) }),
    { current: 3, best: 3, totalWeeks: 3, thisWeekRan: true, weekStart: '2026-11-16' });
});

test('heart-rate totals do not give a reason that claims timing', () => {
  const current = run('hr-summary', 17, { minutes: 60, zone: 5, distance: 9000 });
  const result = applyRun(null, current);
  assert.ok(result.reasons.some(({ code }) => code === 'sprint'));
  assert.ok(result.reasons.every(({ code, text }) =>
    !code.startsWith('late-') && !/앞부분|가운데 구간|뒷부분/.test(text)));
});
