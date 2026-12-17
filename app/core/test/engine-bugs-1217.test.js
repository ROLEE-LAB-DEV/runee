import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { readRun, summaryValues } from '../../../engine/lib/runs.js';
import { applyRunToStore, weeklyStreakFor } from '../app.js';
import { deleteRun } from '../run-delete.js';
import { countedDayFor } from '../run-days.js';
import { store } from '../store.js';
import { runHistoryForGrowth, growthReplayOf, growthRun, replayGrowthRun } from '../run-growth-replay.js';
import { engineOptions, growthInputs } from '../growth-profile.js';
import { slimRoute } from '../../run/lib/route-slim.js';
import { prepareRoute } from '../../run/lib/geo.js';
import { make as makeGoals, weekStats, firstGoalWeek, preserveCompletedWeek } from '../goals.js';
import { grantGifts, goalWeeks, weekFullFor } from '../gift-grant.js';
import { sync as syncBadges, evaluate, stampDates, petStampDays, longestWeekStreak, newYearDays, weekdaysCovered } from '../badges.js';
import { progress, stampDays } from '../milestones.js';
import { myRecords } from '../long-goals.js';
import * as lite from '../engine-lite.js';
import { weeksStreak } from '../labels.js';
import { weekOf, weekStamps } from '../record-summary.js';
import { kstDay, recordDay, recordDateText } from '../kst.js';
import { shareWeek, stackForRun, weekForRun } from '../../run/lib/share-history.js';
import { progressOf } from '../pet.js';
import { applyRun as applyLite } from '../../run/lib/engine-lite.js';
import { weekNth } from '../../run/lib/share-details.js';

const sun = { id: '일', startedAt: '2026-12-13T23:50:00+09:00', durationSec: 600, distanceM: 1500, applied: true };
const mon = { ...sun, id: '월', startedAt: '2026-12-14T00:05:00+09:00' };
const runs = [sun, mon];
const now = new Date('2026-12-14T12:00:00+09:00');
const last = '2026-12-07', week = '2026-12-14';
const goals = { startedWeek: last, target: { type: 'minutes', n: 20 } };
const memory = data => ({ get: (key, fallback) => structuredClone(data[key] ?? fallback), set: (key, value) => { data[key] = value; } });

test('2-14 길을 줄여 저장하고 다시 읽어도 끊김과 추정 거리가 앱과 같다', () => {
  const route = slimRoute([{ lat: 0, lon: 0, t: 0 }, { lat: 0, lon: .00337, t: 120, segBreak: true },
    { lat: 0, lon: .00674, t: 240, segBreak: true, est: true }, { lat: 0, lon: .015, t: 600 }]);
  store.set('runs', [{ ...sun, route }]);
  const [saved] = store.get('runs');
  assert.deepEqual(growthRun(saved).route, route);
  assert.ok(Object.isFrozen(saved.route));
  // 기존 지구 반지름 차이는 그대로 두고 어느 구간을 더했는지 비교한다.
  const expected = prepareRoute(route).totalM * (6371000 / 6371008.8);
  assert.ok(Math.abs(readRun(growthRun(saved)).distance - expected) < 1e-6);
  const replay = growthReplayOf(saved);
  assert.equal(summaryValues(replay.pace)[3], 0);
  assert.ok(Math.abs(readRun(replayGrowthRun({ ...replay, id: sun.id, deleted: true })).distance - expected) < 1e-6);
});

test('3-2 가입일 한국 자정에 끊고 기준용 기록과 첫 도장을 나눈다', () => {
  const records = [{ ...sun, past: true, applied: false }, mon];
  const input = growthInputs(records, engineOptions({ joinedAt: now.toISOString() }, now));
  assert.deepEqual(engine.giftDays(input.runs, input.options), [week]);
  assert.equal(weekStats(records, week).minutes, 10);
  assert.equal(stampDates(records)[0].day, week);
});

