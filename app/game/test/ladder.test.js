import assert from 'node:assert/strict';
import test from 'node:test';
import { applyRunToStore } from '../../core/app.js';
import { engineOptions } from '../../core/growth-profile.js';
import * as engine from '../../../engine/index.js';
import { battleField, comparisonRuns, resultComparison, rivalTrend, takePromotion } from '../lib/data.js';

test('4주 전 비교는 가입한 날 한국 0시부터 가능하다', () => {
  const values = { profile: { joinedAt: '2026-11-01T12:00:00+09:00' }, runs: [] };
  const store = { get: key => values[key] };
  assert.equal(comparisonRuns(store, '2026-11-29T10:00:00+09:00').hadRunner, true);
  assert.equal(comparisonRuns(store, '2026-11-28T23:50:00+09:00').hadRunner, false);
});
import * as contestLog from '../../core/contest-log.js';
import * as medals from '../../core/medals.js';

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
    const store = memoryStore();
    const { entrants, standing, rival } = battleField(engine, { me, cell, course, seed, official, store });
    assert.equal(entrants.length, 8);
    assert.equal(new Set(entrants.map(({ id }) => id)).size, 8);
    assert.equal(rival.id, standing.next?.id ?? standing.runners[0].id);
    assert.deepEqual(entrants.slice(1), engine.pickLineup({ cell, seed, rivalId: rival.id }));
    const roster = engine.cellRoster(cell);
    assert.equal(roster.length, 10);
    for (const option of engine.COURSES) {
      const next = battleField(engine, { me, cell, course: option, seed: seed + 1, official, store });
      const { standing: actual } = next;
      assert.equal(next.rival.id, rival.id);
      assert.ok(next.entrants.some(entrant => entrant.id === rival.id));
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
  const { entrants } = battleField(engine, { me, cell: 10, course, seed, official: true, store: memoryStore() });
  const input = { entrants, course, seed };
  const place = engine.battle(input).places.find(({ id }) => id === me.id);
  return { input, place, rank: place.rank };
}

// 시드는 엔진 3.2(2026-12-13 상성 다시 맞추기)에서 다시 골랐다: 4는 신발을 빼도 순위가 같고, 4주 전 몸이면 순위가 뒤진다.
test('순위가 같으면 신발 비교 문구가 없다', () => {
  const { input, place, rank } = race(4);
  const store = memoryStore();
  assert.equal(engine.battleWhatIf(input, { gear: [top] }).rank, rank);
  assert.equal(resultComparison({ engine, store }, input, place, at), null);
});

test('신발을 뺀 판에서도 다른 장비는 유지하고, 빼서 순위가 나빠질 때만 문구를 쓴다', () => {
  // 엔진 3.1까지는 신발을 빼면 오히려 순위가 오르는 시드(5)가 있었다(대결의 무작위 흐름 때문). 3.2에서는 1~60 시드에 그런 판이 없어,
  // "빼서 순위가 좋아지면 문구 없음"은 아래 '장비를 뺀 쪽 순위가 더 좋거나 같으면…' 시험(가짜 엔진)이 맡는다.
  const better = [...Array(60).keys()].map(seed => race(seed + 1)).find(r => engine.battleWhatIf(r.input, { gear: [top] }).rank < r.rank);
  if (better) assert.equal(resultComparison({ engine, store: memoryStore() }, better.input, better.place, at), null);
  const worse = [...Array(40).keys()].map(seed => race(seed + 1)).find(r => engine.battleWhatIf(r.input, { gear: [top] }).rank > r.rank);
  assert.ok(worse, '신발을 빼면 순위가 나빠지는 시드가 있다');
  assert.equal(resultComparison({ engine, store: memoryStore() }, worse.input, worse.place, at),
    '이 신발이 없었다면 ' + engine.battleWhatIf(worse.input, { gear: [top] }).rank + '위였을 거예요.');
});

test('4주 전부터 키운 러너가 그때보다 앞서면 성장 비교를 먼저 보여 준다', () => {
  const { input, place, rank } = race(4);
  const profile = { joinedAt: '2026-09-20T03:00:00.000Z', growth: { start: flat(1) } };
  const now = '2026-10-23T03:00:00.000Z';
  const store = memoryStore({ profile, runs: [] });
  const ctx = { engine, store, engineOptions: (date) => { assert.equal(date, now); return { profile }; } };
  const stats = engine.displayStats(engine.rebuildBody([], { now, profile }));
  const prior = engine.battleWhatIf(input, { stats });
  assert.ok(prior.rank > rank);
  assert.equal(resultComparison(ctx, input, place, at), '4주 전의 나였다면 ' + prior.rank + '위였을 거예요.');
});

test('장비를 뺀 쪽 순위가 더 좋거나 같으면 장비 문구를 띄우지 않는다(2026-12-07)', () => {
  const { input, place, rank } = race(5);
  for (const better of [rank - 1, rank]) {
    const stub = { ...engine, battleWhatIf: (i, o) => (o.gear ? { rank: better, timeSec: place.timeSec } : engine.battleWhatIf(i, o)) };
    assert.equal(resultComparison({ engine: stub, store: memoryStore() }, input, place, at), null);
  }
});

