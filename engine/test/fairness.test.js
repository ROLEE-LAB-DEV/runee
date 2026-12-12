import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battle, battleForecast, cellLow, cellRoster, cellStanding, checkRun, COURSES, describeStrategy, FORECAST, LUCK,
  nextTip, pickLineup, planAdvice, power, rankRange, SETTLING, STAT_KEYS, typicalGear } from '../index.js';
import { raceLuck } from '../lib/race.js';

// 2026-12-12 대결 공정감·평소 기준(briefs/개발-대결공정감-평소기준.md).
const shaped = (target, focus = -1, boost = 0) => {
  const make = (s) => Object.fromEntries(STAT_KEYS.map((key, i) => [key, s + (focus < 0 ? 0 : i === focus ? boost : -boost / 4)]));
  let lo = 0;
  let hi = 100;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (power(make(mid)) < target) lo = mid;
    else hi = mid;
  }
  return make(hi);
};
const gearOf = (points) => [['shoes', .5, 'legs'], ['top', .4, 'endurance'], ['accessory', .3, 'cardio'], ['medal', .2, 'sprint']]
  .reduce((out, [slot, max, key]) => {
    const left = points - out.reduce((s, g) => s + g.bonus[Object.keys(g.bonus)[0]], 0);
    return left > 1e-9 ? [...out, { id: 'g-' + slot, slot, bonus: { [key]: Math.min(max, left) } }] : out;
  }, []);
const meAt = (cell, pos, focus = -1) => ({ id: 'me', name: '나', stats: shaped(cellLow(cell) + 2 * pos, focus, focus < 0 ? 0 : 5),
  gear: gearOf(typicalGear(cell)), strategy: 'even', isMe: true });

test('운의 폭: 기본은 예전(±2%) 그대로, 리그 대결 값은 더 좁고, 범위 밖 값은 받지 않는다', () => {
  assert.equal(LUCK.classic, 0.02);
  assert.ok(LUCK.league > 0 && LUCK.league < LUCK.classic);
  const lineup = pickLineup({ cell: 6, seed: 5 });
  const input = { entrants: [meAt(6, .5), ...lineup], course: COURSES[0], seed: 77 };
  assert.deepEqual(battle(input).places, battle({ ...input, luck: LUCK.classic }).places);
  assert.equal(Math.abs(raceLuck(77, { id: 'me' }, LUCK.league).noise) <= LUCK.league, true);
  assert.throws(() => battle({ ...input, luck: 0.05 }), RangeError);
  assert.throws(() => battle({ ...input, luck: -1 }), RangeError);
});

test('범위: 80% 이상을 덮는 가장 좁은 이어진 순위', () => {
  assert.deepEqual(rankRange([0, 0, 1, 8, 20, 9, 2, 0, 0]), { low: 3, high: 5, share: 37 / 40 });
  assert.deepEqual(rankRange([0, 0, 0, 0, 0, 0, 0, 0, 10]), { low: 8, high: 8, share: 1 });
  assert.throws(() => rankRange([0, 0, 0]), RangeError);
});

test('예상 범위 적중: 칸·몸·코스 60판에서 결과가 예상 범위 안 80% 이상, 밖이면 대부분 한 칸', () => {
  let hit = 0;
  let near = 0;
  let total = 0;
  for (const cell of [2, 9, 15]) for (const [pos, focus] of [[.2, -1], [.6, 2], [.9, 3], [.4, 0], [.5, 4]]) for (const course of COURSES.slice(0, 2)) {
    for (const day of [1, 2]) {
      const me = meAt(cell, pos, focus);
      const seed = cell * 1000 + day * 31 + Math.round(pos * 10) + focus * 7 + 5;
      const lineup = pickLineup({ cell, seed, rivalId: cellStanding(me, cell, course).next?.id });
      const entrants = [me, ...lineup];
      const advice = planAdvice(battleForecast({ entrants, course, seed, luck: LUCK.league }), me.stats, course);
      const { low, high } = advice.plans[advice.suggested];
      const rank = battle({ entrants: [{ ...me, strategy: advice.suggested }, ...lineup], course, seed, luck: LUCK.league })
        .places.find(({ id }) => id === 'me').rank;
      total++;
      if (rank >= low && rank <= high) hit++;
      else if (rank === low - 1 || rank === high + 1) near++;
    }
  }
  assert.equal(total, 60);
  assert.ok(hit / total >= 0.8, `적중 ${hit}/${total}`);
  assert.ok((hit + near) / total >= 0.95, `한 칸 안 ${hit + near}/${total}`);
});

