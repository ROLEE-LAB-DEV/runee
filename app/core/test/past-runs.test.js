// 지난 기록은 성장에 넣지 않고 기준으로만 (2026-11-22 사용자 결정, briefs/설계-지난기록-기준으로만.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { joinDayStart, markPastRuns, startedBeforeJoin, baselineOf } from '../past-runs.js';
import { engineRuns, isRecordedRun, isWaitingRun } from '../run-eligibility.js';
import { engineOptions, engineProfile, rebuildStoredBody } from '../growth-profile.js';
import { applyRunToStore } from '../app.js';
import { mergeRuns, importWeeks } from '../health-import.js';
import { baselineText, resultText, HEALTH_COPY } from '../health-ui.js';
import * as badges from '../badges.js';
import * as milestones from '../milestones.js';
import * as gifts from '../gifts.js';

const memStore = (init = {}) => {
  const values = JSON.parse(JSON.stringify(init));
  const api = {
    values,
    get: (k, fb = null) => (values[k] === undefined ? fb : JSON.parse(JSON.stringify(values[k]))),
    set: (k, v) => { if (v === undefined) delete values[k]; else values[k] = JSON.parse(JSON.stringify(v)); },
    keys: () => Object.keys(values),
    transaction: fn => fn(api),
  };
  return api;
};
const DAY = 86_400_000;
const JOIN = '2026-11-01T12:00:00+09:00';
const at = (days, hour = 7) => new Date(Date.parse('2026-11-01T00:00:00+09:00') + days * DAY + hour * 3_600_000).toISOString();
const run = (id, days, over = {}) => ({ id, startedAt: at(days), durationSec: 1800, distanceM: 3600, source: 'health', route: null, zones: null, recordingMethod: 'active', ...over });
// 가입 전 4주: 주 3회 30분(1km에 8분 20초). 예전 방식으로 성장에 반영돼 있던 자료
const before = Array.from({ length: 12 }, (_, i) => run('old-' + i, -28 + Math.floor(i / 3) * 7 + [0, 2, 4][i % 3], { applied: true }));
const profile = { joinedAt: JOIN, growth: { start: { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 } } };

test('가입 전 기록은 past가 되고, 반영 표시와 변화 기록이 걷힌다(다시 불러도 그대로)', () => {
  const store = memStore({ app: { onboarded: true }, profile, runs: [...before, run('new-1', 2, { applied: true }), run('new-2', 4)],
    history: [{ runId: 'old-0', gains: { tempo: 1 } }, { runId: 'new-1', gains: { tempo: 1 } }] });
  assert.equal(markPastRuns(store), 12);
  const runs = store.get('runs');
  assert.ok(runs.slice(0, 12).every(r => r.past === true && !r.applied && !r.pending));
  assert.deepEqual([runs[12].applied, runs[12].past, runs[13].past], [true, undefined, undefined]);
  assert.deepEqual(store.get('history').map(h => h.runId), ['new-1']);
  assert.ok(store.get('wallet').runRewardIds.includes('old-0'));
  assert.equal(markPastRuns(store), 0);
  assert.equal(startedBeforeJoin(run('x', 0, { startedAt: JOIN }), JOIN), false);   // 가입한 그 순간부터는 가입 뒤
  // 가입 시각을 모르면 아무것도 바꾸지 않는다
  assert.equal(markPastRuns(memStore({ runs: before })), 0);
});

test('가입 전 기록은 어디에도 세지 않는다: 반영 대상·목표·배지·도장', () => {
  const store = memStore({ app: { onboarded: true }, profile, runs: before });
  markPastRuns(store);
  const runs = store.get('runs');
  assert.ok(runs.every(r => !isRecordedRun(r) && !isWaitingRun(r)));
  assert.equal(engineRuns(runs).length, 12);                       // 계산 모듈에는 기준용으로 넘긴다
  assert.equal(badges.stampDates(runs).length, 0);
  assert.equal(badges.totalKm(runs), 0);
  assert.equal(milestones.stampDays(runs), 0);
  assert.equal(applyRunToStore(store, engine, 'old-3'), null);     // 성장에 반영하려 해도 아무 일도 없다
});

test('이미 지난 기록이 성장에 들어가 있던 자료는 앱을 열 때 바로잡힌다(받은 땀방울은 그대로)', () => {
  const store = memStore({ app: { onboarded: true }, profile, runs: before, wallet: { sweat: 120, runSweatEarned: 120 }, character: { stage: 3 } });
  const wrong = engine.rebuildBody(before, { now: at(1), profile: { growth: profile.growth } });
  assert.ok(wrong.mastery.endurance > 0);
  rebuildStoredBody(store, engine, new Date(at(1)));
  const body = store.get('body');
  assert.ok(Object.values(body.mastery).every(v => v === 0));
  assert.deepEqual(body.start, profile.growth.start);              // 시작 몫만 든 몸
  assert.equal(store.get('wallet').sweat, 120);
  assert.ok(store.get('runs').every(r => r.past === true));
  assert.equal(engineProfile(profile).joinedAt, at(0, 0));
  assert.equal(store.get('profile').joinedAt, JOIN);
});

