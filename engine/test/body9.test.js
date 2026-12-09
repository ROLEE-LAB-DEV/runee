import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRun, displayStats, lookProgress, LOOK_REST, rebuildBody, runsToNextLook, STAGE_COUNT, STAGE_THRESHOLDS, stageFloor, stageProgress, visibleStageOf } from '../index.js';

// 외형 9단계·첫 달리기 2단계·쉬면 되돌아감(briefs/결정-2026-12-09-몸9단계.md, 엔진 3.0)
const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T06:00:00+09:00');   // 월요일
const iso = (day) => new Date(T0 + day * DAY).toISOString();
const label = (day) => new Date(T0 + day * DAY + 9 * 3_600_000).toISOString().slice(0, 10);
const run = (day, minutes = 33, extra = {}) => ({ id: 'r' + day + '-' + minutes, startedAt: iso(day), durationSec: 60 * minutes,
  distanceM: 150 * minutes, zones: [0.1 * minutes, 0.8 * minutes, 0.1 * minutes, 0, 0], source: 'health', ...extra });
const plan = (weeks, days = [1, 3, 5], minutes = 33) => Array.from({ length: weeks }, (_, w) => days.map((d) => run(w * 7 + d, minutes))).flat();

test('문턱은 9단계(첫 달리기·2·5·8·12·16·22·30)', () => {
  assert.deepEqual(STAGE_THRESHOLDS, [0.01, 2, 5, 8, 12, 16, 22, 30]);
  assert.equal(STAGE_COUNT, 9);
  assert.equal(stageFloor(1), 0);
  assert.equal(stageFloor(2), 0.01);
  assert.equal(stageFloor(9), 30);
});

test('10분 이상 달린 첫 날에 바로 2단계, 10분이 안 된 날·걷기·직접 입력·가입 전 기록은 1단계 그대로', () => {
  for (const minutes of [10, 33]) {
    const result = applyRun(null, run(0, minutes), [], { now: label(1) });
    assert.equal(result.body.stage, 2, minutes + '분');
    assert.equal(result.body.visibleStage, 2);
    assert.equal(result.stageUp, true);
    assert.equal(result.stageBack, false);
    assert.deepEqual(result.look, { from: 1, to: 2, built: 2 });
  }
  // 2단계(첫 변화)는 도장 날(하루 10분 이상)에만(2026-12-09 본기지 결정): 3분·9분은 기본기가 쌓여도 1단계
  for (const minutes of [3, 9]) {
    const short = applyRun(null, run(0, minutes), [], { now: label(1) });
    assert.ok(Object.values(short.body.mastery).some((v) => v > 0), minutes + '분도 기본기는 쌓인다');
    assert.equal(short.body.stamped, false);
    assert.equal(short.body.stage, 1, minutes + '분');
    assert.equal(short.body.visibleStage, 1);
    assert.equal(short.stageUp, false);
    assert.equal(stageProgress(short.body).stage, 1);
  }
  // 같은 날 6분 + 5분 = 하루 11분이면 도장 날 → 2단계
  const first = run(0, 6);
  const second = { ...run(0, 5), id: 'r0b', startedAt: new Date(Date.parse(first.startedAt) + 3 * 3_600_000).toISOString() };
  const sameDay = applyRun(null, second, [first], { now: label(1) });
  assert.equal(sameDay.body.stamped, true);
  assert.equal(sameDay.body.stage, 2);
  assert.equal(sameDay.stageUp, true);
  // 짧은 날 다음 날 10분 달리면 그때 2단계
  const later = applyRun(null, run(1, 10), [run(0, 3)], { now: label(2) });
  assert.equal(later.body.stage, 2);
  assert.equal(later.stageUp, true);
  const walk = applyRun(null, run(0, 33, { activity: 'walk' }), [], { now: label(1) });
  assert.equal(walk.body.stage, 1);
  assert.equal(walk.stageUp, false);
  const manual = applyRun(null, run(0, 33, { source: 'manual' }), [], { now: label(1) });
  assert.equal(manual.body.stage, 1);
  assert.equal(manual.stageUp, false);
  const past = applyRun(null, run(0), [], { now: label(1), profile: { joinedAt: iso(2) } });
  assert.equal(past.body.stage, 1);
  assert.equal(past.stageUp, false);
});

test('주 3회 33분이면 첫 달리기 → 2 → 4 → 6 → 11 → 17 → 29 → 49주에 단계가 오른다', () => {
  const runs = plan(50);
  const firstWeek = {};
  let previous = 1;
  for (let week = 1; week <= 50; week++) {
    const body = rebuildBody(runs, { now: label(week * 7) });
    assert.equal(body.visibleStage, body.stage);                      // 쉬지 않으면 보이는 단계 = 쌓은 단계
    for (let stage = previous + 1; stage <= body.stage; stage++) firstWeek[stage] = week;
    previous = body.stage;
  }
  assert.deepEqual(firstWeek, { 2: 1, 3: 2, 4: 4, 5: 6, 6: 11, 7: 17, 8: 29, 9: 49 });
});

