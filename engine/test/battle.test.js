import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battle, battleReward, COURSES, describeStrategy, expectedTime, gearBonus, makeOpponents, nextTip, STAT_KEYS } from '../index.js';
import { raceLuck, raceOrder } from '../lib/race.js';
import { decisiveSegment, makeReplay } from '../lib/replay.js';
import { FIT_TUNING, STRATEGY_TUNING, tunePlan } from '../lib/strategy.js';
import { COMMENTARY, commentaryFor } from '../lib/commentary.js';

const stats = (value = 50) => Object.fromEntries(STAT_KEYS.map((key) => [key, value]));
const entry = (id, values = {}) => ({ id, name: id, stats: stats(), strategy: 'even', ...values });
const duel = { entrants: [entry('나', { isMe: true }), entry('봄바람', { strategy: 'closer' })], course: 'river-5k', seed: 9 };
const close = (first, second) => assert.ok(Math.abs(first - second) < 1e-9, first + ' vs ' + second);
// 실제로 달려 쌓은 몸의 보통 비율(v2 작전 맞춤의 기준). 다섯이 같은 몸은 v2에서 "스퍼트가 보통보다 센 몸"이다.
const typical = (value = 50) => Object.fromEntries(STAT_KEYS.map((key, i) => [key, value * FIT_TUNING.v2.shape[i]]));

test('gear trims by slot then stat, accounts for all cuts, and leaves input unchanged', () => {
  const items = [
    { slot: 'pet', bonus: { sprint: 0.075 } },
    { slot: 'top', bonus: { legs: 0.75, tempo: 0.8, endurance: 0.5 } },
    null, { slot: 'outfit', bonus: { tempo: 9 } },
    { slot: 'shoes', bonus: { cardio: 0.6, tempo: 0.5 } },
  ];
  const snapshot = structuredClone(items);
  const result = gearBonus(items);
  assert.deepEqual(items, snapshot);
  assert.deepEqual(Object.keys(result.bySlot), ['shoes', 'top', 'pet']);
  assert.equal(result.sum, 2);
  close(result.total.tempo, 1);
  close(result.total.endurance, 0.4);
  assert.deepEqual(result.cut, { tempo: 0.3, endurance: 0.1, legs: 0.75, sprint: 0.075 });
});

test('the seed makes the full battle reproducible, including with Korean ids', () => {
  const snapshot = structuredClone(duel);
  const result = battle(duel);
  assert.deepEqual(result, battle(structuredClone(duel)));
  assert.deepEqual(raceOrder(duel).map((index) => duel.entrants[index].id), result.places.map(({ id }) => id));
  assert.notDeepEqual(battle(duel).places, battle({ ...duel, seed: 10 }).places);
  assert.deepEqual(duel, snapshot);
});

test('a close player finish adds replay data without changing the places or times', () => {
  const entrants = [100, 70, 30, 30].map((value, index) => entry(String(index), { stats: stats(value) }));
  const input = { entrants, course: 'river-5k', seed: 12 };
  const withoutPlayer = battle(input);
  const withPlayer = battle({ ...input, entrants: entrants.map((runner, i) => ({ ...runner, isMe: i === 2 })) });
  assert.deepEqual(withPlayer.places, withoutPlayer.places);
  const { closeFinish, ...replay } = withPlayer.replay;
  const { closeFinish: noClose, ...otherReplay } = withoutPlayer.replay;
  assert.deepEqual(replay, otherReplay);
  assert.deepEqual(noClose, { close: false, ids: [], gapSec: null, fromT: null });
  assert.equal(closeFinish.close, true);
  assert.deepEqual(closeFinish.ids, ['2', '3']);
  close(closeFinish.gapSec, withPlayer.places[3].timeSec - withPlayer.places[2].timeSec);
});

