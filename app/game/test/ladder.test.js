import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRunToStore } from '../../core/app.js';
import { engineOptions } from '../../core/growth-profile.js';
import * as engine from '../../../engine/index.js';
import { battleField, resultComparison, takePromotion } from '../lib/data.js';

const flat = (n) => Object.fromEntries(engine.STAT_KEYS.map((key) => [key, n]));
const shoes = { id: 'test-shoes', slot: 'shoes', bonus: { endurance: 1 } };
const top = { id: 'test-top', slot: 'top', bonus: { tempo: 0.4 } };
const at = '2026-11-20T03:00:00.000Z';
const course = engine.COURSES[0];

function memoryStore(initial = {}) {
  const state = new Map(Object.entries(initial));
  const store = { get: (key, fallback = null) => state.get(key) ?? fallback, set: (key, value) => state.set(key, value) };
  return { ...store, transaction: (change) => change(store) };
}

function runner(stats, gear = [shoes, top]) {
  return { id: 'me', name: '내 러너', stats, gear, strategy: 'closer', isMe: true };
}

for (const cell of [2, 10, 22]) {
  test('칸 ' + cell + ' 공식 대결은 칸 상대 일곱 명과 예상 순위를 쓴다', () => {
    const me = runner(flat(engine.cellLow(cell) + 1));
    const seed = 127;
    const official = true;
    const { entrants, standing } = battleField(engine, { me, cell, course, seed, official });
    assert.equal(entrants.length, 8);
    assert.equal(new Set(entrants.map(({ id }) => id)).size, 8);
    assert.deepEqual(entrants.slice(1), engine.pickLineup({ cell, seed }));
    const roster = engine.cellRoster(cell);
    assert.equal(roster.length, 10);
    for (const option of engine.COURSES) {
      const { standing: actual } = battleField(engine, { me, cell, course: option, seed, official });
      const expected = (r) => engine.expectedTime(r.stats, engine.gearBonus(r.gear).total, option);
      assert.equal(actual.of, 10);
      assert.equal(actual.rank, 1 + roster.filter((r) => expected(r) <= expected(me)).length);
      assert.equal(actual.timeSec, expected(me));
    }
    assert.equal(standing.timeSec, engine.cellStanding(me, cell, course).timeSec);
    assert.equal(engine.battle({ entrants, course, seed }).places.length, 8);
  });
}

test('연습은 연습 상대를 쓰고 칸 안의 예상 순위는 같은 기준으로 비교한다', () => {
  const me = runner(flat(31));
  const { entrants, standing } = battleField(engine, { me, cell: 10, course, seed: 1, official: false });
  assert.deepEqual(entrants.slice(1), engine.makeOpponents({ me, course, seed: 1, count: 7 }));
  assert.equal(standing.of, 10);
});

function race(seed, me = runner(flat(31))) {
  const { entrants } = battleField(engine, { me, cell: 10, course, seed, official: true });
  const input = { entrants, course, seed };
  const rank = engine.battle(input).places.find(({ id }) => id === me.id).rank;
  return { input, rank };
}

test('순위가 같으면 신발 비교 문구가 없다', () => {
  const { input, rank } = race(1);
  const store = memoryStore();
  assert.equal(engine.battleWhatIf(input, { gear: [top] }).rank, rank);
  assert.equal(resultComparison({ engine, store }, input, rank, at), null);
});

test('신발을 뺀 판에서도 다른 장비는 유지하고 순위가 바뀔 때만 문구를 쓴다', () => {
  const { input, rank } = race(5);
  const prior = engine.battleWhatIf(input, { gear: [top] });
  assert.notEqual(prior.rank, rank);
  assert.equal(resultComparison({ engine, store: memoryStore() }, input, rank, at),
    '이 신발이 없었다면 ' + prior.rank + '위였어요.');
});

test('4주 전부터 키운 러너가 그때보다 앞서면 성장 비교를 먼저 보여 준다', () => {
  const { input, rank } = race(1);
  const profile = { joinedAt: '2026-09-20T03:00:00.000Z', growth: { start: flat(1) } };
  const now = '2026-10-23T03:00:00.000Z';
  const store = memoryStore({ profile, runs: [] });
  const ctx = { engine, store, engineOptions: (date) => { assert.equal(date, now); return { profile }; } };
  const stats = engine.displayStats(engine.rebuildBody([], { now, profile }));
  const prior = engine.battleWhatIf(input, { stats });
  assert.ok(prior.rank > rank);
  assert.equal(resultComparison(ctx, input, rank, at), '4주 전의 나였다면 ' + prior.rank + '위였어요.');
});

test('4주 전과 순위가 같은 경우에는 성장 비교 문구가 없다', () => {
  const { input, rank } = race(1, runner(flat(10), []));
  const store = memoryStore({ profile: { joinedAt: '2026-09-20T03:00:00.000Z' } });
  const prior = engine.battleWhatIf(input, { stats: engine.displayStats(engine.newBody()) });
  assert.equal(prior.rank, rank);
  assert.equal(resultComparison({ engine, store }, input, rank, at), null);
});

test('실제 달리기의 칸과 리그 승급 신호를 각각 한 번만 소비한다', () => {
  const days = [0, 2, 4, 6, 7, 9, 11, 13];
  const runs = days.map((day) => ({
    id: 'run-' + day, startedAt: new Date(Date.UTC(2026, 8, 18 + day, 2)).toISOString(),
    durationSec: 2400, distanceM: 5000,
    zones: day % 7 === 2 ? [8, 9, 10, 10, 3] : [12, 22, 5, 1, 0],
    climbM: day % 7 === 4 ? 65 : 10,
  }));
  const store = memoryStore();
  const ctx = { engine, store };
  assert.equal(takePromotion(ctx), null);
  const events = runs.map((run, i) => ({ runId: run.id, ladder: engine.applyRun(null, run, runs.slice(0, i)).ladder }));
  for (const event of [events.find(({ ladder }) => ladder.promoted && !ladder.leagueUp),
    events.find(({ ladder }) => ladder.leagueUp)]) {
    assert.ok(event);
    store.set('app', { lastRun: event });
    assert.deepEqual(takePromotion(ctx),
      { league: engine.leagueOf(event.ladder.cell), leagueUp: event.ladder.leagueUp });
    assert.equal(takePromotion(ctx), null);
  }
  store.set('app', { lastRun: events.find(({ ladder }) => !ladder.promoted) });
  assert.equal(takePromotion(ctx), null);
});

test('저장 형식 2판에서 마지막 달리기의 승급을 엔진으로 다시 확인한다', () => {
  const runs = Array.from({ length: 8 }, (_, i) => ({
    id: 'run-' + i, startedAt: new Date(Date.UTC(2026, 9, 1 + 2 * i, 2)).toISOString(),
    durationSec: 2400, distanceM: 5000, source: 'health', applied: false,
  }));
  const store = memoryStore({ app: { storeVersion: 2 }, runs, wallet: { sweat: 0 } });
  const ctx = { engine, store, engineOptions: () => engineOptions(store.get('profile')) };
  let promotions = 0;
  for (const [index, run] of runs.entries()) {
    const expected = engine.applyRun(null, run, runs.slice(0, index), ctx.engineOptions()).ladder;
    applyRunToStore(store, engine, run.id);
    assert.equal(store.get('app').lastRun.runId, run.id);
    assert.deepEqual(takePromotion(ctx), expected.promoted
      ? { league: engine.leagueOf(expected.cell), leagueUp: expected.leagueUp } : null);
    assert.equal(takePromotion(ctx), null);
    promotions += Number(expected.promoted);
  }
  assert.ok(promotions > 0);
});
