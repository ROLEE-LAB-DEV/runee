// 경제 정리 2차(2026-12-13, briefs/개발-경제정리-2차.md):
// 주간 목표 사다리 12·16·20(확정 품질 고르기) · 함께 달린 신발(km·기념·은퇴 선반) · 상점 칸 접기 · 대결 기록 줄여 적기 · 쉬는 중 "4주 전과 지금"
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as goalsLib from '../goals.js';
import { make as makeGoals, LADDER, ladderGear, ownsQuality, rewardCounts } from '../goals.js';
import { goalLadder, GOAL_LADDER_ON } from '../features.js';
import { deliverGift, tidyGiftGear } from '../gift-grant.js';
import { ITEMS, SHOP, itemById } from '../catalog.js';
import { carryShoeKm, onShelf, RETIRE_KM, shelve, shoeKm, shoeKmMap, shoeMark, shoeMarkOn, unshelve } from '../shoe-km.js';
import { FOLDS, foldOf, foldsToOpen } from '../../screens/shop.js';
import { compactBattle, battleField, recordBattle, rewardHistory } from '../../game/lib/data.js';
import { toLogEntry } from '../contest-log.js';
import { comparisonRest } from '../../run/lib/rest-line.js';
import { competition } from '../../copy/competition.js';
import { LADDER_TEXT, SHOE_KM, SHOP_FOLD } from '../../copy/economy.js';
import { FRAMES } from '../../run/lib/skins.js';

function memoryStore(init = {}) {
  let values = structuredClone(init);
  const api = bag => ({
    get: (k, fb = null) => (bag[k] === undefined || bag[k] === null ? fb : structuredClone(bag[k])),
    set: (k, v) => { bag[k] = structuredClone(v); return v; },
  });
  return {
    get: (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) { const draft = structuredClone(values); const result = fn(api(draft)); values = draft; return result; },
    keys: () => Object.keys(values),
  };
}
const goalsAt = (achieved, extra = {}) => ({ target: { type: 'days', n: 3 }, startedWeek: '2026-09-07', settled: [], achieved, pending: [], picks: [], swapWeek: null, ...extra });
const ladderStore = (achieved, extra = {}) => memoryStore({ dev: { goalLadder: true }, goals: goalsAt(achieved), inventory: [], wallet: { sweat: 0, materials: {} }, ...extra });
const make = s => makeGoals(s, null, { onLadderGear: draft => tidyGiftGear(draft) });

// ── 1. 사다리 ──
test('사다리는 출시 판부터 켜져 있다(2026-12-13 결정): 12·16·20번째가 보상 번호에 더해진다', () => {
  assert.equal(GOAL_LADDER_ON, true);
  assert.equal(goalLadder(memoryStore({})), true);
  assert.equal(goalLadder(memoryStore({ dev: { goalLadder: false } })), true);
  assert.deepEqual(rewardCounts(false), [1, 2, 3, 4, 6, 8]);
  assert.deepEqual(rewardCounts(true), [1, 2, 3, 4, 6, 8, 12, 16, 20]);
  // 개발 표시가 없는 보통 저장소도 12번째에 닿으면 대기 목록에 넣는다
  const plain = memoryStore({ goals: goalsAt(12), inventory: [], wallet: { sweat: 0, materials: {} } });
  make(plain).status([]);
  assert.deepEqual(plain.get('goals').pending.map(p => p.no), [12]);
});