test('the leading pair qualifies at a 1.5-second gap and slows at the 90% distance mark', () => {
  const entrants = [entry('leader'), entry('second'), entry('third')];
  const replay = (gap) => makeReplay(entrants, { distanceM: 1000, kind: 'flat' }, Array.from({ length: 101 }, (_, step) => ({
    times: [100, 100 + gap, 120].map((time) => time * step / 100),
    order: [0, 1, 2],
    tank: [100, 100, 100],
  })), [], 9);
  assert.deepEqual(replay(1.5).closeFinish, {
    close: true, ids: ['leader', 'second'], gapSec: 1.5, fromT: 90 / 120,
  });
  assert.equal(replay(1.5001).closeFinish.close, false);
});

test('commentary has at least 30 distinct respectful lines matched to the race context', () => {
  const lines = Object.values(COMMENTARY).flat();
  assert.ok(new Set(lines.map(({ text }) => text)).size >= 30);
  for (const { text } of lines) {
    assert.doesNotMatch(text, /꼴찌|느림보|낙오|형편없|못난|한심|근력|달리세요|운동하세요/);
  }
  const event = { type: 'lead' };
  const entrant = entry('bot-1', { name: '연습 봄바람', strategy: 'front' });
  const sample = (progress, course, strategy) => new Set(Array.from({ length: 64 }, (_, sequence) =>
    commentaryFor({ event, entrant: { ...entrant, strategy }, course, progress, seed: 9, sequence })));
  const early = sample(.2, COURSES[0], 'front');
  assert.ok([...early].every((text) => text.startsWith('연습 봄바람 선수')));
  assert.ok(early.has('연습 봄바람 선수가 초반부터 앞에서 끄는 작전으로 선두를 잡았어요.'));
  assert.ok(early.has('연습 봄바람 선수가 평지 코스의 새 선두예요.'));
  assert.ok(!sample(.2, COURSES[0], 'even').has('연습 봄바람 선수가 초반부터 앞에서 끄는 작전으로 선두를 잡았어요.'));
  assert.ok(!sample(.5, COURSES[1], 'front').has('연습 봄바람 선수가 평지 코스의 새 선두예요.'));
  assert.ok(sample(.9, COURSES[2], 'closer').has('연습 봄바람 선수가 막판에 치고 나가 선두에 섰어요.'));
});

test('commentary replays exactly and keeps the places and times from engine 1.7 (rules v04)', () => {
  const entrants = [entry('me', { name: '나', isMe: true }),
    entry('bot-1', { name: '연습 봄바람', strategy: 'closer' })];
  const previousTimes = [
    [1416.5374648155173, 1436.2030509525564],
    [1424.5425261849255, 1444.3171407487523],
    [2865.867054398273, 2903.8336718195674],
  ];
  for (const [i, course] of COURSES.entries()) {
    const input = { entrants, course, seed: 9, rules: 'v04' };
    const { places, replay } = battle(input);
    assert.deepEqual(replay.events, battle(structuredClone(input)).replay.events);
    assert.deepEqual(places.map(({ id, rank }) => [id, rank]), [['me', 1], ['bot-1', 2]]);
    places.forEach((place, index) => {
      close(place.timeSec, previousTimes[i][index]);
      close(place.gapSec, previousTimes[i][index] - previousTimes[i][0]);
    });
    assert.ok(replay.events.filter(({ id }) => id === 'bot-1').every(({ text }) => text.startsWith('연습 봄바람 ')));
  }
});

