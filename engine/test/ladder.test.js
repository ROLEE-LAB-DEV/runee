import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battle, battleWhatIf, cellLow, cellOf, cellRoster, cellStanding, displayStats, expectedTime, gearBonus, LADDER,
  ladderAt, leagueOf, pickLineup, power, rebuildBody, STAT_KEYS, typicalGear } from '../index.js';
import { CELL_BUFFER, LINEUP_SIZE, nextOpponentCell, ROSTER_SIZE } from '../lib/ladder.js';

// design/A4-성장모델.md 3장: 달리기 힘, 리그 칸, 칸의 러너들, 내 리그 고정, 오늘의 상대.
const flat = (value) => Object.fromEntries(STAT_KEYS.map((key) => [key, value]));
const shaped = (value, focus, boost) => Object.fromEntries(STAT_KEYS.map((key) => [key, value + (key === focus ? boost : -boost / 4)]));
const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T06:00:00+09:00');
const dayLabel = (day) => new Date(T0 + day * DAY + 9 * 3_600_000).toISOString().slice(0, 10);
const run = (day, minutes = 35) => ({ id: 'd' + day, startedAt: new Date(T0 + day * DAY).toISOString().replace('.000Z', '+00:00'),
  durationSec: 60 * minutes, distanceM: 150 * minutes, zones: [0.1 * minutes, 0.8 * minutes, 0.1 * minutes, 0, 0], source: 'health' });
const steady = (weeks, days = [0, 2, 4, 6], from = 0) => Array.from({ length: weeks - from }, (_, w) => days.map((d) => run((w + from) * 7 + d))).flat();

test('달리기 힘: 고른 몸이면 몸 평균과 같고, 같은 평균이면 지구력에 몰린 몸이 더 높다', () => {
  for (const value of [10, 25, 40, 60, 80]) assert.ok(Math.abs(power(flat(value)) - value) < 1e-9);
  assert.ok(Math.abs(power(flat(33.3)) - 33.3) < 0.02);
  assert.ok(power(flat(41)) > power(flat(40)));
  assert.ok(power(shaped(40, 'endurance', 10)) > 40.3);
  assert.ok(power(shaped(40, 'cardio', 10)) < 39.8);
  assert.throws(() => power({ cardio: 1 }), RangeError);
});

test('칸과 리그: 10~50은 2점 폭, 50 위는 1.5점 폭, 네 칸이 한 리그, 리그 8개 위는 정상', () => {
  assert.deepEqual([10, 11.99, 12, 49.99, 50, 51.49, 51.5, 67.99, 68, 5].map(cellOf), [0, 0, 1, 19, 20, 20, 21, 31, 32, 0]);
  assert.deepEqual([0, 1, 19, 20, 21, 32].map(cellLow), [10, 12, 48, 50, 51.5, 68]);
  assert.deepEqual(leagueOf(0), { cell: 0, low: 10, high: 12, summit: false, league: 1, step: 4 });
  assert.deepEqual(leagueOf(3), { cell: 3, low: 16, high: 18, summit: false, league: 1, step: 1 });
  assert.equal(leagueOf(4).league, 2);
  assert.deepEqual(leagueOf(31), { cell: 31, low: 66.5, high: 68, summit: false, league: 8, step: 1 });
  assert.deepEqual(leagueOf(32), { cell: 32, low: 68, high: 69.5, summit: true, league: 9, step: 1 });
  assert.equal(leagueOf(34).step, 3);
  assert.equal(LADDER.summitCell, 32);
  const at = ladderAt(40.5);
  assert.equal(at.cell, 15);
  assert.ok(Math.abs(at.toNext - 1.5) < 1e-9);
  assert.ok(at.toNextSeconds > 5 && at.toNextSeconds < 20);       // 다음 칸까지 강변 5km 기준 약 몇 초
  assert.throws(() => leagueOf(-1), RangeError);
});

test('오늘의 상대 칸은 위 경계에서 오르고, 아래 경계에서 0.5점 더 내려가야 내려간다', () => {
  assert.equal(nextOpponentCell(5, 21.9), 5);
  assert.equal(nextOpponentCell(5, 22), 6);
  assert.equal(nextOpponentCell(5, 26.1), 8);
  assert.equal(nextOpponentCell(5, 20 - CELL_BUFFER + 0.01), 5);
  assert.equal(nextOpponentCell(5, 20 - CELL_BUFFER - 0.01), 4);
  assert.equal(nextOpponentCell(5, 14), 2);       // 14는 칸 2(14~16)의 아래 끝. 칸 3의 아래 경계 16 − 0.5 밑이다
  assert.equal(nextOpponentCell(0, 3), 0);
});