test('예상은 같은 입력이면 같고, 실제 경기 씨앗을 쓰지 않는다', () => {
  const lineup = pickLineup({ cell: 9, seed: 3 });
  const input = { entrants: [meAt(9, .5), ...lineup], course: COURSES[1], seed: 3 };
  assert.deepEqual(battleForecast(input), battleForecast(structuredClone(input)));
  const { plans } = battleForecast({ ...input, runs: 8 }, ['even']);
  assert.equal(plans.even.runs, 8);
  assert.equal(plans.even.counts.reduce((a, b) => a + b, 0), 8);
  assert.equal(FORECAST.runs >= 24, true);
});

test('승급 직후 상대: 새 칸 아래쪽 넷(라이벌 포함) + 바로 아래 칸 위쪽 셋, 꼴찌 비율이 뚜렷이 준다', () => {
  const cell = 9;
  const roster = cellRoster(cell);
  const rival = roster[0];
  const lineup = pickLineup({ cell, seed: 11, rivalId: rival.id, settling: true });
  assert.equal(lineup.length, 7);
  assert.equal(lineup.filter((r) => r.cell === cell).length, SETTLING.upper);
  assert.equal(lineup.filter((r) => r.cell === cell - 1).length, SETTLING.lower);
  assert.ok(lineup.some((r) => r.id === rival.id));
  assert.ok(lineup.filter((r) => r.cell === cell).every((r) => r.spot < 5));
  assert.ok(lineup.filter((r) => r.cell === cell - 1).every((r) => r.spot >= 6));
  assert.equal(new Set(lineup.map((r) => r.id)).size, 7);
  assert.deepEqual(pickLineup({ cell: 0, seed: 11, settling: true }), pickLineup({ cell: 0, seed: 11 }));
  // 막 올라온 사람(칸의 아래 끝): 예전 상대면 꼴찌가 잦고, 섞은 상대면 드물다. 그래도 늘 이기지는 않는다
  const me = meAt(cell, 0.02);
  let lastBefore = 0;
  let lastAfter = 0;
  let wins = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const rivalId = cellStanding(me, cell, COURSES[0]).next?.id;
    const rank = (settling) => battle({ entrants: [me, ...pickLineup({ cell, seed, rivalId, settling })], course: COURSES[0], seed, luck: LUCK.league })
      .places.find(({ id }) => id === 'me').rank;
    if (rank(false) === 8) lastBefore++;
    const after = rank(true);
    if (after === 8) lastAfter++;
    if (after === 1) wins++;
  }
  assert.ok(lastBefore >= 10, `예전 꼴찌 ${lastBefore}/30`);
  assert.ok(lastAfter <= lastBefore / 3, `섞은 뒤 꼴찌 ${lastAfter}/30`);
  assert.ok(wins < 15, `우승 ${wins}/30`);
});

test('추천 작전: 예상 평균 순위가 비슷하면 능력치 추천, 확실히 나으면 그 작전과 상대 이유', () => {
  const stats = shaped(30, 2, 5);
  const course = COURSES[0];
  const fit = describeStrategy(stats, course).suggested;
  const plan = (mean) => ({ mean, low: Math.round(mean) - 1, high: Math.round(mean) + 1, runs: 32 });
  const near = planAdvice({ plans: { front: plan(4), even: plan(4.2), closer: plan(5) } }, stats, course);
  assert.equal(fit, 'even');
  assert.equal(near.suggested, 'even');
  assert.equal(near.source, 'fit');
  const far = planAdvice({ plans: { front: plan(5), even: plan(5.5), closer: plan(3) } }, stats, course);
  assert.equal(far.suggested, 'closer');
  assert.equal(far.source, 'lineup');
  assert.match(far.why, /이번 상대들/);
  assert.throws(() => planAdvice({ plans: {} }, stats, course), RangeError);
});

