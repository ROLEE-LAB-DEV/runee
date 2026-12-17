// 경제 정리 1차(2026-12-12 사용자 결정, briefs/개발-경제정리-1차.md):
// 땀방울 보유 상한 없앰 · 대결 땀방울 주 15(최근 7일 달린 날 조건은 땀방울에만) · 겹친 선물 장비 자동 정리 · 옷장 비교 기준 · 기록에 낀 장비
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { make as makeWallet, normalize, SWEAT_SAFETY } from '../wallet.js';
import { deliverGift, tidyGiftGear, GEAR_DUPLICATE_SWEAT } from '../gift-grant.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { STARTER_IDS } from '../catalog.js';
import { battleSweatState, gearComparison, recordBattle, weekOf } from '../../game/lib/data.js';
import { swapSeconds } from '../../screens/wardrobe.js';
import { ECONOMY } from '../../copy/economy.js';

function memoryStore(init = {}) {
  let values = structuredClone(init);
  const api = (bag) => ({
    get: (k, fb = null) => (bag[k] === undefined || bag[k] === null ? fb : structuredClone(bag[k])),
    set: (k, v) => { bag[k] = structuredClone(v); return v; },
  });
  return {
    ...api(values),
    get: (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) { const draft = structuredClone(values); const result = fn(api(draft)); values = draft; return result; },
    keys: () => Object.keys(values),
  };
}

const gearItem = (slot, stat, quality, value, grade = 1) => ({ type: 'gear', slot, stat, grade, quality, bonus: { [stat]: value } });
const daily = key => ({ kind: 'daily', key });
const NOW = new Date('2026-12-14T12:00:00+09:00');

// ── 3. 보유 상한 없음 ──
test('땀방울 보유 상한 없음: 받을 때도 불러올 때도 1,500을 넘겨 그대로 쌓이고, 안전선에서만 멈춘다', () => {
  const s = memoryStore({ wallet: { sweat: 1490, sweatRun: 1490, sweatBattle: 0, runSweatEarned: 1490, materials: {} } });
  const wallet = makeWallet(s);
  assert.equal(wallet.earnRun(40, 'run-a'), 40);
  assert.equal(wallet.earnBattle(15), 15);
  assert.equal(wallet.earnGift(5), 5);
  assert.equal(wallet.total(), 1550);
  assert.equal(wallet.isFull(), false);
  // 불러오기(normalize): 옛 저장의 큰 잔액을 자르지 않는다
  assert.equal(normalize({ sweat: 5000, sweatRun: 3000, sweatBattle: 2000 }).sweat, 5000);
  assert.equal(normalize({ sweat: 2400 }).sweat, 2400);
  // 터무니없는 값은 안전선에서 멈춘다
  assert.equal(normalize({ sweatRun: SWEAT_SAFETY * 3, sweatBattle: 10 }).sweat, SWEAT_SAFETY);
  assert.equal(SWEAT_SAFETY, 99_999);
});

// ── 2. 대결 땀방울 주 15 ──
const runAt = (iso, extra = {}) => ({ id: 'r-' + iso, startedAt: iso, durationSec: 1800, distanceM: 5000, source: 'health', applied: true, ...extra });
const ctxOf = s => ({ store: s, engine });

test('대결 땀방울 판정: 이번 주(한국 시간 월~일) 받은 판 수와 최근 7일 달린 날을 함께 센다', () => {
  assert.equal(weekOf('2026-12-14'), '2026-12-14');   // 월요일
  assert.equal(weekOf('2026-12-20'), '2026-12-14');   // 일요일
  assert.equal(weekOf('2026-12-13'), '2026-12-07');
  const at = '2026-12-16T11:00:00.000Z';               // 수요일 저녁(한국 시간)
  const ran = memoryStore({ runs: [runAt('2026-12-12T08:00:00+09:00')], battles: [] });
  assert.deepEqual(battleSweatState(ctxOf(ran), at, 'me'), { week: '2026-12-14', weekPaid: 0, weekOfficial: 0, ranRecently: true, perWeek: 3, perBattle: 5, left: 3 });
  // 마지막 도장 날이 7일보다 앞이면 땀방울만 멈춘다(공식 대결 자체는 이 판정과 상관없다)
  const rested = memoryStore({ runs: [runAt('2026-12-08T08:00:00+09:00')], battles: [] });
  const state = battleSweatState(ctxOf(rested), at, 'me');
  assert.equal(state.ranRecently, false);
  assert.equal(state.left, 0);
  // 걷기·10분 미만은 도장 날이 아니다
  const short = memoryStore({ runs: [runAt('2026-12-15T08:00:00+09:00', { durationSec: 300, distanceM: 900 })], battles: [] });
  assert.equal(battleSweatState(ctxOf(short), at, 'me').ranRecently, false);
});