test('next tip uses the recommendation, uphill overlap and late loss in that order', () => {
  // 막판 스퍼트를 아직 고르지 않은 경우에만 'late' 작전을 권한다.
  const me = entry('me', { isMe: true, stats: { ...stats(20), endurance: 26 } });
  const result = battle({ ...duel, entrants: [me, entry('rival', { stats: stats(90) })] });
  const { suggested } = describeStrategy(me.stats, result.course);
  const get = (course, segment, fromM, toM, strategy = suggested) => nextTip({
    result: { ...result, course, replay: undefined, decisive: { segment, fromM, toM } },
    meId: me.id, stats: me.stats, course, strategy,
  });
  const different = suggested === 'even' ? 'front' : 'even';
  assert.equal(result.places.find(({ id }) => id === me.id).rank, 2);
  assert.equal(get(COURSES[2], 'final', 8000, 10000, different).key, 'strategy');
  assert.equal(get(COURSES[2], 'final', 8000, 10000).key, 'hill');
  assert.equal(get(COURSES[1], 'early', 1000, 2000).key, 'hill');
  assert.equal(get(COURSES[1], 'middle', 2000, 3000).key, 'course');
  assert.equal(get(COURSES[0], 'final', 4000, 5000).key, 'late');
  assert.equal(get(COURSES[0], 'start', 0, 1000).key, 'course');
  const frames = [
    { order: [me.id, 'rival'], distM: [0, 0] },
    { order: [me.id, 'rival'], distM: [4000, 3990] },
    { order: ['rival', me.id], distM: [5000, 5000] },
  ];
  assert.equal(nextTip({ result: { ...result, decisive: { segment: 'start', fromM: 0, toM: 1000 }, replay: { frames } },
    meId: me.id, stats: me.stats,
    course: result.course, strategy: suggested }).key, 'late');
  assert.equal(nextTip({ result, meId: 'rival', stats: stats(90), course: result.course, strategy: 'even' }), null);
});

test('changing only strategy preserves both pre-assigned draws for every runner', () => {
  const change = { ...duel, entrants: duel.entrants.map((runner) => ({ ...runner, strategy: 'front' })) };
  for (let i = 0; i < duel.entrants.length; i++) {
    assert.deepEqual(raceLuck(duel.seed, duel.entrants[i]), raceLuck(change.seed, change.entrants[i]));
  }
  assert.notDeepEqual(battle(duel).places.map((p) => p.timeSec), battle(change).places.map((p) => p.timeSec));
});

test('lower condition does not improve average place over 400 paired app races', (t) => {
  const me = entry('me', { stats: stats(40), isMe: true });
  const course = 'river-5k';
  const ranks = [0, 0];
  for (let seed = 0; seed < 400; seed++) {
    const opponents = makeOpponents({ me, course, seed, count: 7 });
    assert.deepEqual(raceLuck(seed, { ...me, condition: 40 }), raceLuck(seed, { ...me, condition: 60 }));
    for (const [i, condition] of [40, 60].entries()) {
      const { places } = battle({ entrants: [{ ...me, condition }, ...opponents], course, seed });
      ranks[i] += places.find(({ id }) => id === me.id).rank;
    }
  }
  const [low, high] = ranks.map((rank) => rank / 400);
  assert.ok(low >= high, `condition 40: ${low}, condition 60: ${high}`);
  t.diagnostic(`average place (400 paired seeds): condition 40 = ${low}, condition 60 = ${high}`);
});

test('2 and 9 runners get 121 uniform-time frames and an unambiguous finish', () => {
  for (const entrants of [duel.entrants, Array.from({ length: 9 }, (_, i) => entry('r-' + i))]) {
    const result = battle({ ...duel, course: COURSES[2], entrants });
    const { frames, events } = result.replay;
    assert.equal(result.replay.durationSec, 45);
    assert.equal(frames.length, 121);
    frames.forEach((frame, i) => {
      assert.equal(frame.t, i / 120);
      assert.equal(frame.order.length, entrants.length);
      assert.ok(frame.tank.every((tank) => tank >= 0 && tank <= 100));
      assert.ok(frame.distM.every((distance, j) => !i || distance >= frames[i - 1].distM[j]));
    });
    assert.deepEqual(frames[0].distM, entrants.map(() => 0));
    assert.deepEqual(frames.at(-1).order, result.places.map((p) => p.id));
    assert.deepEqual(frames.at(-1).distM, entrants.map(() => 10_000));
    const finishes = events.filter((e) => e.type === 'finish');
    assert.deepEqual(finishes.map((e) => e.id), result.places.map((p) => p.id));
    assert.equal(finishes.at(-1).at, 1);
    assert.ok(events.every((e, i) => e.at >= (events[i - 1]?.at ?? 0) && e.at <= 1 && e.text.length > 0));
    assert.equal(result.decisive.toM - result.decisive.fromM, 2000);
  }
});

