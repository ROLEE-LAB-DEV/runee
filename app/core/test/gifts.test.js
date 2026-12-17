// 개발 5차 라(2026-11-20): 완주 선물 — 언제 주고, 원장에 잠그고, 받은 것을 넣는다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { grantGifts, weekFullFor, resolveOwned, gradesOf, pickLook } from '../gift-grant.js';
import { applyRunToStore } from '../app.js';
import * as gifts from '../gifts.js';
import { SWEAT_SAFETY } from '../wallet.js';
import { GIFT_LOOKS, STARTER_IDS } from '../catalog.js';

function memoryStore(init = {}) {
  let values = structuredClone(init);
  return {
    get: (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k])),
    set: (k, v) => { values[k] = structuredClone(v); return v; },
    transaction(fn) {
      const draft = structuredClone(values);
      const result = fn({ get: (k, fb = null) => (draft[k] === undefined || draft[k] === null ? fb : structuredClone(draft[k])), set: (k, v) => { draft[k] = structuredClone(v); return v; } });
      values = draft;
      return result;
    },
    dump: () => structuredClone(values),
  };
}

const at = (day, h = 7) => `2026-11-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+09:00`;
const run = (day, extra = {}) => ({ id: `r${day}${extra.suffix || ''}`, startedAt: at(day, extra.h ?? 7), durationSec: 1800, distanceM: 5000, source: 'health', applied: true, ...extra });
const NOW = new Date('2026-11-16T12:00:00+09:00');
// 2026-11-09(월) ~ 15(일) 한 주에 네 번 달린 사람. 주간 목표 "주 3회"
const state = (extra = {}) => ({
  app: { onboarded: true, storeVersion: 2 },
  profile: { userId: 'u-test', joinedAt: '2026-11-01T00:00:00.000Z' },
  gifts: { since: '2026-11-01T00:00:00.000Z', entries: [] },
  character: { id: 'me', stage: 1, equipped: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' } },
  inventory: STARTER_IDS.map(id => ({ id, got: at(1), paid: false })),
  wallet: { sweat: 0, sweatRun: 0, sweatBattle: 0, runSweatEarned: 0, materials: {} },
  goals: { target: { type: 'days', n: 3 }, startedWeek: '2026-11-09', settled: [], achieved: 0, pending: [], picks: [], swapWeek: null },
  runs: [run(9), run(11), run(13), run(14)],
  ...extra,
});

test('견본 한 주: 달린 날 선물 셋과 주간 선물 하나가 날짜 순서로 원장에 들어가고, 껐다 켜도 같다', () => {
  const s = memoryStore(state());
  const added = grantGifts(s, engine, { now: NOW });
  assert.deepEqual(added.map(e => `${e.kind}:${e.key}`), ['daily:2026-11-09', 'daily:2026-11-11', 'daily:2026-11-13', 'weekly:2026-11-09']);
  const ledger = gifts.read(s);
  assert.equal(ledger.length, 4);
  for (const e of ledger) {
    assert.equal(e.version, engine.GIFT.version);
    assert.ok(e.pity && e.openedAt && e.odds);
  }
  // pity는 원장 순서로 이어진다: 각 줄은 바로 앞 줄의 pity로 굴린 것과 같다
  let pity = engine.newGiftPity();
  for (const e of ledger) {
    const again = engine.rollGift({ userId: 'u-test', kind: e.kind, key: e.key, grades: { shoes: 0, top: 0, accessory: 0 }, pity });
    assert.deepEqual(again.items.map(i => i.type), e.items.map(i => i.type), e.key);
    pity = again.pity;
  }
  assert.equal(ledger[3].items.length, 2); // 주간: 장비 + 겉모습
  assert.equal(ledger[3].items[0].type, 'gear');
  // 받은 것: 장비·겉모습은 보관함, 땀방울은 지갑
  const inv = s.get('inventory');
  for (const item of ledger.flatMap(e => e.items)) {
    if (item.type === 'gear' || (item.type === 'look' && !item.converted)) assert.ok(inv.some(x => x.id === item.itemId), item.itemId);
  }
  const sweat = ledger.flatMap(e => e.items).filter(i => i.type === 'sweat').reduce((n, i) => n + i.added, 0);
  assert.equal(s.get('wallet').sweatBattle, sweat);
  assert.equal(s.get('wallet').runSweatEarned, 0); // 달리기 땀방울 누적(배지 조건)에는 넣지 않는다
  // 다시 불러도(앱을 다시 열어도) 늘지 않고 같은 내용
  const saved = JSON.parse(JSON.stringify(s.dump()));
  const reopened = memoryStore(saved);
  assert.deepEqual(grantGifts(reopened, engine, { now: NOW }), []);
  assert.deepEqual(gifts.read(reopened), ledger);
});

test('같은 날 두 번 달려도 선물은 하나, 늦게 들어온 기록은 새로 더하고 받은 것은 바뀌지 않는다', () => {
  const s = memoryStore(state({ runs: [run(11), run(11, { suffix: 'b', h: 19 }), run(13)] }));
  grantGifts(s, engine, { now: NOW });
  const before = gifts.read(s);
  assert.deepEqual(before.filter(e => e.kind === 'daily').map(e => e.key), ['2026-11-11', '2026-11-13']);
  // 월요일 기록이 늦게 들어옴 → 그 주 첫 선물 날이 하나 늘어난다(이미 받은 둘은 그대로)
  s.set('runs', [...s.get('runs'), run(9)]);
  const added = grantGifts(s, engine, { now: NOW });
  assert.deepEqual(added.map(e => `${e.kind}:${e.key}`), ['daily:2026-11-09', 'weekly:2026-11-09']);
  assert.deepEqual(gifts.read(s).slice(0, 2), before);
  // 늦게 온 날의 pity는 원장의 마지막 값을 이어 간다
  const pity = before.at(-1).pity;
  const expected = engine.rollGift({ userId: 'u-test', kind: 'daily', key: '2026-11-09', grades: gradesOf(state().inventory), pity });
  assert.deepEqual(added[0].items.map(i => i.type), expected.items.map(i => i.type));
});

test('가입일·선물 시작일 앞의 날에는 주지 않는다(늦은 쪽부터)', () => {
  // 가입은 11-01이지만 선물 기능은 11-12에 생김 → 그 주의 선물 날(9·11·13, 엔진 giftDays는 주의 앞 사흘) 가운데 13일만
  const s = memoryStore(state({ gifts: { since: '2026-11-12T00:00:00+09:00', entries: [] } }));
  grantGifts(s, engine, { now: NOW });
  assert.deepEqual(gifts.read(s).filter(e => e.kind === 'daily').map(e => e.key), ['2026-11-13']);
  // 선물 시작은 일찍이지만 가입이 늦은 사람
  const late = memoryStore(state({ profile: { userId: 'u-test', joinedAt: '2026-11-12T22:30:00Z' } })); // 한국 시간 11-13
  grantGifts(late, engine, { now: NOW });
  assert.deepEqual(gifts.read(late).filter(e => e.kind === 'daily').map(e => e.key), ['2026-11-13']);
  // 처음 설정 전(가입일 없음)이면 아무것도 없다
  const none = memoryStore(state({ profile: { userId: 'u-test' } }));
  assert.deepEqual(grantGifts(none, engine, { now: NOW }), []);
  // 원장 시작일이 없으면 지금으로 적고, 지난 날은 몰아 주지 않는다
  const fresh = memoryStore(state({ gifts: null }));
  assert.deepEqual(grantGifts(fresh, engine, { now: NOW }), []);
  assert.equal(gifts.readSince(fresh), NOW.toISOString());
});

test('보유 상한 없음(2026-12-12): 1,500을 넘어도 선물 땀방울이 모두 들어간다. 안전선(SWEAT_SAFETY)에서만 멈춘다', () => {
  const allSweat = { ...engine, rollGift: input => ({ ...engine.rollGift(input), items: [{ type: 'sweat', amount: 15 }] }) };
  const s = memoryStore(state({ wallet: { sweat: 1490, sweatRun: 1400, sweatBattle: 90, runSweatEarned: 1400, materials: {} }, goals: null }));
  const added = grantGifts(s, allSweat, { now: NOW });
  assert.equal(added.length, 3);
  assert.equal(s.get('wallet').sweat, 1535);
  assert.deepEqual(added.map(e => e.items[0].added), [15, 15, 15]);
  const near = memoryStore(state({ wallet: { sweat: SWEAT_SAFETY - 10, sweatRun: SWEAT_SAFETY - 100, sweatBattle: 90, runSweatEarned: 700, materials: {} }, goals: null }));
  assert.deepEqual(grantGifts(near, allSweat, { now: NOW }).map(e => e.items[0].added), [10, 0, 0]);
});

test('받은 장비는 보관함에서 바로 쓸 수 있다: 칸·수치가 gearBonus에 그대로, 그림은 바탕 장비', () => {
  const gearOnly = { ...engine, rollGift: input => {
    const g = engine.rollGift(input);
    return { ...g, items: [{ type: 'gear', slot: 'shoes', stat: 'sprint', grade: input.grades.shoes, quality: 'select', bonus: { sprint: 0.26 } }] };
  } };
  const s = memoryStore(state({ goals: null }));
  const added = grantGifts(s, gearOnly, { now: NOW });
  const first = added[0].items[0];
  assert.equal(first.first, true);          // 처음 얻은 종류(스퍼트형 신발)
  assert.equal(added[1].items[0].first, false);
  const owned = resolveOwned(s.get('inventory')).find(i => i.id === first.itemId);
  assert.equal(owned.slot, 'shoes');
  assert.equal(owned.quality, 'select');
  assert.ok(owned.art, '바탕 장비의 그림');
  assert.ok(owned.name.includes('스퍼트형'));
  assert.deepEqual(engine.gearBonus([owned]).total.sprint, 0.26);
});

test('겉모습 조각은 가지지 않은 것 가운데 날짜로 정해지고, 다 가지면 땀방울로 바뀐다', () => {
  const ids = new Set();
  const a = pickLook('rare', ids, 'u|daily|2026-11-09|look|0');
  assert.equal(a.rarity, 'rare');
  assert.equal(pickLook('rare', ids, 'u|daily|2026-11-09|look|0'), a);
  const all = new Set(GIFT_LOOKS.map(i => i.id));
  assert.equal(pickLook('basic', all, 'x'), null);
  const lookOnly = { ...engine, rollGift: input => ({ ...engine.rollGift(input), items: [{ type: 'look', rarity: 'basic' }] }) };
  const s = memoryStore(state({ goals: null, inventory: [...state().inventory, ...GIFT_LOOKS.map(i => ({ id: i.id, got: at(1) }))] }));
  const added = grantGifts(s, lookOnly, { now: NOW });
  assert.ok(added.every(e => e.items[0].converted && e.items[0].added === 5));
});

test('성장 반영과 선물이 한 번에 저장되고, 주의 넷째 날은 "이번 주 선물은 다 받았어요"', () => {
  const s = memoryStore(state({ goals: null, runs: [run(9), run(11), run(13), run(14, { applied: false })] }));
  grantGifts(s, engine, { now: NOW });
  assert.equal(gifts.read(s).length, 3);
  const res = applyRunToStore(s, engine, 'r14');
  assert.deepEqual(res.gifts, []);
  assert.equal(res.giftWeekFull, true);
  assert.equal(weekFullFor(s, engine, run(13)), false);
  // 새 주의 첫 달리기 → 선물 하나가 결과에 담긴다
  s.set('runs', [...s.get('runs'), run(16, { applied: false, h: 7 })]);
  const next = applyRunToStore(s, engine, 'r16', { now: NOW });
  assert.deepEqual(next.gifts.map(e => e.key), ['2026-11-16']);
  assert.equal(next.giftWeekFull, false);
  assert.deepEqual(gifts.unseen(s).map(e => e.key), ['2026-11-09', '2026-11-11', '2026-11-13', '2026-11-16']);
  gifts.markSeen(s, next.gifts);
  assert.equal(gifts.unseen(s).length, 3);
  assert.equal(gifts.read(s).length, 4); // 본 표시는 원장을 바꾸지 않는다
});

test('확률 보기에는 이번에 받을 수 있는 종류와 보장만 나오고, 대결 승률은 섞지 않는다', async t => {
  const { oddsPanel } = await import('../../screens/gift-sheet.js');
  const previous = globalThis.document;
  t.after(() => { globalThis.document = previous; });
  globalThis.document = {
    createTextNode: text => ({ textContent: text }),
    createElement: () => ({ nodeType: 1, textContent: '', setAttribute() {},
      append(child) { this.textContent += child.textContent; } }),
  };
  const ctx = { engine, store: memoryStore() };
  const panel = (kind, pity, key) => oddsPanel(ctx, {
    kind, key, version: engine.GIFT.version, odds: engine.giftOdds(kind, pity, key),
  }).textContent;
  const daily = panel('daily');
  assert.match(daily, /장비35%스킨45%땀방울20%/);
  assert.match(daily, /5~15개/);
  assert.match(daily, /신발 · 지속력·스퍼트40%/);
  assert.match(daily, /일반60%우수30%특선10%/);
  assert.doesNotMatch(daily, /%p|승률/);
  const guaranteed = panel('daily', { ...engine.newGiftPity(), noGear: engine.GIFT.pity.gear });
  assert.match(guaranteed, /장비100%/);
  assert.doesNotMatch(guaranteed, /스킨45%|희귀20%|5~15개/);
  assert.match(panel('weekly'), /하나씩 받아요.*우수70%특선30%/);
  assert.match(panel('collection', undefined, 'badges-6'), /특선100%.*희귀100%.*보장 횟수에 세지/);
});
