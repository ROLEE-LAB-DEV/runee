import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore, weeklyStreakFor } from '../app.js';
import { makeBackup, restoreBackup } from '../backup.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { evaluate, stampDates, sync as syncBadges, totalKm } from '../badges.js';
import { setPetsPhase2 } from '../features.js';
import { measure } from '../events.js';
import { myRecords } from '../long-goals.js';
import { grantGifts, goalWeeks } from '../gift-grant.js';
import { firstGoalWeek, make as makeGoals, weekStats } from '../goals.js';
import { builtStageWithFloor, engineOptions, growthInputs, rebuildStoredBody } from '../growth-profile.js';
import { recordDateText } from '../kst.js';
import { engineRuns, isWaitingRun } from '../run-eligibility.js';
import { longestRunM, stampDays } from '../milestones.js';
import { runTotals, weekStamps } from '../record-summary.js';
import { recordDayFor, withoutPastOverlaps } from '../run-days.js';
import { byMonth, monthOf } from '../../screens/records.js';
import { monthForRun, shareWeek } from '../../run/lib/share-history.js';

const last = '2026-12-07', week = '2026-12-14';
const now = new Date('2026-12-16T12:00:00+09:00');
const run = (id, start, extra) => ({ id, startedAt: start + ':00+09:00', durationSec: 600,
  distanceM: 1500, applied: true, ...extra });
const sun = run('일', '2026-12-13T23:50');
const mon = run('월', '2026-12-14T00:05');
const tue = run('화', '2026-12-15T18:00');
const wed = run('수', '2026-12-09T18:00');

function memory(data) {
  return {
    keys: () => Object.keys(data),
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set: (key, value) => { data[key] = structuredClone(value); },
    transaction(fn) { return fn(this); },
  };
}
function account(runs, joinedAt = last + 'T09:00:00+09:00', target = { type: 'days', n: 2 }) {
  const s = memory({ runs, profile: { joinedAt, userId: 'runner' }, app: { onboarded: true },
    gifts: { since: joinedAt, entries: [] } });
  makeGoals(s).setTarget(target, new Date(joinedAt));
  return s;
}
const weeklyKeys = s => s.get('gifts').entries.filter(e => e.kind === 'weekly').map(e => e.key);

test('A 가입 전 기록과 1분 겹쳐 빠진 첫 기록은 도장·목표·선물에서 뺀다', () => {
  const past = { ...sun, durationSec: 960, past: true, applied: false };
  const records = [past, mon];
  const s = account(records, week + 'T09:00:00+09:00', { type: 'minutes', n: 10 });
  const input = growthInputs(records, engineOptions(s.get('profile'), now));
  assert.deepEqual(engine.giftDays(input.runs, input.options), []);
  assert.deepEqual(weekStats(records, week), { days: 0, minutes: 0 });
  assert.equal(weekStamps(records, now).some(Boolean), false);
  assert.equal(stampDays(records), 0);
  assert.deepEqual(stampDates(records), []);
  assert.equal(weeklyStreakFor(s, engine, now).current, 0);
  assert.equal(shareWeek(s, now).streak, 0);
  assert.deepEqual(grantGifts(s, engine, { now }), []);
  // 맞닿기만 하거나 가입 뒤 기록이 더 길어 엔진에 남으면 정상 인정한다.
  for (const pair of [[{ ...past, durationSec: 900 }, mon], [past, { ...mon, durationSec: 1200 }]]) {
    assert.equal(weekStats(pair, week).days, 1);
    assert.equal(stampDates(pair)[0].day, week);
  }
});

test('A 가입 전과 겹쳐 빠진 기록은 행사 도장과 거리 목표에도 넣지 않는다', () => {
  const runs = [{ ...sun, durationSec: 960, past: true, applied: false }, mon];
  const event = { runFrom: week, runTo: '2026-12-20', claimTo: '2026-12-27', goal: { type: 'stampDays', n: 1 } };
  assert.deepEqual([measure(event, { runs }).now, totalKm(runs), longestRunM(runs), myRecords(runs).km], [0, 0, 0, 0]);
  assert.equal(runTotals(runs, now).totalDistance, 3000);
});