test('a late pass into seventh place does not hide the biggest loss to sixth place', () => {
  const checkpoints = Array.from({ length: 101 }, (_, step) => {
    const myTime = 15 * step + 0.45 * Math.min(step, 20);
    const ahead = [14.5, 14.6, 14.7, 14.8, 14.9, 15].map((pace) => pace * step);
    const rivalTime = 15 * step + 0.08 * Math.min(step, 80) + 0.25 * Math.max(0, step - 80);
    const times = [myTime, ...ahead, rivalTime];
    const order = [...times.keys()].sort((a, b) => times[a] - times[b]);
    return { times, order, tank: Array(8).fill(60) };
  });
  const details = Array.from({ length: 100 }, () => Array(8).fill({
    tired: false, blocked: false, kick: false, grade: 0, war: false,
  }));
  assert.equal(checkpoints[82].order.indexOf(0), 7);
  assert.equal(checkpoints[100].order.indexOf(0), 6);
  const events = [{ step: 90, index: 0, type: 'pass', n: 1, end: true }];
  assert.deepEqual(decisiveSegment(0, COURSES[0], checkpoints, details, events), {
    segment: 'start', fromM: 0, toM: 1000,
    text: '0~1km 구간에서 앞 선수와 9초 벌어졌어요. 앞 선수보다 초반 속도가 느렸어요.',
  });
});

test('battle and gear reject invalid inputs with RangeError', () => {
  const options = [
    undefined, { ...duel, course: 'unknown' }, { ...duel, seed: -1 }, { ...duel, seed: 1.5 },
    { ...duel, entrants: [entry('only')] }, { ...duel, entrants: Array(10).fill(entry('too-many')) },
    { ...duel, entrants: [entry('same'), entry('same')] },
    { ...duel, entrants: [entry('a'), entry('b', { condition: 76 })] },
    { ...duel, entrants: [entry('a'), entry('b', { strategy: 'unknown' })] },
    { ...duel, entrants: [entry('a'), entry('b', { stats: { ...stats(), tempo: NaN } })] },
  ];
  options.forEach((option) => assert.throws(() => battle(option), RangeError));
  assert.throws(() => gearBonus([{ slot: 'top', bonus: { legs: -1 } }]), RangeError);
});

test('practice matching uses bare course times and reproduces the full seeded lineup', () => {
  const me = entry('me', { gear: [{ slot: 'shoes', bonus: { tempo: 2, legs: 1 } }] });
  for (const course of COURSES) {
    const input = { me, course, seed: 412, count: 8 };
    const opponents = makeOpponents(input);
    assert.deepEqual(opponents, makeOpponents(input));
    assert.deepEqual(opponents, makeOpponents({ ...input, me: { ...me, strategy: 'front' } }));
    const bareOpponents = makeOpponents({ ...input, me: { ...me, gear: [] } });
    const withoutGear = (lineup) => lineup.map(({ gear, ...runner }) => runner);
    assert.deepEqual(withoutGear(opponents), withoutGear(bareOpponents));
    const reference = expectedTime(me.stats, undefined, course);
    assert.ok(expectedTime(me.stats, gearBonus(me.gear).total, course) < reference);
    opponents.forEach((bot, i) => {
      assert.equal(bot.id, 'bot-' + (i + 1));
      const ratio = expectedTime(bot.stats, undefined, course) / reference;
      assert.ok(ratio >= 0.995 - 1e-7 && ratio <= 1.005 + 1e-7, String(ratio));
    });
  }
});