test('다음 작전: 추천을 따른 사람에게 작전을 바꾸라 하지 않고, 같은 권유가 세 번 이어지지 않는다', () => {
  const cell = 9;
  const course = COURSES[0];
  const recent = [];
  let longest = 0;
  let run = 0;
  let previous = null;
  for (let seed = 1; seed <= 24; seed++) {
    const me = meAt(cell, .5);
    const lineup = pickLineup({ cell, seed });
    const entrants = [me, ...lineup];
    const advice = planAdvice(battleForecast({ entrants, course, seed, luck: LUCK.league, runs: 16 }), me.stats, course);
    const result = battle({ entrants: [{ ...me, strategy: advice.suggested }, ...lineup], course, seed, luck: LUCK.league });
    const tip = nextTip({ result, meId: 'me', stats: me.stats, course, strategy: advice.suggested, advice, recent: recent.slice(-2) });
    if (!tip) { recent.push(null); previous = null; run = 0; continue; }
    assert.notEqual(tip.key, 'strategy');
    assert.doesNotMatch(tip.text, /작전이 더 맞았어요/);
    run = tip.key === previous ? run + 1 : 1;
    previous = tip.key;
    longest = Math.max(longest, run);
    recent.push(tip.key);
  }
  assert.ok(longest <= 2, `최장 연속 ${longest}`);
  // 추천보다 확실히 나쁜 작전을 쓰고 졌으면 추천 작전을 권한다(범위와 함께)
  const lineup = pickLineup({ cell, seed: 4 });
  const me = meAt(cell, .5);
  const advice = { suggested: 'even', plans: { even: { mean: 3, low: 2, high: 4 }, front: { mean: 6, low: 5, high: 7 }, closer: { mean: 5, low: 4, high: 6 } } };
  const result = battle({ entrants: [{ ...me, strategy: 'front' }, ...lineup], course, seed: 4, luck: LUCK.league });
  if (result.places.find(({ id }) => id === 'me').rank > 1) {
    const tip = nextTip({ result, meId: 'me', stats: me.stats, course, strategy: 'front', advice });
    assert.equal(tip.key, 'strategy');
    assert.match(tip.text, /내 페이스 작전이 더 맞았어요\. 그 작전이면 보통 2~4위쯤 해요\./);
  }
});

// ── "평소보다 많이 달렸어요" 알림의 기준(할 일 ④) ──
const DAY = 86_400_000;
const JOIN = Date.parse('2027-02-08T00:00:00+09:00');
const runAt = (id, day, hour, minutes) => ({ id, startedAt: new Date(JOIN + (day - 1) * DAY + hour * 3_600_000).toISOString(),
  durationSec: minutes * 60, distanceM: minutes * 170, zones: [0.1 * minutes, 0.8 * minutes, 0.1 * minutes, 0, 0], source: 'health' });
const profile = { growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } }, joinedAt: new Date(JOIN).toISOString() };
// 주 5회(월·화·목은 50분, 토는 길게 100분, 일 50분). 가입 전 4주는 주 3회 50분이라 "평소"가 50분이다
const past = [-27, -25, -23, -20, -18, -16, -13, -11, -9, -6, -4, -2].map((day, i) => runAt('p' + i, day, 20, 50));
const habit = Array.from({ length: 42 }, (_, i) => i + 1).filter((day) => [0, 1, 3, 5, 6].includes((day - 1) % 7))
  .map((day) => runAt('r' + day, day, (day - 1) % 7 === 5 ? 7 : 19, (day - 1) % 7 === 5 ? 100 : 50));
const alertsOn = (day, minutes) => {
  const current = runAt('t' + day, day, 7, minutes);
  const before = [...past, ...habit].filter((run) => Date.parse(run.startedAt) < Date.parse(current.startedAt));
  const { notices } = checkRun(current, before, { now: new Date(Date.parse(current.startedAt) + minutes * 60_000 + 60_000).toISOString(), profile });
  return notices.filter((notice) => notice.key === 'over-usual' || notice.key === 'day-over');
};

test('평소 기준: 가입 직후(0주)는 가입 전 기록 기준 — 50분 습관에 100분이면 알린다', () => {
  const alerts = alertsOn(6, 100);           // 가입 첫 토요일
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].key, 'over-usual');
  assert.equal(Math.round(alerts[0].values.usualMinutes), 50);
});

test('평소 기준: 3주째와 6주째에는 토요일 100분이 습관이라 알리지 않고, 습관보다 정말 많은 날(150분)에는 알린다', () => {
  for (const day of [20, 41]) {                 // 3주째·6주째 토요일
    assert.deepEqual(alertsOn(day, 100), [], day + '일 100분');
    const big = alertsOn(day, 150);
    assert.ok(big.some((notice) => notice.key === 'over-usual'), day + '일 150분');
    assert.match(big.find((notice) => notice.key === 'over-usual').text, /평소 \d+분 → 오늘 150분/);
  }
});