test('가입 뒤 기록은 전처럼 성장에 반영되고, 지난 기록이 강도의 기준이 된다', () => {
  const store = memStore({ app: { onboarded: true }, profile, runs: [...before, run('new-1', 2)] });
  markPastRuns(store);
  const result = applyRunToStore(store, engine, 'new-1');
  assert.ok(result.gains.endurance > 0);
  assert.equal(store.get('runs').at(-1).applied, true);
  // 평소(2m/s)와 같은 속도는 보통 강도, 평소보다 느리면 쉬운 강도: 지난 기록이 없으면 둘 다 보통이다
  const load = (speed, history) => engine.applyRun(null, run('probe', 3, { distanceM: 1800 * speed }), history, engineOptions(profile, at(3, 12))).recognized.load;
  const known = engineRuns(store.get('runs'));
  assert.ok(load(1.8, known) < load(2, known));
  assert.equal(load(1.8, []), load(2, []));
});

test('가져오기: 가입 전 기록은 past로, 가입 뒤 기록만 반영 대상으로 들어온다', () => {
  const store = memStore({ app: { onboarded: true }, profile });
  const item = (id, days) => ({ platformId: id, workoutType: 'running', startedAt: at(days), durationSec: 1800, distanceM: 3600, sourceName: '달리기 앱', sourceId: 'app.example.run', device: '폰 이름', recordingMethod: 'active' });
  const out = mergeRuns(store, [item('a', -10), item('b', -3), item('c', 0)], { now: new Date(at(5)) });
  assert.deepEqual([out.added, out.past, out.ids.length], [3, 2, 1]);
  const runs = store.get('runs');
  assert.deepEqual(runs.map(r => Boolean(r.past)), [true, true, false]);
  assert.deepEqual([runs[0].sourceName, runs[0].sourceId, runs[0].device], ['달리기 앱', 'app.example.run', '폰 이름']);
  // 읽을 범위: 처음 설정 중이면 지난 8주, 가입 뒤에는 가입한 뒤 전부 + 그 앞 8주
  assert.equal(importWeeks(null, Date.parse(at(5))), 8);
  assert.equal(importWeeks(profile, Date.parse(JOIN) + 15 * DAY), 3 + 8);
  assert.equal(importWeeks(profile, Date.parse(at(7, 5))), 2 + 8);
  assert.equal(importWeeks(profile, Date.parse(JOIN) + 3 * 365 * DAY), 104);
});

test('가입한 날 한국 0시부터 성장에 들어가고, 자정 전 시작한 기록은 기준용으로 남는다', () => {
  const today = run('today', 0, { startedAt: at(0, 9.5) }); // 10시에 끝나고 12시에 가입
  const yesterday = run('yesterday', -1);
  const crossing = run('crossing', -1, { startedAt: '2026-10-31T23:50:00+09:00' });
  const store = memStore({
    app: { onboarded: true }, profile, runs: [yesterday, crossing, today], gifts: { since: at(-2), entries: [] },
  });
  assert.equal(joinDayStart(JOIN), at(0, 0));
  assert.equal(startedBeforeJoin(run('midnight', 0, { startedAt: at(0, 0) }), JOIN), false);
  assert.equal(markPastRuns(store), 2);
  assert.deepEqual(store.get('runs').map(isWaitingRun), [false, false, true]);
  assert.equal(applyRunToStore(store, engine, yesterday.id), null);
  assert.equal(applyRunToStore(store, engine, crossing.id), null);
  const result = applyRunToStore(store, engine, today.id, { now: new Date(at(1)) });
  assert.ok(result.gains.endurance > 0);
  assert.ok(result.notices.some(n => n.code === 'first-record'));
  assert.ok(result.sweat > 0);
  assert.deepEqual(result.gifts.map(g => [g.kind, g.key]), [['daily', '2026-11-01']]);
  assert.equal(badges.totalKm(store.get('runs')), today.distanceM / 1000);
  assert.equal(baselineOf(store, engine).count, 2);
});

test('다른 시간대의 기록도 한국 자정으로 판정하고 반영한 뒤 다시 센다', () => {
  const early = run('local-today', 0, { startedAt: '2026-11-01T00:05:00+14:00', utcOffsetMinutes: 840 });
  const late = run('local-yesterday', -1, { startedAt: '2026-10-31T23:45:00-05:00', utcOffsetMinutes: -300 });
  assert.ok(Date.parse(early.startedAt) < Date.parse(joinDayStart(JOIN)));
  assert.ok(Date.parse(late.startedAt) > Date.parse(joinDayStart(JOIN)));
  const store = memStore({ app: { onboarded: true }, profile, runs: [early, late] });
  assert.deepEqual([early, late].map(r => startedBeforeJoin(r, JOIN)), [true, false]);
  assert.equal(markPastRuns(store), 1);
  assert.equal(baselineOf(store, engine).count, 1);
  assert.equal(applyRunToStore(store, engine, early.id), null);
  assert.ok(applyRunToStore(store, engine, late.id).gains.endurance > 0);
  const mastery = store.get('body').mastery;
  rebuildStoredBody(store, engine, new Date(at(0, 16))); // 현지는 전날이지만 한국은 가입일
  assert.deepEqual(store.get('body').mastery, mastery);
  assert.equal(store.get('runs').find(r => r.id === early.id).past, true);
});

