import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyRun, displayStats, newBody, rebuildBody, stageAt, statParts, STAT_KEYS } from '../index.js';
import { DECAY, FORM_MAX, SOFT, baseOf, bend, rawBase, rawXp, unbend } from '../lib/body.js';

// 파이썬·sim 사례의 stage는 옛 5단계(문턱 4·10·20·30)로 적혀 있다. 그 값은 옛 문턱으로, 엔진 값은 새 9단계 문턱으로 견준다(2026-12-09).
const legacyStage = (body) => 1 + [4, 10, 20, 30].filter((t) => STAT_KEYS.reduce((s, k) => s + body.mastery[k], 0) / 5 >= t).length;
const newStage = (body) => stageAt(STAT_KEYS.reduce((s, k) => s + body.mastery[k], 0) / 5);

// design/A4-성장모델.md 2장: 기본기(쌓은 것·지금 것) + 폼, 쉼 규칙 "나", 곡선 끝 눕히기, 시작 몫.
const fixture = new URL('../../sim/a4/fixtures/growth-a4.json', import.meta.url);
const close = (a, b, label, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, label + ': ' + a + ' vs ' + b);
const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T06:00:00+09:00');   // 월요일
const iso = (day, hour = 6) => new Date(T0 + day * DAY + (hour - 6) * 3_600_000).toISOString().replace('.000Z', '+00:00');
const dayLabel = (day) => new Date(T0 + day * DAY + 9 * 3_600_000).toISOString().slice(0, 10);
const run = (day, minutes = 35, extra = {}) => ({ id: 'd' + day + (extra.tag ?? ''), startedAt: iso(day), durationSec: 60 * minutes,
  distanceM: 150 * minutes, zones: [0.1 * minutes, 0.8 * minutes, 0.1 * minutes, 0, 0], source: 'health', ...extra });
const steady = (weeks, days = [1, 3, 5], minutes = 35, from = 0) =>
  Array.from({ length: weeks - from }, (_, w) => days.map((d) => run((w + from) * 7 + d, minutes))).flat();
const average = (stats) => STAT_KEYS.reduce((t, k) => t + stats[k], 0) / 5;

test('sim/a4 사례와 같은 몸이 나온다(쌓은 기본기·지금 기본기·폼·능력치)', { skip: !existsSync(fixture) }, async (t) => {
  const { cases } = JSON.parse(readFileSync(fixture, 'utf8'));
  assert.ok(cases.length >= 6);
  for (const { id, runs, start, expected } of cases) await t.test(id, () => {
    const options = start ? { profile: { growth: { start } } } : {};
    for (const point of expected) {
      const body = rebuildBody(runs, { ...options, now: point.now });
      assert.deepEqual(rebuildBody(runs.toReversed(), { ...options, now: point.now }), body);
      const stats = displayStats(body);
      for (const key of STAT_KEYS) {
        close(body.mastery[key], point.mastery[key], id + ' ' + point.week + '주 mastery.' + key);
        close(body.base[key], point.base[key], id + ' ' + point.week + '주 base.' + key);
        close(body.training[key], point.training[key], id + ' ' + point.week + '주 training.' + key);
        close(stats[key], Math.round(point.stats[key] * 10) / 10, id + ' ' + point.week + '주 stat.' + key);
      }
      assert.equal(legacyStage(body), point.stage);
      assert.equal(body.stage, newStage(body));
      assert.equal(body.condition, 50);
    }
  });
});

test('곡선 끝: 35점까지는 예전 식과 같고 그 위는 75점에 서서히 닿는다', () => {
  for (const points of [0, 4, 20, 35]) assert.equal(bend(points), points);
  assert.ok(bend(36) < 36 && bend(36) > 35);
  assert.ok(bend(1000) < SOFT.from + SOFT.span && bend(1000) > SOFT.from + SOFT.span - 1e-6);
  for (const points of [10, 35, 40, 55, 70]) close(unbend(bend(points)), points, 'unbend');
  close(rawXp(rawBase(1234)), 1234, 'rawXp', 1e-6);
  // 10 + 시작 몫 3 + 기본기 75 + 폼 = 100 을 넘지 않는다
  assert.ok(10 + 3 + SOFT.from + SOFT.span + FORM_MAX <= 100);
  assert.equal(baseOf(0), 0);
});

