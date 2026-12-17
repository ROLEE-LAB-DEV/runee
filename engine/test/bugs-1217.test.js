import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../index.js';
import { growthRun, readRun } from '../lib/runs.js';
import { clearGrowthCache } from '../lib/growth.js';

const run = (id, at, extra = {}) => ({ id, startedAt: at + ':00+09:00', durationSec: 600, distanceM: 1500, ...extra });
const sun = run('일', '2026-12-13T23:50');
const mon = run('월', '2026-12-14T00:05');
const now = '2026-12-14';
const profile = { joinedAt: now + 'T00:00:00+09:00' };
const point = (lon, t, extra) => ({ lat: 0, lon, t, ...extra });

test('2-14 끊긴 375m는 시간만 남기고 추정 거리는 원본과 요약에 남긴다', () => {
  const route = [point(0, 0), point(.00337, 120, { segBreak: true }), point(.00674, 240, { segBreak: true, est: true })];
  const record = { ...sun, route };
  const part = readRun(record);
  assert.deepEqual(part.edges[1], { seconds: 120, distance: 0 });
  assert.ok(part.distance > 374 && part.distance < 376);
  const growthRoute = engine.growthRoute(record);
  assert.equal(readRun({ ...sun, growthRoute }).edges[1].distance, 0);
  assert.deepEqual(readRun({ ...sun, growthRoute }).edges, part.edges);
});

test('2-14 저장된 길의 50km 넘는 한 걸음은 끊김으로 본다(앱 geo.js와 같다)', () => {
  const far = { ...sun, durationSec: 7000, route: [point(0, 0), point(.5, 7000)] };
  assert.equal(readRun(far).distance, 0);
  assert.deepEqual(readRun({ ...sun, durationSec: 7000, growthRoute: engine.growthRoute(far) }).edges, readRun(far).edges);
});

test('2-14 얼린 점의 끊김·추정 접근자는 기억하지 않는다', () => {
  for (const key of ['segBreak', 'est']) {
    let value = false;
    const last = Object.defineProperty(point(.00337, 120, { segBreak: true }), key, { get: () => value });
    const record = Object.freeze({ ...sun, route: Object.freeze([Object.freeze(point(0, 0)), Object.freeze(last)]) });
    const before = growthRun(record, 0).distance;
    value = true;
    assert.notEqual(growthRun(record, 0).distance, before);
  }
});

test('2-14 얼린 점에 뒤늦게 상속된 끊김도 다시 읽는다', () => {
  const flags = {};
  const last = Object.freeze(Object.assign(Object.create(flags), point(.00337, 120)));
  const record = { ...sun, route: Object.freeze([Object.freeze(point(0, 0)), last]) };
  assert.ok(readRun(record).distance > 374);
  flags.segBreak = true;
  assert.equal(readRun(record).distance, 0);
});

test('2-14 50km 경계 판정은 앱의 반지름을 쓴다', () => {
  const lon = metres => metres * 180 / (Math.PI * 6371008.8);
  const far = [point(0, 0), point(lon(50000.01), 6000)];
  assert.equal(readRun({ ...sun, durationSec: 6000, route: far }).distance, 0);
});

test('3-2 가입 경계를 바꾸면 같은 두 기록도 따로 세고 첫날 성장과 도장을 준다', () => {
  const runs = [sun, mon].map(Object.freeze);
  const options = { now, profile };
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(engine.giftDays(runs, { now }), ['2026-12-13']);
    assert.deepEqual(engine.giftDays(runs, options), [now]);
    assert.equal(engine.officialEntry(runs, options).lastRunDay, now);
    assert.equal(engine.weeklyStreak(runs, options).thisWeekRan, true);
    assert.equal(engine.growthBattery(runs, options).todayMinutes, 10);
    assert.equal(engine.rebuildBody(runs, { profile }).stage, 2);
    const result = engine.applyRun(null, mon, [sun], options);
    assert.ok(result.recognized.load > 0);
    assert.deepEqual(result.body, engine.rebuildBody(runs, options));
    assert.deepEqual(engine.checkRun(mon, [sun], options).curve, result.curve);
    clearGrowthCache();
  }
});