test('사다리 12·16·20: 닿으면 대기에 넣고, 스위치를 나중에 켠 사람도 지난 칸을 한 번씩 받는다', () => {
  const s = ladderStore(17);
  const goals = make(s);
  goals.status([]);
  const pending = s.get('goals').pending;
  assert.deepEqual(pending.map(p => [p.no, p.quality, p.slots.join('+')]), [[12, 'fine', 'shoes'], [16, 'fine', 'top']]);
  goals.status([]);   // 두 번 불러도 같은 칸을 또 넣지 않는다
  assert.equal(s.get('goals').pending.length, 2);
  assert.equal(LADDER.find(step => step.no === 20).quality, 'select');
  // 정산으로 20번째에 닿을 때도 들어간다(무작위 없음)
  const w = memoryStore({ dev: { goalLadder: true }, goals: { ...goalsAt(19), startedWeek: '2026-11-30', settled: [] }, inventory: [], wallet: {} });
  const runs = ['2026-12-01', '2026-12-03', '2026-12-05'].map(d => ({ id: d, startedAt: d + 'T11:00:00.000Z', durationSec: 1800, distanceM: 5000, source: 'health', applied: true }));
  assert.equal(make(w).settle(runs, new Date('2026-12-09T12:00:00+09:00')), 1);
  const twenty = w.get('goals').pending.find(p => p.no === 20);
  assert.deepEqual(twenty.slots, ['shoes', 'top', 'accessory']);
  assert.equal(twenty.ladder, true);
});

test('사다리 고르기: 칸마다 템포 종류가 하나씩, 수치는 선물과 같은 셈(우수 신발 0.42, 특선 액세서리 0.22), 레이스 등급은 없다', () => {
  const s = ladderStore(20);
  const goals = make(s);
  goals.status([]);
  const [twelve, , twenty] = s.get('goals').pending;
  const shoes = goals.options(twelve, ITEMS);
  assert.deepEqual(shoes.map(o => [o.slot, o.stat, o.bonus[o.stat], o.quality]), [['shoes', 'tempo', 0.42, 'fine'], ['shoes', 'sprint', 0.42, 'fine']]);
  assert.ok(shoes.every(o => o.grade === 2 && o.name && o.name.includes('러닝화') && !o.owned));
  const all = goals.options(twenty, ITEMS);
  assert.equal(all.length, 5);   // 신발 2 + 의류 2 + 액세서리 1
  assert.equal(all.find(o => o.slot === 'accessory').bonus.cardio, 0.22);
  assert.equal(all.find(o => o.slot === 'top' && o.stat === 'endurance').bonus.endurance, 0.34);
  assert.ok(all.every(o => o.grade === 2));
  // 고르면 고른 그대로 보관함에 들어가고, 정리 대상(선물 장비)이 아니다
  assert.deepEqual(goals.choose(12, shoes[1]), { itemId: 'ladder-12-shoes-sprint' });
  const got = s.get('inventory').find(e => e.id === 'ladder-12-shoes-sprint');
  assert.equal(got.source, 'goal-ladder');
  assert.deepEqual(got.bonus, { sprint: 0.42 });
  assert.equal(got.name, '스퍼트형 반발 러닝화');
  assert.equal(got.baseName, undefined);
  const pick = s.get('goals').picks.find(p => p.no === 12);
  assert.equal(pick.ladder, true);
  // 사다리로 받은 장비는 "종류 바꾸기"로 바뀌지 않는다
  assert.equal(goals.swap('ladder-12-shoes-sprint', ITEMS.find(i => i.id === 'shoes-4')), false);
  // 4·6·8번째 고르기의 "이미 고른 칸"에 사다리 고르기가 섞이지 않는다
  const opts = goals.options({ no: 8, grade: 2 }, ITEMS);
  assert.ok(opts.some(i => i.slot === 'shoes'));
});