test('3-5 일요일에 이은 월요일 몫은 지난주 목표·선물·삭제 전 달성에만 센다', () => {
  assert.deepEqual(weekStats(runs, week), { days: 0, minutes: 0 });
  assert.deepEqual(weekStats(runs, last), { days: 1, minutes: 20 });
  assert.equal(firstGoalWeek(goals, runs), last);
  assert.deepEqual(goalWeeks(goals, runs, { fromKey: last, now }), [last]);
  const s = memory({ goals });
  preserveCompletedWeek(s, { ...mon }, runs, [sun]);
  assert.deepEqual(s.get('goals').completedBeforeDelete, [last]);
  assert.equal(weekStats([sun, { ...mon, startedAt: '2026-12-14T00:15:01+09:00' }], week).days, 1);
});

test('3-5 도장·요일·이어 달린 주·이정표는 첫날 한 번만 센다', () => {
  assert.deepEqual(stampDates(runs).map(d => [d.day, d.min]), [['2026-12-13', 20]]);
  assert.equal(weekdaysCovered(runs), 1);
  assert.equal(longestWeekStreak(runs), 1);
  assert.equal(stampDays(runs), 1);
  assert.equal(myRecords(runs).days, 1);
  assert.equal(newYearDays([{ ...sun, startedAt: '2026-12-31T23:50:00+09:00' },
    { ...mon, startedAt: '2027-01-01T00:05:00+09:00' }]), 0);
});

test('3-5 주간 기록과 인증은 처음 시작한 주로 묶고 상세 날짜는 월요일이다', () => {
  const s = memory({ runs });
  assert.equal(weekStamps(runs, now).some(Boolean), false);
  assert.equal(weekOf(new Date(sun.startedAt), runs)[6].seconds, 1200);
  assert.equal(shareWeek(s, now).count, 0);
  const summary = weekForRun(s, { ...mon }, now);
  assert.equal(summary.week, last);
  assert.equal(summary.km, 3);
  assert.deepEqual(summary.days, ['2026-12-13']);
  assert.deepEqual(stackForRun(s, mon).weeklyDays, [1]);
  assert.equal(weekNth([{ ...sun, id: '앞', startedAt: '2026-12-09T18:00:00+09:00' }, ...runs], mon), 2);
  assert.equal(recordDay(mon), week);
  assert.match(recordDateText(mon), /14일.*월/);
});

test('3-5 선물 한도와 펫의 주간 거리도 일요일에 이어 센다', () => {
  const prior = { ...sun, id: '수', startedAt: '2026-12-09T18:00:00+09:00', distanceM: 28000, durationSec: 9600 };
  const s = memory({ runs: [prior, ...runs] });
  const deps = { stampDates, longestWeekStreak, shareDays: () => 0, earnedMedals: () => [], badgeCount: () => 0 };
  assert.equal(progressOf(s, engine, deps, now).totalKm, 30);
  const capped = { giftDays: () => ['2026-12-07', '2026-12-08', '2026-12-09'] };
  assert.equal(weekFullFor(s, capped, { ...mon }, now), true);
});

test('3-5 걷기가 묶음의 시작이어도 달린 시간만 그날로 보낸다', () => {
  const walk = { ...sun, activity: 'walk' };
  const records = [walk, mon];
  assert.deepEqual(weekStats(records, last), { minutes: 10, days: 1 });
  assert.deepEqual(stampDates(records).map(r => r.day), ['2026-12-13']);
  assert.equal(stampDays(records), 1);
  const device = records.map((r, i) => ({ ...r, startedAt: new Date(2026, 11, 13, 23, 50 + 15 * i).toISOString() }));
  assert.equal(weeksStreak(device, new Date(2026, 11, 21, 12)), 0);
  assert.equal(weekStats([{ ...walk, source: 'manual' }, mon], week).minutes, 10);
});

