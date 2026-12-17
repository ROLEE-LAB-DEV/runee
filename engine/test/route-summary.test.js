import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRun, growthRoute, rebuildBody } from '../index.js';
import { clearGrowthCache } from '../lib/growth.js';
import { growthRun, growthSessions, minuteProfile, readRun, sessionsThrough, summaryValues } from '../lib/runs.js';

const base = { id: '가', startedAt: '2026-10-01T10:00:00Z', durationSec: 900, distanceM: 2400 };
const point = (t, lon = 0) => ({ lat: 0, lon, t });
const saved = (run) => {
  const { route, ...rest } = run;
  const summary = growthRoute(run);
  assert.equal(summary.v, 2);
  const copy = JSON.parse(JSON.stringify(summary));
  assert.deepStrictEqual(copy, summary);
  return { ...rest, growthRoute: copy };
};

function compare(run) {
  const { route, ...expected } = readRun(run);
  const copy = saved(run);
  const { growthRoute: summary, ...actual } = readRun(copy);
  assert.deepStrictEqual(actual, { ...expected, route: null });
  assert.deepStrictEqual(summary, copy.growthRoute);
  assert.deepStrictEqual(growthRoute(copy), copy.growthRoute);
  return copy.growthRoute;
}

test('소수 시각과 같은 시각, 멈춤, 초당 10m를 넘는 튐을 포함한 무작위 길을 정확히 복원한다', () => {
  let seed = 20261217;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let n = 0; n < 200; n++) {
    let t = random();
    let lon = 127;
    const route = [point(t, lon)];
    for (let i = 1; i <= 5 + n % 70; i++) {
      if (i % 9 !== 0) t += random() * 40;
      if (i % 4 !== 0) lon += i % 5 === 0 ? .01 : random() / 1000;
      route.push(point(t, lon));
    }
    const run = { ...base, route, durationSec: t + random() };
    const summary = compare(run);
    const td = summaryValues(summary);
    assert.deepStrictEqual(td.filter((_, i) => i % 2 === 0), route.map(p => p.t));
    const old = { ...base, durationSec: run.durationSec, growthRoute: { v: 1, td } };
    assert.deepStrictEqual(growthRoute(old), summary);
    assert.deepStrictEqual(readRun(old).edges, readRun(run).edges);
    assert.equal(td.length, route.length * 2);
    assert.equal(td[9], 0);
    assert.equal(td[11], 0);
  }
  compare({ ...base, route: [point(-0), point(0), point(-0), point(900, .02)] });
  compare({ ...base, route: [point(1.25), point(800.125, .02)] });
});

test('구간이 없는 길은 그 사실만 남기고 기록의 거리를 쓴다', () => {
  for (const route of [null, undefined, [], [point(1)], [point(0), { lat: 0, lon: 1 }],
    [point(0), point(8), point(7)], [point(2), point(2)], [point(-1), point(1)],
    [point(0), point(1, 181)], [point(0), { ...point(1), lat: -91 }], [point(0), point(NaN)], [point(0), point(1, Infinity)]]) {
    assert.deepStrictEqual(compare({ ...base, route }), { v: 2, d: null });
  }
});

test('길이 우선하고 요약만 있으면 판과 자료를 검사한다', () => {
  const bad = { ...base, growthRoute: { v: 3, d: null } };
  assert.throws(() => readRun(bad), RangeError);
  assert.throws(() => rebuildBody([{ ...bad, route: null }]), RangeError);
  assert.throws(() => growthRoute(bad), RangeError);
  for (const td of [undefined, [], [0, 0, 1], [0, 0, 1, 11], [0, 0, 1, null]]) {
    assert.throws(() => readRun({ ...base, growthRoute: { v: 1, td } }), RangeError);
  }
  for (const route of [[], [point(0), point(800, .02)]]) {
    assert.deepStrictEqual(readRun({ ...bad, route }), readRun({ ...base, route }));
    assert.deepStrictEqual(growthRoute({ ...bad, route }), growthRoute({ ...base, route }));
  }
});