test('3-5 센 날은 묶음에 남은 원래 기록만 돌려준다', () => {
  const short = { ...mon, durationSec: 300 };
  const overlap = { ...short, id: '겹침' };
  const manual = run('손', '2026-12-14T00:20', { recordingMethod: 'manual' });
  const walk = run('걷기', '2026-12-14T00:30', { activity: 'walk' });
  const outside = run('다음', '2026-12-14T00:56');
  const runs = [short, overlap, manual, walk, mon, sun, outside];
  const days = engine.runDays(runs, { now });
  assert.deepEqual([...days.keys()], [sun, mon, walk, outside]);
  assert.deepEqual([...days.values()], ['2026-12-13', '2026-12-13', '2026-12-13', now]);
  assert.equal(engine.runDays(runs, { profile }).get(mon), now);
  assert.deepEqual([...engine.runDays(runs, { now: mon.startedAt }).keys()], [sun]);
  assert.equal(engine.runDays([{ ...sun, utcOffsetMinutes: 600 }, mon]).get(mon), now);
});

for (const [code, history] of [['first-record', []], ['welcome-back', [run('옛날', '2026-08-01T10:00')]]]) {
  test('3-12 ' + code + ' 알림은 그날 처음 인정된 기록에만 준다', () => {
    const has = result => result.notices.some(n => n.code === code);
    assert.ok(has(engine.applyRun(null, sun, history)));
    assert.equal(has(engine.applyRun(null, mon, [...history, sun])), false);
    assert.equal(has(engine.checkRun(mon, [...history, sun])), false);
    assert.ok(has(engine.applyRun(null, mon, [...history, { ...sun, activity: 'walk' }])));
  });
}

test('3-12 앞 묶음에서 인정한 몫이 0이면 다음 달리기가 첫 기록이다', () => {
  const prior = run('앞', '2026-12-13T19:00', {
    durationSec: 880, route: [point(0, 0), point(.009, 870), point(.00918, 880)],
  });
  assert.equal(engine.applyRun(null, prior).recognized.load, 0);
  assert.ok(engine.applyRun(null, sun, [prior]).notices.some(n => n.code === 'first-record'));
});

test('3-12 분으로 나누어 떨어지지 않는 걷기 둘 뒤의 첫 달리기도 알린다', () => {
  const walks = [
    { ...sun, activity: 'walk', durationSec: 150 },
    { ...sun, id: '걷기', activity: 'walk', startedAt: '2026-12-13T23:52:30+09:00', durationSec: 155 },
  ];
  assert.ok(engine.applyRun(null, mon, walks).notices.some(n => n.code === 'first-record'));
});

test('4-8 막판에 밀려도 이미 고른 막판 스퍼트를 또 권하지 않는다', () => {
  const course = engine.COURSES[0];
  const stats = { cardio: 20, tempo: 20, endurance: 20, sprint: 40, legs: 30 };
  assert.equal(engine.describeStrategy(stats, course).suggested, 'closer');
  const result = { course, places: [{ id: '나', rank: 2 }], decisive: { segment: 'final', fromM: 4000, toM: 5000 } };
  const args = { course, stats, result, strategy: 'closer', meId: '나' };
  assert.doesNotMatch(engine.nextTip(args).text, /막판 스퍼트 작전/);
  const advice = { suggested: 'closer', plans: { closer: { low: 1, high: 3, mean: 2 } } };
  assert.doesNotMatch(engine.nextTip({ ...args, advice }).text, /막판 스퍼트 작전/);
});

test('1-2 옛 기록을 늦게 넣어도 반영한 뒷날의 몸을 지키고 명시한 시계는 따른다', () => {
  const old = run('옛 기록', '2026-12-10T19:00', { durationSec: 180, distanceM: 450 });
  const body = engine.rebuildBody([mon]);
  assert.equal(body.stage, 2);
  const result = engine.applyRun(body, old, [mon]);
  assert.equal(result.body.stage, 2);
  assert.deepEqual(result.body, engine.rebuildBody([old, mon]));
  assert.deepEqual(engine.applyRun(body, old, [mon], { now: '2026-12-10' }).body, engine.applyRun(null, old).body);
  assert.deepEqual(engine.applyRun(null, mon, [old]).body, result.body);
  assert.deepEqual(engine.applyRun(null, old, [mon]).body, result.body);
  const prior = run('앞', '2026-12-09T19:00');
  assert.deepEqual(engine.applyRun(null, old, [prior, { ...mon, id: prior.id, durationSec: 60 }]),
    engine.applyRun(null, old, [prior]));
  for (const later of [{ ...mon, source: 'manual' }, { ...mon, durationSec: 0 }]) {
    assert.deepEqual(engine.applyRun(null, old, [later]).body, engine.applyRun(null, old).body);
  }
});