test('쉬면 28일은 그대로, 그 뒤 21일마다 한 단계씩 1단계까지. 쌓은 단계·능력치 식은 그대로', () => {
  const runs = plan(30);
  const last = 29 * 7 + 5;
  const at = (days) => rebuildBody(runs, { now: label(last + days) });
  const before = at(1);
  assert.equal(before.stage, 8);
  const grace = LOOK_REST.graceDays + LOOK_REST.stepDays;           // 49일째에 처음 내려간다
  assert.equal(at(grace - 1).visibleStage, 8);
  for (let k = 1; k <= 7; k++) {
    const body = at(LOOK_REST.graceDays + k * LOOK_REST.stepDays);
    assert.equal(body.visibleStage, 8 - k, k + '번째');
    assert.equal(body.stage, 8);                                     // 쌓은 단계는 그대로
    assert.equal(at(LOOK_REST.graceDays + k * LOOK_REST.stepDays - 1).visibleStage, 9 - k);
  }
  assert.equal(at(400).visibleStage, 1);
  const rested = at(120);
  assert.equal(visibleStageOf(rested), rested.visibleStage);
  const progress = lookProgress(rested);
  assert.equal(progress.resting, true);
  assert.equal(progress.rate, LOOK_REST.regain);
  assert.equal(progress.built, 8);
  // 능력치·힘은 외형과 상관없다: 쉬는 동안의 능력치는 쌓은 기본기 규칙(80% 바닥)만 따른다
  assert.ok(displayStats(rested).average > 0);
});

test('다시 달리면 그날 바로 한 단계, 그 뒤 외형 진척 3배로 쌓은 단계까지 되찾는다', () => {
  const history = plan(30);
  const last = 29 * 7 + 5;
  const back = last + 75;                                            // 보이는 단계 6, 쌓은 단계 8
  const rested = rebuildBody(history, { now: label(back) });
  assert.equal(rested.visibleStage, 6);
  const first = applyRun(null, run(back), history, { now: label(back + 1) });
  assert.deepEqual(first.look, { from: 6, to: 7, built: 8 });
  assert.equal(first.stageBack, true);
  assert.equal(first.stageUp, false);
  // 기록 전체로 다시 셈해도 같은 몸
  assert.deepEqual(rebuildBody([...history, run(back)], { now: label(back + 1) }), first.body);
  assert.deepEqual(rebuildBody([...history, run(back)].toReversed(), { now: label(back + 1) }), first.body);
  // 다음 달리기들: 3배로 붙어 쌓은 단계(8)에 닿고, 넘지 않는다
  const runs = [...history, run(back)];
  let day = back;
  let regainedAt = null;
  for (let k = 1; k <= 30 && regainedAt === null; k++) {
    day += 2 + (k % 2);
    const result = applyRun(null, run(day), runs, { now: label(day + 1) });
    runs.push(run(day));
    assert.ok(result.body.visibleStage <= result.body.stage);
    assert.ok(result.body.lookAverage <= Object.values(result.body.mastery).reduce((a, b) => a + b, 0) / 5 + 1e-12);   // 진척은 쌓은 것을 넘지 않는다
    if (result.body.visibleStage === 8) { regainedAt = k; assert.equal(result.stageBack, true); }
  }
  assert.ok(regainedAt !== null && regainedAt <= 16, '되찾은 달리기 ' + regainedAt);
  // 같은 사람이 쉬지 않았다면 7→8에 12주(약 36번)가 걸린다. 3배면 그 3분의 1 안팎
  const kept = rebuildBody(runs, { now: label(day + 1) });
  assert.equal(lookProgress(kept).resting, false);
  assert.equal(lookProgress(kept).rate, 1);
});

test('다음 모습까지 어림: 주 3회 33분이면 첫 달리기 뒤 3단계까지 약 3번(실제로는 둘째 주 첫 달리기, 넷째 번), 되찾는 중이면 더 적게', () => {
  const first = applyRun(null, run(1), [], { now: label(2) });
  const n = runsToNextLook(null, first.body);
  assert.ok(n >= 2 && n <= 5, '어림 ' + n);
  const top = rebuildBody(plan(60), { now: label(60 * 7) });
  assert.equal(runsToNextLook(top, top), null);                       // 늘지 않았으면 모른다
  const history = plan(30);
  const back = 29 * 7 + 5 + 75;
  const rested = rebuildBody(history, { now: label(back) });
  const returned = applyRun(rested, run(back), history, { now: label(back + 1) });
  const regain = runsToNextLook(rested, returned.body);
  assert.ok(regain >= 1 && regain <= 20, '되찾기 어림 ' + regain);
});

test('오래 쉰 뒤 짧은(10분 미만) 달리기는 성장은 붙어도 한 단계 돌려받기는 하지 않는다', () => {
  const history = plan(30);
  const back = 29 * 7 + 5 + 75;
  const short = applyRun(null, run(back, 6), history, { now: label(back + 1) });
  assert.equal(short.body.visibleStage, 6);
  assert.equal(short.stageBack, false);
});