test('사다리: 같은 종류를 이미 그 품질 이상으로 가졌으면 그 종류는 기념 틀로 바뀐다(두 번 받지 않음)', () => {
  const owned = { id: 'gift-daily-2026-11-01', from: 'shoes-3', slot: 'shoes', grade: 2, quality: 'select', stat: 'sprint', bonus: { sprint: 0.44 }, source: 'gift', name: '스퍼트형 반발 러닝화' };
  const s = ladderStore(12, { inventory: [owned] });
  const goals = make(s);
  goals.status([]);
  const entry = s.get('goals').pending[0];
  const options = goals.options(entry, ITEMS);
  assert.equal(options.find(o => o.stat === 'sprint').owned, true);
  assert.equal(options.find(o => o.stat === 'tempo').owned, false);
  assert.equal(ownsQuality([owned], 'shoes', 'sprint', 'fine'), true);
  assert.equal(ownsQuality([{ ...owned, quality: 'plain' }], 'shoes', 'sprint', 'fine'), false);
  assert.equal(ownsQuality([{ id: 'shoes-3', slot: 'shoes', grade: 2, bonus: { sprint: 0.4 } }], 'shoes', 'sprint', 'fine'), false);   // 4·6·8번째 장비는 일반과 같다
  assert.deepEqual(goals.choose(12, options.find(o => o.stat === 'sprint')), { keepsake: 'frame-goal-12' });
  const inv = s.get('inventory');
  assert.ok(inv.some(e => e.id === 'frame-goal-12'));
  assert.ok(!inv.some(e => e.id.startsWith('ladder-')));
  assert.equal(s.get('goals').picks[0].keepsakeId, 'frame-goal-12');
  // 기념 틀은 능력치 0, 팔지 않고, 가졌을 때만 보이며 코드로 그린다
  for (const id of ['frame-goal-12', 'frame-goal-16', 'frame-goal-20']) {
    const item = itemById(id);
    assert.equal(item.slot, 'frame');
    assert.deepEqual(item.bonus, {});
    assert.equal(item.secret, true);
    assert.ok(!SHOP.sweat.some(p => p.id === id) && !SHOP.money.some(p => p.id === id));
    assert.ok(FRAMES.find(f => f.id === id)?.band?.label.includes('주간 목표'));
  }
});

test('사다리 장비는 겹친 선물 장비 정리와 맞물린다: 못하거나 같은 선물은 땀방울 5, 사다리 장비 자체는 남는다', () => {
  const plainGift = { id: 'gift-daily-2026-11-02', from: 'shoes-4', slot: 'shoes', grade: 2, quality: 'plain', stat: 'tempo', bonus: { tempo: 0.4 }, source: 'gift', name: '지속력형 안정 러닝화' };
  const s = ladderStore(12, { inventory: [plainGift], character: { equipped: { shoes: plainGift.id } } });
  const goals = make(s);
  goals.status([]);
  const entry = s.get('goals').pending[0];
  goals.choose(12, goals.options(entry, ITEMS).find(o => o.stat === 'tempo'));
  const inv = s.get('inventory');
  assert.ok(inv.some(e => e.id === 'ladder-12-shoes-tempo'));
  assert.ok(!inv.some(e => e.id === plainGift.id), '더 못한 선물 장비는 정리된다');
  assert.equal(s.get('wallet').sweat, 5);
  assert.equal(s.get('character').equipped.shoes, 'ladder-12-shoes-tempo', '신고 있던 것이 정리되면 사다리 장비를 신는다');
  assert.equal(s.get('gearLine')['ladder-12-shoes-tempo'], plainGift.id, '갈아 신은 신발은 함께 달린 km를 이어 간다');
  // 그 뒤에 같은 종류의 우수 선물이 오면 받는 순간 땀방울 5(사다리 장비가 같거나 더 좋다)
  const same = deliverGift(s, { kind: 'daily', key: '2026-12-01' }, { type: 'gear', slot: 'shoes', stat: 'tempo', grade: 2, quality: 'fine', bonus: { tempo: 0.42 } }, 0, 'u', new Date());
  assert.equal(same.converted, true);
  // 특선이 오면 선물이 들어오고 사다리 장비도 그대로 남는다
  const better = deliverGift(s, { kind: 'daily', key: '2026-12-02' }, { type: 'gear', slot: 'shoes', stat: 'tempo', grade: 2, quality: 'select', bonus: { tempo: 0.44 } }, 0, 'u', new Date());
  assert.ok(better.itemId);
  assert.ok(s.get('inventory').some(e => e.id === 'ladder-12-shoes-tempo'));
  // 정리를 다시 해도 사다리 장비는 땀방울이 되지 않는다
  tidyGiftGear(s);
  assert.ok(s.get('inventory').some(e => e.id === 'ladder-12-shoes-tempo'));
});