test('28일까지는 지금 기본기가 그대로이고, 그 뒤로 줄어 쌓은 것의 80%에서 멈춘다', () => {
  const runs = steady(40, [0, 2, 4, 6]);
  const lastRunDay = 39 * 7 + 6;
  const at = (daysAfter) => rebuildBody(runs, { now: dayLabel(lastRunDay + daysAfter) });
  const before = at(1);                                    // 마지막 달리기 다음 날(일요일의 쉬운 주 보너스가 들어간 뒤)
  for (const key of STAT_KEYS) {
    assert.equal(before.base[key], before.mastery[key]);
    assert.equal(at(DECAY.graceDays).base[key], before.base[key]);                              // 28일째까지 그대로
    assert.ok(at(DECAY.graceDays + 1).base[key] < before.base[key]);                            // 29일째부터 줄어든다
    assert.equal(at(200).mastery[key], before.mastery[key]);                                    // 쌓은 기본기는 줄지 않는다
    assert.ok(at(1500).base[key] >= DECAY.floor * before.mastery[key] - 1e-6);                  // 바닥 80%
    close(at(1500).base[key], DECAY.floor * before.mastery[key], 'floor.' + key, 1e-3);
  }
  // 줄 수 있는 몫(경험치 기준)의 절반이 halfLifeDays 에 빠진다
  const half = at(DECAY.graceDays + DECAY.halfLifeDays);
  for (const key of STAT_KEYS) {
    const full = rawXp(unbend(before.mastery[key]));
    const floor = rawXp(unbend(DECAY.floor * before.mastery[key]));
    close(rawXp(unbend(half.base[key])), floor + (full - floor) / 2, 'half.' + key, 1e-6);
  }
  assert.equal(at(200).stage, before.stage);            // 쌓은 단계는 내려가지 않는다(보이는 단계는 body9.test.js)
  assert.ok(at(200).training.tempo < 0.5);              // 폼은 거의 다 빠진다(거듭제곱 식이라 꼬리는 조금 남는다)
  assert.ok(at(200).training.tempo < before.training.tempo / 10);
});

test('10분 이상 달린 날만 28일을 다시 센다', () => {
  const runs = steady(30, [0, 2, 4, 6]);
  const last = 29 * 7 + 6;
  const short = run(last + 20, 6, { tag: 's' });         // 6분짜리
  const proper = run(last + 20, 12, { tag: 'p' });       // 12분짜리
  const now = dayLabel(last + 45);
  const none = rebuildBody(runs, { now });
  const withShort = rebuildBody([...runs, short], { now });
  const withProper = rebuildBody([...runs, proper], { now });
  assert.ok(none.base.tempo < none.mastery.tempo);
  assert.ok(withShort.base.tempo < withShort.mastery.tempo);                 // 짧은 달리기로는 지켜지지 않는다
  close(withProper.base.tempo, withProper.mastery.tempo, 'kept');           // 20일째에 달렸으므로 45일째에도 그대로(25일 지남)
});

test('다시 달리면 빠진 몫을 3배 빠르게 되찾고 쌓은 것을 넘지 않는다', () => {
  const history = steady(40, [0, 2, 4, 6]);
  const back = steady(52, [0, 2, 4, 6], 35, 46);        // 6주 쉬고 돌아옴
  const all = [...history, ...back];
  const rested = rebuildBody(history, { now: dayLabel(46 * 7 - 1) });
  const gapXp = (body) => rawXp(unbend(body.mastery.tempo)) - rawXp(unbend(body.base.tempo));
  assert.ok(gapXp(rested) > 0);
  const firstBack = rebuildBody(all, { now: dayLabel(46 * 7) });           // 돌아온 첫날
  const earned = rawXp(unbend(firstBack.mastery.tempo)) - rawXp(unbend(rested.mastery.tempo));
  const regained = rawXp(unbend(firstBack.base.tempo)) - rawXp(unbend(rested.base.tempo));
  assert.ok(earned > 0);
  close(regained, DECAY.regain * earned, 'regain', 1e-6);
  const later = rebuildBody(all, { now: dayLabel(52 * 7 - 1) });
  for (const key of STAT_KEYS) {
    assert.ok(later.base[key] <= later.mastery[key] + 1e-12);
    close(later.base[key], later.mastery[key], 'regained.' + key);         // 6주 뒤에는 다 되찾았다
  }
  const parts = statParts(rested);
  assert.ok(parts.tempo.toRegain > 0 && parts.tempo.floor === 10);
  assert.equal(statParts(later).tempo.toRegain, 0);
});

test('시작 몫은 화면 능력치에만 더해지고 모습·기본기에는 들어가지 않는다', () => {
  const start = { cardio: 0.3, tempo: 1.2, endurance: 2.1, sprint: 0.3, legs: 1.1 };
  const options = { profile: { growth: { start } }, now: dayLabel(0) };
  const empty = rebuildBody([], options);
  assert.deepEqual(displayStats(empty), { cardio: 10.3, tempo: 11.2, endurance: 12.1, sprint: 10.3, legs: 11.1, average: 11 });
  assert.equal(empty.stage, 1);
  const runs = steady(12);
  const withStart = rebuildBody(runs, { profile: { growth: { start } }, now: dayLabel(12 * 7) });
  const without = rebuildBody(runs, { now: dayLabel(12 * 7) });
  assert.deepEqual(withStart.mastery, without.mastery);
  assert.deepEqual(withStart.training, without.training);
  assert.equal(withStart.stage, without.stage);
  for (const key of STAT_KEYS) close(displayStats(withStart)[key] - displayStats(without)[key], start[key], 'start.' + key, 0.11);
  assert.ok(withStart.power > without.power);
  assert.throws(() => rebuildBody(runs, { profile: { growth: { start: { tempo: 6 } } } }), RangeError);
  assert.throws(() => rebuildBody(runs, { profile: { growth: { start: { tempo: -1 } } } }), RangeError);
  // 예전에 저장된 몸(base·start 없음)도 그대로 읽힌다
  const legacy = { mastery: without.mastery, training: without.training };
  assert.deepEqual(displayStats(legacy), displayStats(without));
  assert.equal(newBody().version, 'runee-body/2');
});

