// 완주 선물을 언제 주고, 원장에 잠그고, 받은 것을 넣는 곳(개발 5차 라, 2026-11-20).
// 규칙(확률·보장·결과)은 엔진(engine.giftDays·rollGift)에 있다. 이 파일은 계산을 새로 만들지 않는다.
//   - 달린 날: engine.giftDays(반영한 기록)의 날짜 가운데 선물 시작(가입일과 원장 시작일 가운데 늦은 날) 뒤이면서 원장에 없는 날
//   - 주간: 주간 목표를 채운 주(그 주 월요일이 key). 선물 시작이 든 주부터
//   - 날짜 순서로 연다(주간 선물은 그 주 일요일 자리). pity는 원장의 마지막 값을 이어 간다
//   - 장비 → 보관함(inventory, 같은 칸 장비와 바꿔 낀다), 겉모습 조각 → 보관함(꾸미기에서 입힘), 땀방울 → 지갑(상한 1,500)
// 모두 부른 쪽의 store(또는 transaction의 draft)에 쓴다. ctx.applyRun은 성장 반영과 같은 transaction 안에서 부른다.
import * as gifts from './gifts.js';
import { recordDay } from './kst.js';
import * as walletLib from './wallet.js';
import { ITEMS, GIFT_LOOKS, giftGearTemplate } from './catalog.js';
import { weekStats, met } from './goals.js';
import { VARIANT, QUALITY } from './gift-copy.js';

const GEAR_SLOTS = ['shoes', 'top', 'accessory'];
const DAY = 86_400_000;
const LOOK_DUPLICATE_SWEAT = 5;

const iso = d => (d instanceof Date ? d.toISOString() : d);
/** 짧은 문자열 해시(FNV-1a). 같은 입력이면 같은 수 */
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const addDays = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const mondayKey = key => { const d = new Date(key + 'T00:00:00Z'); return addDays(key, -((d.getUTCDay() + 6) % 7)); };

/** 이용자 번호: 선물 결과를 정하는 값. 처음 한 번 만들어 profile.userId에 둔다(같은 사람은 늘 같은 결과). */
export function ensureUserId(s) {
  const p = s.get('profile');
  if (!p) return null;
  if (typeof p.userId === 'string' && p.userId) return p.userId;
  const id = globalThis.crypto?.randomUUID?.() ?? 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  s.set('profile', { ...p, userId: id });
  return id;
}

/** 가진 아이템(카탈로그와 합친 것). 선물 장비는 바탕 장비(from)의 그림·칸을 빌린다. app.js ownedItems와 같은 규칙 */
export function resolveOwned(inventory) {
  return (inventory || []).map(e => {
    const base = ITEMS.find(i => i.id === e.id) || (e.from ? ITEMS.find(i => i.id === e.from) : null);
    return base ? { ...base, ...e } : null;
  }).filter(i => i && i.name);
}

/** 칸마다 내가 가진 가장 높은 등급(엔진 grades: 0 입문 ~ 3 레이스) */
export function gradesOf(inventory) {
  const out = { shoes: 0, top: 0, accessory: 0 };
  for (const i of resolveOwned(inventory)) {
    if (GEAR_SLOTS.includes(i.slot) && !i.badge && !i.keepsake && Number.isInteger(i.grade)) out[i.slot] = Math.min(3, Math.max(out[i.slot], i.grade));
  }
  return out;
}

/** 주간 목표를 채운 주의 월요일 목록(그 주에 맞는 목표 기준). 목표가 없으면 빈 목록 */
export function goalWeeks(goals, runs, { fromKey, now = new Date() }) {
  if (!goals?.target || !goals.startedWeek) return [];
  const out = [];
  const today = gifts.dayKey(now);
  for (let wk = goals.startedWeek > mondayKey(fromKey) ? goals.startedWeek : mondayKey(fromKey); wk <= today; wk = addDays(wk, 7)) {
    const target = goals.nextTarget && wk >= goals.nextTarget.from ? goals.nextTarget : goals.target;
    if (met(target, weekStats(runs, wk))) out.push(wk);
  }
  return out;
}

/** 겉모습 조각 고르기: 그 희귀도에서 아직 가지지 않은 것 가운데 이용자 번호·날짜로 정한 하나. 다 가졌으면 null */
export function pickLook(rarity, ownedIds, seed) {
  const pool = GIFT_LOOKS.filter(i => i.rarity === rarity && !ownedIds.has(i.id));
  return pool.length ? pool[hash(seed) % pool.length] : null;
}