test('사다리 문구: 무작위가 아니라는 것을 앞에 두고, 조사가 맞다', () => {
  assert.equal(LADDER_TEXT.reward(12, 'fine'), '12번째 달성 · 템포 신발을 우수 품질로 골라요');
  assert.equal(LADDER_TEXT.reward(16, 'fine'), '16번째 달성 · 템포 의류를 우수 품질로 골라요');
  assert.equal(LADDER_TEXT.reward(20, 'select'), '20번째 달성 · 템포 장비를 특선 품질로 골라요');
  assert.equal(LADDER_TEXT.next(12, 'fine', 3), '다음 우수 템포 신발까지 주간 목표 달성 3번');
  assert.match(LADDER_TEXT.hint, /뽑기가 아니에요/);
  for (const text of [LADDER_TEXT.hint, LADDER_TEXT.ownedSub('fine'), LADDER_TEXT.confirm('스퍼트형 반발 러닝화', 'fine')]) assert.doesNotMatch(text, /레이스|확률|구매|결제/);
  assert.equal(typeof goalsLib.ladderStep, 'function');
});

// ── 2. 함께 달린 신발 ──
const shoeRun = (id, day, km, shoe, extra = {}) => ({ id, startedAt: `${day}T11:00:00.000Z`, durationSec: 1800, distanceM: km * 1000, source: 'health', applied: true, ...(shoe ? { gearWorn: { shoes: shoe, top: null, accessory: null } } : {}), ...extra });

test('함께 달린 신발: 기록에 적힌 그날 신발로 km를 세고, 그날 신발이 없는 옛 기록·직접 입력·지운 기록은 세지 않는다', () => {
  const runs = [
    shoeRun('a', '2026-11-01', 10),                                   // 기록에 신발이 없는 옛 기록(경제 정리 1차 전)
    shoeRun('b', '2026-12-01', 5, 'shoes-1'),
    shoeRun('c', '2026-12-02', 7.5, 'shoes-1'),
    shoeRun('d', '2026-12-03', 6, 'shoes-1', { source: 'manual' }),
    shoeRun('e', '2026-12-04', 6, 'shoes-1', { deleted: true }),
    shoeRun('f', '2026-12-05', 4, 'shoes-3'),
  ];
  const s = memoryStore({ runs });
  assert.equal(shoeKm(s, 'shoes-1'), 12.5);
  assert.equal(shoeKm(s, 'shoes-3'), 4);
  assert.equal(shoeKm(s, 'shoes-2'), 0);
  assert.deepEqual([shoeMark(99.9), shoeMark(100), shoeMark(299), shoeMark(300), shoeMark(512)], [0, 100, 100, 300, 500]);
  assert.match(SHOE_KM.together(12.5), /^함께 달린 거리 12\.5km$/);
  assert.equal(SHOE_KM.mark(300), '300km 함께 달린 신발');
});