test('B 자정을 넘어 이은 12월 조각은 11월 합계와 월간 인증에 넣는다', () => {
  const first = run('앞', '2026-11-30T23:50');
  const next = run('뒤', '2026-12-01T00:05');
  const separate = run('따로', '2026-12-01T12:00');
  const records = [first, next, separate];
  const s = memory({ runs: records });
  const nov = runTotals(records, new Date(first.startedAt));
  assert.deepEqual([nov.monthDistance, nov.monthCount, nov.totalDistance], [3000, 2, 4500]);
  const dec = runTotals(records, now);
  assert.deepEqual([dec.monthDistance, dec.monthCount], [1500, 1]);
  const month = monthForRun(s, { ...next });
  assert.deepEqual([month.month, month.currentDay, month.count, month.meters], [11, '2026-11-30', 2, 3000]);
  assert.equal(month.days[29].count, 2);
  assert.equal(monthForRun(s, separate).count, 1);
  assert.equal(monthForRun(s, first).count, 1);
  assert.match(recordDateText(next), /12월 1일/);
  const overseas = { ...next, utcOffsetMinutes: -300 };
  assert.equal(runTotals([overseas], now).monthCount, 0);
  assert.equal(monthForRun(memory({ runs: [overseas] }), overseas).month, 11);
});

test('D 월요일 00:05 대기 조각을 정산 뒤 반영해도 달성 1회와 이미 받은 주간 선물을 지킨다', () => {
  // 00:25 기록은 대기 중인 00:05가 들어와야 일요일 걷기와 이어진다.
  const pending = { ...mon, applied: false, pending: true };
  const later = run('월 둘째', '2026-12-14T00:25');
  const s = account([{ ...sun, activity: 'walk' }, pending, later, tue]);
  const close = new Date('2026-12-22T12:00:00+09:00');
  const g = makeGoals(s);
  assert.equal(g.settle(s.get('runs'), close), 1);
  grantGifts(s, engine, { now: close });
  assert.deepEqual(weeklyKeys(s), [week]);
  const earned = s.get('gifts').entries.find(e => e.kind === 'weekly');
  assert.ok(applyRunToStore(s, engine, pending.id, { now: close }).gains);
  const records = s.get('runs');
  assert.equal(weekStats(records, week).days, 1);
  assert.equal(g.settle(records, close), 0);
  assert.equal(g.read().achieved, 1);
  assert.equal(g.read().pending.length, 1);
  assert.deepEqual(weeklyKeys(s), [week]);
  assert.deepEqual(s.get('gifts').entries.find(e => e.kind === 'weekly'), earned);
  assert.ok(g.status(records, now).met);
});

test('D 대기 기록만으로 정산한 주에 반영 전 선물을 새로 주지 않는다', () => {
  const s = account([{ ...mon, applied: false }, tue]);
  const close = new Date('2026-12-22T12:00:00+09:00');
  assert.equal(makeGoals(s).settle(s.get('runs'), close), 1);
  grantGifts(s, engine, { now: close });
  assert.deepEqual(weeklyKeys(s), []);
});

test('1 A 한국 자정 뒤의 UTC+8 기록은 반영을 기다리고 가입 첫날 선물을 막지 않는다', () => {
  const abroad = run('해외', '2026-12-14T00:14', { durationSec: 960, distanceM: 2400,
    utcOffsetMinutes: 480, applied: false, past: true });
  const s = account([mon, abroad, tue], week + 'T09:00:00+09:00');
  rebuildStoredBody(s, engine, now);
  const records = s.get('runs');
  assert.ok(isWaitingRun(records[1]));
  const input = growthInputs(engineRuns(records), engineOptions(s.get('profile'), now));
  assert.deepEqual(input.runs, [mon, tue]);
  assert.deepEqual(engine.giftDays(input.runs, input.options), [week, '2026-12-15']);
  const gifts = grantGifts(s, engine, { now });
  assert.deepEqual([weekStats(records, week), totalKm(records), gifts.map(g => g.kind)],
    [{ days: 2, minutes: 20 }, 3, ['daily', 'daily', 'weekly']]);
  // 반영하면 1분 겹친 두 기록 중 더 긴 해외 기록이 남고, 현지 일요일에 도장이 찍힌다.
  applyRunToStore(s, engine, abroad.id, { now });
  const applied = engineRuns(s.get('runs'));
  assert.equal(applied.length, 3);
  assert.deepEqual(engine.giftDays(applied, input.options), ['2026-12-13', '2026-12-15']);
});

test('3 C 첫날 1분 겹친 두 달리기에 첫 기록 알림은 한 번만 나온다', () => {
  const runs = [run('먼저', '2026-12-14T19:00', { applied: false, durationSec: 1200, distanceM: 3000 }),
    run('나중', '2026-12-14T19:19', { applied: false, durationSec: 1800, distanceM: 4500 })];
  const s = account(runs, week + 'T09:00:00+09:00');
  assert.deepEqual(runs.map(r => applyRunToStore(s, engine, r.id, { now }).notices
    .some(n => n.code === 'first-record')), [true, false]);
});