/** 받은 것 하나를 보관함·지갑에 넣고, 화면에 보일 칸(itemId·name·first·added 등)을 더해 돌려준다 */
export function deliverGift(s, gift, item, index, userId, now) { return deliver(s, gift, item, index, userId, now); }
function deliver(s, gift, item, index, userId, now) {
  const inventory = s.get('inventory', []) || [];
  const got = iso(now);
  if (item.type === 'gear') {
    const tpl = giftGearTemplate(item.slot, item.grade, item.stat);
    const owned = resolveOwned(inventory);
    const first = !owned.some(o => o.slot === item.slot && !o.badge && !o.keepsake && Object.keys(o.bonus || {})[0] === item.stat);
    const id = `gift-${gift.kind}-${gift.key}${index ? '-' + index : ''}`;
    const name = `${VARIANT[item.stat] || ''} ${tpl?.name || '장비'}`.trim();
    if (!inventory.some(e => e.id === id)) {
      s.set('inventory', [...inventory, { id, from: tpl?.id ?? null, slot: item.slot, grade: item.grade, quality: item.quality, stat: item.stat,
        bonus: { ...item.bonus }, name, got, paid: false, source: 'gift', gift: { kind: gift.kind, key: gift.key } }]);
    }
    return { ...item, itemId: id, name, qualityLabel: QUALITY[item.quality], first };
  }
  if (item.type === 'look') {
    const ownedIds = new Set(inventory.map(e => e.id));
    const look = pickLook(item.rarity, ownedIds, [userId, gift.kind, gift.key, 'look', index].join('|'));
    if (!look) {
      const added = walletLib.make(s).earnGift(LOOK_DUPLICATE_SWEAT);
      return { ...item, itemId: null, converted: true, amount: LOOK_DUPLICATE_SWEAT, added };
    }
    s.set('inventory', [...inventory, { id: look.id, got, paid: false, source: 'gift', gift: { kind: gift.kind, key: gift.key } }]);
    return { ...item, itemId: look.id, name: look.name, color: look.color, lookSlot: look.lookSlot, first: true };
  }
  if (item.type === 'sweat') {
    const added = walletLib.make(s).earnGift(item.amount);
    return { ...item, added };
  }
  return { ...item };
}

// 기록이 지워져도 이미 받은 선물은 그 주의 한도에 든다.
function dailyGiftKeys(keys, ledger, start, cap) {
  const countByWeek = new Map();
  const add = week => countByWeek.set(week, (countByWeek.get(week) ?? 0) + 1);
  for (const entry of ledger) if (entry.kind === 'daily') add(mondayKey(entry.key));
  return gifts.pendingKeys(keys, ledger, start, 'daily').filter(key => {
    const week = mondayKey(key);
    if ((countByWeek.get(week) ?? 0) >= cap) return false;
    add(week);
    return true;
  });
}

/**
 * 받을 선물을 모두 굴려 원장에 잠그고 받은 것을 넣는다. 새로 잠근 원장 줄의 목록을 돌려준다(없으면 []).
 * @param s store 또는 transaction의 draft
 * @param engine 진짜 계산 모듈(giftDays·rollGift·newGiftPity). 없으면 아무것도 하지 않는다
 */
export function grantGifts(s, engine, { now = new Date() } = {}) {
  if (!engine?.rollGift || !engine.giftDays || !engine.newGiftPity) return [];
  const profile = s.get('profile');
  if (!profile?.joinedAt || !s.get('app')?.onboarded) return [];
  const since = gifts.ensureSince(s, now);
  const start = gifts.startAt(profile.joinedAt, since);
  if (!start) return [];
  const userId = ensureUserId(s);
  const runs = (s.get('runs', []) || []).filter(r => r && r.applied);
  const ledger = gifts.read(s);
  const daily = dailyGiftKeys(engine.giftDays(runs, { now: iso(now) }), ledger, start, engine.GIFT?.dailyPerWeek ?? 3)
    .map(key => ({ kind: 'daily', key, order: key }));
  const weekly = goalWeeks(s.get('goals'), runs, { fromKey: gifts.dayKey(start), now })
    .filter(key => !gifts.has(ledger, 'weekly', key)).map(key => ({ kind: 'weekly', key, order: addDays(key, 6) + '~' }));
  const todo = [...daily, ...weekly].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  const added = [];
  for (const { kind, key } of todo) {
    const pity = gifts.lastPity(gifts.read(s)) ?? engine.newGiftPity();
    const rolled = engine.rollGift({ userId, kind, key, grades: gradesOf(s.get('inventory', [])), pity });
    const items = rolled.items.map((item, i) => deliver(s, rolled, item, i, userId, now));
    if (gifts.lock(s, { ...rolled, items }, now)) added.push(gifts.read(s).find(e => e.kind === kind && e.key === key));
  }
  return added;
}

/**
 * 이 기록의 날이 "이번 주 선물은 다 받았어요"에 해당하는가: 그 날짜가 선물 날이 아니고, 그 주(한국 시간)에 달린 날 선물을 이미 셋 받았을 때.
 */
export function weekFullFor(s, engine, run, now = new Date()) {
  if (!engine?.giftDays || !run?.startedAt) return false;
  const runs = (s.get('runs', []) || []).filter(r => r && r.applied);
  const days = engine.giftDays(runs, { now: iso(now) });
  const day = recordDay(run);
  if (!day) return false;
  const monday = mondayKey(day);
  const cap = engine.GIFT?.dailyPerWeek ?? 3;
  const received = gifts.read(s).filter(entry => entry.kind === 'daily' && mondayKey(entry.key) === monday);
  if (received.some(entry => entry.key === day)) return false;
  if (received.length >= cap) return true;
  return !days.includes(day) && days.filter(d => mondayKey(d) === monday).length >= cap;
}