test('함께 달린 신발: 더 좋은 선물로 저절로 갈아 신으면 km를 이어 가고, 직접 바꾼 신발은 잇지 않는다', () => {
  const old = { id: 'gift-daily-2026-11-03', from: 'shoes-2', slot: 'shoes', grade: 1, quality: 'plain', stat: 'tempo', bonus: { tempo: 0.3 }, source: 'gift', name: '지속력형 쿠션 러닝화' };
  const s = memoryStore({ inventory: [old], character: { equipped: { shoes: old.id } }, wallet: { sweat: 0 },
    runs: [shoeRun('a', '2026-12-01', 60, old.id), shoeRun('b', '2026-12-02', 50, old.id)] });
  const got = deliverGift(s, { kind: 'daily', key: '2026-12-03' }, { type: 'gear', slot: 'shoes', stat: 'tempo', grade: 1, quality: 'fine', bonus: { tempo: 0.32 } }, 0, 'u', new Date());
  assert.equal(got.swapped, true);
  assert.equal(shoeKm(s, got.itemId), 110, '앞 신발의 110km를 이어 간다');
  s.set('runs', [...s.get('runs'), shoeRun('c', '2026-12-04', 5, got.itemId)]);
  assert.equal(shoeKm(s, got.itemId), 115);
  assert.equal(shoeMark(shoeKm(s, got.itemId)), 100);
  // 직접 바꾸면 이어지지 않는다(다른 신발)
  assert.equal(shoeKm(s, 'shoes-1'), 0);
  // 거듭 갈아 신어도 처음 신발로 모인다
  carryShoeKm(s, got.itemId, 'gift-next');
  assert.equal(shoeKm(s, 'gift-next'), 115);
  // 이 기록에서 100km를 넘었는지(인증 카드 한 줄)
  const runs = [shoeRun('x', '2026-12-01', 98, 'shoes-1'), shoeRun('y', '2026-12-02', 3, 'shoes-1'), shoeRun('z', '2026-12-03', 3, 'shoes-1')];
  assert.equal(shoeMarkOn(runs, {}, 'x'), 0);
  assert.equal(shoeMarkOn(runs, {}, 'y'), 100);
  assert.equal(shoeMarkOn(runs, {}, 'z'), 0);
  assert.equal(shoeMarkOn([shoeRun('w', '2026-12-01', 5)], {}, 'w'), 0);
  assert.equal(shoeKmMap(runs, {}).get('shoes-1'), 104);
});

test('은퇴 선반: 500km 넘은 신발만, 지금 신은 것은 바꾼 뒤에, 언제든 다시 내린다. 선반의 선물 신발은 정리되지 않는다', () => {
  const gift = { id: 'gift-daily-2026-10-01', from: 'shoes-3', slot: 'shoes', grade: 2, quality: 'plain', stat: 'sprint', bonus: { sprint: 0.4 }, source: 'gift', name: '스퍼트형 반발 러닝화' };
  const many = Array.from({ length: 51 }, (_, i) => shoeRun('r' + i, `2026-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}`, 10, gift.id));
  const s = memoryStore({ runs: many, inventory: [gift], character: { equipped: { shoes: gift.id } }, wallet: { sweat: 0 } });
  assert.equal(shoeKm(s, gift.id), 510);
  assert.ok(RETIRE_KM === 500);
  assert.equal(shelve(s, gift.id), false, '신고 있는 동안은 올리지 않는다');
  s.set('character', { equipped: { shoes: 'shoes-1' } });
  assert.equal(shelve(s, gift.id), true);
  assert.equal(onShelf(s, gift.id), true);
  assert.equal(shelve(s, 'shoes-1'), false, '500km가 안 된 신발은 올리지 않는다');
  // 선반 위 선물 신발은 같은 종류의 더 좋은 선물이 와도 땀방울로 바뀌지 않는다(km 기록이 남게)
  const better = deliverGift(s, { kind: 'daily', key: '2026-12-05' }, { type: 'gear', slot: 'shoes', stat: 'sprint', grade: 2, quality: 'fine', bonus: { sprint: 0.42 } }, 0, 'u', new Date());
  assert.ok(better.itemId);
  assert.ok(s.get('inventory').some(e => e.id === gift.id));
  assert.equal(unshelve(s, gift.id), true);
  assert.equal(onShelf(s, gift.id), false);
  assert.equal(unshelve(s, gift.id), false);
});

