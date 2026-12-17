// 2026-12-17 아침 대표 결정 반영(briefs/결정-2026-12-17-아침.md, 지시문 briefs/개발-결정반영-1217.md)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { battleSweatState, recordBattle } from '../../game/lib/data.js';

function memoryStore(init = {}) {
  let values = structuredClone(init);
  const api = (bag) => ({
    get: (k, fb = null) => (bag[k] === undefined || bag[k] === null ? fb : structuredClone(bag[k])),
    set: (k, v) => { bag[k] = structuredClone(v); return v; },
  });
  return {
    get: (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) { const draft = structuredClone(values); const result = fn(api(draft)); values = draft; return result; },
    keys: () => Object.keys(values),
  };
}
const runAt = (iso, extra = {}) => ({ id: 'r-' + iso, startedAt: iso, durationSec: 1800, distanceM: 5000, source: 'health', applied: true, ...extra });
const ctxOf = s => ({ store: s, engine });

// ── ㉯ 대결 땀방울: 그 주 첫 공식 세 판 ──
test('㉯ 안 달린 채 공식 세 판을 치르고 나중에 달려도 넷째 판부터 땀방울은 0이다', () => {
  const me = { id: 'me', name: '나', stats: Object.fromEntries(engine.STAT_KEYS.map(k => [k, 50])), strategy: 'even', gear: [], isMe: true };
  const rival = { id: 'rival', name: '상대', stats: Object.fromEntries(engine.STAT_KEYS.map(k => [k, 50])), strategy: 'even' };
  // 마지막 도장 날이 12/05라 12/14 주 월·화에는 땀방울 조건이 꺼져 있다
  const s = memoryStore({ runs: [runAt('2026-12-05T08:00:00+09:00')], battles: [], wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0 } });
  const play = (at, i) => {
    const sweat = battleSweatState(ctxOf(s), at, 'me');
    const result = engine.battle({ entrants: [me, rival], course: engine.COURSES[0], seed: 31 + i });
    const history = s.get('battles', []);
    const todayCount = history.filter(r => r.at.slice(0, 10) === at.slice(0, 10) && r.official !== false).length;
    const rewards = engine.battleReward({ result, meId: 'me', todayCount, history,
      weekPaid: sweat.weekPaid, weekOfficial: sweat.weekOfficial, ranRecently: sweat.ranRecently });
    recordBattle({ store: s, engine, draft: { me, entrants: [me, rival], seed: 31 + i }, result, rewards, history, at, contestId: 'daily', strategy: 'even', todayCount });
    return { sweat, rewards };
  };
  ['2026-12-14T10:00:00.000Z', '2026-12-14T10:10:00.000Z', '2026-12-15T10:00:00.000Z'].forEach(play);
  assert.deepEqual(s.get('battleWeek'), { week: '2026-12-14', paid: 0, played: 3 });
  // 수요일에 달린 뒤
  s.set('runs', [...s.get('runs'), runAt('2026-12-16T07:00:00+09:00')]);
  const state = battleSweatState(ctxOf(s), '2026-12-16T10:00:00.000Z', 'me');
  assert.equal(state.ranRecently, true);
  assert.equal(state.weekOfficial, 3);
  assert.equal(state.left, 0);
  const fourth = play('2026-12-16T10:00:00.000Z', 3);
  assert.equal(fourth.rewards.sweat, 0);
  assert.equal(fourth.rewards.sweatNote, 'week-done');
  assert.equal(s.get('wallet').sweat, 0);
  assert.deepEqual(s.get('battles').map(r => r.rewards.sweat), [0, 0, 0, 0]);
  // 다음 주에는 다시 세 판
  const next = battleSweatState(ctxOf(s), '2026-12-21T10:00:00.000Z', 'me');
  assert.equal(next.weekOfficial, 0);
  assert.equal(next.left, 3);
});