test('3-5 배지는 반영 대기 기록을 묶지 않고 펫이 함께한 시간만 합한다', () => {
  assert.deepEqual(stampDates([{ ...sun, applied: false }, mon]).map(r => r.day), [week]);
  const pets = { v: 2, log: [{ id: 'pet-cat', since: mon.startedAt }] };
  const later = { ...mon, id: '저녁', startedAt: '2026-12-14T19:00:00+09:00' };
  assert.equal(petStampDays([...runs, later], pets), 2);
});

test('3-5 달리기 탭 간이 계산도 이어 달린 몫은 일요일 한도에서 센다', () => {
  const full = { ...sun, startedAt: '2026-12-13T23:00:00+09:00', durationSec: 3600, distanceM: 9000 };
  const current = { ...mon, applied: false };
  assert.equal(applyLite({}, current, [full]).capped.day, true);
  assert.equal(applyLite({}, current, [{ ...full, past: true, applied: false }]).capped.day, false);
});

test('3-5 간이 이어 달리기도 기록 시간대와 첫날로 센다', () => {
  assert.deepEqual(lite.runDays(runs), engine.runDays(runs));
  const local = runs.map(r => ({ ...r, startedAt: r.startedAt.replace('+09:00', '-05:00'), utcOffsetMinutes: -300 }));
  // 기록에 적힌 시간대는 엔진에, 기기 주차는 간이 계산에 적용한다.
  assert.equal(lite.runDays(local).get(local[1]), '2026-12-13');
  const device = local.map((r, i) => ({ ...r, startedAt: new Date(2026, 11, 13, 23, 50 + 15 * i).toISOString() }));
  assert.equal(weeksStreak(device, new Date(2026, 11, 21, 12)), 0);
  assert.equal(weeksStreak(device, new Date(2026, 11, 14, 12)), 1);
});

const wed = { ...sun, id: '수', startedAt: '2026-12-09T19:00:00+09:00' };
const tue = { ...mon, id: '화', startedAt: '2026-12-15T19:00:00+09:00' };
const checkAt = new Date('2026-12-16T12:00:00+09:00');

test('② 이어 달리지 않은 해외 기록은 한국 날짜 한도와 기기 기준 주를 유지한다', () => {
  const morning = { ...mon, id: '아침', utcOffsetMinutes: -300, startedAt: '2026-12-14T09:00:00+09:00',
    durationSec: 3600, distanceM: 9000 };
  const evening = { ...mon, id: '저녁', utcOffsetMinutes: -300, startedAt: '2026-12-14T19:00:00+09:00' };
  const records = [morning, evening];
  assert.equal(stampDays(records), 1);
  assert.equal(myRecords(records).days, 1);
  assert.equal(stampDates(records).length, 2);
  const result = applyLite({}, { ...evening, applied: false }, [morning]);
  assert.equal(result.capped.day, true);
  assert.equal(result.gains.cardio, 0);
  // 기기의 월요일 0시가 두 기록 사이인 경우에만 2주다.
  const monday = new Date(2026, 11, 14).getTime();
  const split = Date.parse(morning.startedAt) < monday && monday <= Date.parse(evening.startedAt);
  assert.equal(weeksStreak(records, checkAt), split ? 2 : 1);
});

test('② 같은 현지 날짜의 별개 묶음에도 각각 첫 조각의 한국 날짜를 쓴다', () => {
  const records = [wed, sun, mon].map((r, i) => ({ ...r, utcOffsetMinutes: -300,
    startedAt: i === 0 ? '2026-12-13T15:00:00+09:00' : r.startedAt }));
  const dayOf = countedDayFor(records, undefined, r => kstDay(r.startedAt));
  assert.equal(dayOf({ ...records[2] }), '2026-12-13');
  const next = { ...records[2], id: '따로', startedAt: '2026-12-14T10:00:00+09:00' };
  assert.equal(countedDayFor([...records, next], undefined, r => kstDay(r.startedAt))(next), week);
  assert.equal(stampDays([...records, next]), 2);
});

