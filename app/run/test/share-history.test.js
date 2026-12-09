import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { figureSrc } from '../../character/index.js';
import { runTotals } from '../../core/record-summary.js';
import { historySample } from '../../../tools/share-lab/render.mjs';
import { lookAfterPromotion, monthForRun, seenShareSuggestions, shareSuggestions,
  shareWeek, stackForRun, stageDates, weekForRun } from '../lib/share-history.js';
import { runOrdinal, sharePanels } from '../lib/share-rules.js';

const storeOf = state => ({ get: key => state[key] });

test('쌓인 기록은 그날 저장한 한 벌과 그날까지 열린 단계만 읽는다', () => {
  const state = historySample();
  const [promotion2, promotion3] = state.history.map(({ runId }) => state.runs.find(run => run.id === runId));
  delete state.history[1].runId;
  const last = state.runs.at(-1);
  state.runLooks[last.id].look.historical = '그날 입은 옷';
  state.runs.reverse();
  state.history.reverse();
  const store = storeOf(state);
  assert.deepEqual(stageDates(store), { 1: '2026-10-04', 2: '2026-10-19', 3: '2026-11-11' });
  assert.equal(stackForRun(store, promotion2).stage, 2);
  assert.equal(stackForRun(store, promotion3).stage, 3);
  assert.equal(stackForRun(store, last).current, state.runLooks[last.id]);
  assert.equal(stackForRun(store, last).current.look.historical, '그날 입은 옷');
});

test('옛 달리기는 현재 코디의 단계만 바꾸고 네 시작 조합의 달리기 그림을 읽을 수 있다', () => {
  for (const build of ['a', 'b']) for (const bodyType of ['slim', 'round']) {
    const state = historySample({ build, bodyType });
    const store = storeOf({ ...state, runLooks: undefined });
    for (const [stage, run] of [[1, state.runs[1]], [2, state.runs.find(run => run.id === state.history[0].runId)]]) {
      const { current: entry } = stackForRun(store, run);
      assert.deepEqual(entry.look.look, state.character.look);
      assert.equal(entry.look.bodyType, bodyType);
      assert.equal(entry.look.stage, stage);
      const src = figureSrc(entry.look, 'run');
      assert(src.endsWith(`/${state.character.look.person}-L${stage}-run.webp`));
      assert.equal(readFileSync(new URL(src)).toString('ascii', 8, 12), 'WEBP');
    }
    assert.equal(state.character.stage, 3);
  }
});

test('내 모습 고정 중에도 쌓인 기록을 열고 고정한 그림을 쓴다', () => {
  const state = historySample();
  const locked = storeOf({ ...state, appearance: { lockStage: 2 } });
  const fixed = stackForRun(locked, state.runs.at(-1));
  assert.deepEqual([fixed.stage, fixed.current.look.stage], [3, 2]);
  state.runLooks[state.runs.at(-1).id].look.bodyChangeVisible = false;
  assert(figureSrc(stackForRun(locked, state.runs.at(-1)).current.look, 'run').endsWith('-L2-run.webp'));
  const legacy = storeOf({ ...state, settings: { bodyChangeVisible: false } });
  assert.equal(stackForRun(legacy, state.runs.at(-1)).current.look.stage, 1);
  const run = state.runs.find(run => run.id === state.history[1].runId);
  const saved = { ...state.runLooks[run.id], stage: 2, stageSince: '2026-10-19',
    look: { ...state.character, stage: 2 }, stageLocked: true };
  const promoted = lookAfterPromotion(locked, run, saved);
  assert.deepEqual([promoted.stage, promoted.stageSince, promoted.look.stage], [3, '2026-11-11', 2]);
  const growing = lookAfterPromotion(locked, run, { ...saved, stageLocked: false });
  assert.deepEqual([growing.stage, growing.stageSince, growing.look.stage], [3, '2026-11-11', 3]);
});

