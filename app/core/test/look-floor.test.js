// 업데이트 바닥(2026-12-17 본기지 결정): 엔진 판이 바뀌어 다시 센 외형 단계가 낮아지면 업데이트 전 단계를 지킨다.
// 쉬면 바닥도 엔진과 같은 규칙(28일 그대로, 그 뒤 21일마다 한 단계)으로 내려간다. 능력치에는 바닥이 없다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { builtStageWithFloor, lookFloorNow, lookProgressShown, rebuildFromRuns, rebuildStoredBody, runHistoryForGrowth, stageWithFloor, stageWithLookFloor } from '../growth-profile.js';
import { applyRunToStore } from '../app.js';

const memStore = (init = {}) => {
  const values = structuredClone(init);
  const api = {
    values,
    get: (k, fb = null) => (values[k] === undefined ? fb : structuredClone(values[k])),
    set: (k, v) => { if (v === undefined) delete values[k]; else values[k] = structuredClone(v); },
    keys: () => Object.keys(values),
    transaction: fn => fn(api),
  };
  return api;
};
const run = (id, startedAt, min, km, over = {}) => ({ id, startedAt, durationSec: min * 60, distanceM: km * 1000, source: 'health', recordingMethod: 'active', applied: true, ...over });
const start = { cardio: 1, tempo: 1, endurance: 1, sprint: 1, legs: 1 };

// 3-2 반박 검사의 사례: 3.2에서 3단계, 3.3에서 가입 경계가 갈려 2단계(뒤 기록의 성장 기준이 바뀜)
const profile32 = { joinedAt: '2026-12-12T09:00:00+09:00', growth: { start } };
const runs32 = [
  run('a', '2026-11-29T18:00:00+09:00', 30, 5.4, { past: true, applied: false }),
  run('b', '2026-12-11T23:50:00+09:00', 10, 1.8, { past: true, applied: false }),
  run('c', '2026-12-12T00:05:00+09:00', 10, 1.2),
  run('d', '2026-12-13T18:00:00+09:00', 60, 11.52),
  run('e', '2026-12-15T20:00:00+09:00', 60, 9),
  run('f', '2026-12-17T20:00:00+09:00', 35, 5.25),
];
const updated32 = now => {
  const store = memStore({ app: { onboarded: true }, profile: profile32, runs: runs32, character: { stage: 3 }, body: { asOf: '2026-12-17' } });
  rebuildStoredBody(store, engine, new Date(now));
  return store;
};

test('3-2 업데이트 뒤 다시 센 단계가 낮아도 업데이트 전 단계 그대로', () => {
  const store = updated32('2026-12-17T22:00:00+09:00');
  const body = store.get('body');
  assert.equal(engine.visibleStageOf(body), 2);                                   // 새 계산은 2단계
  assert.equal(store.get('character').stage, 3);                                  // 보이는 단계는 3 그대로
  assert.deepEqual(store.get('character').lookFloor, { stage: 3, day: '2026-12-17' });
  assert.equal(store.get('character').stageEngine, engine.VERSION);
  // 능력치(대결에 쓰는 몸)는 바닥 없이 계산값
  const plain = rebuildFromRuns(engine, runHistoryForGrowth(store), profile32, new Date('2026-12-17T22:00:00+09:00'));
  assert.equal(body.power, plain.power);
  assert.deepEqual(body.base, plain.base);
  // 화면이 몸에서 단계를 읽을 때도 바닥을 지킨다
  assert.equal(stageWithLookFloor(engine, body, store.get('character'), runHistoryForGrowth(store), profile32, new Date('2026-12-18T12:00:00+09:00')), 3);
});