test('③ 걷기와 1분 겹친 달리기도 홈과 인증에서 2주째다', () => {
  const records = [{ ...wed, startedAt: '2026-12-09T18:00:00+09:00' },
    { ...mon, id: '걷기', activity: 'walk', startedAt: '2026-12-14T08:41:00+09:00', durationSec: 1200 },
    { ...mon, startedAt: '2026-12-14T09:00:00+09:00' }];
  const s = memory({ runs: records });
  assert.equal(shareWeek(s, now).streak, 2);
  const home = weeklyStreakFor(s, engine, now);
  assert.equal(home.current, 2);
  assert.equal(home.thisWeekRan, true);
});

function goalAccount(records, order) {
  const joinedAt = '2026-12-07T09:00:00+09:00';
  const s = memory({ profile: { joinedAt, userId: 'runner' }, app: { onboarded: true },
    gifts: { since: joinedAt, entries: [] }, runs: order ? records.map(r => ({ ...r, applied: false })) : [] });
  s.transaction = fn => fn(s);
  makeGoals(s).setTarget({ type: 'days', n: 2 }, new Date(joinedAt));
  for (const r of order ?? records) {
    if (!order) s.set('runs', [...s.get('runs'), { ...r, applied: false }]);
    assert.ok(applyRunToStore(s, engine, r.id, { now: checkAt })?.gains);
  }
  return s;
}
const weeklyKeys = s => s.get('gifts').entries.filter(e => e.kind === 'weekly').map(e => e.key);

test('④ 일요일 삭제 뒤 월요일 조각으로 새 주간 선물을 주지 않는다', () => {
  const records = [wed, sun, mon, tue];
  const s = goalAccount(records);
  assert.deepEqual(weeklyKeys(s), [last]);
  assert.equal(deleteRun(s, sun.id, checkAt), true);
  const added = grantGifts(s, engine, { now: checkAt });
  assert.deepEqual(added.map(e => [e.kind, e.key]), []);
  assert.equal(makeGoals(s).status(s.get('runs'), checkAt).days, 1);
  const history = runHistoryForGrowth(s);
  assert.deepEqual(weekStats(history, last), { days: 2, minutes: 20 });
  assert.deepEqual(stampDates(history).map(d => [d.day, d.min]), [['2026-12-09', 10], ['2026-12-13', 10], ['2026-12-15', 10]]);
  assert.equal(weekOf(checkAt, history)[0].seconds, 0);
  assert.deepEqual(shareWeek(s, checkAt).days, ['2026-12-15']);
  assert.equal(weekForRun(s, mon, checkAt).km, 3);
  assert.equal(weekNth(history, mon), 2);
  assert.equal(myRecords(history).km, 4);
});

test('④ 첫 걷기를 지워도 지난주 목표는 한 번 정산된다', () => {
  const records = [wed, { ...sun, activity: 'walk' }, mon];
  const s = goalAccount(records);
  assert.equal(deleteRun(s, sun.id, checkAt), true);
  const g = makeGoals(s);
  assert.equal(g.settle(s.get('runs'), checkAt), 1);
  assert.equal(g.settle(s.get('runs'), checkAt), 0);
  // 삭제 요약이 남지 않아 날짜가 옮겨져도 이미 채운 주는 보존한다.
  const before = memory({ goals: { startedWeek: last, target: { type: 'days', n: 2 } } });
  preserveCompletedWeek(before, records[1], records, [wed, mon]);
  assert.deepEqual(before.get('goals').completedBeforeDelete, [last]);
});