// ── 3. 상점 칸 접기 ──
test('상점 칸 접기: 땀방울 상품은 모두 칸이 있고, 새로 들어온 칸, 없으면 살 수 있는 칸 하나만 처음에 펼친다', () => {
  const keys = new Set(FOLDS.map(fold => fold.key));
  for (const product of SHOP.sweat) assert.ok(keys.has(foldOf(product)), product.id + ' 칸이 없어요');
  assert.equal(foldOf({ id: 'skin-shoes-white', cat: '스킨' }), 'shoes');
  assert.equal(foldOf({ id: 'frame-map-dawn', cat: '꾸미기' }), 'map');
  assert.equal(foldOf({ id: 'frame-cloud', cat: '꾸미기' }), 'frame');
  // 새로 들어온 칸은 모두, 없으면 살 수 있는 칸 가운데 맨 앞 하나만(땀방울이 넉넉하면 거의 모든 칸이 "살 수 있음"이라서)
  assert.deepEqual([...foldsToOpen([{ key: 'outfit', buyable: 3, fresh: 0 }, { key: 'shoes', buyable: 2, fresh: 0 }, { key: 'map', buyable: 1, fresh: 0 }])], ['outfit']);
  assert.deepEqual([...foldsToOpen([{ key: 'outfit', buyable: 0, fresh: 0 }, { key: 'shoes', buyable: 2, fresh: 0 }])], ['shoes']);
  assert.deepEqual([...foldsToOpen([{ key: 'outfit', buyable: 3, fresh: 0 }, { key: 'map', buyable: 1, fresh: 1 }, { key: 'pet', buyable: 0, fresh: 2 }])], ['map', 'pet']);
  assert.deepEqual([...foldsToOpen([{ key: 'outfit', buyable: 0, fresh: 0 }])], []);
  assert.equal(SHOP_FOLD.hint({ fresh: 2, buyable: 3, owned: 0, total: 7 }), '새로 들어온 게 2개 있어요');
  assert.equal(SHOP_FOLD.hint({ fresh: 0, buyable: 3, owned: 0, total: 7 }), '지금 살 수 있는 게 3개 있어요');
  assert.equal(SHOP_FOLD.hint({ fresh: 0, buyable: 0, owned: 7, total: 7 }), '다 가지고 있어요');
  assert.equal(SHOP_FOLD.hint({ fresh: 0, buyable: 0, owned: 2, total: 7 }), '7개 중 2개 있어요');
});

// ── 4. 대결 기록 줄여 적기 ──
const flat = n => Object.fromEntries(engine.STAT_KEYS.map(k => [k, n]));
function playBattle(store, at, todayCount = 0, history = []) {
  const course = engine.COURSES[0];
  const cell = 8;
  const me = { id: 'me', name: '나', stats: flat(engine.cellLow(cell) + 0.1), gear: [], strategy: 'even', isMe: true };
  const draft = { me, cell, seed: 21 + todayCount, ...battleField(engine, { me, cell, course, seed: 21 + todayCount, official: true, store }) };
  const result = engine.battle({ entrants: draft.entrants, course, seed: draft.seed, luck: draft.luck });
  const rewards = engine.battleReward({ result, meId: 'me', todayCount, history: rewardHistory(history, 'me', engine.COURSES) });
  draft.forecastUsed = { low: 2, high: 4 };
  draft.tip = { key: 'late' };
  return { draft, result, rewards, input: { store, engine, draft, result, rewards, history, at, contestId: 'daily', strategy: 'even', todayCount } };
}