test('① 겹쳐 빠진 뒷날 기록은 반영 시각과 땀방울을 바꾸지 않는다', () => {
  const a = run('A', '2026-12-13T22:20', { utcOffsetMinutes: 600, durationSec: 5400, distanceM: 12500 });
  const b = run('B', '2026-12-13T23:40', { utcOffsetMinutes: 600, durationSec: 2400, distanceM: 6000 });
  const result = engine.applyRun(null, a, [b]);
  assert.equal(result.body.asOf, '2026-12-13');
  assert.equal(result.body.power.toFixed(4), '12.1857');
  assert.equal(result.rewards.sweat, 25);
  assert.deepEqual(result.body, engine.rebuildBody([a, b]));
  assert.deepEqual(result, engine.applyRun(null, a));
});

test('④ 일일 선물은 지운 첫 조각의 날짜만 남기고 달린 초는 뺀다', () => {
  const deleted = { ...sun, deleted: true, applied: true };
  assert.deepEqual(engine.giftDays([mon], { now }), [now]);
  assert.deepEqual(engine.giftDays([deleted, mon], { now }), ['2026-12-13']);
  assert.deepEqual(engine.giftDays([deleted, { ...mon, durationSec: 599 }], { now }), []);
  assert.deepEqual(engine.giftDays([deleted], { now }), []);
  assert.deepEqual(engine.giftDays([mon], { now }), [now]);
  assert.deepEqual(engine.rebuildBody([deleted, mon]), engine.rebuildBody([sun, mon]));
});

test('① 같은 id로 빠질 현재 기록은 시계를 밀지 않는다', () => {
  const a = run('same', '2026-12-13T20:00', { durationSec: 5400, distanceM: 12500 });
  const b = run('same', '2026-12-13T23:10', { durationSec: 2700, distanceM: 6750 });
  const c = run('other', '2026-12-13T23:50', { durationSec: 2400, distanceM: 6000, utcOffsetMinutes: 600 });
  const result = engine.applyRun(null, a, [b, c]);
  assert.equal(result.capped.duplicate, true);
  assert.equal(result.body.asOf, '2026-12-13');
  assert.equal(result.body.power.toFixed(5), '11.65436');
  assert.deepEqual(result.body, engine.rebuildBody([b, c]));
});

test('④ 지운 걷기는 겹친 달리기의 날짜와 일일 선물을 밀어내지 않는다', () => {
  const walk = run('걷기', '2026-12-14T08:41', { activity: 'walk', deleted: true, durationSec: 1200, distanceM: 1600 });
  const live = run('달리기', '2026-12-14T09:00');
  for (const records of [[walk, live], [live, walk], [{ ...walk, id: live.id }, live]]) {
    assert.deepEqual(engine.giftDays(records, { now }), [now]);
    assert.deepEqual([...engine.runDays(records, { now })], [[live, now]]);
  }
  const copy = { ...live, deleted: true };
  assert.equal([...engine.runDays([copy, live]).keys()][0], live);
  const deleted = { ...sun, deleted: true };
  assert.deepEqual([...engine.runDays([deleted, mon])], [[mon, '2026-12-13']]);
  assert.deepEqual([...engine.runDays([deleted, mon], { profile })], [[mon, now]]);
});
test('⑫ 50km 넘는 한 걸음은 추정 표시가 있어도 원본·길 요약 모두 0이다(2026-12-18 결정)', () => {
  const far = { ...sun, durationSec: 7000, route: [point(0, 0), point(.5, 7000, { segBreak: true, est: true })] };
  assert.equal(readRun(far).distance, 0);
  assert.deepEqual(readRun({ ...sun, durationSec: 7000, growthRoute: engine.growthRoute(far) }).edges, readRun(far).edges);
  // 50km 안쪽 추정 구간은 그대로 센다
  const near = { ...sun, durationSec: 7000, route: [point(0, 0), point(.4, 7000, { segBreak: true, est: true })] };
  assert.ok(readRun(near).distance > 44000);
});
