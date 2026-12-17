// 늦게 가져온 기록도 그 주 목표에 세기(2026-12-14 사용자 결정, briefs/개발-늦은기록-주간목표.md)
// + 첫 대결 리그 줄, "레이스 패치" 이름(같은 날 본기지 결정)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as engine from '../../../engine/index.js';
import { applyRunToStore, settleOnStart } from '../app.js';
import { askOnce } from '../birth-picker.js';
import { make as makeWallet } from '../wallet.js';
import { make as makeGoals, LATE_DAYS, lateOpen, weekKey, GOAL_SWEAT } from '../goals.js';
import { goalWeeks, dailyGiftOpen } from '../gift-grant.js';
import { catchUpHealthRuns, CATCH_UP_WEEKS } from '../health-import.js';
import { itemById } from '../catalog.js';
import { VOICE } from '../../copy/voice.js';
import { competition } from '../../copy/competition.js';
import { GROWTH } from '../../copy/ko.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

function memoryStore(init = {}) {
  let values = structuredClone(init);
  const api = bag => ({
    get: (k, fb = null) => (bag[k] === undefined || bag[k] === null ? fb : structuredClone(bag[k])),
    set: (k, v) => { bag[k] = structuredClone(v); return v; },
  });
  return {
    get: (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) { const draft = structuredClone(values); const result = fn(api(draft)); values = draft; return result; },
  };
}
const wallet = () => { const w = { sweat: 0, earnBattle(n) { w.sweat += n; return n; } }; return w; };
// 한국 시각 저녁 8시에 30분·5km 달린 헬스 커넥트 기록
let seq = 0;
const runOn = (day, extra = {}) => ({ id: 'health-' + (++seq), source: 'health', recordingMethod: 'active', activity: 'run',
  startedAt: day + 'T20:00:00+09:00', endedAt: day + 'T20:30:00+09:00', durationSec: 1800, distanceM: 5000, applied: false, ...extra });
const at = (day, time = '12:00') => new Date(day + 'T' + time + ':00+09:00');
const goalsFrom = (startedWeek, extra = {}) => ({ target: { type: 'days', n: 3 }, startedWeek, settled: [], achieved: 0, pending: [], picks: [], swapWeek: null, ...extra });

test('정산 뒤에 그 주 기록이 들어와 채우면 늦게라도 달성으로 센다(한 번만)', () => {
  const s = memoryStore({ goals: goalsFrom('2026-11-30'), inventory: [] });
  const w = wallet();
  const goals = makeGoals(s, w);
  const runs = [runOn('2026-11-30'), runOn('2026-12-02')];
  // 화요일에 앱을 열면 지난주(11-30 주)가 먼저 정산된다: 아직 2회라 못 채움
  assert.equal(goals.settle(runs, at('2026-12-08')), 0);
  assert.deepEqual(s.get('goals').missed, [{ week: '2026-11-30', type: 'days', n: 3 }]);
  // 일요일(12-06) 워치 기록이 그 뒤에 들어온다
  runs.push(runOn('2026-12-06'));
  assert.equal(goals.settle(runs, at('2026-12-08', '12:05')), 1);
  let g = s.get('goals');
  assert.equal(g.achieved, 1);
  assert.deepEqual(g.pending, [{ no: 1, grade: 1 }]);
  assert.deepEqual(g.missed, []);
  assert.equal(w.sweat, GOAL_SWEAT);
  // 다시 불러도, 같은 기록이 또 와도 두 번 세지 않는다
  runs.push({ ...runs[2], id: 'again' });
  assert.equal(goals.settle(runs, at('2026-12-09')), 0);
  assert.equal(s.get('goals').achieved, 1);
  assert.equal(w.sweat, GOAL_SWEAT);
  // 늦게 센 주는 한 번 알린다
  assert.deepEqual(goals.takeLateNotice(), ['2026-11-30']);
  assert.deepEqual(goals.takeLateNotice(), []);
});

