import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { keepAcrossRules, pending, readSeen } from '../ladder-seen.js';

// 2026-12-13 상성 다시 맞추기: 계산 규칙(엔진 판)이 바뀌어 같은 기록으로 센 힘이 조금 달라져도 "내 리그" 칸이 흔들리지 않게.
const memory = (initial = {}) => {
  const state = new Map(Object.entries(initial));
  return { get: (key, fallback = null) => state.get(key) ?? fallback, set: (key, value) => state.set(key, value) };
};
const bodyAt = (peakPower) => ({ peakPower, power: peakPower, cell: engine.cellOf(peakPower) });
const mark = (cell) => ({ cell, league: engine.leagueOf(cell).league });

test('판이 바뀌어 한 칸 내려가게 센 사람은 그 전 칸의 아래 경계를 바닥으로 지킨다', () => {
  const low = engine.cellLow(12);
  const store = memory({ body: bodyAt(low + 0.05), ladder: { seen: mark(12) } });
  const next = keepAcrossRules(store, engine, bodyAt(low - 0.04));
  assert.equal(engine.cellOf(next.peakPower), 12);
  assert.equal(store.get('ladder').floor, low);
  assert.equal(store.get('ladder').engine, engine.VERSION);
  // 그 뒤 판이 같으면 바닥만 지키고 다시 정하지 않는다
  store.set('body', next);
  assert.equal(engine.cellOf(keepAcrossRules(store, engine, bodyAt(low - 0.02)).peakPower), 12);
  assert.equal(keepAcrossRules(store, engine, bodyAt(low + 3)).peakPower, low + 3);
});

test('판이 바뀌어 한 칸 올라가게 센 사람은 축하 없이 본 칸을 옮긴다(아직 안 본 승급이 없을 때만)', () => {
  const low = engine.cellLow(12);
  const store = memory({ body: bodyAt(low - 0.05), ladder: { seen: mark(11) } });
  const next = keepAcrossRules(store, engine, bodyAt(low + 0.03));
  store.set('body', next);
  assert.equal(readSeen(store).cell, 12);
  assert.equal(pending(store, engine), null);
  assert.equal(store.get('ladder').floor, undefined);
  // 아직 안 본 승급(본 칸 10 < 그 전 칸 11)이 있으면 그대로 둔다
  const waiting = memory({ body: bodyAt(engine.cellLow(11) + 1.9), ladder: { seen: mark(10) } });
  waiting.set('body', keepAcrossRules(waiting, engine, bodyAt(low + 0.03)));
  assert.equal(readSeen(waiting).cell, 10);
  assert.ok(pending(waiting, engine));
  // 기록 반영 중(moveSeen: false)에는 본 칸을 옮기지 않는다
  const run = memory({ body: bodyAt(low - 0.05), ladder: { seen: mark(11) } });
  run.set('body', keepAcrossRules(run, engine, bodyAt(low + 0.03), { moveSeen: false }));
  assert.equal(readSeen(run).cell, 11);
});

test('같은 판이면 아무것도 바꾸지 않는다', () => {
  const store = memory({ body: bodyAt(30), ladder: { seen: mark(engine.cellOf(30)), engine: engine.VERSION } });
  const body = bodyAt(29);
  assert.equal(keepAcrossRules(store, engine, body), body);
  assert.equal(store.get('ladder').floor, undefined);
});