test('대결 땀방울 횟수는 경기 목록(최근 200개)과 따로 남아, 연습 판이 많아 옛 공식 판이 밀려나도 줄지 않는다', () => {
  const at = '2026-12-16T11:00:00.000Z';
  const s = memoryStore({ runs: [runAt('2026-12-15T08:00:00+09:00')], battleWeek: { week: '2026-12-14', paid: 2 },
    battles: Array.from({ length: 200 }, (_, i) => ({ at: '2026-12-15T10:00:00.000Z', official: false, rewards: { official: false, sweat: 0 }, id: 'p' + i })) });
  assert.equal(battleSweatState(ctxOf(s), at, 'me').weekPaid, 2);
  // 지난주 값은 이번 주에 넘어오지 않는다
  s.set('battleWeek', { week: '2026-12-07', paid: 3 });
  assert.equal(battleSweatState(ctxOf(s), at, 'me').weekPaid, 0);
  // 저장이 없어도 이번 주 경기 목록의 땀방울 판을 센다
  s.set('battles', [{ at: '2026-12-15T10:00:00.000Z', official: true, rewards: { official: true, sweat: 5 } },
    { at: '2026-12-08T10:00:00.000Z', official: true, rewards: { official: true, sweat: 10 } }]);
  assert.equal(battleSweatState(ctxOf(s), at, 'me').weekPaid, 1);
});

test('출발할 때의 판정이 결과 저장·지갑 입금·주간 횟수까지 그대로 이어진다(넷째 판은 0, 쉰 주는 공식 판이어도 0)', () => {
  const me = { id: 'me', name: '나', stats: Object.fromEntries(engine.STAT_KEYS.map(k => [k, 50])), strategy: 'even', gear: [], isMe: true };
  const rival = { id: 'rival', name: '상대', stats: Object.fromEntries(engine.STAT_KEYS.map(k => [k, 50])), strategy: 'even' };
  const s = memoryStore({ runs: [runAt('2026-12-15T08:00:00+09:00')], battles: [], wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0 } });
  const days = ['2026-12-15T10:00:00.000Z', '2026-12-15T10:10:00.000Z', '2026-12-16T10:00:00.000Z', '2026-12-17T10:00:00.000Z'];
  days.forEach((at, i) => {
    const sweat = battleSweatState(ctxOf(s), at, 'me');
    const result = engine.battle({ entrants: [me, rival], course: engine.COURSES[0], seed: 11 + i });
    const history = s.get('battles', []);
    const todayCount = history.filter(r => r.at.slice(0, 10) === at.slice(0, 10) && r.official !== false).length;
    const rewards = engine.battleReward({ result, meId: 'me', todayCount, history, weekPaid: sweat.weekPaid, ranRecently: sweat.ranRecently });
    recordBattle({ store: s, engine, draft: { me, entrants: [me, rival], seed: 11 + i }, result, rewards, history, at, contestId: 'daily', strategy: 'even', todayCount });
  });
  const saved = s.get('battles');
  assert.deepEqual(saved.map(r => r.official), [true, true, true, true], '네 판 모두 공식 판(메달·기록은 그대로)');
  assert.deepEqual(saved.map(r => r.rewards.sweat), [5, 5, 5, 0]);
  assert.equal(s.get('wallet').sweat, 15);
  assert.deepEqual(s.get('battleWeek'), { week: '2026-12-14', paid: 3, played: 4 });
  assert.deepEqual(s.get('trialStats').officialWeeks, { '2026-12-14': 4 }, '1월 시험 숫자: 주당 공식 판 수');
  // 7일 넘게 쉰 뒤의 공식 판: 열려 있고 기록도 남지만 땀방울은 0
  const later = '2026-12-29T10:00:00.000Z';
  const rest = battleSweatState(ctxOf(s), later, 'me');
  assert.equal(rest.ranRecently, false);
  const result = engine.battle({ entrants: [me, rival], course: engine.COURSES[0], seed: 99 });
  const rewards = engine.battleReward({ result, meId: 'me', todayCount: 0, history: s.get('battles'), weekPaid: rest.weekPaid, ranRecently: rest.ranRecently });
  assert.equal(rewards.official, true);
  assert.equal(rewards.sweat, 0);
  assert.equal(rewards.sweatNote, 'rest');
});

// ── 4. 겹친 선물 장비 자동 정리 ──
const baseState = (extra = {}) => ({
  app: { onboarded: true, storeVersion: 3 },
  profile: { userId: 'u-econ', joinedAt: '2026-11-01T00:00:00.000Z' },
  character: { id: 'me', stage: 1, equipped: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' } },
  inventory: STARTER_IDS.map(id => ({ id, got: '2026-11-01T00:00:00.000Z', paid: false })),
  wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0, materials: {} },
  runs: [], gifts: { since: '2026-11-01T00:00:00.000Z', entries: [] },
  ...extra,
});