test('얼린 요약은 같은 길이의 구간만 다시 쓰고 마지막 점이 끝을 넘으면 구간을 쓰지 않는다', () => {
  const original = { ...base, route: [point(5), point(800, .02)] };
  const copy = saved(original);
  Object.freeze(copy.growthRoute);
  Object.freeze(copy);
  const part = growthRun(copy, 0);
  assert.strictEqual(part, growthRun(copy, 0));
  assert.strictEqual(part.edges, readRun(copy).edges);
  assert.ok(Object.isFrozen(part.edges) && part.edges.every(Object.isFrozen));
  for (const durationSec of [799, 800, 950.75, 900]) {
    const actual = readRun({ ...copy, route: null, durationSec });
    const expected = readRun({ ...original, durationSec });
    assert.deepStrictEqual(actual.edges, expected.edges);
    assert.equal(actual.distance, expected.distance);
  }
});

test('15분 안에 이어진 두 길의 중간에서 1km를 채울 때 어느 쪽만 요약해도 같다', () => {
  const a = { ...base, durationSec: 240, route: [point(1), point(235, .006)] };
  const b = { ...base, id: '나', startedAt: '2026-10-01T10:10:00Z',
    route: [point(5), point(150, .006), point(880, .018)] };
  function minutes(runs) {
    const [session] = sessionsThrough(runs.map(readRun), Infinity);
    assert.equal(session.parts.length, 2);
    const result = [];
    minuteProfile(session, 3, true).forEachMinute((minute) => result.push(minute));
    return result;
  }
  const expected = minutes([a, b]);
  assert.ok(expected.length > 4);
  const applied = applyRun(null, b, [a]);
  for (const [first, second] of [[saved(a), b], [a, saved(b)], [saved(a), saved(b)]]) {
    assert.deepStrictEqual(minutes([first, second]), expected);
    assert.deepStrictEqual(applyRun(null, second, [first]), applied);
  }
});

test('같은 기록의 길판과 요약판이 동률이면 입력 순서에 관계없이 같은 활동을 고른다', () => {
  const run = { ...base, activity: 'run', route: [point(0), point(900, .02)] };
  const walk = { ...run, activity: 'walk' };
  const choose = (runs) => sessionsThrough(runs.map(readRun), Infinity)[0].parts[0].activity;
  for (const pair of [[run, saved(walk)], [saved(run), walk], [saved(run), saved(walk)]]) {
    assert.equal(choose(pair), choose([run, walk]));
    assert.equal(choose(pair.toReversed()), choose([run, walk]));
  }
  for (const pair of [[run, saved(run)], [saved(run), run]]) {
    assert.deepStrictEqual(rebuildBody(pair), rebuildBody([run]));
  }
});

test('시각이 없는 길도 요약과 함께 동률이면 활동 순서가 유지된다', () => {
  const run = { ...base, activity: 'run', route: [point(0)] };
  const walk = { ...run, activity: 'walk' };
  for (const runs of [[run, saved(walk)], [saved(walk), run], [run, run, saved(walk)]]) {
    const [session] = sessionsThrough(runs.map(readRun), Infinity);
    assert.equal(session.parts[0].activity, 'walk');
  }
});

test('바깥만 얼린 요약은 합계가 같은 구간 수정과 판 변경도 다시 읽는다', () => {
  const run = { ...base, route: [point(0), point(450, .01), point(900, .02)] };
  const td = summaryValues(growthRoute(run));
  const copy = Object.freeze({ ...base, growthRoute: Object.freeze({ v: 1, td }) });
  const before = rebuildBody([copy]);
  td[2] = 150;
  assert.equal(readRun(run).distance, readRun(copy).distance);
  const after = rebuildBody([copy]);
  assert.notDeepStrictEqual(before, after);
  clearGrowthCache();
  assert.deepStrictEqual(after, rebuildBody([copy]));
  const mutable = Object.freeze(saved(run));
  rebuildBody([mutable]);
  mutable.growthRoute.v++;
  assert.throws(() => rebuildBody([mutable]), RangeError);
});