test('쌓인 기록은 현지 달린 날을 한 번씩 세고 비어 있는 주와 기록 순번을 남긴다', () => {
  const first = { id: '첫 기록', startedAt: '2026-10-04T15:01:00Z', distanceM: 4500 };
  const twice = { id: '같은 날', startedAt: '2026-10-05T22:32:00Z', utcOffsetMinutes: 0, distanceM: 1800 };
  const last = { id: '이 기록', startedAt: '2026-10-18T14:59:00Z', utcOffsetMinutes: 600, distanceM: 2800 };
  const sample = { id: '견본', startedAt: '2026-10-06T05:00:00Z', source: 'sample', applied: true, distanceM: 10000 };
  const past = { ...first, id: '지난 기록', startedAt: '2026-10-01T05:00:00Z', past: true };
  const later = { ...last, id: '다음 기록', startedAt: '2026-10-20T05:00:00Z' };
  const runs = [later, last, sample, past, twice, first];
  const store = storeOf({ runs });
  for (const run of [first, past, sample]) assert.equal(stackForRun(store, run), null);
  assert.equal(stackForRun(store, twice).count, 2);
  const { count, firstDay, lastDay, weeks, weeklyDays, currentWeek, km } = stackForRun(store, last);
  assert.deepEqual({ count, firstDay, lastDay, weeks, weeklyDays, currentWeek, km }, {
    count: runOrdinal(runs, last.id), firstDay: '2026-10-05', lastDay: '2026-10-19',
    weeks: 3, weeklyDays: [1, 0, 1], currentWeek: 2, km: 9.1,
  });
});

test('한 주의 거리와 달린 날은 기록에서 세고 이어 달린 주는 성장 기록으로 센다', () => {
  const state = historySample();
  const last = state.runs.at(-1);
  state.runs.push(
    { ...last, id: '같은 날 짧은 기록', startedAt: '2026-11-28T08:00:00+09:00', durationSec: 300, distanceM: 1000 },
    { ...last, id: '손 입력', startedAt: '2026-11-27T08:00:00+09:00', source: 'manual' },
    { ...last, id: '가입 전', startedAt: '2026-11-27T19:00:00+09:00', past: true },
  );
  const store = storeOf(state);
  assert.deepEqual(shareWeek(store, new Date('2026-11-29T21:00:00+09:00')), {
    week: '2026-11-23', days: ['2026-11-23', '2026-11-25', '2026-11-27', '2026-11-28'], weekdays: [1, 3, 5, 6],
    km: 28, streak: 8, count: 6, runDays: [1, 3, 5, 6],
  });
  const mid = shareWeek(store, new Date('2026-10-25T21:00:00+09:00'));
  assert.equal(mid.km, 15);
  assert.equal(mid.streak, 3);
  assert.equal(shareWeek(store, new Date('2026-11-30T21:00:00+09:00')).streak, 8);
  assert.equal(shareWeek(store, new Date('2026-12-07T21:00:00+09:00')).streak, 0);
});

test('한 주 판은 각 기록의 현지 월~일과 한국 시간 기본값으로 짧은 달리기까지 센다', () => {
  const state = historySample();
  const last = state.runs.at(-1);
  const sunday = { ...last, id: '일요일', startedAt: '2026-11-29T15:02:00Z',
    utcOffsetMinutes: 0, distanceM: 1000, durationSec: 300 };
  const monday = { ...sunday, id: '현지 월요일', startedAt: '2026-11-29T14:58:00Z', utcOffsetMinutes: 600 };
  const mondayKst = { ...monday, id: '한국 월요일', startedAt: '2026-11-29T15:30:00Z', utcOffsetMinutes: undefined };
  const sample = { ...sunday, id: '적용된 견본', source: 'sample', durationSec: 600 };
  state.runs.push(sunday, monday, mondayKst, sample);
  const through = new Date('2026-11-30T19:00:00+09:00');
  const summary = weekForRun(storeOf(state), last, through);
  assert.equal(summary.km, 15);
  assert.equal(summary.streak, 8);
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.weekdays, [1, 3, 6]);
  assert.deepEqual(summary.runDays, [1, 3, 6]);
  const sundaySummary = weekForRun(storeOf(state), sunday, through);
  assert.equal(sundaySummary.week, '2026-11-23');
  assert.deepEqual(sundaySummary.runDays, [1, 3, 6, 0]);
  assert.equal(sundaySummary.km, 16);
  assert.equal(weekForRun(storeOf(state), monday, through).km, 1);
  assert.equal(weekForRun(storeOf(state), mondayKst, through).km, 2);
  assert.equal(weekForRun(storeOf(state), mondayKst, through).week, '2026-11-30');
});