test('업데이트로 열린 기록은 한 번 반영하고, 이미 반영한 기록과 그날 받은 선물은 그대로다', t => {
  const already = run('already', 0, { startedAt: at(0, 13) });
  const old = run('old-past', 0, { past: true });
  const store = memStore({
    app: { onboarded: true }, profile, runs: [already, old],
    gifts: { since: at(-2), entries: [] },
  });
  const rollGift = t.mock.fn(input => ({ ...engine.rollGift(input), items: [{ type: 'sweat', amount: 5 }] }));
  const en = { ...engine, rollGift };
  assert.ok(applyRunToStore(store, en, already.id, { now: new Date(at(1)) }).sweat > 0);
  const awarded = gifts.read(store);
  const originalWallet = store.get('wallet');
  const applied = store.get('runs')[0];
  assert.deepEqual(awarded.map(({ kind, key }) => [kind, key]), [['daily', '2026-11-01']]);
  assert.equal(originalWallet.sweatBattle, 5);

  rebuildStoredBody(store, engine, new Date(at(0, 18)));
  assert.equal(isWaitingRun(store.get('runs')[1]), true);
  assert.deepEqual(store.get('runs')[0], applied);
  assert.equal(applyRunToStore(store, en, already.id), null);
  const result = applyRunToStore(store, en, old.id, { now: new Date(at(1)) });
  assert.ok(result.gains.endurance > 0);
  assert.ok(result.sweat > 0);
  assert.deepEqual(result.gifts, []);
  assert.equal(rollGift.mock.callCount(), 1);
  assert.deepEqual(gifts.read(store), awarded);

  const after = store.get('wallet');
  assert.equal(after.sweatBattle, originalWallet.sweatBattle);
  assert.equal(after.runSweatEarned, originalWallet.runSweatEarned + result.sweat);
  assert.equal(markPastRuns(store), 0);
  assert.equal(applyRunToStore(store, en, old.id), null);
  assert.deepEqual(store.get('wallet'), after);
  assert.deepEqual(store.get('history').map(h => h.runId), [already.id, old.id]);
});

test('업데이트 전에 정산한 땀방울은 지갑 키나 옛 반영 이력으로 찾아 다시 주지 않는다', () => {
  const old = run('already-paid', 0, { past: true });
  for (const hasKey of [true, false]) {
    const store = memStore({
      app: { onboarded: true }, profile, runs: [old],
      wallet: { sweat: 12, sweatRun: 12, sweatBattle: 0, runSweatEarned: 12, ...(hasKey && { runRewardIds: [old.id] }) },
      history: hasKey ? [] : [{ runId: old.id, gains: { endurance: 1 } }],
    });
    assert.equal(markPastRuns(store), 1);
    const result = applyRunToStore(store, engine, old.id);
    assert.ok(result.gains.endurance > 0);
    assert.equal(result.sweat, 0);
    assert.equal(store.get('wallet').sweat, 12);
    assert.equal(store.get('wallet').runSweatEarned, 12);
    assert.deepEqual(store.get('wallet').runRewardIds, [old.id]);
    assert.deepEqual(store.get('history').map(h => h.runId), [old.id]);
  }
});

test('평소 달리기 요약과 알림 글', () => {
  const store = memStore({ app: { onboarded: true }, profile, runs: before });
  markPastRuns(store);
  const base = baselineOf(store, engine);
  assert.deepEqual([base.count, base.known, base.paceSecPerKm, base.usualMinutes], [12, true, 500, 30]);
  assert.equal(baselineText(base), '지난 기록 12개(10월 4일~10월 29일)를 읽었어요. 평소 1km에 8분 20초, 한 번에 30분쯤 달렸네요.');
  assert.equal(baselineText(null), HEALTH_COPY.baselineNone);
  assert.match(baselineText({ count: 2, known: false }), /지난 기록 2개/);
  // 처음 설정 중: 평소 달리기와 "성장에 넣지 않는다"는 규칙을 함께 알린다
  assert.equal(resultText({ added: 1, past: 0, baseline: { count: 0 } }, false), '달린 기록 1개를 가져왔어요.');
  const during = resultText({ added: 12, past: 12, baseline: base, manual: 0, merged: 0 }, false);
  assert.ok(during.includes('평소 1km에 8분 20초') && during.includes(HEALTH_COPY.baselineRule));
  assert.ok(!during.includes('성장에 반영'));
  // 가입 뒤: 새로 들어온 기록 수만 "가져왔어요"로 센다
  const after = resultText({ added: 3, past: 1, applied: 2, baseline: base, manual: 0, merged: 0 }, true);
  assert.ok(after.startsWith(HEALTH_COPY.added(2)));
});
