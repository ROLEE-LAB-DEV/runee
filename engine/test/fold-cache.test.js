// 쌓아 둔 계산 = 처음부터 센 계산(2026-12-13, briefs/개발-오래쓴사람-속도.md)
// 엔진은 날마다 센 값(growth-curve.js)과 월요일마다의 몸 상태(growth.js)를 쌓아 두고 새 날만 더 센다.
// 무작위 기록 여러 벌로 "쌓아 둔 값을 쓰며 이어 부른 결과"와 "부를 때마다 비우고 처음부터 센 결과"가 한 자리도 다르지 않은지 본다.
// 기록을 더하기·지우기·고치기·합치기(같은 id), 시계 바꾸기, 가입 시각, 얼린 경로와 얼리지 않은 경로를 섞는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRun, checkRun, giftDays, growthBattery, officialEntry, rebuildBody, weeklyStreak, STAT_KEYS } from '../index.js';
import { clearGrowthCache } from '../lib/growth.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DAY = 86_400_000;
const T0 = Date.parse('2026-03-02T06:00:00+09:00');

function route(rand, seconds, metres) {
  const n = 4 + Math.floor(rand() * 20);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = Math.round(seconds * i / (n - 1));
    pts.push({ lat: 37.5 + (metres / 111_320) * (i / (n - 1)) * (0.8 + rand() * 0.4), lon: 127 + rand() * 0.0005, t });
  }
  return pts;
}

/** 무작위 기록 n개(시각 순서) */
function makeRuns(seed, n) {
  const rand = rng(seed);
  const runs = [];
  let time = T0 - 20 * DAY;
  for (let i = 0; i < n; i++) {
    const gap = rand();
    time += gap < 0.1 ? 10 * 60_000 : gap < 0.2 ? 3 * 3_600_000 : gap < 0.25 ? 9 * DAY : (1 + Math.floor(rand() * 3)) * DAY;
    const minutes = rand() < 0.1 ? 5 + Math.floor(rand() * 8) : 15 + Math.floor(rand() * 80);
    const speed = 1.6 + rand() * 2.6;
    const run = { id: 'r' + i, startedAt: new Date(time).toISOString(), durationSec: minutes * 60, distanceM: Math.round(minutes * 60 * speed), source: 'health' };
    const kind = rand();
    if (kind < 0.07) run.activity = 'walk';
    else if (kind < 0.1) run.source = 'manual';
    else if (kind < 0.5) run.activity = 'run';
    if (rand() < 0.25) run.zones = STAT_KEYS.map(() => Math.floor(rand() * minutes / 3));
    if (rand() < 0.35) run.route = route(rand, run.durationSec, run.distanceM);
    if (rand() < 0.08) run.runCadenceShare = rand();
    if (rand() < 0.15) run.climbM = Math.round(rand() * 120);
    if (rand() < 0.05) run.utcOffsetMinutes = 60;
    runs.push(run);
  }
  return runs;
}

const frozen = (runs) => runs.map((run) => (Array.isArray(run.route) ? { ...run, route: Object.freeze(run.route.map((p) => Object.freeze({ ...p }))) } : run));
const nowAfter = (runs, hours = 2) => new Date(Math.max(...runs.map((r) => Date.parse(r.startedAt) + r.durationSec * 1000)) + hours * 3_600_000).toISOString();

/** 한 걸음: 엔진 함수들을 부른 결과 묶음 */
function callAll(runs, options) {
  const out = { body: rebuildBody(runs, options) };
  if (options.now !== undefined) {   // 시계가 있어야 하는 함수들
    Object.assign(out, { battery: growthBattery(runs, options), streak: weeklyStreak(runs, options),
      gifts: giftDays(runs, options), entry: officialEntry(runs, options) });
  }
  const last = runs.at(-1);
  if (last) {
    const rest = runs.slice(0, -1);
    out.apply = applyRun(rebuildBody(rest, options), last, rest, options);
    out.check = checkRun(last, rest, options);
  }
  if (runs.length > 3) {
    const middle = runs[Math.floor(runs.length / 2)];
    out.applyMiddle = applyRun(null, middle, runs.filter((r) => r !== middle), options);
  }
  return out;
}