test('마지막 점보다 짧은 기록에서 만든 요약도 기록 시간만 고치면 길과 똑같이 살아난다', () => {
  const route = Object.freeze([point(-0), point(450, .01), point(900.01, .02)].map(Object.freeze));
  const original = { ...base, route };
  const copy = saved(original);
  assert.equal(summaryValues(copy.growthRoute)[4], 900.01);
  assert.equal(readRun(copy).edges, null);
  for (const durationSec of [900.01, 1200, 0, 899, 1000]) {
    const actual = readRun({ ...copy, durationSec });
    const expected = readRun({ ...original, durationSec });
    assert.deepStrictEqual(actual.edges, expected.edges);
    assert.equal(actual.distance, expected.distance);
    assert.deepStrictEqual(growthRoute({ ...copy, durationSec }), copy.growthRoute);
  }
});

test('옛 -0 표기와 숫자 -0, 소수 시각, 같은 시각과 긴 간격을 비트까지 보존한다', () => {
  const td = [-0, -0, 0, 0, -0, -0, 0.1, 0, 0.1, 0, 0.4, 1.23, 900, -0];
  const old = { ...base, growthRoute: { v: 1, td } };
  const copy = saved(old);
  assert.deepStrictEqual(summaryValues(copy.growthRoute), td);
  assert.deepStrictEqual(readRun(copy).edges, readRun(old).edges);
  const route = [point(-0), point(0), point(-0), point(900)];
  assert.deepStrictEqual(summaryValues(compare({ ...base, route })), [-0, 0, 0, 0, -0, 0, 900, 0]);
});

test('v:1 저장본과 v:2의 구간·성장·기억을 비운 뒤 결과가 같다', () => {
  const old = { ...base, growthRoute: JSON.parse('{"v":1,"td":["-0",0,300,900.1234567890123,600,0,900,1250]}') };
  const copy = saved(old);
  assert.deepStrictEqual(summaryValues(copy.growthRoute), [-0, 0, 300, 900.1234567890123, 600, 0, 900, 1250]);
  assert.deepStrictEqual(readRun(old).edges, readRun(copy).edges);
  const expected = applyRun(null, old, []);
  assert.deepStrictEqual(applyRun(null, copy, []), expected);
  clearGrowthCache();
  assert.deepStrictEqual(applyRun(null, copy, []), expected);
  assert.deepStrictEqual(growthRoute({ growthRoute: { v: 1, td: null } }), { v: 2, d: null });
});

test('거리 바이트 순서와 시각 차를 확인하고 잘리거나 잘못된 v:2는 거절한다', () => {
  const summary = growthRoute({ growthRoute: { v: 1, td: [0, 0, 40, 123.456, 40, 0] } });
  assert.equal(Buffer.from(summary.d, 'base64').readDoubleLE(0), 123.456);
  assert.deepStrictEqual([...Buffer.from(summary.t, 'base64')], [128, 40, 128]);
  const stopped = compare({ ...base, route: [point(0), point(5), point(900)] });
  assert.equal(stopped.d, '');
  assert.deepStrictEqual(summaryValues(stopped), [0, 0, 5, 0, 900, 0]);
  const times = [0, 0, 1.001, 2, 32.345, 70, 32.345, 0, 32.345000000000006, 0];
  const precise = saved({ ...base, growthRoute: { v: 1, td: times } });
  assert.deepStrictEqual(summaryValues(precise.growthRoute), times);
  assert.deepStrictEqual([...Buffer.from(precise.growthRoute.t, 'base64').subarray(0, 4)], [128, 126, 233, 3]);
  for (const change of [{ t: '/g==' }, { d: '!!!!' }, { d: '' }, { d: null }, { t: '/w==' }, { t: 'AAAAAA==' },
    { t: 'AAA=' }, { t: 'AAAA' }, { t: undefined }]) {
    const bad = { ...base, growthRoute: { ...summary, ...change } };
    assert.throws(() => readRun(bad), RangeError);
    assert.throws(() => growthRoute(bad), RangeError);
  }
});

test('정수 초로 저장한 생활 러너의 길은 v:1보다 40% 넘게 작다', () => {
  const route = Array.from({ length: 80 }, (_, i) => point(i * 30, 127 + i * .00085));
  const summary = compare({ ...base, durationSec: 2400, route });
  const old = { v: 1, td: summaryValues(summary) };
  assert.ok(JSON.stringify(summary).length < JSON.stringify(old).length * .6);
});