test('장비가 순위를 지킨 날은 장비 문구를 앞에, 4주 전 비교를 뒤에 함께 보여 준다(2026-12-07)', () => {
  const { input, place, rank } = race(1);
  const profile = { joinedAt: '2026-09-20T03:00:00.000Z', growth: { start: flat(1) } };
  const now = '2026-10-23T03:00:00.000Z';
  const store = memoryStore({ profile, runs: [] });
  const stub = { ...engine, battleWhatIf: (i, o) => (o.gear ? { rank: rank + 2, timeSec: place.timeSec + 30 } : engine.battleWhatIf(i, o)) };
  const ctx = { engine: stub, store, engineOptions: () => ({ profile }) };
  const prior = engine.battleWhatIf(input, { stats: engine.displayStats(engine.rebuildBody([], { now, profile })) });
  assert.ok(prior.rank > rank);
  assert.equal(resultComparison(ctx, input, place, at),
    '이 신발이 없었다면 ' + (rank + 2) + '위였을 거예요. 4주 전의 나였다면 ' + prior.rank + '위였을 거예요.');
});

test('4주 전과 순위가 같으면 빨라진 초만 표시한다', () => {
  const store = memoryStore({ profile: { joinedAt: '2026-09-20T03:00:00.000Z' } });
  for (const [stat, faster] of [[10, false], [12, true], [9, false]]) {
    const { input, place, rank } = race(1, runner(flat(stat), []));
    const prior = engine.battleWhatIf(input, { stats: engine.displayStats(engine.newBody()) });
    assert.equal(prior.rank, rank);
    const seconds = Math.round((prior.timeSec - place.timeSec) * 10) / 10;
    assert.equal(resultComparison({ engine, store }, input, place, at), faster ? `4주 전의 나보다 ${seconds}초 빨랐어요.` : null);
  }
});

test('예전 공식 기록의 시간은 복원하고 같은 코스와 라이벌의 공식 경기만 비교한다', () => {
  const battle = (id, courseId, time, gapSec, official = true) => ({
    id: `race-${id}`, at: `2026-11-${10 + id}T00:00:00Z`, place: 4, of: 8, meId: 'me', official,
    course: { id: courseId }, places: [{ id: 'me', timeSec: time }], standing: { cell: 10, ahead: 3, of: 10 },
    rival: { id: 'runner-10-1', gapSec },
  });
  const battles = [battle(1, course.id, 1500, 18), battle(2, course.id, 1450, 11), battle(3, course.id, 1400, 5, false), battle(4, 'hill-5k', 1503, 16)];
  const old = contestLog.toLogEntry(battles[0]);
  old.result = { noGearRank: null };
  const store = memoryStore({ battles, contestLog: [old] });
  assert.equal(contestLog.sync(store), 3);
  const log = store.get('contestLog');
  assert.equal(log[0].result.timeSec, 1500);
  assert.equal(log[2].result.timeSec, null);
  assert.equal(log[0].result.standing.ahead, 3);
  assert.equal(contestLog.summarize(log).byCourse[course.id].bestTimeSec, 1450);
  assert.deepEqual(rivalTrend(log, 'runner-10-1', course.id), [18, 11]);
  assert.equal(contestLog.sync(store), 0);
});

test('예전에 배지 10개 보상을 받은 계정에 한정 스킨을 한 번만 더한다', () => {
  const earned = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`badge-${i}`, { at }]));
  const collection = Object.fromEntries([3, 6, 10].map(count => [count, { at }]));
  const store = memoryStore({ badges: { earned }, medals: { collection } });
  assert.equal(medals.grantCollection(store, engine, { now: at })[0]?.skin.id, medals.COLLECTION_SKIN.id);
  assert.deepEqual(medals.grantCollection(store, engine, { now: at }), []);
  assert.deepEqual(store.get('inventory').map(item => item.id), [medals.COLLECTION_SKIN.id]);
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
  for (const run of runs.slice(0, 2)) applyRunToStore(store, engine, run.id);
  const first = takePromotion(ctx);
  assert.deepEqual([first.from.cell, first.to.cell], [0, cellOf()]);
  assert.equal(takePromotion(ctx), null);
  const start = cellOf();
  // 엔진 2.7의 속도 기준 부하로 세 번째부터 다섯 번째 기록까지 두 칸 오른다.
  for (const run of runs.slice(2, 5)) applyRunToStore(store, engine, run.id);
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
  const changes = runs.slice(5).map(run => applyRunToStore(store, engine, run.id).ladder);
  const up = takePromotion(ctx);
  assert.equal(up.from.cell, end);
  assert.equal(up.leagueUp, true);
  assert.equal(changes.filter(change => change.leagueUp).length, 1);
  assert.ok(changes.some(change => change.promoted && change.cell === up.to.cell));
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