test('practice names skip the player nickname and stay unique, with varied plans and shapes', () => {
  const testedNames = new Set();
  const course = 'hill-5k';
  let matches = 0;
  for (let seed = 0; seed < 64; seed++) {
    const me = entry('bot-3', { name: seed % 2 ? '새벽바람' : '연습 새벽바람',
      stats: { ...stats(25), cardio: 35 } });
    const opponents = makeOpponents({ me, course, seed });
    const names = opponents.map((bot) => bot.name);
    assert.equal(new Set(names).size, 7);
    assert.equal(new Set([me.id, ...opponents.map((bot) => bot.id)]).size, 8);
    assert.ok(names.every((name) => name.startsWith('연습 ') && name !== '연습 새벽바람'));
    assert.ok(Object.values(Object.groupBy(opponents, (bot) => bot.strategy)).every((group) => group.length <= 3));
    matches += opponents.filter((bot) => describeStrategy(bot.stats, course).suggested === bot.strategy).length;
    const focuses = new Set(opponents.map((bot) => {
      const values = STAT_KEYS.map((key) => bot.stats[key]);
      const maximum = Math.max(...values);
      return values.every((value) => value === maximum) ? -1 : values.indexOf(maximum);
    }));
    assert.equal(focuses.size, 5);
    names.forEach((name) => testedNames.add(name));
  }
  assert.ok(testedNames.size >= 24);
  assert.ok(matches > 0.8 * 64 * 7);
});

test('the recommended strategy adds speed in its phase for each specialist body', () => {
  const basePlan = { phaseBonus: 0 };
  const specialties = [
    ['cardio', 'front'], ['endurance', 'even'], ['sprint', 'closer'], ['legs', 'closer'],
  ];
  for (const [focus, recommended] of specialties) {
    const body = { ...stats(23), [focus]: 33 };
    assert.equal(describeStrategy(body, duel.course).suggested, recommended);
    const values = STAT_KEYS.map((key) => body[key]);
    assert.ok(tunePlan(basePlan, recommended, values).phaseBonus > 0);
    for (const other of ['front', 'even', 'closer'].filter((plan) => plan !== recommended)) {
      assert.ok(tunePlan(basePlan, other, values).phaseBonus <= 0);
    }
  }
  const body = typical(25.1);
  assert.equal(describeStrategy(body, duel.course).suggested, 'even');
  for (const plan of ['front', 'even', 'closer']) {
    close(tunePlan(basePlan, plan, Object.values(body)).phaseBonus, 0);
  }
  // 다섯이 같은 몸: v2에서는 스퍼트가 보통보다 세서 막판 스퍼트, 옛 기준(v04)에서는 덤 없음
  const flat = Object.values(stats(25.1));
  assert.ok(tunePlan(basePlan, 'closer', flat).phaseBonus > 0);
  for (const plan of ['front', 'even', 'closer']) close(tunePlan(basePlan, plan, flat, STRATEGY_TUNING).phaseBonus, 0);
});

test('strategy recommendations and official rewards include history and daily limit', () => {
  const course = duel.course;
  assert.equal(describeStrategy(typical(), course).suggested, 'even');
  assert.equal(describeStrategy({ ...typical(), legs: 59 }, course).suggested, 'closer');
  assert.equal(describeStrategy({ ...typical(), cardio: 52 }, course).suggested, 'front');
  assert.equal(describeStrategy({ ...typical(), endurance: 52 }, course).suggested, 'even');
  const result = battle(duel);
  const [winner, second] = result.places;
  const reward = (meId, history = [], todayCount = 0) => battleReward({ result, meId, history, todayCount });
  assert.equal(reward(second.id).title, '첫 출전');
  assert.equal(reward(winner.id).title, '첫 우승');
  assert.equal(reward(winner.id, [result]).title, null);
  assert.equal(reward(winner.id, Array(4).fill(result)).title, result.course.name + '의 주인');
  assert.equal(reward(winner.id, [], 3).title, null);
});
