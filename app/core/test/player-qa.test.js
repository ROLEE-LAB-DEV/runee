// 플레이어 시점 전체 점검(2026-11-20, QA 방): 직접 눌러 보다 찾은 문제의 시험.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as goalsLib from '../goals.js';
import { ITEMS } from '../catalog.js';
import { loadSample } from '../sample.js';
import { goalHint } from '../onboarding-data.js';

// 값 하나하나를 키로 가진 아주 작은 store(keys·transaction 포함)
function fakeStore(init = {}) {
  let values = structuredClone(init);
  const read = (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k]));
  return {
    get: read,
    set(k, v) { if (v === undefined) delete values[k]; else values[k] = structuredClone(v); return v; },
    keys: () => Object.keys(values),
    transaction(fn) {
      const draft = structuredClone(values);
      const result = fn({
        get: (k, fb = null) => (draft[k] === undefined || draft[k] === null ? fb : structuredClone(draft[k])),
        set: (k, v) => { if (v === undefined) delete draft[k]; else draft[k] = structuredClone(v); return v; },
      });
      values = draft;
      return result;
    },
  };
}

test('1. 주간 목표: 처음 고른 주 안에서는 바로 바뀌고, 그 뒤로는 다음 주 월요일부터이며 같은 값을 다시 고르면 바꾸기가 취소된다', () => {
  const store = fakeStore();
  const goals = goalsLib.make(store, null);
  const wed = new Date('2026-11-18T12:00:00+09:00'); // 수요일: 처음 고른 주
  goals.setTarget({ type: 'days', n: 3 }, wed);
  assert.deepEqual(goals.read().target, { type: 'days', n: 3 });
  assert.equal(goals.status([], wed).changeNow, true);
  goals.setTarget({ type: 'minutes', n: 90 }, wed); // 같은 주 안에서는 바로 바뀐다
  assert.deepEqual(goals.read().target, { type: 'minutes', n: 90 });
  assert.equal(goals.read().nextTarget, undefined);
  // 다음 주부터는 다음 주 월요일부터 바뀐다
  const nextWed = new Date('2026-11-25T12:00:00+09:00');
  assert.equal(goals.status([], nextWed).changeNow, false);
  goals.setTarget({ type: 'days', n: 4 }, nextWed);
  assert.deepEqual(goals.read().target, { type: 'minutes', n: 90 }, '이번 주 목표는 그대로');
  assert.equal(goals.read().nextTarget.from, '2026-11-30');
  goals.setTarget({ type: 'minutes', n: 90 }, nextWed); // 지금 목표를 다시 고르면 바꾸기 취소
  assert.equal(goals.read().nextTarget, undefined);
  goals.setTarget({ type: 'days', n: 4 }, nextWed);
  assert.deepEqual(goals.status([], new Date('2026-11-30T09:00:00+09:00')).target, { type: 'days', n: 4 });
});

test('2. 주간 목표 장비 고르기: 이미 가진 장비는 후보에 없다(고르고도 아무것도 못 받는 일 방지)', () => {
  const grade1 = ITEMS.filter(item => ['shoes', 'top', 'accessory'].includes(item.slot) && item.grade === 1 && !item.later);
  assert.ok(grade1.length >= 2);
  const owned = grade1[0];
  const store = fakeStore({ inventory: [{ id: owned.id, got: '2026-11-01T00:00:00.000Z', paid: false }], goals: { picks: [] } });
  const goals = goalsLib.make(store, null);
  const options = goals.options({ no: 1, grade: 1 }, ITEMS);
  assert.ok(options.length > 0);
  assert.ok(!options.some(item => item.id === owned.id));
  assert.ok(options.some(item => item.id === grade1[1].id));
});

test('3. 견본 자료를 바꾸면 견본에 없는 칸(배지·내 모습 고정 등)에 이전 자료가 남지 않는다. 개발용 스위치는 둔다', () => {
  const store = fakeStore({
    appearance: { lockStage: 3 }, badges: { earned: { x: { at: 'a' } }, revealed: [] }, ladder: { seen: { cell: 9 } },
    skins: { frame: 'frame-cloud' }, contestLog: [{ raceId: 'old' }], dev: { petsPhase2: true },
  });
  loadSample(store, 'empty', engine);
  assert.equal(store.get('appearance'), null);
  assert.equal(store.get('badges'), null);
  assert.equal(store.get('ladder'), null);
  assert.equal(store.get('skins'), null);
  assert.equal(store.get('contestLog'), null);
  assert.deepEqual(store.get('dev'), { petsPhase2: true });
  assert.equal(store.get('app').sample, 'empty');
  loadSample(store, 'active', engine);
  assert.equal(store.get('app').sample, 'active');
  assert.ok(store.get('runs').length > 0);
});

test('4. 처음 설정의 목표 추천: 설문 답으로 갈래 하나에만 추천이 나오고, 모르겠어요뿐이면 없다', () => {
  assert.deepEqual(goalHint({ freq: 'weekly-1-2', duration: 'unknown' }), { type: 'days', n: 3 });
  assert.deepEqual(goalHint({ freq: 'unknown', duration: '40-60' }), { type: 'minutes', n: 90 });
  assert.equal(goalHint({ freq: 'unknown', duration: 'unknown' }), null);
});

test('5. 배지·이정표의 도장 날과 주는 기기 시간대와 상관없이 한국 시간(월요일 시작)으로 센다', async () => {
  const { stampDays } = await import('../milestones.js');
  const { stampDates, weekdaysCovered, longestWeekStreak } = await import('../badges.js');
  const run = (iso, id) => ({ id, startedAt: iso, durationSec: 1800, distanceM: 5000, source: 'health', applied: true });
  // 한국 시간 일요일 23:30 + 월요일 00:30 = 서로 다른 날, 서로 다른 주(미국 서부 시간대로 보면 둘 다 일요일)
  const runs = [run('2026-11-15T23:30:00+09:00', 'a'), run('2026-11-16T00:30:00+09:00', 'b')];
  assert.equal(stampDates(runs).length, 2);
  assert.deepEqual(stampDates(runs).map(d => d.day), ['2026-11-15', '2026-11-16']);
  assert.equal(longestWeekStreak(runs), 2);
  assert.equal(weekdaysCovered(runs), 2);
  // 같은 한국 날짜의 두 번(오전 8시, 밤 11시)은 하루
  const sameDay = [run('2026-11-16T08:00:00+09:00', 'c'), run('2026-11-16T23:00:00+09:00', 'd')];
  assert.equal(stampDates(sameDay).length, 1);
  assert.equal(stampDays(runs), 2);
});

test('6. 달린 시간 보상 한 줄은 엔진 결과의 실제 값(분·땀방울·성장 합)으로 만든다', async () => {
  const { timeRewardLine } = await import('../labels.js');
  assert.equal(timeRewardLine({ durationSec: 1805, sweat: 12, gains: { cardio: 0.5, tempo: 0.25, legs: -1 } }), '오늘 달린 시간 30분으로 땀방울 +12, 성장 +0.8');
  assert.equal(timeRewardLine({ durationSec: 600, sweat: 0, gains: {} }), '오늘 달린 시간 10분으로 땀방울 +0, 성장 +0.0');
});