test('칸의 러너 열 명: 누구에게나 같고, 칸의 폭에 고르게 서 있고, 그 칸의 보통 장비를 쓴다', () => {
  const names = new Set();
  for (const cell of [0, 1, 7, 15, 19, 20, 27, 31, 33]) {
    const roster = cellRoster(cell);
    assert.deepEqual(cellRoster(cell), roster);
    assert.equal(roster.length, ROSTER_SIZE);
    const { low, high } = leagueOf(cell);
    roster.forEach((runner, k) => {
      const strength = power(runner.stats);
      assert.ok(strength > low - 0.15 && strength < high + 0.15, `cell ${cell} spot ${k}: ${strength}`);
      assert.ok(Math.abs(strength - (low + (k + 0.5) / ROSTER_SIZE * (high - low))) < 0.15);
      assert.ok(Math.abs(gearBonus(runner.gear).sum - typicalGear(cell)) < 1e-9);
      assert.equal(runner.condition, 50);
      assert.ok(['front', 'even', 'closer'].includes(runner.strategy));
      names.add(runner.name);
    });
    const plans = roster.map((runner) => runner.strategy);
    for (const plan of ['front', 'even', 'closer']) assert.ok(plans.filter((p) => p === plan).length <= 4);
    // 몸 모양이 섞여 있다: 코스마다 가장 빠른 러너가 늘 같은 사람은 아니다
    assert.ok(new Set(roster.map((runner) => STAT_KEYS.reduce((best, key) => runner.stats[key] > runner.stats[best] ? key : best))).size >= 3);
  }
  const all = new Set();
  for (let cell = 0; cell < 40; cell++) for (const runner of cellRoster(cell)) all.add(runner.name);
  assert.equal(all.size, 400);                      // 마흔 칸의 러너 이름이 겹치지 않는다
  roster0Untouched();
  assert.throws(() => cellRoster(1.5), RangeError);
});
function roster0Untouched() {
  const first = cellRoster(0);
  first[0].stats.tempo = 99;
  assert.notEqual(cellRoster(0)[0].stats.tempo, 99);  // 돌려준 값을 바꿔도 명단은 그대로다
}

test('한 판의 일곱 명: 라이벌은 늘 들어오고 나머지는 아래·가운데·위에서 고르게', () => {
  const roster = cellRoster(12);
  const rivalId = roster[8].id;
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const lineup = pickLineup({ cell: 12, seed, rivalId });
    assert.equal(lineup.length, LINEUP_SIZE);
    assert.ok(lineup.some((runner) => runner.id === rivalId));
    assert.equal(new Set(lineup.map((runner) => runner.id)).size, LINEUP_SIZE);
    assert.deepEqual([lineup.filter((r) => r.spot < 3).length, lineup.filter((r) => r.spot >= 3 && r.spot < 7).length,
      lineup.filter((r) => r.spot >= 7).length], [2, 3, 2]);
    assert.deepEqual(pickLineup({ cell: 12, seed, rivalId }), lineup);
    lineup.forEach((runner) => seen.add(runner.id));
  }
  assert.equal(seen.size, ROSTER_SIZE);              // 여러 판에 걸쳐 열 명이 모두 나온다
  assert.equal(pickLineup({ cell: 12, seed: 7 }).length, LINEUP_SIZE);
  assert.throws(() => pickLineup({ cell: 12, seed: -1 }), RangeError);
});