test('얼린 길과 요약은 최근에 읽은 두 시간만 기억하며 초기화하면 구간도 새로 만든다', () => {
  const route = Object.freeze([point(0), point(800, .01)].map(Object.freeze));
  const summary = Object.freeze(growthRoute({ ...base, route }));
  const td = Object.freeze(summaryValues(summary));
  for (const input of [{ route }, { growthRoute: summary }, { growthRoute: Object.freeze({ v: 1, td }) }]) {
    const edges = (durationSec) => readRun({ ...base, ...input, durationSec }).edges;
    const first = edges(800);
    const second = edges(850);
    assert.strictEqual(edges(800), first);
    const third = edges(900);
    assert.strictEqual(edges(800), first);
    assert.strictEqual(edges(900), third);
    assert.notStrictEqual(edges(850), second);
    clearGrowthCache();
    assert.notStrictEqual(edges(900), third);
  }
});

test('얼려도 점의 속성, 길의 칸, 요약의 칸이 접근자나 상속값이면 구간과 세션을 매번 센다', () => {
  const first = Object.freeze(point(0));
  const last = Object.freeze(point(800, .01));
  let changed = false;
  const variants = [];
  for (const key of ['lat', 'lon', 't']) {
    const p = Object.defineProperty({ ...last }, key, { get: () => changed ? NaN : last[key] });
    variants.push({ route: Object.freeze([first, Object.freeze(p)]) });
  }
  const route = Object.defineProperty([first, last], 1, { get: () => changed ? first : last });
  variants.push({ route: Object.freeze(route) });
  const td = Object.defineProperty([0, 0, 800, 100], 2, { get: () => changed ? 950 : 800 });
  variants.push({ growthRoute: Object.freeze({ v: 1, td: Object.freeze(td) }) });
  const inherited = { t: 800 };
  const p = Object.freeze(Object.assign(Object.create(inherited), { lat: 0, lon: .01 }));
  variants.push({ route: Object.freeze([first, p]) });
  const slots = Object.assign(Object.create(Array.prototype), { 1: last });
  variants.push({ route: Object.freeze(Object.setPrototypeOf([first, ,], slots)) });
  const times = Object.assign(Object.create(Array.prototype), { 2: 800 });
  const sparse = Object.freeze(Object.setPrototypeOf([0, 0, , 100], times));
  variants.push({ growthRoute: Object.freeze({ v: 1, td: sparse }) });
  for (const input of variants) {
    changed = false;
    times[2] = inherited.t = 800;
    slots[1] = last;
    const run = Object.freeze({ ...base, ...input });
    const part = growthRun(run, 0);
    assert.ok(part.edges);
    assert.notStrictEqual(readRun(run).edges, part.edges);
    assert.notStrictEqual(growthRun(run, 0), part);
    assert.notStrictEqual(growthRun({ ...run }, 0), part);
    assert.notStrictEqual(growthSessions([part], Infinity), growthSessions([part], Infinity));
    changed = true;
    times[2] = inherited.t = 950;
    slots[1] = first;
    assert.equal(growthRun(run, 0).edges, null);
  }
});

test('한 번 검사한 얼린 길과 요약은 시간이 바뀌어도 속성을 다시 검사하지 않는다', () => {
  let checks = 0;
  const count = (array) => new Proxy(Object.freeze(array), {
    getOwnPropertyDescriptor(target, key) {
      checks++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const route = count([point(0), point(800, .01)].map(Object.freeze));
  const td = count([0, 0, 800, 100]);
  for (const input of [{ route }, { growthRoute: Object.freeze({ v: 1, td }) }]) {
    const before = checks;
    const part = growthRun({ ...base, ...input }, 0);
    assert.ok(checks > before);
    const once = checks;
    assert.strictEqual(growthRun({ ...base, ...input }, 0), part);
    assert.ok(readRun({ ...base, ...input, durationSec: 850 }).edges);
    assert.equal(checks, once);
  }
});