test('④ 지운 중간 조각은 연결만 남기고 시간·거리·도장을 늘리지 않는다', () => {
  const full = { ...sun, id: '앞', startedAt: '2026-12-13T22:45:00+09:00', durationSec: 3600, distanceM: 9000 };
  const s = goalAccount([{ ...wed, durationSec: 9000, distanceM: 22000 }, full, sun, mon]);
  assert.equal(deleteRun(s, sun.id, checkAt), true);
  const history = runHistoryForGrowth(s);
  assert.deepEqual(weekStats(history, last), { days: 2, minutes: 220 });
  assert.equal(weekOf(checkAt, s.get('runs'), undefined, history)[0].meters, 0);
  assert.equal(weekOf(new Date(sun.startedAt), history)[6].meters, 10500);
  assert.equal(evaluate(s).find(b => b.id === 'badge-steady-1').now, 2);
  assert.equal(progress(s, { unlock: { stampDays: 12 } }).now, 2);
  assert.equal(myRecords(history).days, 2);
  const deps = { stampDates, longestWeekStreak, shareDays: () => 0, earnedMedals: () => [], badgeCount: () => 0 };
  assert.equal(progressOf(s, engine, deps, checkAt).totalKm, 30);
  assert.deepEqual(stackForRun(s, mon).weeklyDays, [2]);
  assert.equal(applyLite({}, { ...mon, applied: false }, history.filter(r => r.id !== mon.id)).capped.day, true);
});

test('⑤ 대기 중인 일요일은 월요일의 목표·선물·배지 날짜를 당기지 않는다', () => {
  const s = goalAccount([wed, sun, mon, tue], [wed, mon, tue]);
  const records = s.get('runs');
  const status = makeGoals(s).status(records, checkAt);
  assert.equal(status.days, 2);
  assert.equal(status.met, true);
  assert.deepEqual(weeklyKeys(s), [week]);
  assert.deepEqual(stampDates(records).map(d => d.day), ['2026-12-09', week, '2026-12-15']);
  assert.deepEqual(shareWeek(s, checkAt).days, [week, '2026-12-15']);
});

test('⑧ 자정을 넘긴 네 조각 합계 600초는 일요일 도장 하루다', () => {
  const records = [120, 130, 130, 220].map((durationSec, i) => ({ ...sun, id: String(i),
    startedAt: '2026-12-' + ['13T23:58', '14T00:01', '14T00:04', '14T00:07'][i] + ':00+09:00',
    durationSec, distanceM: durationSec * 2.5 }));
  assert.deepEqual(weekStats(records, last), { days: 1, minutes: 10 });
  assert.deepEqual(stampDates(records).map(d => [d.day, d.min]), [['2026-12-13', 10]]);
  assert.equal(stampDays(records), 1);
  assert.equal(weekStats([{ ...sun, durationSec: 3570 }], last).minutes, 59);
  records[3].durationSec--;
  assert.deepEqual(weekStats(records, last), { days: 0, minutes: 9 });
  assert.equal(stampDates(records).length, 0);
  assert.equal(stampDays(records), 0);
});

test('⑩ 간이 계산은 손 입력의 원래 한도와 증가량을 지키고 묶음에서만 뺀다', () => {
  for (const key of ['source', 'recordingMethod']) {
    const manual = { ...sun, id: '손', [key]: 'manual', startedAt: '2026-12-13T18:00:00+09:00',
      durationSec: 3600, distanceM: 9000 };
    const current = { ...mon, applied: false };
    assert.equal(applyLite({}, { ...sun, applied: false }, [manual]).capped.day, true);
    assert.equal(applyLite({}, { ...current, [key]: 'manual' }, [manual, sun]).gains.cardio, 0.2);
    // 일요일 손 입력은 월요일 한도를 쓰지 않고, 월요일 손 입력은 기존처럼 한도에 든다.
    const result = applyLite({}, current, [manual, sun]);
    assert.equal(result.capped.day, false);
    assert.equal(result.gains.cardio, 0.2);
    const mondayManual = { ...manual, startedAt: '2026-12-14T18:00:00+09:00' };
    assert.equal(applyLite({}, current, [mondayManual, sun]).capped.day, true);
    const later = { ...current, id: '저녁', [key]: 'manual', startedAt: '2026-12-14T19:00:00+09:00',
      durationSec: 3600, distanceM: 9000 };
    assert.equal(applyLite({}, later, [sun, mon]).capped.day, true);
    assert.equal(applyLite({}, current, [manual, { ...sun, [key]: 'manual' }]).capped.day, false);
  }
});

