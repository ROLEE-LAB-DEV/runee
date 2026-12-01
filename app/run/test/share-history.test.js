import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { figureSrc } from '../../character/index.js';
import { historySample } from '../../../tools/share-lab/render.mjs';
import { lookAfterPromotion, seenShareSuggestions, shareSuggestions,
  shareWeek, stackForRun, stageDates, weekForRun } from '../lib/share-history.js';
import { runOrdinal } from '../lib/share-rules.js';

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
      assert(src.endsWith(`/${state.character.look.person}-${stage}-run.webp`));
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
  assert(figureSrc(stackForRun(locked, state.runs.at(-1)).current.look, 'run').endsWith('-2-run.webp'));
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

test('8주 견본의 거리, 요일별 도장, 그 주까지 이어 달린 주를 기존 집계로 읽는다', () => {
  const state = historySample();
  const last = state.runs.at(-1);
  state.runs.push(
    { ...last, id: '같은 날 짧은 기록', startedAt: '2026-11-28T08:00:00+09:00', durationSec: 300, distanceM: 1000 },
    { ...last, id: '손 입력', startedAt: '2026-11-27T08:00:00+09:00', source: 'manual' },
    { ...last, id: '가입 전', startedAt: '2026-11-27T19:00:00+09:00', past: true },
  );
  const store = storeOf(state);
  assert.deepEqual(shareWeek(store, new Date('2026-11-29T21:00:00+09:00')), {
    week: '2026-11-23', days: ['2026-11-23', '2026-11-25', '2026-11-28'], weekdays: [1, 3, 6], km: 16, streak: 8,
    count: 4, runDays: [1, 3, 6],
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
  assert.equal(summary.km, 16);
  assert.equal(summary.streak, 8);
  assert.equal(summary.count, 4);
  assert.deepEqual(summary.weekdays, [1, 3, 6]);
  assert.deepEqual(summary.runDays, [1, 3, 6, 0]);
  assert.equal(weekForRun(storeOf(state), sunday, through).week, '2026-11-23');
  assert.equal(weekForRun(storeOf(state), monday, through).km, 2);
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
  const stack = stackForRun(store, promotion);
  const suggestions = shareSuggestions(store, promotion, stack, today);
  assert.deepEqual(suggestions, [{ template: 'then-now', key: promotion.id, run: promotion }]);
  state.settings = seenShareSuggestions(state.settings, suggestions);
  assert.deepEqual(shareSuggestions(store, promotion, stack, today), []);
  state.settings = { shareSuggest: false };
  assert.deepEqual(shareSuggestions(store, promotion, stack, today), []);
});
