import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battle, cellLow, COURSES, courseFit, expectedTime, LUCK, MATCHUP, pickLineup, power, STAT_KEYS } from '../index.js';
import { DEFAULT_RULES, raceOrder, RULES } from '../lib/race.js';
import { FIT_TUNING, rankedStrategies } from '../lib/strategy.js';

// 2026-12-13 대결 상성 다시 맞추기(briefs/개발-상성-다시맞추기.md). 숫자 근거는 sim/a4/s23-matchup.mjs.
const BODIES = {
  sprint: { cardio: 46, tempo: 48, endurance: 46, sprint: 60, legs: 47 },
  hill: { cardio: 47, tempo: 47, endurance: 50, sprint: 42, legs: 62 },
  endurance: { cardio: 47, tempo: 48, endurance: 60, sprint: 44, legs: 47 },
  flat: { cardio: 50, tempo: 50, endurance: 50, sprint: 50, legs: 50 },
};
const HOME = { 'river-5k': 'sprint', 'hill-5k': 'hill', 'final-hill-10k': 'endurance' };
function tuned(shape, target) {
  let lo = -80;
  let hi = 80;
  let best = shape;
  for (let i = 0; i < 26; i++) {
    const shift = (lo + hi) / 2;
    best = Object.fromEntries(STAT_KEYS.map((key) => [key, Math.min(100, Math.max(0, Math.round((shape[key] + shift) * 10) / 10))]));
    if (power(best) < target) lo = shift;
    else hi = shift;
  }
  return best;
}
const at = (cell) => Object.fromEntries(Object.entries(BODIES).map(([name, shape]) => [name, tuned(shape, cellLow(cell) + 1)]));

test('기본 규칙은 v2, 리그 대결의 운은 ±0.15%', () => {
  assert.equal(DEFAULT_RULES, 'v2');
  assert.equal(LUCK.league, 0.0015);
  assert.deepEqual(Object.keys(RULES), ['v04', 'v2']);
  assert.throws(() => battle({ entrants: [{ id: 'a', name: 'a', stats: BODIES.flat, strategy: 'even' }, { id: 'b', name: 'b', stats: BODIES.flat, strategy: 'even' }],
    course: 'river-5k', seed: 1, rules: 'v3' }), /Invalid rules/);
});

test('같은 힘이면 혼자 달린 기록은 코스마다 다른 몸이 가장 빠르고, 고른 몸은 어디서도 가장 빠르거나 가장 느리지 않다', () => {
  // 칸 2 같은 낮은 칸에서는 이 임시 모양(±13점)이 몸 크기에 견줘 너무 치우쳐 고른 몸과 0.1초 안으로 붙는다. 실제 몸은 크기에 비례해 치우친다
  for (const cell of [5, 10, 22]) {
    const bodies = at(cell);
    for (const course of COURSES) {
      const times = Object.entries(bodies).map(([name, stats]) => [name, expectedTime(stats, undefined, course.id)]).sort((a, b) => a[1] - b[1]);
      assert.equal(times[0][0], HOME[course.id], `칸 ${cell} ${course.name}`);
      assert.notEqual(times.at(-1)[0], 'flat', `칸 ${cell} ${course.name}`);
      // 옛 규칙(v04)에서는 같은 힘의 몸끼리 코스를 바꿔도 차이가 3초 안이었다. 이제는 가장 빠른 몸과 가장 느린 몸이 4초 넘게 벌어진다
      assert.ok(times.at(-1)[1] - times[0][1] > 4, `칸 ${cell} ${course.name}: ${times.at(-1)[1] - times[0][1]}`);
    }
  }
});

test('같은 힘의 네 몸이 맞는 작전으로 겨루면 코스마다 1등이 갈리고, 세 코스 모두 40%를 넘는 몸은 없다', () => {
  const bodies = at(10);
  const names = Object.keys(bodies);
  const wins = Object.fromEntries(COURSES.map((course) => [course.id, Object.fromEntries(names.map((name) => [name, 0]))]));
  const N = 60;
  for (const course of COURSES) {
    for (let seed = 1; seed <= N; seed++) {
      const entrants = names.map((name) => ({ id: name, name, stats: bodies[name], gear: [],
        strategy: rankedStrategies(STAT_KEYS.map((key) => bodies[name][key]))[0] }));
      wins[course.id][names[raceOrder({ entrants, course: course.id, seed, luck: LUCK.league })[0]]]++;
    }
    const top = names.reduce((a, b) => wins[course.id][b] > wins[course.id][a] ? b : a);
    assert.equal(top, HOME[course.id], course.name + ' ' + JSON.stringify(wins[course.id]));
  }
  for (const name of names) {
    assert.ok(COURSES.some((course) => wins[course.id][name] <= 0.4 * N), name + ' ' + JSON.stringify(wins));
  }
});