test('④ 08시 41분 걷기 삭제 뒤 09시 달리기에 일일 선물을 준다', () => {
  const walk = { ...mon, id: '걷기', activity: 'walk', startedAt: '2026-12-14T08:41:00+09:00', durationSec: 1200, distanceM: 1600 };
  const live = { ...mon, applied: false, startedAt: '2026-12-14T09:00:00+09:00' };
  const s = goalAccount([walk]);
  assert.equal(deleteRun(s, walk.id, checkAt), true);
  s.set('runs', [live]);
  assert.ok(applyRunToStore(s, engine, live.id, { now: checkAt })?.gains);
  assert.deepEqual(s.get('gifts').entries.map(e => [e.kind, e.key]), [['daily', week]]);
  assert.equal(weekStats(runHistoryForGrowth(s), week).days, 1);
});

test('⑧ 소수 초 네 기록 합계 600초는 도장 하루다', () => {
  const records = [152.6, 159.7, 159.9, 127.8].map((durationSec, i) => ({ ...mon, id: String(i),
    startedAt: '2026-12-14T' + (10 + i) + ':00:00+09:00', durationSec, distanceM: durationSec * 2.5 }));
  assert.deepEqual(weekStats(records, week), { days: 1, minutes: 10 });
  assert.equal(stampDates(records).length, 1);
  assert.equal(stampDays(records), 1);
  records[3].durationSec -= 0.001;
  assert.equal(weekStats(records, week).days, 0);
  assert.equal(stampDates(records).length, 0);
  assert.equal(stampDays(records), 0);
});

test('⑧ 별개 기록 600초와 602초의 분 합계는 끝자리까지 유지한다', () => {
  const morning = { ...mon, startedAt: '2026-12-14T09:00:00+09:00' };
  const evening = { ...mon, id: '저녁', startedAt: '2026-12-14T19:00:00+09:00', durationSec: 602 };
  assert.equal(stampDates([morning, evening])[0].min, 20.03333333333333);
});

test('배지 역산은 600개 중 마지막 일곱 요일을 찾으며 걷기 묶음을 다시 만들지 않는다', () => {
  const runs = Array.from({ length: 600 }, (_, i) => ({ ...mon, id: String(i),
    startedAt: new Date(Date.UTC(2025, 0, 1 + i, 9)).toISOString(), activity: i < 593 ? 'walk' : 'run' }));
  // 실행 환경마다 걸리는 시간이 다르므로 첫 걷기의 거리 조회 횟수로 반복 계산을 잡는다.
  let reads = 0;
  Object.defineProperty(runs[0], 'distanceM', { get() { reads++; return 1500; } });
  const s = memory({});
  const get = s.get;
  s.get = (key, fallback) => key === 'runs' ? runs : get(key, fallback);
  syncBadges(s, checkAt);
  assert.equal(s.get('badges').earned['hidden-seven-days'].at, runs.at(-1).startedAt);
  assert.ok(reads < 100, '첫 걷기의 거리 조회 횟수 ' + reads);
});

test('③④ 일요일 삭제·걷기 뒤 월요일 조각은 홈과 인증에서 지난주로 센다', () => {
  for (const deleted of [true, false]) {
    const first = deleted ? sun : { ...sun, activity: 'walk' };
    const s = goalAccount([wed, first, mon]);
    if (deleted) assert.equal(deleteRun(s, sun.id, checkAt), true);
    assert.equal(longestWeekStreak(runHistoryForGrowth(s)), 1);
    const home = weeklyStreakFor(s, engine, checkAt);
    assert.equal(home.current, 1);
    assert.equal(home.thisWeekRan, false);
    assert.equal(home.totalWeeks, 1);
    assert.equal(shareWeek(s, checkAt).streak, 1);
    assert.equal(weekForRun(s, mon, checkAt).week, last);
  }
});