test('겹친 선물 장비: 같거나 못한 것은 받는 순간 땀방울 5, 더 좋은 것은 남기고 끼고 있던 것이면 갈아 낀다', () => {
  const s = memoryStore(baseState());
  const first = deliverGift(s, daily('2026-11-09'), gearItem('accessory', 'cardio', 'plain', 0.15), 0, 'u', NOW);
  assert.equal(first.itemId, 'gift-daily-2026-11-09');
  s.set('character', { ...s.get('character'), equipped: { ...s.get('character').equipped, accessory: first.itemId } });
  // 같은 품질이 또 오면 땀방울 5
  const same = deliverGift(s, daily('2026-11-10'), gearItem('accessory', 'cardio', 'plain', 0.15), 0, 'u', NOW);
  assert.equal(same.converted, true);
  assert.equal(same.added, GEAR_DUPLICATE_SWEAT);
  assert.equal(same.itemId, null);
  assert.equal(s.get('wallet').sweat, 5);
  // 더 좋은 것이 오면 갈아 끼고 앞의 것을 5로
  const better = deliverGift(s, daily('2026-11-11'), gearItem('accessory', 'cardio', 'select', 0.17), 0, 'u', NOW);
  assert.equal(better.swapped, true);
  assert.equal(better.replaced.count, 1);
  assert.equal(s.get('character').equipped.accessory, 'gift-daily-2026-11-11');
  assert.equal(s.get('wallet').sweat, 10);
  const giftGear = s.get('inventory').filter(e => e.source === 'gift');
  assert.deepEqual(giftGear.map(e => e.id), ['gift-daily-2026-11-11']);
  // 처음 받은 헤어밴드(시작 지급)는 그대로 남는다
  assert.ok(s.get('inventory').some(e => e.id === 'acc-headband'));
  // 같은 선물을 두 번 넣어도 땀방울은 한 번
  const again = deliverGift(s, daily('2026-11-10'), gearItem('accessory', 'cardio', 'plain', 0.15), 0, 'u', NOW);
  assert.equal(again.added, 0);
  assert.equal(s.get('wallet').sweat, 10);
  // 화면 문구는 얻은 쪽을 앞에
  assert.match(ECONOMY.gearSwapped(better.name), /^더 좋은 심폐력형 .+로 바꿔 꼈어요\. 전에 쓰던 건 땀방울 5가 됐어요\.$/);
});

test('겹친 선물 장비: 종류·등급이 다르면 겹침이 아니고, 주간 목표로 고른 장비는 건드리지 않는다', () => {
  const s = memoryStore(baseState({ inventory: [...baseState().inventory, { id: 'shoes-3', got: '2026-11-20T00:00:00.000Z', paid: false, source: 'weekly-goal' }] }));
  deliverGift(s, daily('2026-11-09'), gearItem('shoes', 'tempo', 'plain', 0.3, 1), 0, 'u', NOW);
  deliverGift(s, daily('2026-11-10'), gearItem('shoes', 'sprint', 'plain', 0.3, 1), 0, 'u', NOW);
  deliverGift(s, daily('2026-11-11'), gearItem('shoes', 'tempo', 'plain', 0.4, 2), 0, 'u', NOW);
  const gift = s.get('inventory').filter(e => e.source === 'gift');
  assert.equal(gift.length, 3, '지속력형·스퍼트형·다른 등급은 따로');
  assert.ok(s.get('inventory').some(e => e.id === 'shoes-3' && e.source === 'weekly-goal'));
  assert.equal(s.get('wallet').sweat, 0);
});