test('㉯ 옛 저장(battleWeek에 played 없음)은 경기 목록의 공식 판과 paid 가운데 큰 값으로 센다', () => {
  const at = '2026-12-16T11:00:00.000Z';
  const s = memoryStore({ runs: [runAt('2026-12-15T08:00:00+09:00')], battleWeek: { week: '2026-12-14', paid: 1 },
    battles: [
      { at: '2026-12-14T10:00:00.000Z', rewards: { official: true, sweat: 0 } },
      { at: '2026-12-14T10:05:00.000Z', rewards: { official: true, sweat: 0 } },
      { at: '2026-12-15T10:00:00.000Z', rewards: { official: true, sweat: 5 } },
      { at: '2026-12-15T10:10:00.000Z', rewards: { official: false, sweat: 0 } },
    ] });
  const state = battleSweatState(ctxOf(s), at, 'me');
  assert.equal(state.weekPaid, 1);
  assert.equal(state.weekOfficial, 3);
  assert.equal(state.left, 0);
  // 목록이 밀려나도 저장한 played 아래로 내려가지 않는다
  s.set('battles', []);
  s.set('battleWeek', { week: '2026-12-14', paid: 1, played: 2 });
  assert.equal(battleSweatState(ctxOf(s), at, 'me').weekOfficial, 2);
  assert.equal(battleSweatState(ctxOf(s), at, 'me').left, 1);
});

// ── ㉰ 가입 전후는 한국 시각으로 가르고 달린 날은 기록의 시간대로 둔다 ──
import { baselineOf, markPastRuns, startedBeforeJoin } from '../past-runs.js';
import { engineRuns, isWaitingRun } from '../run-eligibility.js';
import { engineOptions, growthInputs, rebuildStoredBody } from '../growth-profile.js';
import { applyRunToStore } from '../app.js';
import { weekStats } from '../goals.js';
import { evaluate, stampDates, totalKm, shareDays } from '../badges.js';
import { weekStamps } from '../record-summary.js';
import { stampDays } from '../milestones.js';
import { grantGifts } from '../gift-grant.js';

const joinedAt = '2026-12-10T12:00:00+09:00';
const today = new Date('2026-12-10T18:00:00+09:00');
const singapore = runAt('2026-12-09T23:20+08:00', { utcOffsetMinutes: 480 });
const sydney = runAt('2026-12-10T00:20+11:00', { utcOffsetMinutes: 660 });
const joinedStore = (runs, extra = {}) => memoryStore({
  profile: { joinedAt, userId: 'runner' }, app: { onboarded: true }, runs,
  gifts: { since: joinedAt, entries: [] }, ...extra,
});

for (const [name, run, past] of [
  ['싱가포르 23:20', singapore, false], ['시드니 00:20', sydney, true],
  ['한국 23:59', runAt('2026-12-09T23:59+09:00'), true],
  ['한국 00:00', runAt('2026-12-10T00:00+09:00'), false],
]) {
  test(`㉰ ${name} 시작은 가입 ${past ? '전 기준용' : '뒤 성장 대상'}이다`, () => {
    const s = joinedStore([{ ...run, applied: false }]);
    markPastRuns(s);
    const [saved] = s.get('runs');
    assert.equal(startedBeforeJoin(run, joinedAt), past);
    assert.equal(Boolean(saved.past), past);
    assert.equal(isWaitingRun(saved), !past);
    assert.equal(baselineOf(s, engine).count, past ? 1 : 0);
    const result = applyRunToStore(s, engine, run.id, { now: today });
    if (past) assert.equal(result, null);
    else assert.ok(result.gains.endurance > 0);
  });
}

test('㉰ 엔진에 두 해외 기록을 모두 넘기고 한국 자정부터만 성장에 넣는다', () => {
  const s = joinedStore([sydney, singapore]);
  markPastRuns(s);
  const input = growthInputs(engineRuns(s.get('runs')), engineOptions(s.get('profile'), today));
  assert.equal(input.options.profile.joinedAt, '2026-12-09T15:00:00.000Z');
  assert.deepEqual(input.runs.map(r => r.id), [sydney.id, singapore.id]);
  for (const run of input.runs) {
    const body = engine.rebuildBody([run], input.options);
    assert.equal(body.mastery.endurance > 0, !run.past);
    assert.equal(Boolean(run.past), run.id === sydney.id);
  }
  assert.deepEqual(engine.stampCalendar(input.runs, input.options).stamps, ['2026-12-09']);
});

