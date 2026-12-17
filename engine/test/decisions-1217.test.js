import test from 'node:test';
import assert from 'node:assert/strict';
import { battleReward } from '../index.js';

const course = { id: 'river-5k', name: '강변 5K' };
const result = { course, places: [{ id: 'me', rank: 2 }, { id: 'rival', rank: 1 }] };

test('결정 ㉯: 땀방울은 그 주 첫 공식 세 판에만. 안 달린 채 세 판을 치르고 나중에 달려도 넷째 판부터 0', () => {
  let official = 0, paid = 0;
  const notes = [], sweats = [];
  [false, false, false, true, true, true].forEach((ran, i) => {
    const reward = battleReward({ result, meId: 'me', todayCount: i % 3, weekOfficial: official, weekPaid: paid, ranRecently: ran });
    official = reward.weekOfficial; paid = reward.weekPaid;
    notes.push(reward.sweatNote); sweats.push(reward.sweat);
  });
  assert.deepEqual(sweats, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(notes, ['rest', 'rest', 'rest', 'week-done', 'week-done', 'week-done']);
  assert.equal(official, 6);
  assert.equal(paid, 0);
});

test('결정 ㉯: 첫 판만 안 달린 채 치르면 나머지 두 판만 받는다(주 10)', () => {
  let official = 0, paid = 0, total = 0;
  [false, true, true, true].forEach((ran, i) => {
    const reward = battleReward({ result, meId: 'me', todayCount: i % 3, weekOfficial: official, weekPaid: paid, ranRecently: ran });
    official = reward.weekOfficial; paid = reward.weekPaid; total += reward.sweat;
  });
  assert.equal(total, 10);
  assert.equal(paid, 2);
});

test('결정 ㉯: 하루 세 판을 넘긴 연습 판은 세 판에 들지 않고, 옛 호출(weekPaid만)은 전과 같다', () => {
  const practice = battleReward({ result, meId: 'me', todayCount: 3, weekOfficial: 1, ranRecently: true });
  assert.equal(practice.official, false);
  assert.equal(practice.weekOfficial, 1);
  const legacy = battleReward({ result, meId: 'me', todayCount: 0, weekPaid: 2, ranRecently: true });
  assert.equal(legacy.sweat, 5);
  assert.equal(legacy.weekPaid, 3);
  assert.equal(legacy.weekOfficial, 3);
  assert.throws(() => battleReward({ result, meId: 'me', todayCount: 0, weekOfficial: -1 }), RangeError);
});

import { applyRun, growthRoute } from '../index.js';
import { readRun } from '../lib/runs.js';
import { prepareRoute } from '../../app/run/lib/geo.js';

const points = (metres, interval = 90) => metres.map((m, i) => ({ lat: 0, lon: m / 111195, t: i * interval }));
const runOf = route => ({
  id: 'jump', startedAt: '2026-12-01T08:00:00+09:00', activity: 'run',
  durationSec: route.at(-1).t, distanceM: prepareRoute(route).totalM, route,
});
const options = { now: '2026-12-01T12:00:00+09:00' };

for (const [name, metres, skipped, gap] of [
  ['튐 하나', [0, 500, 40, 240], 1],
  ['튐 둘', [0, 500, 40, 540, 80], 2],
  ['튐 직전 끊김', [0, 500, 40], 0, 1],
  ['튐 직후 끊김', [0, 500, 40], 0, 2],
  ['300m 이하', [0, 299, 10], 0],
  ['돌아오는 쪽만 300m 이하', [0, 320, 30], 0],
  ['짧은 쪽의 30% 이상 떨어져 복귀', [0, 500, 120], 0],
  ['돌아오지 않는 긴 걸음', [0, 500, 900], 0],
]) {
  test('결정 ㉴: 앱과 같은 구간을 센다 — ' + name, () => {
    const route = points(metres, skipped ? 20 : 90);
    if (gap) route[gap].segBreak = true;
    const app = prepareRoute(route);
    assert.equal(app.pts.length, route.length - skipped);
    const run = runOf(route);
    const { edges } = readRun(run);
    // 3.3부터 쓰던 두 반지름의 차이만 맞춘다.
    const distance = edges.reduce((sum, edge) => sum + edge.distance, 0);
    assert.ok(Math.abs(distance - app.totalM * (6371000 / 6371008.8)) < 1e-6);
    assert.deepEqual(edges, readRun({ ...run, route: app.pts }).edges);
    assert.deepEqual(edges, readRun({ ...run, route: null, growthRoute: growthRoute(run) }).edges);
  });
}

test('결정 ㉴: 이동 거리가 따로 있으면 튐을 건너뛰지 않는다', () => {
  const route = points([0, 500, 40]).map((p, i) => ({ ...p, movingM: [0, 500, 960][i] }));
  const app = prepareRoute(route, { useMovingDistance: true });
  const part = readRun(runOf(route));
  assert.equal(part.edges.length, app.pts.length + 1);
  assert.ok(Math.abs(part.distance - app.totalM) < 0.01);
});

test('결정 ㉴: 튄 점을 빼고 앞뒤의 시간을 이어서 성장량을 센다', () => {
  const route = points([0, 225, 1500, 300, ...Array.from({ length: 17 }, (_, i) => 525 + i * 225)]);
  const run = runOf(route);
  const without = { ...run, route: route.filter((_, i) => i !== 2) };
  assert.deepEqual(applyRun(null, run, [], options).gains, applyRun(null, without, [], options).gains);
});

test('결정 ㉴: 튐 없는 30분 기록은 3.3의 성장량과 단계가 그대로다', () => {
  const run = runOf(points(Array.from({ length: 21 }, (_, i) => i * 225)));
  const { gains, body } = applyRun(null, run, [], options);
  assert.deepEqual(gains, { cardio: 1.4, tempo: 1.5, endurance: 1.5, sprint: 0.7, legs: 1.1 });
  assert.equal(body.visibleStage, 2);
  assert.equal(body.power, 11.204374055851131);
});

test('결정 ㉴: 앱 기준으로 꼭 300m는 남기고 조금이라도 넘으면 뺀다', () => {
  for (const m of [300, 300.0001]) {
    const route = points([0, 0, 0], 20);
    route[1].lon = m / (6371008.8 * Math.PI / 180);
    const app = prepareRoute(route);
    assert.equal(app.pts.length, m === 300 ? 3 : 2);
    assert.equal(readRun(runOf(route)).edges.length, app.pts.length + 1);
  }
});

test('결정 ㉴: 10초마다 찍은 길도 튐 양쪽을 0으로 버리지 않고 남은 두 점을 잇는다', () => {
  const route = points([0, 500, 40]);
  route.forEach((p, i) => { p.t = i * 10; });
  const part = readRun(runOf(route));
  assert.ok(Math.abs(part.distance - 40) < 0.001);
  assert.equal(part.edges[1].seconds, 20);
});

test('결정 ㉴: 얼린 길에서도 따로 받은 끊김 목록이 달라지면 튐을 다시 판단한다', () => {
  const route = points([0, 500, 40], 20).map(Object.freeze);
  route.segBreaks = [2];
  Object.freeze(route);
  assert.equal(readRun(runOf(route)).edges.length, 4);
  route.segBreaks.pop();
  assert.equal(readRun(runOf(route)).edges.length, 3);
});

for (const [name, times] of [
  ['500m를 3번 왕복', [0, 180, 360, 540, 720, 900, 1080]],
  ['2.5km를 한 번 왕복', [0, 900, 1800]],
  ['한쪽만 초속 10m 초과', [0, 10, 190]],
]) {
  test('㉴ 긴 걸음도 달릴 수 있는 회전점은 남긴다 — ' + name, () => {
    const turn = times.at(-1) === 1800 ? 2500 : 500;
    const route = points(times.map((_, i) => i % 2 * turn));
    route.forEach((p, i) => { p.t = times[i]; });
    const part = readRun(runOf(route));
    assert.equal(part.edges.length, route.length + 1);
    assert.equal(prepareRoute(route).pts.length, route.length);
    assert.equal(Math.round(part.distance), turn * (times.length - (times[1] === 10 ? 2 : 1)));
  });
}