test('받아 주는 기간: 그 주가 끝나고 28일까지. 지나면 다시 보지 않고 목록에서도 지운다', () => {
  assert.equal(LATE_DAYS, 28);
  assert.equal(lateOpen('2026-11-30', at('2027-01-03', '23:59')), true);   // 끝난 주(12-07 0시) + 28일 = 1-4 0시 전
  assert.equal(lateOpen('2026-11-30', at('2027-01-04', '00:00')), false);
  const s = memoryStore({ goals: goalsFrom('2026-11-30') });
  const goals = makeGoals(s, wallet());
  const runs = [runOn('2026-11-30'), runOn('2026-12-02')];
  goals.settle(runs, at('2026-12-08'));
  runs.push(runOn('2026-12-06'));
  assert.equal(goals.settle(runs, at('2027-01-05')), 0, '한 달 넘게 지나 들어온 기록은 그 주 목표에 새로 세지 않는다');
  const g = s.get('goals');
  assert.equal(g.achieved, 0);
  assert.equal(g.missed.some(m => m.week === '2026-11-30'), false);
});

test('못 채운 주는 그때의 목표로 다시 본다(뒤에 목표를 올려도 그 주 기준은 그대로)', () => {
  const s = memoryStore({ goals: goalsFrom('2026-11-30') });
  const goals = makeGoals(s, wallet());
  const runs = [runOn('2026-11-30'), runOn('2026-12-02')];
  goals.settle(runs, at('2026-12-08'));
  goals.setTarget({ type: 'days', n: 4 }, at('2026-12-08'));   // 다음 주부터 주 4회
  runs.push(runOn('2026-12-06'));
  goals.settle(runs, at('2026-12-09'));
  assert.equal(s.get('goals').achieved, 1, '11-30 주는 주 3회 기준');
});

test('가입 전 기록(past)은 늦게 들어와도 세지 않는다', () => {
  const s = memoryStore({ goals: goalsFrom('2026-11-30') });
  const goals = makeGoals(s, wallet());
  const runs = [runOn('2026-11-30'), runOn('2026-12-02')];
  goals.settle(runs, at('2026-12-08'));
  runs.push(runOn('2026-12-06', { past: true }));
  assert.equal(goals.settle(runs, at('2026-12-09')), 0);
});

test('옛 저장(missed 없음): 기간 안의 못 채운 주만 적어 두고, 이미 채운 주는 다시 세지 않는다', () => {
  // 4·5차 판 저장: 11-23 주는 채워서 이미 셌고(achieved 1), 11-30 주는 못 채운 채 정산됐다
  const old = goalsFrom('2026-11-23', { settled: ['2026-11-23', '2026-11-30'], achieved: 1, pending: [{ no: 1, grade: 1 }] });
  const s = memoryStore({ goals: old });
  const goals = makeGoals(s, wallet());
  const runs = [runOn('2026-11-23'), runOn('2026-11-25'), runOn('2026-11-27'), runOn('2026-11-30')];
  assert.equal(goals.settle(runs, at('2026-12-09')), 0);
  assert.deepEqual(s.get('goals').missed, [{ week: '2026-11-30', type: 'days', n: 3 }]);
  assert.equal(s.get('goals').achieved, 1);
  runs.push(runOn('2026-12-03'), runOn('2026-12-05'));
  assert.equal(goals.settle(runs, at('2026-12-10')), 1);
  assert.equal(s.get('goals').achieved, 2);
  assert.deepEqual(s.get('goals').pending.map(p => p.no), [1, 2]);
});

test('주간 완주 선물도 같은 기간: 늦게 채운 주는 주고, 끝난 지 28일이 넘은 주는 새로 주지 않는다', () => {
  const goals = goalsFrom('2026-10-05');
  const runs = [];
  for (const monday of ['2026-10-05', '2026-11-30']) for (const d of [0, 2, 4]) runs.push(runOn(new Date(Date.parse(monday) + d * 86400000).toISOString().slice(0, 10)));
  const weeks = goalWeeks(goals, runs, { fromKey: '2026-10-05', now: at('2026-12-09') });
  assert.deepEqual(weeks, ['2026-11-30']);
  // 못 채우고 정산한 주는 그때의 목표로 본다
  const weeks4 = goalWeeks({ ...goals, target: { type: 'days', n: 4 }, missed: [{ week: '2026-11-30', type: 'days', n: 3 }] }, runs, { fromKey: '2026-10-05', now: at('2026-12-09') });
  assert.deepEqual(weeks4, ['2026-11-30']);
});

