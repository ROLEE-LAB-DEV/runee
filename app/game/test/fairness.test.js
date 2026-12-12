import assert from 'node:assert/strict';
import test from 'node:test';
import * as engine from '../../../engine/index.js';
import { battleField, forecastFor, recentTips, recordBattle, settlingFor } from '../lib/data.js';
import { competition } from '../../copy/competition.js';

// 2026-12-12 대결 공정감(briefs/개발-대결공정감-평소기준.md): 승급 직후 상대, 경기 전 예상, 다음 작전 기록.
const flat = (n) => Object.fromEntries(engine.STAT_KEYS.map((key) => [key, n]));
const course = engine.COURSES[0];
function memoryStore(initial = {}) {
  const state = new Map(Object.entries(initial));
  const store = { get: (key, fallback = null) => state.get(key) ?? fallback, set: (key, value) => state.set(key, value) };
  return { ...store, transaction: (change) => change(store) };
}
const record = (cell, at, extra = {}) => ({ at, official: true, meId: 'me', standing: { cell, ahead: 0, of: 10 }, ...extra });

test('승급 직후: 아래 칸에서 치른 공식 경기가 있고 지금 칸에서 세 판 전까지만', () => {
  assert.equal(settlingFor([], 'me', 5), false);                                        // 처음 대결
  assert.equal(settlingFor([record(5, '2027-02-10T10:00:00Z')], 'me', 5), false);        // 아래 칸 기록 없음
  const lower = record(4, '2027-02-10T10:00:00Z');
  assert.equal(settlingFor([lower], 'me', 5), true);
  const one = [lower, record(5, '2027-02-11T10:00:00Z'), record(5, '2027-02-11T10:01:00Z')];
  assert.equal(settlingFor(one, 'me', 5), true);
  assert.equal(settlingFor([...one, record(5, '2027-02-11T10:02:00Z')], 'me', 5), false);
  assert.equal(settlingFor([lower, record(5, '2027-02-11T10:00:00Z', { official: false })], 'me', 5), true);   // 연습은 세지 않음
  assert.equal(settlingFor([{ ...lower, meId: 'other' }], 'me', 5), false);   // 다른 캐릭터의 기록은 빼고
  assert.equal(settlingFor([{ ...lower, meId: undefined }], 'me', 5), true);  // meId 없는 옛 기록은 내 것으로 본다
  assert.equal(settlingFor([lower], 'me', 0), false);
});

test('공식 대결 준비: 승급 직후면 섞은 상대, 리그 대결 운의 폭을 함께 넘긴다', () => {
  const cell = 6;
  const me = { id: 'me', name: '나', stats: flat(engine.cellLow(cell) + 0.1), gear: [], strategy: 'even', isMe: true };
  const store = memoryStore({ battles: [record(cell - 1, '2027-02-10T10:00:00Z')] });
  const field = battleField(engine, { me, cell, course, seed: 9, official: true, store });
  assert.equal(field.settling, true);
  assert.equal(field.luck, engine.LUCK.league);
  assert.deepEqual(field.entrants.slice(1), engine.pickLineup({ cell, seed: 9, rivalId: field.rival.id, settling: true }));
  assert.ok(field.entrants.some((runner) => runner.cell === cell - 1));
  const normal = battleField(engine, { me, cell, course, seed: 9, official: true, store: memoryStore() });
  assert.equal(normal.settling, false);
  assert.ok(normal.entrants.slice(1).every((runner) => runner.cell === cell));
  const practice = battleField(engine, { me, cell, course, seed: 9, official: false, store });
  const middle = { ...me, stats: flat(engine.cellLow(cell) + 1.5) };   // 칸의 위쪽 절반이면 승급 직후라도 보통 상대
  assert.equal(battleField(engine, { me: middle, cell, course, seed: 9, official: true, store }).settling, false);
  assert.equal(practice.settling, false);
});

test('경기 전 예상과 다음 작전이 기록에 남고, 지난 기록 화면은 "보통 a~b위"로 읽는다', () => {
  const cell = 6;
  const me = { id: 'me', name: '나', stats: flat(engine.cellLow(cell) + 1), gear: [], strategy: 'even', isMe: true };
  const store = memoryStore();
  const field = battleField(engine, { me, cell, course, seed: 21, official: true, store });
  const draft = { me, cell, seed: 21, ...field };
  const plan = forecastFor(engine, draft, course, 'even');
  assert.ok(plan.low >= 1 && plan.high <= 8 && plan.low <= plan.high);
  const result = engine.battle({ entrants: draft.entrants, course, seed: 21, luck: draft.luck });
  const rewards = engine.battleReward({ result, meId: 'me', todayCount: 0, history: [] });
  draft.forecastUsed = plan;
  draft.tip = { key: 'late', text: '…' };
  recordBattle({ store, engine, draft, result, rewards, history: [], at: '2027-02-11T10:00:00.000Z', contestId: 'daily', strategy: 'even', todayCount: 0 });
  const [saved] = store.get('battles');
  assert.deepEqual(saved.standing.forecast, { low: plan.low, high: plan.high, strategy: 'even' });
  assert.equal(saved.tipKey, 'late');
  assert.deepEqual(recentTips(store.get('battles'), 'me'), ['late']);
  assert.equal(competition.aheadCount(saved.standing), '경기 전에는 보통 ' + competition.rankRange(plan) + '쯤으로 봤어요.');
  assert.equal(competition.aheadCount({ ahead: 3, of: 10 }), '내 리그 10명 기준 · 3명보다 빠른 예상 기록');   // 옛 기록
});

test('예상 문구: 범위·결과 비교·승급 직후 안내', () => {
  assert.equal(competition.rankRange({ low: 3, high: 5 }), '3~5위');
  assert.equal(competition.rankRange({ low: 8, high: 8 }), '8위');
  assert.equal(competition.forecast({ low: 3, high: 5, runs: 32, rivals: 7 }), '이번 상대 7명과 미리 32번 달려 보니 보통 3~5위쯤 했어요.');
  assert.equal(competition.planRange({ low: 3, high: 5 }), '이 작전이면 보통 3~5위쯤 해요.');
  assert.equal(competition.forecastResult(2, { low: 3, high: 5 }), '미리 달려 볼 때는 보통 3~5위쯤이었는데, 그보다 잘 달렸어요!');
  assert.equal(competition.forecastResult(4, { low: 3, high: 5 }), '미리 달려 본 대로 3~5위 안에 들었어요.');
  assert.equal(competition.forecastResult(7, { low: 3, high: 5 }), '미리 달려 볼 때는 보통 3~5위쯤이었는데, 이번엔 2계단 아래로 들어왔어요.');
  const spoken = [competition.forecastPending, competition.settling, competition.settlingLineup, competition.planRange({ low: 1, high: 2 }),
    competition.forecast({ low: 1, high: 2, runs: 32, rivals: 7 }), competition.forecastResult(1, { low: 2, high: 3 }), competition.aheadCount({ forecast: { low: 2, high: 3 } })];
  for (const text of spoken) {
    assert.doesNotMatch(text, /측정|부상|위험|근력|상점|결제/);
    assert.doesNotMatch(text, /[·→():]|칸/);   // 사람이 하는 말로(2026-12-12 본기지): 가운뎃점·화살표·괄호·쌍점·설계 낱말 없이
    assert.match(text, /요[.!]$/);
  }
});