test('더 열심히 달린 쪽이 격차를 줄인다(사용자 쟁점 1)', () => {
  const upper = steady(78, [1, 3, 5], 35);                                // 주 3회, 26주 먼저 시작
  const lower = steady(78, [0, 1, 3, 4, 6], 40, 26);                      // 26주 뒤에 시작해 주 5회
  const gap = (week) => average(displayStats(rebuildBody(upper, { now: dayLabel(week * 7) }))) -
    average(displayStats(rebuildBody(lower, { now: dayLabel(week * 7) })));
  const gaps = [27, 39, 52, 65, 78].map(gap);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] < gaps[i - 1], 'gap shrinks: ' + gaps.join(' → '));
  assert.ok(gaps.at(-1) < gaps[0] / 3);
  // 같은 운동이면 줄어들기는 하되 앞지르지 못한다
  const same = steady(78, [1, 3, 5], 35, 26);
  const sameGap = (week) => average(displayStats(rebuildBody(upper, { now: dayLabel(week * 7) }))) -
    average(displayStats(rebuildBody(same, { now: dayLabel(week * 7) })));
  assert.ok(sameGap(78) > 0 && sameGap(78) < sameGap(52) && sameGap(52) < sameGap(27));
  // 같은 자리에서 한 사람만 더 달리면 한 달 안에 앞선다
  const shared = steady(30, [1, 3, 5], 35);
  const more = [...shared, ...steady(34, [0, 1, 3, 4, 6], 40, 30)];
  const keep = [...shared, ...steady(34, [1, 3, 5], 35, 30)];
  const lead = average(displayStats(rebuildBody(more, { now: dayLabel(34 * 7) }))) - average(displayStats(rebuildBody(keep, { now: dayLabel(34 * 7) })));
  assert.ok(lead > 0.8, 'lead after 4 weeks: ' + lead);
});

test('applyRun 은 이번 기록으로 내 리그가 올랐는지 알려 준다', () => {
  const runs = steady(3);
  let body = null;
  let promotions = 0;
  const seen = [];
  for (const [i, current] of runs.entries()) {
    const result = applyRun(body, current, runs.slice(0, i));
    body = result.body;
    seen.push(result.ladder.cell);
    if (result.ladder.promoted) promotions++;
    assert.equal(typeof result.ladder.leagueUp, 'boolean');
    assert.ok(result.ladder.opponentCell <= result.ladder.cell);
  }
  assert.ok(promotions >= 2, 'promotions in three weeks: ' + promotions);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1]);
  assert.deepEqual(body, rebuildBody(runs));
});

test('심박은 능력치를 나누는 데만 쓴다: 같은 시간·거리면 심박이 있든 없든 인정 부하와 땀방울이 같다(A4 결정 7)', () => {
  const day = (i) => new Date(Date.parse('2026-09-01T07:00:00+09:00') + i * 86_400_000).toISOString();
  const usual = Array.from({ length: 8 }, (_, i) => ({ id: 'u' + i, startedAt: day(i * 2), durationSec: 1800, distanceM: 4500, source: 'health', zones: null }));
  // 기준 속도보다 14% 빠른 30분. 심박은 사람마다 다르게 나올 수 있다(쉬움 위주 / 빠름 위주 / 없음).
  const fast = { id: 'fast', startedAt: day(20), durationSec: 1800, distanceM: 5130, source: 'health' };
  const options = { now: day(21) };
  const none = applyRun(null, { ...fast, zones: null }, usual, options);
  const easyHr = applyRun(null, { ...fast, zones: [5, 25, 0, 0, 0] }, usual, options);
  const hardHr = applyRun(null, { ...fast, zones: [0, 5, 5, 12, 8] }, usual, options);
  for (const withHr of [easyHr, hardHr]) {
    assert.ok(Math.abs(withHr.recognized.load - none.recognized.load) < 1e-9);
    assert.ok(Math.abs(withHr.recognized.minutes - none.recognized.minutes) < 1e-9);
    assert.equal(withHr.rewards.sweat, none.rewards.sweat);
  }
  assert.ok(none.recognized.load > 0);
  // 나누는 비율은 심박을 따른다: 빠름 위주의 심박은 스퍼트로, 쉬움 위주는 지구력으로 더 간다
  assert.ok(hardHr.body.mastery.sprint > easyHr.body.mastery.sprint);
  assert.ok(easyHr.body.mastery.endurance > hardHr.body.mastery.endurance);
});