test('한 주 추천은 일요일 저녁과 월요일을 통틀어 한 번이고 끄면 나오지 않는다', () => {
  const state = historySample();
  state.settings = { shareSuggestionsSeen: { month: ['2026-10'] } };
  const store = storeOf(state);
  const run = state.runs.at(-1);
  const mondayRun = { ...run, id: '새 주', startedAt: '2026-11-30T07:00:00+09:00' };
  state.runs.push(mondayRun);
  const offer = (record, now) => shareSuggestions(store, record, stackForRun(store, record), new Date(now));
  assert.deepEqual(offer(run, '2026-11-29T16:59:00+09:00'), []);
  const sunday = offer(run, '2026-11-29T17:00:00+09:00');
  assert.deepEqual(sunday, [{ template: 'week', key: '2026-11-23', run }]);
  assert.deepEqual(offer(mondayRun, '2026-11-30T07:30:00+09:00'), sunday);
  state.settings = seenShareSuggestions({ ...state.settings, hideRouteEnds: true }, sunday);
  assert(state.settings.hideRouteEnds);
  assert.deepEqual(offer(mondayRun, '2026-11-30T07:30:00+09:00'), []);
  state.settings = { shareSuggest: false };
  assert.deepEqual(offer(run, '2026-11-29T17:00:00+09:00'), []);
});

test('쌓인 기록은 단계가 오른 날 한 번 권하고 추천을 끄면 나오지 않는다', () => {
  const state = historySample();
  state.settings = { shareSuggestionsSeen: { month: ['2026-10'] } };
  const store = storeOf(state);
  const first = state.runs[0];
  const promotion = state.runs.find(run => run.id === state.history[1].runId);
  const last = state.runs.at(-1);
  const today = new Date('2026-11-28T20:00:00+09:00');
  assert.equal(stackForRun(store, first), null);
  assert.equal(stackForRun(store, last).count, state.runs.length);
  assert.deepEqual(shareSuggestions(store, last, stackForRun(store, last), today), []);
  state.appearance = { lockStage: 1 };
  promotion.applied = false;
  const stack = stackForRun(store, promotion);
  const suggestions = shareSuggestions(store, promotion, stack, today);
  assert.deepEqual(suggestions, [{ template: 'then-now', key: promotion.id, run: promotion }]);
  state.settings = seenShareSuggestions(state.settings, suggestions);
  assert.deepEqual(shareSuggestions(store, promotion, stack, today), []);
  state.settings = { shareSuggest: false };
  assert.deepEqual(shareSuggestions(store, promotion, stack, today), []);
});

const recentRun = { id: '방금 저장한 기록', startedAt: '2026-11-29T18:00:00+09:00',
  distanceM: 800, durationSec: 300, source: 'gps', applied: false };
const novemberSunday = new Date('2026-11-29T19:00:00+09:00');

test('반영 전 첫 기록은 한 주와 한 달에 들어가고 쌓인 기록은 아직 열리지 않는다', () => {
  const runs = [recentRun];
  const store = storeOf({ runs });
  const weekSummary = weekForRun(store, recentRun, novemberSunday);
  const monthSummary = monthForRun(store, recentRun);
  const stack = stackForRun(store, recentRun);
  assert.deepEqual([weekSummary.count, weekSummary.km, weekSummary.runDays, weekSummary.streak], [1, .8, [0], 0]);
  assert.deepEqual([monthSummary.count, monthSummary.meters], [1, 800]);
  assert.deepEqual(monthSummary.days.filter(day => day.count).map(day => day.day), [29]);
  assert.equal(runOrdinal(runs, recentRun.id), 1);
  assert.equal(stack, null);
  assert.deepEqual(sharePanels({ weekSummary, monthSummary, stack }), ['passing', 'week', 'month']);
});

test('가입 전 두 기록과 반영 전 기록으로 한 주와 한 달을 권하고 세 번을 센다', () => {
  const pastRuns = [
    { id: '가입 전 첫 달리기', startedAt: '2026-11-23T18:00:00+09:00', distanceM: 8100, past: true },
    { id: '가입 전 두 번째 달리기', startedAt: '2026-11-24T18:00:00+09:00', distanceM: 10900, past: true },
  ];
  const runs = [...pastRuns, recentRun];
  const profile = { joinedAt: '2026-11-25T18:00:00+09:00' };
  const store = storeOf({ runs, profile });
  const week = weekForRun(store, recentRun, novemberSunday);
  const month = monthForRun(store, recentRun);
  const totals = runTotals(runs, novemberSunday);
  assert.deepEqual([week.count, week.km, week.runDays], [3, 19.8, [1, 2, 0]]);
  assert.deepEqual([month.count, month.meters, month.days.filter(day => day.count).map(day => day.day)], [3, 19800, [23, 24, 29]]);
  assert.deepEqual([month.count, month.meters], [totals.monthCount, totals.monthDistance]);
  assert.equal(runOrdinal(runs, recentRun.id, profile.joinedAt), 1);
  assert.equal(stackForRun(store, recentRun), null);
  assert.deepEqual(shareSuggestions(store, recentRun, null, novemberSunday),
    [{ template: 'week', key: '2026-11-23', run: recentRun }]);
  assert.deepEqual(shareSuggestions(store, recentRun, null, new Date('2026-11-30T17:00:00+09:00')),
    [{ template: 'month', key: '2026-11', run: recentRun }]);
  const monday = { ...recentRun, id: '월요일 기록', startedAt: '2026-11-30T07:00:00+09:00' };
  const mondayStore = storeOf({ runs: [...pastRuns, monday], profile });
  assert.deepEqual(shareSuggestions(mondayStore, monday, null, new Date('2026-11-30T08:00:00+09:00')),
    [{ template: 'week', key: '2026-11-23', run: pastRuns[1] }]);
});

