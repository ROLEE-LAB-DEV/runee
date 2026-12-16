import assert from 'node:assert/strict';
import test from 'node:test';
import * as engine from '../../../engine/index.js';
import { readFileSync } from 'node:fs';
import { battleField, recentTips, recordBattle, settlingFor } from '../lib/data.js';
import * as data from '../lib/data.js';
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

test('다음 작전은 기록에 남고, 경기 전 예상 순위는 적지 않는다(2026-12-16 원칙 17)', () => {
  const cell = 6;
  const me = { id: 'me', name: '나', stats: flat(engine.cellLow(cell) + 1), gear: [], strategy: 'even', isMe: true };
  const store = memoryStore();
  const field = battleField(engine, { me, cell, course, seed: 21, official: true, store });
  const draft = { me, cell, seed: 21, ...field };
  const result = engine.battle({ entrants: draft.entrants, course, seed: 21, luck: draft.luck });
  const rewards = engine.battleReward({ result, meId: 'me', todayCount: 0, history: [] });
  draft.tip = { key: 'late', text: '…' };
  recordBattle({ store, engine, draft, result, rewards, history: [], at: '2027-02-11T10:00:00.000Z', contestId: 'daily', strategy: 'even', todayCount: 0 });
  const [saved] = store.get('battles');
  assert.equal('forecast' in saved.standing, false);
  assert.deepEqual(saved.standing, { cell, ahead: draft.standing.ahead, of: draft.standing.of });
  assert.equal(saved.tipKey, 'late');
  assert.deepEqual(recentTips(store.get('battles'), 'me'), ['late']);
});

test('경기 전 예상 순위·추천 작전은 출전·작전·결과 화면 어디에도 없다(2026-12-16 원칙 17)', () => {
  for (const key of ['forecast', 'forecastPending', 'planRange', 'forecastResult', 'rankRange', 'aheadCount', 'standing', 'leagueCompare']) {
    assert.equal(key in competition, false, key);
  }
  assert.equal('forecastFor' in data, false);
  const game = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
  const result = readFileSync(new URL('../lib/result.js', import.meta.url), 'utf8');
  assert.doesNotMatch(game, /forecastPlan\(|planAdvice|badge\('추천'\)|forecastUsed/);   // 미리 달려 보는 계산도 부르지 않는다
  assert.doesNotMatch(result, /forecast/);   // 옛 기록에 forecast가 있어도 읽지 않는다
  for (const text of [competition.settling]) {
    assert.doesNotMatch(text, /측정|부상|위험|근력|상점|결제/);
    assert.doesNotMatch(text, /[·→():]|칸/);   // 사람이 하는 말로(2026-12-12 본기지)
    assert.match(text, /요[.!]$/);
  }
});

test('"능력치와 장비로 겨뤄요"와 땀방울 규칙은 대회 탭 카드에만 한 번 둔다(2026-12-16 원칙 17)', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const contests = read('../../screens/contests.js');
  assert.equal(contests.split('능력치와 장비로 겨뤄요').length - 1, 1);
  assert.doesNotMatch(read('../../screens/home.js'), /능력치와 장비로 겨뤄요/);
  assert.doesNotMatch(read('../index.js'), /장착한 장비'\)|weekSweatFresh/);
  assert.equal('weekSweatFresh' in competition, false);
});