const noon = day => new Date(day + 'T12:00:00+09:00');
test('4 D 정산한 주도 다른 주 선물에 쓴 기록은 다시 쓰지 않는다', () => {
  const close = noon('2026-12-22');
  const s = account([mon, tue]);
  assert.equal(makeGoals(s).settle(s.get('runs'), close), 1);
  s.set('runs', [{ ...sun, activity: 'walk' }, { ...mon, id: '합침', mergedFrom: [{ id: mon.id }] }, tue]);
  s.set('gifts', { ...s.get('gifts'), entries: [{ kind: 'weekly', key: last, items: [], runIds: [mon.id] }] });
  grantGifts(s, engine, { now: close });
  assert.deepEqual(weeklyKeys(s), [last]);
});

test('7 달성 주가 배열이 아닌 백업도 읽고 다시 정산한다', () => {
  const s = account([mon, tue]);
  s.set('app', { onboarded: true, storeVersion: STORE_VERSION });
  s.set('character', { name: '러너', stage: 1 });
  const backup = makeBackup(s, { now });
  backup.data.goals.achievedWeeks = {};
  const restored = memory({});
  restoreBackup(restored, engine, backup, { now });
  const goals = makeGoals(restored);
  assert.ok(goals.status(restored.get('runs'), now).met);
  assert.equal(firstGoalWeek(restored.get('goals'), [mon, tue]), week);
  grantGifts(restored, engine, { now });
  assert.deepEqual(weeklyKeys(restored), [week]);
  assert.equal(goals.settle(restored.get('runs'), noon('2026-12-22')), 1);
  assert.deepEqual(goals.read().achievedWeeks, [week]);
});

test('5 B 대기 기록이 월 경계에 끼어도 달 제목과 합계는 한 번씩 묶는다', () => {
  const runs = [run('최근', '2026-12-02T19:00'), run('뒤', '2026-12-01T00:10'),
    run('대기', '2026-12-01T00:01', { applied: false, pending: true, durationSec: 240, distanceM: 600 }),
    run('앞', '2026-11-30T23:50')];
  const dayOf = recordDayFor(runs);
  const groups = byMonth(runs, r => monthOf(dayOf(r)));
  assert.deepEqual(groups.map(g => [g.key, g.items.map(r => r.id)]),
    [['2026-12', ['최근', '대기']], ['2026-11', ['뒤', '앞']]]);
});

test('6 A 겹쳐 빠진 날을 빼면 인증 9일이라 배지와 틀을 주지 않는다', () => {
  const past = { ...sun, durationSec: 960, past: true, applied: false };
  const runs = [mon, ...Array.from({ length: 9 }, (_, i) => run(String(i), '2026-12-' + (15 + i) + 'T18:00'))];
  const s = account([past, ...runs], week + 'T09:00:00+09:00');
  s.set('certs', runs.map(r => ({ at: r.startedAt, runId: r.id })));
  setPetsPhase2(s, true);
  const badge = evaluate(s).find(b => b.id === 'hidden-share-10');
  syncBadges(s);
  assert.deepEqual([badge.now, badge.met, s.get('inventory', []).some(i => i.id === 'frame-dawn')], [9, false, false]);
  s.set('runs', [past, { ...mon, applied: false, pending: true }, ...runs.slice(1)]);
  assert.equal(evaluate(s).find(b => b.id === 'hidden-share-10').now, 9);
});

test('8 가입 전 기록과 안 겹치는 대기 30건은 엔진에서 읽지 않는다', () => {
  let reads = 0;
  const pending = Array.from({ length: 30 }, (_, i) => ({
    ...run(String(i), '2026-12-14T00:' + String(i).padStart(2, '0'), { applied: false, pending: true }),
    get route() { reads++; return null; },
  }));
  const past = run('해외', '2026-12-14T02:00', { utcOffsetMinutes: 360, past: true, applied: false });
  const records = [past, ...pending];
  assert.equal(withoutPastOverlaps(records), records);
  assert.equal(reads, 0);
});

test('8 엔진 입력에서 제외한 기록과만 겹치는 대기도 엔진을 부르지 않는다', () => {
  let reads = 0;
  const pending = { ...mon, applied: false, pending: true, get route() { reads++; return null; } };
  const past = run('해외', '2026-12-14T00:14', { durationSec: 960, utcOffsetMinutes: 480, past: true, applied: false });
  const records = [past, pending];
  assert.equal(withoutPastOverlaps(records), records);
  assert.equal(reads, 0);
});