test('1년 흉내: 주 4회·목표 주 3회, 금·일 기록은 1~10일 늦게, 몇 주는 한 달 넘게 늦게 가져온다', () => {
  const s = memoryStore({ dev: { goalLadder: true }, goals: goalsFrom('2026-01-05'), inventory: [] });
  const w = wallet();
  const goals = makeGoals(s, w);
  const DAY = 86400000;
  const day = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const pendingImports = [];   // [가져오는 날, 기록]
  const runs = [];
  const veryLate = new Set([10, 30, 45]);   // 이 주들은 금·일 기록을 40일 뒤에 가져온다(받아 주는 기간 밖)
  for (let wk = 0; wk < 52; wk++) {
    const monday = day('2026-01-05', wk * 7);
    // 월·수는 그날 바로, 금·일은 늦게(금은 화요일 정산 전에 들어오는 주도, 뒤에 들어오는 주도 있다)
    runs.push(runOn(monday), runOn(day(monday, 2)));
    const lateFri = veryLate.has(wk) ? 40 : wk % 3 === 0 ? 5 : 1;
    pendingImports.push([day(monday, 4 + lateFri), runOn(day(monday, 4))]);
    const lateSun = veryLate.has(wk) ? 40 : 1 + (wk * 7) % 10;
    pendingImports.push([day(monday, 6 + lateSun), runOn(day(monday, 6))]);
  }
  // 매일 낮 12시에 앱을 연다: 그날까지 들어온 기록을 가져온 뒤 정산(늦은 기록은 정산보다 늦게 오는 날도 있다)
  for (let d = 0; d < 52 * 7 + 60; d++) {
    const today = day('2026-01-05', d);
    goals.settle(runs, at(today, '09:00'));   // 앱을 열자마자 정산
    for (const [when, run] of pendingImports) if (when === today) runs.push(run);
    goals.settle(runs, at(today, '12:00'));   // 기록이 들어온 뒤 다시
  }
  const g = s.get('goals');
  assert.equal(g.achieved, 52 - veryLate.size, '받아 주는 기간 안에 들어온 주는 모두 센다');
  assert.equal(w.sweat, (52 - veryLate.size) * GOAL_SWEAT);
  assert.deepEqual(g.pending.filter(p => p.ladder).map(p => p.no), [12, 16, 20], '확정 품질 고르기 칸 12·16·20이 열린다');
  assert.deepEqual(g.pending.filter(p => !p.ladder).map(p => p.no), [1, 2, 3, 4, 6, 8]);
  assert.equal(new Set(g.settled).size, g.settled.length);
  assert.ok(g.lateNotice.length > 0 && g.lateNotice.length <= 10);
  // 남은 missed는 1년 뒤 기록이 없는 빈 주(아직 받아 주는 기간 안)뿐
  assert.ok(g.missed.every(m => m.week >= day('2026-01-05', 52 * 7)), JSON.stringify(g.missed));
});

function watchEnv(authorized, queries, onAsk) {
  return { readHeartRate: false, Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android',
    registerPlugin: () => ({
      isAvailable: async () => ({ available: true }),
      checkAuthorization: async () => ({ readAuthorized: authorized ? ['workouts', 'distance'] : [] }),
      requestAuthorization: async () => { onAsk(); return {}; },
      queryWorkouts: async q => { queries.push(q); return { workouts: [{ platformId: 'late-1', workoutType: 'running', startDate: '2026-12-06T11:00:00Z',
        endDate: '2026-12-06T11:30:00Z', duration: 1800, totalDistance: 5000, recordingMethod: 'active' }] }; },
      readSamples: async () => ({ samples: [] }),
    }) } };
}