/** 시나리오: 기록을 하나씩·몇 개씩 더하고, 중간에 지우고 고치고 같은 id를 겹치고, 시계를 바꾼다 */
function steps(seed, freeze) {
  const all = makeRuns(seed, 70);
  const base = freeze ? frozen(all) : all;
  const list = [];
  const joinedAt = new Date(T0).toISOString();
  for (const k of [1, 2, 5, 12, 13, 14, 30, 31, 45, 60, 70]) {
    const runs = base.slice(0, k);
    list.push([runs, { now: nowAfter(runs), profile: { joinedAt, growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } } }]);
  }
  const full = base.slice();
  const opts = (runs, extra = {}) => ({ now: nowAfter(runs), profile: { joinedAt }, ...extra });
  // 지우기(앞쪽·가운데)
  const deleted = full.filter((_, i) => i !== 20);
  list.push([deleted, opts(deleted)]);
  const deletedEarly = full.filter((_, i) => i !== 2);
  list.push([deletedEarly, opts(deletedEarly)]);
  // 고치기: 가운데 기록의 거리
  const edited = full.map((r, i) => (i === 35 ? { ...r, distanceM: r.distanceM + 700 } : r));
  list.push([edited, opts(edited)]);
  // 합치기 흉내: 같은 id가 둘(긴 쪽이 남는다)
  const merged = [...full, { ...full[40], durationSec: full[40].durationSec + 120, route: null }];
  list.push([merged, opts(merged)]);
  // 시계: 같은 기록, 다른 날(쉬는 날이 길어짐)·날짜만
  list.push([full, opts(full, { now: new Date(Date.parse(nowAfter(full)) + 40 * DAY).toISOString() })]);
  list.push([full, opts(full, { now: nowAfter(full).slice(0, 10) })]);
  // 시계 없이·가입 시각 없이
  list.push([full, {}]);
  list.push([full, { now: nowAfter(full) }]);
  // 가운데 시각으로 되돌린 시계(뒤 기록은 잘린다)
  list.push([full, opts(full, { now: full[30].startedAt })]);
  return list;
}

for (const seed of [7, 2026]) {
  for (const freeze of [false, true]) {
    test(`쌓아 둔 계산이 처음부터 센 값과 같다 (seed ${seed}${freeze ? ', 얼린 경로' : ''})`, () => {
      const list = steps(seed, freeze);
      clearGrowthCache();
      const warm = list.map(([runs, options]) => callAll(runs, options));
      const cold = list.map(([runs, options]) => { clearGrowthCache(); return callAll(runs, options); });
      warm.forEach((result, i) => assert.deepStrictEqual(result, cold[i], `걸음 ${i}`));
    });
  }
}

test('입력을 고쳐도 쌓아 둔 값이 따라 바뀐다(같은 배열의 기록 객체를 고친 경우)', () => {
  clearGrowthCache();
  const runs = makeRuns(5, 30);
  const options = { now: nowAfter(runs) };
  rebuildBody(runs, options);
  runs[10].distanceM += 1500;
  runs[10].durationSec += 300;
  const after = rebuildBody(runs, options);
  clearGrowthCache();
  assert.deepStrictEqual(after, rebuildBody(runs, options));
});

test('엔진이 돌려준 날 값은 고칠 수 없다(쌓아 둔 값이 바깥에서 망가지지 않게)', () => {
  clearGrowthCache();
  const runs = frozen(makeRuns(9, 20));
  const options = { now: nowAfter(runs) };
  const before = rebuildBody(runs, options);
  before.mastery.cardio = 99;   // 돌려받은 몸은 새 객체라 고쳐도 다음 계산에 영향이 없다
  assert.notEqual(rebuildBody(runs, options).mastery.cardio, 99);
});
