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
    '이 신발이 없었다면 ' + prior.rank + '위였을 거예요.');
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
  assert.equal(resultComparison(ctx, input, rank, at), '4주 전의 나였다면 ' + prior.rank + '위였을 거예요.');
});

test('4주 전과 순위가 같은 경우에는 성장 비교 문구가 없다', () => {
  const { input, rank } = race(1, runner(flat(10), []));
  const store = memoryStore({ profile: { joinedAt: '2026-09-20T03:00:00.000Z' } });
  const prior = engine.battleWhatIf(input, { stats: engine.displayStats(engine.newBody()) });
  assert.equal(prior.rank, rank);
  assert.equal(resultComparison({ engine, store }, input, rank, at), null);
});

// 본기지 결정(11-20): 승급은 놓치지 않고 한 번에 모아 보여 준다(core/ladder-seen.js).
test('세 번 연속 반영해 두 칸 오른 뒤 열면 승급을 한 번만, 마지막으로 본 칸부터 지금 칸까지 보인다', () => {
  const runs = Array.from({ length: 8 }, (_, i) => ({
    id: 'run-' + i, startedAt: new Date(Date.UTC(2026, 9, 1 + 2 * i, 2)).toISOString(),
    durationSec: 2400, distanceM: 5000, source: 'health', applied: false,
  }));
  const store = memoryStore({ app: { storeVersion: 2, onboarded: true }, runs, wallet: { sweat: 0 }, body: engine.newBody() });
  const ctx = { engine, store, engineOptions: () => engineOptions(store.get('profile')) };
  const cellOf = () => engine.cellOf(store.get('body').peakPower);
  assert.equal(takePromotion(ctx), null);
  for (const run of runs.slice(0, 3)) applyRunToStore(store, engine, run.id);
  const first = takePromotion(ctx);              // 첫 세 번: 칸 0 → 1
  assert.deepEqual([first.from.cell, first.to.cell], [0, cellOf()]);
  assert.equal(takePromotion(ctx), null);
  const start = cellOf();
  for (const run of runs.slice(3, 6)) applyRunToStore(store, engine, run.id);   // 대결 화면을 열지 않고 세 번
  const end = cellOf();
  assert.equal(end - start, 2, '시험 자료는 세 번에 두 칸 오른다');
  const promo = takePromotion(ctx);
  assert.equal(promo.from.cell, start);
  assert.equal(promo.to.cell, end);
  assert.equal(promo.steps, 2);
  assert.deepEqual(promo.league, engine.leagueOf(end));
  assert.equal(promo.leagueUp, engine.leagueOf(start).league !== engine.leagueOf(end).league);
  assert.equal(takePromotion(ctx), null);        // 한 번만
  assert.equal(store.get('ladder').seen.cell, end);
  // 리그가 바뀌는 승급도 같은 길로
  for (const run of runs.slice(6)) applyRunToStore(store, engine, run.id);
  const up = takePromotion(ctx);
  assert.equal(up.from.cell, end);
  assert.equal(up.leagueUp, true);
  assert.equal(takePromotion(ctx), null);
});

test('승급 기억이 없는 옛 자료는 지금 칸을 본 것으로 시작하고, 반영 사이에 덮어쓰지 않는다', async () => {
  const ladderSeen = await import('../../core/ladder-seen.js');
  const runs = Array.from({ length: 6 }, (_, i) => ({ id: 'r' + i, startedAt: new Date(Date.UTC(2026, 9, 1 + 2 * i, 2)).toISOString(), durationSec: 2400, distanceM: 5000, source: 'health', applied: true }));
  const body = engine.rebuildBody(runs.slice(0, 3));
  const store = memoryStore({ body });
  assert.equal(ladderSeen.pending(store, engine), null);   // 기억 없음 → 보이지 않음
  ladderSeen.ensureSeen(store, engine);
  assert.equal(store.get('ladder').seen.cell, engine.cellOf(body.peakPower));
  store.set('body', engine.rebuildBody(runs));
  ladderSeen.ensureSeen(store, engine);                    // 이미 있으면 그대로
  assert.equal(store.get('ladder').seen.cell, engine.cellOf(body.peakPower));
  assert.ok(ladderSeen.pending(store, engine).steps >= 1);
  // 내려가지 않는다: 확인한 뒤 몸이 낮아져도 seen은 그대로
  ladderSeen.acknowledge(store, engine);
  const seen = store.get('ladder').seen.cell;
  store.set('body', body);
  ladderSeen.acknowledge(store, engine);
  assert.equal(store.get('ladder').seen.cell, seen);
  assert.equal(ladderSeen.pending(store, engine), null);
});