test('대결 기록 줄여 적기: 한 판 3K자 넘던 것이 1K자 안쪽, 지난 대결 화면 글·기록장·보상 계산은 전·후가 같다', () => {
  const store = memoryStore({ wallet: { sweat: 0, materials: {} } });
  const { input } = playBattle(store, '2027-02-11T10:00:00.000Z');
  // 줄이기 전 모양(옛 기록)을 만들어 둔다: recordBattle이 줄이기 전 그대로 쓴 값 = compact를 풀어 entrants 등을 가진 것
  const full = (() => {
    const raw = memoryStore({ wallet: { sweat: 0, materials: {} } });
    const out = playBattle(raw, '2027-02-11T10:00:00.000Z');
    recordBattle(out.input);
    const record = {
      ...raw.get('battles')?.[0], entrants: out.draft.entrants.map(e => ({ id: e.id, name: e.name, stats: e.stats, strategy: e.strategy, gearTotal: engine.gearBonus(e.gear).total })),
      places: out.result.places, decisive: out.result.decisive, course: out.result.course, rewards: out.rewards,
    };
    delete record.compact; delete record.myStats;
    return record;
  })();
  recordBattle(input);
  const saved = store.get('battles')[0];
  assert.equal(saved.compact, 1);
  assert.ok(JSON.stringify(full).length > 2500, '옛 모양은 2.5K자 넘음: ' + JSON.stringify(full).length);
  assert.ok(JSON.stringify(saved).length < 1100, '줄인 모양: ' + JSON.stringify(saved).length);
  // 지난 대결 화면(records.js battleRow)이 읽는 값: contestId · at · place · of · reward
  const shown = r => [r.contestId, r.at, r.place, r.of, r.reward || '보상 없음'].join('|');
  assert.equal(shown(saved), shown(full));
  assert.equal(shown(compactBattle(full)), shown(full));
  // 기록장 한 줄은 같다(판 번호·순위·내 기록·라이벌·장비)
  assert.deepEqual(toLogEntry(compactBattle(full)), toLogEntry(full));
  // 엔진 보상 계산(첫 출전·첫 우승·코스의 주인)은 옛 기록과 줄인 기록이 같은 답을 낸다
  const next = playBattle(memoryStore({}), '2027-02-12T10:00:00.000Z', 0);
  const withFull = engine.battleReward({ result: next.result, meId: 'me', todayCount: 0, history: rewardHistory([full], 'me', engine.COURSES) });
  const withCompact = engine.battleReward({ result: next.result, meId: 'me', todayCount: 0, history: rewardHistory([compactBattle(full)], 'me', engine.COURSES) });
  assert.deepEqual(withCompact, withFull);
  // 두 번 줄여도 같고, 옛 기록은 다음 저장 때 같은 방식으로 줄어든다
  assert.deepEqual(compactBattle(compactBattle(full)), compactBattle(full));
  const mixed = memoryStore({ battles: [full], wallet: { sweat: 0, materials: {} } });
  recordBattle(playBattle(mixed, '2027-02-13T10:00:00.000Z', 0, [full]).input);
  assert.ok(mixed.get('battles').every(r => r.compact === 1 && !r.entrants));
  // 승급 직후 판정·다음 작전이 읽는 값은 남는다
  assert.equal(saved.standing.cell, 8);
  assert.equal(saved.tipKey, 'late');
  assert.ok(saved.myStats && Number.isFinite(saved.myStats.tempo));
  assert.equal(saved.places.length, 1);
  assert.equal(saved.places[0].id, 'me');
});

// ── 5. 쉬는 중 "4주 전과 지금" ──
test('4주 전과 지금: 최근 4주 안에 달렸어도 지금 7일 넘게 쉬는 중이면 "다시 올라오는 중"이 아니라 쉬는 중 한 줄', () => {
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 19.1, nowDays: 2, restDays: 20 }), 'resting');
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 19.1, nowDays: 2, restDays: 2 }), 'regaining');
  assert.equal(comparisonRest({ pastMean: 18.7, nowMean: 25.4, nowDays: 2, restDays: 12 }), null);   // 오른 숫자는 쉬는 중에도 표로
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 20.2, nowDays: 1 }), 'regaining');           // 쉰 날을 모르면 예전처럼
  // 내 리그 칸의 "쉬어 가는 중이에요. 리그·배지는 그대로예요."와 같은 말을 되풀이하지 않는다
  assert.doesNotMatch(competition.growthResting, /쉬어 가는 중|리그|배지/);
  assert.doesNotMatch(competition.growthResting, /줄었|잃|떨어|\d+일/);
});