test('앱을 열 때 조용히 읽기: 허락이 이미 있을 때만, 반영하지 않고 지난 5주', async () => {
  assert.equal(CATCH_UP_WEEKS, 5);
  let asked = 0;
  const queries = [], cooldown = { until: 0 };
  const env = authorized => watchEnv(authorized, queries, () => { asked++; });
  const store = memoryStore({ app: { onboarded: true }, profile: { joinedAt: '2026-11-01T00:00:00Z' } });
  let applied = 0;
  const ctx = { store, applyRun: () => { applied++; return {}; } };
  const now = Date.parse('2026-12-08T03:00:00Z');
  assert.equal(await catchUpHealthRuns(ctx, { env: env(true), now, cooldown }), null, '옛 백업에 생년월일이 없으면 읽지 않는다');
  const profile = store.get('profile');
  store.set('profile', { ...profile, birthDate: '2012-12-09' });
  assert.equal(await catchUpHealthRuns(ctx, { env: env(true), now, cooldown, afterBirth: true }), null, '만 14세 생일 전에는 저장 직후에도 읽지 않는다');
  assert.equal(cooldown.until, 0);
  store.set('profile', { ...profile, birthDate: '2012-12-08' });
  assert.equal(await catchUpHealthRuns(ctx, { env: env(false), now }), null, '허락이 없으면 읽지 않는다');
  assert.equal(queries.length, 0);
  const result = await catchUpHealthRuns(ctx, { env: env(true), now });
  assert.equal(result.added, 1);
  assert.equal(applied, 0, '성장 반영은 홈에서 이용자가');
  assert.equal(asked, 0, '허락 창을 띄우지 않는다');
  assert.equal(Date.parse(queries[0].startDate), now - 5 * 7 * 86400000);
  // 처음 설정 전에는 읽지 않는다
  const fresh = memoryStore({ app: { onboarded: false } });
  assert.equal(await catchUpHealthRuns({ store: fresh }, { env: env(true), now }), null);
  // 앱 시작에 걸려 있다
  const app = read('core/app.js');
  assert.match(app, /startGoalCatchUp\(\);/);
  assert.match(app, /store\.subscribe\('runs', \(\) => \{ clearTimeout\(goalTimer\)/);
});

test('마감 4분 전 홈에서 생년월일을 저장하면 워치 기록을 바로 읽어 주간 목표와 두 선물을 챙긴다', async t => {
  const open = at('2027-01-03', '23:55'), saved = at('2027-01-03', '23:56');
  const joinedAt = '2026-11-01T00:00:00Z';
  const store = memoryStore({
    app: { onboarded: true }, profile: { joinedAt, userId: 'late' }, character: { name: '러너', stage: 1 },
    goals: goalsFrom('2026-11-30'), gifts: { since: joinedAt, entries: [] },
    runs: ['2026-11-30', '2026-12-02'].map(day => runOn(day, { applied: true })),
  });
  let retry;
  const queries = [];
  const env = watchEnv(true, queries, () => assert.fail('자동 읽기는 권한을 요청하지 않는다'));
  const cooldown = { until: 0 };
  const ctx = { store, onBirthSaved() {
    retry = catchUpHealthRuns(ctx, { env, cooldown, now: +saved, afterBirth: true });
  } };
  assert.match(read('core/app.js'), /onBirthSaved: \(\) => pullHealth\(\{ afterBirth: true \}\)/);
  settleOnStart(store, open, engine);
  assert.equal(await catchUpHealthRuns(ctx, { env, cooldown, now: +open }), null);
  assert.equal(cooldown.until, 0);
  assert.equal(queries.length, 0);

  // 홈의 실제 생년월일 창에서 저장 단추를 누른다.
  const selects = [], buttons = [];
  const noop = () => {};
  globalThis.document = {
    head: { append: noop }, getElementById: () => ({ append: noop }), querySelectorAll: () => [],
    createTextNode: String, addEventListener: noop, removeEventListener: noop,
    createElement(tag) {
      const el = { nodeType: 1, style: {}, append: noop, setAttribute: noop, focus: noop, remove: noop,
        addEventListener(name, fn) { this[name] = fn; } };
      if (tag === 'select') selects.push(el);
      if (tag === 'button') buttons.push(el);
      return el;
    },
  };
  t.after(() => { delete globalThis.document; });
  assert.equal(askOnce(ctx, open), true);
  [selects[0].value, selects[1].value, selects[2].value] = ['1990', '1', '1'];
  cooldown.until = +open + 30 * 60000; // 이전 제한이 남아 있어도 저장 직후 한 번은 읽는다.
  buttons[0].click();
  assert.equal(store.get('profile').birthDate, '1990-01-01');
  assert.equal((await retry).added, 1);
  assert.equal(store.get('runs').length, 3);
  assert.equal(queries.length, 1);
  const wallet = makeWallet(store);
  const before = wallet.total();
  const goals = makeGoals(store, wallet);
  assert.equal(goals.settle(store.get('runs'), saved), 1);
  assert.equal(store.get('goals').achieved, 1);
  assert.equal(wallet.total() - before, 30);
  const run = store.get('runs').find(r => !r.applied);
  assert.ok(applyRunToStore(store, engine, run.id, { now: saved })?.gains);
  assert.deepEqual(store.get('gifts').entries.map(e => [e.kind, e.key]),
    [['daily', '2026-12-06'], ['weekly', '2026-11-30']]);
  const later = at('2027-01-04', '00:26');
  assert.equal(await catchUpHealthRuns(ctx, { env, cooldown, now: +later - 1 }), null);
  assert.equal((await catchUpHealthRuns(ctx, { env, cooldown, now: +later })).added, 0);
  assert.equal(queries.length, 2);
  assert.equal(goals.settle(store.get('runs'), later), 0);
  assert.equal(store.get('gifts').entries.length, 2);
});

test('늦게 채운 주 알림 문구: 두 스타일, 벌 같은 말 없음', () => {
  assert.equal(VOICE.cozy.lateGoalToast(1, 30, true), '늦게 들어온 기록까지 세 보니 지난주 목표도 채웠어요. 땀방울 +30');
  assert.equal(VOICE.cozy.lateGoalToast(2, 60, false), '늦게 들어온 기록까지 세 보니 목표를 채운 주가 2주 늘었어요. 땀방울 +60');
  assert.equal(VOICE.sport.lateGoalToast(1, 30, true), '늦게 들어온 기록 반영 · 지난주 목표 달성 · 땀방울 +30');
  assert.equal(VOICE.sport.lateGoalToast(2, 60, false), '늦게 들어온 기록 반영 · 목표 달성 2주 더 · 땀방울 +60');
  for (const style of ['sport', 'cozy']) assert.doesNotMatch(VOICE[style].lateGoalToast(1, 30, false), /못|놓|실패|아쉽/);
  assert.equal(weekKey(at('2026-12-08')), '2026-12-07');
});

test('첫 대결은 시작 리그만 말한다(본 적 없는 아래 리그에서 "승급했어요" 하지 않음)', () => {
  assert.equal(competition.firstLeague('산책로 리그 3'), '산책로 리그 3에서 시작해요');
  const game = read('game/index.js');
  assert.match(game, /const firstEntry = !\(store\.get\('battles'\) \?\? \[\]\)\.length && !\(store\.get\('contestLog'\) \?\? \[\]\)\.length;/);
  assert.match(game, /firstEntry \? el\('p'[^\n]*'data-first-league'/);
});

test('9단계 패치 이름은 "레이스 패치"(저장 id는 그대로)', () => {
  const patch = itemById('patch-race-day');
  assert.equal(patch.name, '레이스 패치');
  assert.equal(GROWTH.stageItem(9, patch.name, GROWTH.stageItemWear.patch), '9단계 기념으로 레이스 패치를 받았어요. 옷장에서 달 수 있어요.');
});

test('달린 날 선물도 같은 기간: 그 날이 끝나고 28일까지만 새로 준다', () => {
  assert.equal(LATE_DAYS, 28);
  assert.equal(dailyGiftOpen('2026-11-14', at('2026-12-12', '23:59')), true);   // 11-14가 끝나고 28일째 밤
  assert.equal(dailyGiftOpen('2026-11-14', at('2026-12-13', '00:00')), false);  // 그다음 날 0시부터는 새로 주지 않음
  assert.equal(dailyGiftOpen('2026-12-13', at('2026-12-15')), true);           // 일요일에 뛰고 화요일에 연 보통의 경우
  assert.equal(dailyGiftOpen('2025-12-01', at('2026-12-14')), false);          // 1년 묵은 기록
});