test('배지 획득일은 지운 일요일에 이은 월요일 조각의 반영 기록으로 찾는다', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ ...wed, id: String(i),
    startedAt: new Date(Date.UTC(2026, 11, 7 + i, 9)).toISOString() }));
  const later = { ...sun, id: '다음 일요일', startedAt: '2026-12-20T09:00:00+09:00' };
  for (const deleted of [true, false]) {
    const s = memory({ runs: [later, mon, ...six, ...(deleted ? [] : [{ ...sun, applied: false }])],
      deletedRuns: deleted ? [{ ...sun, deleted: true }] : [] });
    syncBadges(s, new Date('2026-12-21'));
    assert.equal(s.get('badges').earned['hidden-seven-days'].at, deleted ? mon.startedAt : later.startedAt);
  }
});

test('③④ 홈과 인증은 대기·겹침을 빼고 삭제로 이어진 주만 센다', () => {
  const overlap = { ...sun, durationSec: 1200, activity: 'walk' };
  for (const first of [{ ...sun, applied: false }, overlap, { ...overlap, deleted: true }]) {
    const s = memory({ runs: first.deleted ? [wed, mon] : [wed, first, mon], deletedRuns: first.deleted ? [first] : [] });
    assert.equal(weeklyStreakFor(s, engine, checkAt).current, 2);
    assert.equal(shareWeek(s, checkAt).streak, 2);
  }
  const s = memory({ runs: [mon], deletedRuns: [{ ...sun, deleted: true }] });
  assert.equal(weekForRun(s, mon, checkAt).streak, 1);
  const next = new Date('2026-12-21T12:00:00+09:00');
  assert.equal(weeklyStreakFor(s, engine, next).current, 0);
  assert.equal(shareWeek(s, next).streak, 0);
});

test('③④ 읽을 수 없는 걷기는 홈과 인증의 주 계산에서 건너뛴다', () => {
  const walk = { ...sun, activity: 'walk', zones: [1, 2] };
  const s = memory({ runs: [wed, walk, mon] });
  assert.equal(weeklyStreakFor(s, engine, checkAt).thisWeekRan, true);
  assert.equal(shareWeek(s, checkAt).streak, 2);
});

test('3.2에서 다음 주 선물을 받은 이어 달린 조각으로 업데이트 뒤 앞 주 선물을 또 주지 않는다', () => {
  // 3.2: 일요일 23:50 걷기 + 월요일 00:05 달리기는 월요일로 세어 12/14 주(월·화)를 채우고 그 주 선물을 받았다
  const walkSun = { ...sun, activity: 'walk' };
  const s = goalAccount([wed, walkSun, mon, tue]);
  const ledger = s.get('gifts');
  // 3.2가 남긴 원장처럼 만든다: 12/14 주 선물만 있고 12/07 주 선물은 없다
  const paid = ledger.entries.find(e => e.kind === 'weekly' && e.key === last);
  ledger.entries = ledger.entries.filter(e => e !== paid);
  if (!ledger.entries.some(e => e.kind === 'weekly' && e.key === week)) ledger.entries.push({ ...paid, key: week });
  s.set('gifts', ledger);
  assert.deepEqual(goalWeeks(s.get('goals'), runHistoryForGrowth(s).filter(r => r.applied), { fromKey: last, now: checkAt }).includes(last), true);   // 3.3으로는 12/07 주가 찼다
  const added = grantGifts(s, engine, { now: checkAt });
  assert.deepEqual(added.filter(e => e.kind === 'weekly').map(e => e.key), []);
});

test('원래 날짜로도 찬 주나 원래 주에 선물이 없으면 주간 선물을 그대로 준다', () => {
  const walkSun = { ...sun, activity: 'walk' };
  const s = goalAccount([wed, walkSun, mon, tue]);
  // 3.3만 쓴 사람: 12/07 주 선물을 받는다(원래 주 12/14에 선물을 받기 전이었으므로)
  assert.ok(weeklyKeys(s).includes(last));
});