test('옛 저장 정리(저장 옮기기 4판): 쌓인 헤어밴드 여덟 개는 가장 좋은 하나와 땀방울 35가 되고, 홈에서 한 번 알려 준다', () => {
  const pile = Array.from({ length: 8 }, (_, i) => ({ id: 'gift-daily-2026-11-' + String(10 + i), from: 'acc-cap', slot: 'accessory', grade: 1,
    quality: i === 5 ? 'select' : i === 2 ? 'fine' : 'plain', stat: 'cardio', bonus: { cardio: i === 5 ? 0.19 : i === 2 ? 0.17 : 0.15 },
    name: '심폐력형 러닝 캡', got: '2026-11-20T00:00:00.000Z', paid: false, source: 'gift', gift: { kind: 'daily', key: '2026-11-' + (10 + i) } }));
  const init = baseState({ inventory: [...baseState().inventory, ...pile], character: { id: 'me', stage: 1, equipped: { shoes: 'shoes-1', top: 'top-1', accessory: pile[0].id } } });
  const direct = memoryStore(init);
  assert.deepEqual(tidyGiftGear(direct), { count: 7, sweat: 35 });
  assert.equal(direct.get('character').equipped.accessory, pile[5].id, '끼고 있던 것을 정리하면 남긴 것을 낀다');
  assert.deepEqual(tidyGiftGear(direct), { count: 0, sweat: 0 }, '두 번 정리해도 같다');

  const s = memoryStore(init);
  assert.equal(migrate(s, engine, { now: NOW }), true);
  assert.equal(s.get('app').storeVersion, STORE_VERSION);
  assert.deepEqual(s.get('app').bagTidy, { count: 7, sweat: 35 });
  assert.equal(s.get('wallet').sweat, 35);
  assert.equal(ECONOMY.bagTidied(7, 35), '가방에 겹쳐 있던 선물 장비 7개를 정리했어요. 같은 장비는 가장 좋은 것만 남기고, 나머지는 땀방울 35로 바꿨어요.');
  assert.match(ECONOMY.bagTidied(2, 10), /땀방울 10으로 바꿨어요/);
  // 정리할 것이 없으면 알림도 없다
  const clean = memoryStore(baseState());
  migrate(clean, engine, { now: NOW });
  assert.equal(clean.get('app').bagTidy, undefined);
});

// ── 5. 옷장·결과 화면 비교 ──
test('옷장 비교: 끼지 않은 장비는 맨몸이 아니라 지금 낀 조합에서 바꿨을 때의 차이', () => {
  const stats = Object.fromEntries(engine.STAT_KEYS.map(k => [k, 40]));
  const current = [{ id: 'a', slot: 'shoes', bonus: { tempo: 0.4 } }, { id: 'b', slot: 'top', bonus: { endurance: 0.3 } }];
  const candidate = [{ id: 'c', slot: 'shoes', bonus: { tempo: 0.42 } }, current[1]];
  const swap = swapSeconds(engine, stats, current, candidate);
  const fromBare = engine.gearTimeDelta(stats, candidate, 'river-5k').seconds;
  assert.ok(swap < 0 && swap > -0.2, `바꿔 끼는 차이는 작다: ${swap}`);
  assert.ok(fromBare < swap * 5, `맨몸 대비(${fromBare})는 훨씬 크게 보인다 — 예전 화면이 부풀렸던 값`);
  assert.equal(swapSeconds(engine, stats, current, current), 0);
});

test('결과 화면 장비 비교: 메달·신발만이 아니라 옷·소품·펫·배지도 본다', () => {
  const stats = Object.fromEntries(engine.STAT_KEYS.map(k => [k, 50]));
  const me = { id: 'me', name: '나', stats, strategy: 'even', isMe: true, gear: [{ id: 't', slot: 'top', bonus: { endurance: 1 } }] };
  const rival = { id: 'x', name: '상대', stats: { ...stats, endurance: 50.4 }, strategy: 'even' };
  const input = { entrants: [me, rival], course: engine.COURSES[0], seed: 3, luck: 0 };
  const rank = engine.battle(input).places.find(p => p.id === 'me').rank;
  assert.equal(rank, 1);
  assert.equal(gearComparison(engine, input, rank), '이 옷이 없었다면 2위였을 거예요.');
  const withPet = { ...input, entrants: [{ ...me, gear: [{ id: 'p', slot: 'pet', bonus: { endurance: 1 } }] }, rival] };
  assert.equal(gearComparison(engine, withPet, 1), '함께 달린 친구가 없었다면 2위였을 거예요.');
});

// ── 6. 선물 칸 확률 ──
test('선물 장비 칸 확률은 합이 100%이고 액세서리 쪽이 줄었다. 실제로 굴려도 비율이 맞다', () => {
  const slot = engine.GIFT.slot;
  assert.equal(Math.round((slot.shoes + slot.top + slot.accessory) * 1000), 1000);
  assert.ok(slot.accessory < 1 / 3 && slot.shoes > 1 / 3 && slot.top > 1 / 3);
  assert.deepEqual(engine.giftOdds('daily').slot, { shoes: 0.4, top: 0.4, accessory: 0.2 });
  const count = { shoes: 0, top: 0, accessory: 0 };
  for (let i = 0; i < 3000; i++) count[engine.rollGift({ userId: 'u' + i, kind: 'weekly', key: '2026-12-14' }).items[0].slot]++;
  assert.ok(Math.abs(count.accessory / 3000 - 0.2) < 0.03, JSON.stringify(count));
  // 품질 덤은 절반(운 ±0.3% 재측정 결과)
  assert.deepEqual(engine.GIFT.qualityBonus.shoes, { plain: 0, fine: 0.02, select: 0.04 });
  assert.deepEqual(engine.GIFT.qualityBonus.accessory, { plain: 0, fine: 0.01, select: 0.02 });
});