test('2-14 끊긴 GPS 거리를 빼서 낮아진 단계도 업데이트 전 단계 그대로', () => {
  const route = brk => [{ lat: 0, lon: 0, t: 0 }, { lat: 0, lon: 0.0135, t: 600, ...(brk ? { segBreak: true } : {}) }];
  const profile = { joinedAt: '2026-12-10T09:00:00+09:00', growth: { start } };
  const make = (brk, character) => {
    const store = memStore({ app: { onboarded: true }, profile, runs: [run('g', '2026-12-14T19:00:00+09:00', 10, 1.5, { route: route(brk) })], character });
    rebuildStoredBody(store, engine, new Date('2026-12-17T12:00:00+09:00'));
    return store;
  };
  assert.equal(make(false, { stage: 1 }).get('character').stage, 2);              // 끊김 표시가 없으면(3.2처럼) 2단계
  const store = make(true, { stage: 2 });                                         // 3.2에서 2단계였던 사람
  assert.equal(engine.visibleStageOf(store.get('body')), 1);
  assert.equal(store.get('character').stage, 2);
});

test('쉬면 바닥도 28일 그대로, 그 뒤 21일마다 한 단계 내려가고 다 내려가면 지운다', () => {
  // 마지막 도장 날 12/17 + 49일 = 2027-02-04
  assert.equal(updated32('2027-02-03T12:00:00+09:00').get('character').stage, 3);
  const dropped = updated32('2027-02-04T12:00:00+09:00');
  assert.equal(dropped.get('character').stage, 2);
  assert.equal(engine.visibleStageOf(dropped.get('body')), 1);                    // 계산값은 이미 1단계로 쉬는 중
  const gone = updated32('2027-02-25T12:00:00+09:00');                            // + 70일
  assert.equal(gone.get('character').stage, 1);
  assert.equal(gone.get('character').lookFloor, undefined);
});

test('바닥이 쉼으로 내려가는 날은 엔진 규칙과 같다(적은 날 뒤의 쉼만 센다)', () => {
  const floor = { stage: 4, day: '2026-12-17' };
  assert.equal(lookFloorNow(floor, ['2026-12-10'], '2027-01-27'), 4);            // 12/10 + 48일
  assert.equal(lookFloorNow(floor, ['2026-12-10'], '2027-01-28'), 3);            // + 49일
  assert.equal(lookFloorNow(floor, ['2026-12-10'], '2027-02-18'), 2);            // + 70일
  // 중간에 다시 달리면 그날부터 다시 센다. 내려간 만큼은 되돌리지 않는다
  assert.equal(lookFloorNow(floor, ['2026-12-10', '2027-02-01'], '2027-03-21'), 3);
  assert.equal(lookFloorNow(floor, ['2026-12-10', '2027-02-01'], '2027-03-22'), 2);
  // 적은 날 전에 이미 지난 쉼은 업데이트 전 단계에 들어 있으므로 빼지 않는다
  assert.equal(lookFloorNow({ stage: 3, day: '2027-02-10' }, ['2026-12-10'], '2027-02-10'), 3);
  assert.equal(lookFloorNow(null, [], '2027-02-10'), 1);
});

test('처음 쓰는 사람(바닥 없음)은 결과가 그대로', () => {
  const store = memStore({ app: { onboarded: true }, profile: profile32, runs: runs32, character: { stage: 1 } });
  rebuildStoredBody(store, engine, new Date('2026-12-17T22:00:00+09:00'));
  const ch = store.get('character');
  assert.equal(ch.lookFloor, undefined);
  assert.equal(ch.stage, stageWithFloor(engine, store.get('body'), ch));
  assert.equal(ch.stage, 2);
});

test('같은 판에서 다시 셀 때는 바닥을 새로 적지 않는다(쉬어서 내려가는 것은 막지 않는다)', () => {
  const store = memStore({ app: { onboarded: true }, profile: profile32, runs: runs32, character: { stage: 3, stageEngine: engine.VERSION } });
  rebuildStoredBody(store, engine, new Date('2026-12-17T22:00:00+09:00'));
  assert.equal(store.get('character').lookFloor, undefined);
  assert.equal(store.get('character').stage, 2);
});