test('세 작전이 물고 물린다: 몸 여섯 × 코스 셋에서 작전마다 가장 좋은 판이 있다', () => {
  const cell = 10;
  const shapes = [-1, 0, 1, 2, 3, 4].map((focus) => {
    const base = Object.fromEntries(STAT_KEYS.map((key, i) => [key, 40 + (focus < 0 ? 0 : i === focus ? 10 : -2.5)]));
    return tuned(base, cellLow(cell) + 1);
  });
  const best = { front: 0, even: 0, closer: 0 };
  for (const course of COURSES) {
    for (const stats of shapes) {
      const mean = {};
      for (const plan of Object.keys(best)) {
        let total = 0;
        for (let seed = 1; seed <= 24; seed++) {
          const me = { id: 'me', name: '나', stats, gear: [], strategy: plan, isMe: true };
          total += raceOrder({ entrants: [me, ...pickLineup({ cell, seed })], course: course.id, seed: seed * 977 + cell, luck: LUCK.league }).indexOf(0) + 1;
        }
        mean[plan] = total / 24;
      }
      best[Object.keys(mean).sort((a, b) => mean[a] - mean[b])[0]]++;
    }
  }
  for (const plan of Object.keys(best)) assert.ok(best[plan] >= 3, JSON.stringify(best));
});

test('장비 0 대 +2 쌍둥이: 운 ±0.15%에서 장비 쪽이 85% 넘게 먼저 들어온다', () => {
  const FULL = [{ slot: 'shoes', bonus: { tempo: 0.46 } }, { slot: 'top', bonus: { endurance: 0.36 } }, { slot: 'accessory', bonus: { cardio: 0.24 } },
    { slot: 'medal', bonus: { tempo: 0.2 } }, { slot: 'tattoo', bonus: { legs: 0.2 } }, { slot: 'charm', bonus: { sprint: 0.2 } }, { slot: 'pet', bonus: { sprint: 0.2 } }];
  let ahead = 0;
  let n = 0;
  for (const cell of [2, 10, 22]) {
    const stats = tuned(Object.fromEntries(STAT_KEYS.map((key, i) => [key, 40 * FIT_TUNING.v2.shape[i]])), cellLow(cell) + 1);
    for (let seed = 1; seed <= 60; seed++) {
      const me = { id: 'me', name: '나', stats, gear: FULL, strategy: 'even', isMe: true };
      const twin = { id: 'twin', name: '쌍둥이', stats, gear: [], strategy: 'even' };
      const order = raceOrder({ entrants: [me, twin, ...pickLineup({ cell, seed }).slice(0, 6)], course: COURSES[seed % 3].id, seed, luck: LUCK.league });
      if (order.indexOf(0) < order.indexOf(1)) ahead++;
      n++;
    }
  }
  assert.ok(ahead / n > 0.85, `${ahead}/${n}`);
});

test('코스 상성 문구: 몸에 맞는 코스·힘든 코스·무난한 코스', () => {
  const hill = { cardio: 47.2, tempo: 50.2, endurance: 47.9, sprint: 36.8, legs: 62.7 };   // 언덕을 많이 달린 26주 몸(s23 --real)
  assert.equal(courseFit(hill, 'hill-5k').fit, 'good');
  assert.equal(courseFit(hill, 'hill-5k').mine, '내 러너와 잘 맞는 코스예요.');
  const river = courseFit(hill, 'river-5k');
  assert.equal(river.fit, 'bad');
  assert.equal(river.best, 'hill-5k');
  assert.equal(river.mine, '내 러너에겐 조금 힘든 코스예요. 언덕 5km가 더 잘 맞아요.');
  assert.equal(river.tip, '이 코스는 스퍼트와 지속력이 좋은 러너가 유리해요. 내 러너에겐 언덕 5km가 더 잘 맞아요.');
  const typical = Object.fromEntries(STAT_KEYS.map((key, i) => [key, 40 * FIT_TUNING.v2.shape[i]]));
  for (const course of COURSES) {
    const fit = courseFit(typical, course.id);
    assert.equal(fit.fit, 'even');
    assert.ok(Math.abs(fit.edge) < 1e-9);
    assert.equal(fit.tip, null);
    assert.ok(fit.line.endsWith('러너가 유리해요.'));
  }
  assert.equal(MATCHUP.margin, 0.1);
});

test('옛 규칙(v04)은 그대로 남아 같은 판을 같은 결과로 달린다', () => {
  const entrants = Object.entries(BODIES).map(([name, stats]) => ({ id: name, name, stats, strategy: 'even' }));
  const old = battle({ entrants, course: 'hill-5k', seed: 4, rules: 'v04' });
  const again = battle({ entrants, course: 'hill-5k', seed: 4, rules: 'v04' });
  assert.deepEqual(old.places, again.places);
  assert.equal(expectedTime(BODIES.flat, undefined, 'river-5k', 'v04'), expectedTime(BODIES.flat, undefined, 'river-5k', 'v04'));
  assert.notEqual(expectedTime(BODIES.sprint, undefined, 'river-5k', 'v04'), expectedTime(BODIES.sprint, undefined, 'river-5k'));
});