test('칸 안에서 자랄수록 예상 기록으로 앞서는 러너가 늘고 1위가 잦아진다', () => {
  const cell = 15;                                   // 힘 40~42
  const standing = (value) => cellStanding({ stats: flat(value), gear: [] }, cell, 'river-5k');
  const low = standing(40);
  const mid = standing(41);
  const high = standing(42);
  assert.equal(low.of, ROSTER_SIZE);
  assert.ok(low.ahead <= 2 && high.ahead >= 8 && mid.ahead > low.ahead && mid.ahead < high.ahead, [low.ahead, mid.ahead, high.ahead].join(' '));
  assert.ok(low.next && low.next.gapSec > 0);        // 바로 앞 러너와의 차이(초)
  assert.equal(high.runners.length, ROSTER_SIZE);
  // 장비를 끼면 같은 몸으로도 더 많은 러너를 앞선다(칸은 장비를 빼고 정한다)
  const full = [{ slot: 'shoes', bonus: { tempo: 0.5 } }, { slot: 'top', bonus: { endurance: 0.4 } }, { slot: 'accessory', bonus: { cardio: 0.3 } },
    { slot: 'medal', bonus: { endurance: 0.2 } }, { slot: 'tattoo', bonus: { sprint: 0.2 } }, { slot: 'charm', bonus: { legs: 0.2 } }, { slot: 'pet', bonus: { tempo: 0.2 } }];
  assert.ok(cellStanding({ stats: flat(41), gear: full }, cell, 'river-5k').timeSec < mid.timeSec);
  // 실제 판: 쉬움 위주로 달린 러너의 몸 모양(스퍼트가 낮다)에 그 칸의 보통 장비를 끼고, 세 코스를 돌아가며
  const natural = { cardio: 52.4, tempo: 55.7, endurance: 53.9, sprint: 37.3, legs: 46.7 };
  const tuned = (target) => {
    let lo = -60;
    let hi = 60;
    let best = natural;
    for (let i = 0; i < 30; i++) {
      const shift = (lo + hi) / 2;
      best = Object.fromEntries(STAT_KEYS.map((key) => [key, Math.round((natural[key] + shift) * 10) / 10]));
      if (power(best) < target) lo = shift;
      else hi = shift;
    }
    return best;
  };
  const typical = cellRoster(cell)[0].gear;
  const courses = ['river-5k', 'hill-5k', 'final-hill-10k'];
  const wins = (target) => {
    let first = 0;
    const stats = tuned(target);
    for (let seed = 1; seed <= 300; seed++) {
      const me = { id: 'me', name: '나', stats, gear: typical, strategy: 'even', isMe: true };
      const { places } = battle({ entrants: [me, ...pickLineup({ cell, seed })], course: courses[seed % 3], seed });
      if (places[0].id === 'me') first++;
    }
    return first / 300;
  };
  const bottom = wins(40);
  const middle = wins(41);
  const top = wins(42);
  // design/A4 3-3: 맨 아래 약 5%, 가운데 약 13%, 맨 위 약 22%
  assert.ok(bottom < 0.11 && middle > 0.08 && middle < 0.20 && top > 0.17 && top > bottom + 0.1, `bottom ${bottom}, middle ${middle}, top ${top}`);
});

test('같은 판을 몸이나 장비만 바꿔 다시 달린다("4주 전의 나였다면", "이 신발이 없었다면")', () => {
  const gear = [{ id: 'shoes-1', slot: 'shoes', bonus: { tempo: 0.5 } }];
  const me = { id: 'me', name: '나', stats: flat(41), gear, strategy: 'even', isMe: true };
  const input = { entrants: [me, ...pickLineup({ cell: 15, seed: 11 })], course: 'hill-5k', seed: 11 };
  const result = battle(input);
  const mine = result.places.find((place) => place.id === 'me');
  assert.deepEqual(battleWhatIf(input, { stats: flat(41) }), { rank: mine.rank, timeSec: mine.timeSec });
  const past = battleWhatIf(input, { stats: flat(39.6) });        // 4주 전의 몸
  assert.ok(past.timeSec > mine.timeSec && past.rank >= mine.rank);
  const bare = battleWhatIf(input, { gear: [] });
  assert.deepEqual(bare, { rank: result.withoutGear.rank, timeSec: result.withoutGear.timeSec });
  assert.throws(() => battleWhatIf(input, {}), RangeError);
  assert.throws(() => battleWhatIf({ ...input, entrants: input.entrants.map((e) => ({ ...e, isMe: false })) }, { gear: [] }), RangeError);
});

test('내 리그(가장 높이 오른 칸)는 쉬어도 내려가지 않고, 오늘의 상대만 지금 몸에 맞춘다', () => {
  const runs = steady(40);
  const trained = rebuildBody(runs, { now: dayLabel(40 * 7) });
  assert.ok(Math.abs(trained.power - power(displayStats(trained))) < 0.1);
  assert.equal(trained.cell, cellOf(trained.peakPower));          // 자라는 동안에는 둘이 같다
  const rested = rebuildBody(runs, { now: dayLabel(52 * 7) });   // 12주 쉼
  assert.ok(rested.peakPower >= trained.peakPower);
  assert.ok(rested.power < trained.power - 4);
  assert.ok(rested.cell < trained.cell);                           // 오늘의 상대는 지금 몸에 맞는 칸의 러너들
  assert.ok(cellOf(rested.peakPower) >= cellOf(trained.peakPower));   // 내 리그는 그대로
  assert.ok(rested.power >= cellLow(rested.cell) - CELL_BUFFER - 1e-9);
  const back = rebuildBody([...runs, ...steady(58, [0, 2, 4, 6], 52)], { now: dayLabel(58 * 7) });   // 돌아와 6주
  assert.ok(back.cell >= trained.cell);
  assert.ok(back.peakPower >= rested.peakPower);
  // 가장 높았던 힘은 기록이 늘어도 줄지 않는다
  let peak = 0;
  for (const week of [4, 12, 30, 40, 44, 52, 54, 58]) {
    const body = rebuildBody([...runs, ...steady(58, [0, 2, 4, 6], 52)], { now: dayLabel(week * 7) });
    assert.ok(body.peakPower >= peak - 1e-12);
    peak = body.peakPower;
  }
  assert.ok(expectedTime(displayStats(trained), undefined, 'river-5k') < expectedTime(displayStats(rested), undefined, 'river-5k'));
});