test('반영 여부가 섞여도 한 주와 한 달은 내 기록과, 쌓인 횟수는 러닝 순번과 같다', () => {
  const early = { id: '가입 시각 전 옛 기록', startedAt: '2026-11-23T18:00:00+09:00', distanceM: 1500 };
  const applied = { id: '반영한 기록', startedAt: '2026-11-25T18:00:00+09:00', distanceM: 4200, applied: true, durationSec: 1500 };
  const later = { ...recentRun, id: '같은 날 나중 기록', startedAt: '2026-11-29T18:30:00+09:00' };
  const sample = { ...applied, id: '견본', source: 'sample' };
  const runs = [later, recentRun, applied, early, sample];
  const profile = { joinedAt: '2026-11-24T18:00:00+09:00' };
  const store = storeOf({ runs, profile });
  const { monthDistance, monthCount } = runTotals(runs.filter(run => run !== later), novemberSunday);
  const week = weekForRun(store, recentRun, novemberSunday);
  const month = monthForRun(store, recentRun);
  const stack = stackForRun(store, recentRun);
  assert.deepEqual([week.count, week.km, week.streak], [monthCount, monthDistance / 1000, 1]);
  assert.deepEqual([month.count, month.meters], [monthCount, monthDistance]);
  assert.deepEqual([stack.count, stack.km], [2, 5]);
  assert.equal(stack.count, runOrdinal(runs, recentRun.id, profile.joinedAt));
  assert.equal(runOrdinal(runs, early.id, profile.joinedAt), null);
});

test('견본뿐인 주에는 한 주 판과 권하기가 없다', () => {
  const sample = { ...recentRun, source: 'sample' };
  const store = storeOf({ runs: [sample] });
  const weekSummary = weekForRun(store, sample, novemberSunday);
  assert.equal(weekSummary.count, 0);
  assert.deepEqual(sharePanels({ weekSummary }), ['passing']);
  assert.deepEqual(shareSuggestions(store, sample, null, novemberSunday), []);
  assert.deepEqual(shareSuggestions(store, recentRun, null, novemberSunday), []);
});

test('가입한 날 0시 뒤의 기록은 가입 전에 끝났어도 n번째 러닝·쌓인 기록에 든다(2026-12-02 결정)', () => {
  const joinedAt = '2026-12-02T10:00:00+09:00';
  const run = (id, startedAt, extra = {}) => ({ id, startedAt, utcOffsetMinutes: 540, distanceM: 5000, durationSec: 1800, source: 'gps', ...extra });
  const yesterday = run('yesterday', '2026-12-01T20:00:00+09:00', { past: true });
  const morning = run('morning', '2026-12-02T07:30:00+09:00'); // 가입 2시간 전에 끝남
  const evening = run('evening', '2026-12-02T19:00:00+09:00');
  const runs = [yesterday, morning, evening];
  assert.equal(runOrdinal(runs, 'morning', joinedAt), 1);
  assert.equal(runOrdinal(runs, 'evening', joinedAt), 2);
  assert.equal(runOrdinal(runs, 'yesterday', joinedAt), null);
  const store = storeOf({ runs, profile: { joinedAt }, runLooks: {}, history: [] });
  const stack = stackForRun(store, evening);
  assert.equal(stack.count, 2);
  assert.equal(stack.firstDay, '2026-12-02');
  // 한 주·한 달은 가입 전 기록도 세므로 그대로 세 번이다.
  assert.equal(monthForRun(store, evening).count, 3);
});