test('바닥이 있는 동안 기록을 반영해도 바닥 밑으로 보이지 않고, 계산이 넘으면 바닥을 지운다', () => {
  const store = updated32('2026-12-17T22:00:00+09:00');
  store.set('runs', [...store.get('runs'), run('h', '2026-12-18T20:00:00+09:00', 30, 5, { applied: false })]);
  applyRunToStore(store, engine, 'h', { now: new Date('2026-12-18T21:00:00+09:00') });
  assert.equal(store.get('character').stage >= 3, true);
  // 많이 달려 계산이 3단계를 넘으면 계산값을 쓰고 바닥은 사라진다
  const more = Array.from({ length: 40 }, (_, i) => run('m' + i, new Date(Date.parse('2026-12-19T19:00:00+09:00') + i * 86_400_000).toISOString(), 50, 9, { applied: false }));
  store.set('runs', [...store.get('runs'), ...more]);
  for (const r of more) applyRunToStore(store, engine, r.id, { now: new Date(Date.parse(r.startedAt) + 4 * 3_600_000) });
  const ch = store.get('character');
  assert.ok(engine.visibleStageOf(store.get('body')) >= 3);
  assert.equal(ch.lookFloor, undefined);
  assert.equal(ch.stage, stageWithFloor(engine, store.get('body'), ch));
});

test('쉬던 사람이 다시 달린 기록을 반영하는 순간 바닥이 지워지지 않는다(반영 중인 기록도 도장으로 센다)', () => {
  const store = updated32('2026-12-17T22:00:00+09:00');
  store.set('runs', [...store.get('runs'), run('back', '2027-02-03T19:00:00+09:00', 10, 1.5, { applied: false })]);
  applyRunToStore(store, engine, 'back', { now: new Date('2027-02-04T12:00:00+09:00') });
  assert.equal(store.get('character').stage, 3);
  rebuildStoredBody(store, engine, new Date('2027-02-04T13:00:00+09:00'));
  assert.equal(store.get('character').stage, 3);
});

test('바닥의 도장 날은 엔진과 같다: 끊긴 GPS만 있는 기록은 도장이 아니다', () => {
  const broken = run('cut', '2027-01-12T19:00:00+09:00', 10, 1.5, { route: [{ lat: 0, lon: 0, t: 0 }, { lat: 0, lon: 0.0135, t: 600, segBreak: true }] });
  const store = memStore({ app: { onboarded: true }, profile: profile32, runs: [...runs32, broken], character: { stage: 3 }, body: { asOf: '2026-12-17' } });
  rebuildStoredBody(store, engine, new Date('2026-12-17T22:00:00+09:00'));
  assert.equal(store.get('character').stage, 3);
  rebuildStoredBody(store, engine, new Date('2027-02-04T12:00:00+09:00'));        // 12/17 + 49일: 1월 12일은 쉼을 끊지 못한다
  assert.equal(store.get('character').stage, 2);
});

test('바닥이 있는 동안 "다음 모습까지"와 "내 모습 고정"은 바닥 단계에 맞춘다', () => {
  const store = updated32('2026-12-17T22:00:00+09:00');
  const body = store.get('body'), ch = store.get('character');
  const lp = lookProgressShown(engine, body, ch);
  assert.equal(engine.lookProgress(body).stage, 2);
  assert.equal(lp.stage, 3);
  assert.equal(lp.next, engine.STAGE_THRESHOLDS[2]);                              // 3단계 → 4단계 문턱
  assert.ok(lp.toNext > 0 && lp.fraction >= 0 && lp.fraction < 1);
  assert.equal(lp.resting, false);
  // 고정 선택지: 쌓은 단계(2)와 보이는 단계(3) 가운데 높은 쪽까지만 열린다
  assert.equal(Math.max(ch.stage, builtStageWithFloor(engine, body, ch)), 3);
  // 바닥이 없으면 엔진 값 그대로
  const { lookFloor: _f, ...plain } = ch;
  assert.deepEqual(lookProgressShown(engine, body, { ...plain, stage: 2 }), engine.lookProgress(body));
});