for (const [name, run, days] of [['싱가포르', singapore, 1], ['시드니', sydney, 0]]) {
  test(`㉰ ${name} 기록을 목표·배지·선물·도장에 ${days}일로 센다`, () => {
    const s = joinedStore([run]);
    markPastRuns(s);
    const runs = s.get('runs');
    assert.deepEqual(weekStats(runs, '2026-12-07'), { days, minutes: 30 * days });
    assert.equal(totalKm(runs), 5 * days);
    assert.equal(stampDays(runs), days);
    assert.equal(evaluate(s).find(b => b.id === 'badge-steady-1').now, days);
    assert.deepEqual(weekStamps(runs, today), [false, false, Boolean(days), false, false, false, false]);
    assert.deepEqual(stampDates(runs).map(d => d.day), days ? ['2026-12-09'] : []);
    assert.equal(shareDays([{ runId: run.id, at: today.toISOString() }], runs), days);
    const gifts = grantGifts(s, engine, { now: today });
    assert.deepEqual(gifts.map(g => [g.kind, g.key]), days ? [['daily', '2026-12-09']] : []);
    assert.deepEqual(grantGifts(s, engine, { now: today }), []);
  });
}

test('㉰ 업데이트로 해외 기록의 past가 바뀌어도 받은 땀방울과 선물은 남는다', () => {
  const gifts = { since: joinedAt, entries: [{ kind: 'daily', key: '2026-12-10', items: [{ type: 'sweat', amount: 5 }] }] };
  const s = joinedStore([sydney, { ...singapore, applied: false, past: true }], {
    history: [{ runId: sydney.id }], gifts,
    wallet: { sweat: 35, sweatRun: 30, sweatBattle: 5, runSweatEarned: 30 },
  });
  rebuildStoredBody(s, engine, today);
  const [old, waiting] = s.get('runs');
  assert.ok(old.past && !old.applied);
  assert.ok(!waiting.past && isWaitingRun(waiting));
  assert.deepEqual(s.get('history'), []);
  assert.equal(s.get('wallet').sweat, 35);
  assert.equal(s.get('wallet').runSweatEarned, 30);
  assert.ok(s.get('wallet').runRewardIds.includes(sydney.id));
  assert.deepEqual(s.get('gifts'), gifts);
  assert.equal(markPastRuns(s), 0);
});

test('㉰ 지운 해외 기록은 가입 전 기준만 바로잡고 미반영 기록을 되살리지 않는다', () => {
  const s = joinedStore([], { deletedRuns: [
    { ...sydney, deleted: true }, { ...singapore, deleted: true, applied: false, past: true },
  ] });
  rebuildStoredBody(s, engine, today);
  assert.equal(baselineOf(s, engine).count, 1);
  assert.equal(s.get('body').mastery.endurance, 0);
  assert.deepEqual(s.get('runs'), []);
  assert.deepEqual(engineRuns(s.get('deletedRuns')).map(r => [r.id, r.past]), [[sydney.id, true]]);
  assert.equal(markPastRuns(s), 0);
});

test('㉯ 반박 검사 ④: 옛 저장에서 공식 판이 목록에서 밀려나도 1월 시험 숫자(주당 공식 판)로 세 판을 안다', () => {
  const at = '2026-12-15T12:00:00.000Z';
  // HEAD 이용자: 공식 3판(땀방울 0, 달린 기록 없음) 뒤 연습 198판으로 첫 공식 판이 목록에서 밀려남. battleWeek 저장 없음
  const battles = [
    { at: '2026-12-14T08:01:00.000Z', rewards: { official: true, sweat: 0 } },
    { at: '2026-12-14T08:02:00.000Z', rewards: { official: true, sweat: 0 } },
    ...Array.from({ length: 198 }, (_, i) => ({ at: '2026-12-14T09:00:00.000Z', id: 'p' + i, rewards: { official: false, sweat: 0 } })),
  ];
  const s = memoryStore({ runs: [runAt('2026-12-15T18:00:00+09:00', { durationSec: 600, distanceM: 1500 })], battles,
    trialStats: { officialWeeks: { '2026-12-14': 3 } } });
  const state = battleSweatState(ctxOf(s), at, 'me');
  assert.equal(state.weekOfficial, 3);
  assert.equal(state.left, 0);
});
