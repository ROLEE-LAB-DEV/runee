// 완주 선물을 언제 주고, 원장에 잠그고, 받은 것을 넣는 곳(개발 5차 라, 2026-11-20).
// 규칙(확률·보장·결과)은 엔진(engine.giftDays·rollGift)에 있다. 이 파일은 계산을 새로 만들지 않는다.
//   - 달린 날: 가입 뒤 달린 기록의 현지 날짜를 쓴다. 원장이 가입일보다 늦게 생겼으면 원장 시작일부터 준다.
//   - 주간: 주간 목표를 채운 주(그 주 월요일이 key). 선물 시작이 든 주부터
//   - 날짜 순서로 연다(주간 선물은 그 주 일요일 자리). pity는 원장의 마지막 값을 이어 간다
//   - 장비 → 보관함(inventory, 같은 칸 장비와 바꿔 낀다), 겉모습 조각 → 보관함(꾸미기에서 입힘), 땀방울 → 지갑(보유 상한 없음)
//   - 겹친 선물 장비(2026-12-12 사용자 결정): 칸·등급·능력치가 같은 선물 장비는 가장 좋은 하나만 남기고, 나머지는 받는 순간 땀방울 5.
//     끼고 있던 것보다 좋은 것이 오면 갈아 끼고 앞의 것을 5로. 처음 받은 장비·주간 목표로 고른 장비는 건드리지 않는다(source가 'gift'인 것만).
// 모두 부른 쪽의 store(또는 transaction의 draft)에 쓴다. ctx.applyRun은 성장 반영과 같은 transaction 안에서 부른다.
import * as gifts from './gifts.js';
import { replayGrowthRun, runHistoryForGrowth } from './run-growth-replay.js';
import { isAppliedRun } from './run-eligibility.js';
import { countedDayFor, withoutPastOverlaps } from './run-days.js';
import { recordDay } from './kst.js';
import { joinDayStart } from './past-runs.js';
import * as walletLib from './wallet.js';
import { ITEMS, GIFT_LOOKS, giftGearTemplate } from './catalog.js';
import { achievedWeeksOf, weekStats, met, lateOpen, LATE_DAYS, targetForWeek } from './goals.js';
import { VARIANT, QUALITY } from './gift-copy.js';
import { carryShoeKm } from './shoe-km.js';

const GEAR_SLOTS = ['shoes', 'top', 'accessory'];
const DAY = 86_400_000;
const LOOK_DUPLICATE_SWEAT = 5;
export const GEAR_DUPLICATE_SWEAT = 5;
const QUALITY_RANK = { plain: 0, fine: 1, select: 2 };

/** 저장된 보관함 줄이 선물 장비인가(처음 지급·주간 목표 장비·배지·기념품·겉모습 조각은 아니다) */
export const isGiftGear = e => !!e && e.source === 'gift' && GEAR_SLOTS.includes(e.slot) && !e.badge && !e.keepsake && !!e.bonus;
/**
 * 정리하지 않고 견주기만 하는 장비(2026-12-13 경제 정리 2차): 주간 목표 사다리로 확정한 장비, 은퇴 선반에 올린 신발.
 * 이것보다 못하거나 같은 선물 장비는 받는 순간 땀방울 5가 되지만, 이것 자체는 땀방울로 바뀌지 않는다.
 */
const shelvedIds = s => new Set(s?.get?.('shoeShelf')?.ids ?? []);
export const isKeptGear = (e, shelf = new Set()) => !!e && GEAR_SLOTS.includes(e.slot) && !!e.bonus && !e.badge && !e.keepsake
  && (e.source === 'goal-ladder' || (shelf.has(e.id) && isGiftGear(e)));
/** 겹침을 가르는 열쇠: 칸 · 등급 · 능력치 */
export const giftGearKey = e => `${e.slot}|${e.grade ?? 0}|${e.stat ?? Object.keys(e.bonus || {})[0]}`;
const gearValue = e => Object.values(e.bonus || {})[0] ?? 0;
/** a가 b보다 좋으면 양수: 수치 → 품질 순서 */
export const compareGiftGear = (a, b) => (gearValue(a) - gearValue(b)) || ((QUALITY_RANK[a.quality] ?? 0) - (QUALITY_RANK[b.quality] ?? 0));

/**
 * 보관함의 겹친 선물 장비를 정리한다(저장 옮기기 4판, 2026-12-12). 같은 열쇠마다 가장 좋은 하나만 남기고 나머지는 땀방울 5씩.
 * 끼고 있던 것을 정리하면 남긴 것을 대신 낀다. 돌려주는 값: { count, sweat }
 */
export function tidyGiftGear(s) {
  const inventory = s.get('inventory', []) || [];
  const shelf = shelvedIds(s);
  const best = new Map();
  // 지킬 장비(사다리·은퇴 선반)를 먼저 넣어, 같으면 지킬 장비가 남는다
  for (const e of [...inventory.filter(e => isKeptGear(e, shelf)), ...inventory.filter(e => isGiftGear(e) && !isKeptGear(e, shelf))]) {
    const key = giftGearKey(e);
    const kept = best.get(key);
    if (!kept || compareGiftGear(e, kept) > 0) best.set(key, e);
  }
  const removed = inventory.filter(e => isGiftGear(e) && !isKeptGear(e, shelf) && best.get(giftGearKey(e)) !== e);
  if (!removed.length) return { count: 0, sweat: 0 };
  s.set('inventory', inventory.filter(e => !removed.includes(e)));
  const character = s.get('character');
  if (character?.equipped) {
    const equipped = { ...character.equipped };
    let changed = false;
    for (const e of removed) if (equipped[e.slot] === e.id) { const next = best.get(giftGearKey(e)).id; carryShoeKm(s, e.id, next); equipped[e.slot] = next; changed = true; }
    if (changed) s.set('character', { ...character, equipped });
  }
  const sweat = walletLib.make(s).earnGift(GEAR_DUPLICATE_SWEAT * removed.length);
  return { count: removed.length, sweat };
}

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
  const dayOf = countedDayFor(runs);
  for (let wk = goals.startedWeek > mondayKey(fromKey) ? goals.startedWeek : mondayKey(fromKey); wk <= today; wk = addDays(wk, 7)) {
    // 끝나고 LATE_DAYS가 지난 주는 늦게 들어온 기록으로 새로 주지 않는다(주간 목표 달성 횟수와 같은 기간, 2026-12-14)
    if (!lateOpen(wk, now)) continue;
    if (met(targetForWeek(goals, wk), weekStats(runs, wk, undefined, dayOf))) out.push(wk);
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
    const shown = { ...item, name, qualityLabel: QUALITY[item.quality] };
    if (inventory.some(e => e.id === id)) return { ...shown, itemId: id, first };
    // 한 번 땀방울로 바꾼 선물 장비는 다시 넣지 않는다(같은 선물을 두 번 넣어도 땀방울은 한 번)
    const converted = s.get('giftGearConverted', []) || [];
    if (converted.includes(id)) return { ...shown, itemId: null, first: false, converted: true, amount: GEAR_DUPLICATE_SWEAT, added: 0 };
    const entry = { id, from: tpl?.id ?? null, slot: item.slot, grade: item.grade, quality: item.quality, stat: item.stat,
      bonus: { ...item.bonus }, name, got, paid: false, source: 'gift', gift: { kind: gift.kind, key: gift.key } };
    const shelf = shelvedIds(s);
    const same = inventory.filter(e => isGiftGear(e) && !isKeptGear(e, shelf) && giftGearKey(e) === giftGearKey(entry));
    const guards = inventory.filter(e => isKeptGear(e, shelf) && giftGearKey(e) === giftGearKey(entry));
    const kept = [...guards, ...same].reduce((top, e) => (!top || compareGiftGear(e, top) > 0 ? e : top), null);
    if (kept && compareGiftGear(entry, kept) <= 0) {
      // 이미 같거나 더 좋은 것이 있다: 새 장비는 받는 순간 땀방울 5
      s.set('giftGearConverted', [...converted, id].slice(-500));
      const added = walletLib.make(s).earnGift(GEAR_DUPLICATE_SWEAT);
      return { ...shown, itemId: null, first: false, converted: true, amount: GEAR_DUPLICATE_SWEAT, added,
        kept: { id: kept.id, name: kept.name, quality: kept.quality } };
    }
    // 새 장비가 가장 좋다: 넣고, 앞의 것은 땀방울 5. 끼고 있던 것이면 새 장비로 갈아 낀다
    s.set('inventory', [...inventory.filter(e => !same.includes(e)), entry]);
    if (!same.length) return { ...shown, itemId: id, first };
    const character = s.get('character');
    const wornEntry = same.find(e => character?.equipped?.[e.slot] === e.id);
    const worn = !!wornEntry;
    if (worn) { carryShoeKm(s, wornEntry.id, id); s.set('character', { ...character, equipped: { ...character.equipped, [item.slot]: id } }); }
    const ids = same.map(e => e.id);
    s.set('giftGearConverted', [...converted, ...ids].slice(-500));
    const amount = GEAR_DUPLICATE_SWEAT * same.length;
    const added = walletLib.make(s).earnGift(amount);
    return { ...shown, itemId: id, first, replaced: { name: same[0].name, quality: same[0].quality, count: ids.length, ids }, swapped: worn, amount, added };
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

/**
 * 달린 날 선물을 늦게 들어온 기록으로 새로 주는 기간(2026-12-14 사용자 결정): 그 날이 끝나고 LATE_DAYS(28일)까지.
 * 주간 목표·주간 완주 선물과 같은 기간이다. 오래 묵은 기록을 한꺼번에 가져와도 지난 달 선물이 쏟아지지 않는다.
 * 기간이 지난 날의 기록은 기록·인증·성장에는 그대로 쓰이고, 그날 선물만 새로 주지 않는다. 이미 받은 선물은 그대로.
 */
export const dailyGiftOpen = (key, now = new Date()) => now.getTime() < new Date(key + 'T00:00:00+09:00').getTime() + (1 + LATE_DAYS) * DAY;

// 기록이 지워져도 이미 받은 선물은 그 주의 한도에 든다.
function dailyGiftKeys(keys, ledger, cap) {
  const paid = new Set();
  const countByWeek = new Map();
  const add = week => countByWeek.set(week, (countByWeek.get(week) ?? 0) + 1);
  for (const entry of ledger) if (entry.kind === 'daily') {
    paid.add(entry.key);
    add(mondayKey(entry.key));
  }
  return [...new Set(keys)].sort().filter(key => {
    if (paid.has(key)) return false;
    const week = mondayKey(key);
    if ((countByWeek.get(week) ?? 0) >= cap) return false;
    add(week);
    return true;
  });
}

const validId = id => (typeof id === 'string' && id.length > 0) || Number.isFinite(id);
const hasRunIds = entry => Array.isArray(entry.runIds) && entry.runIds.length > 0 && entry.runIds.every(validId);

// 번호가 바뀐 워치 기록도 합치기 전과 같은 기록이다.
const partIds = run => [run.id, ...(run.mergedFrom ?? []).map(r => r.id), ...(run.aliases ?? [])].filter(validId);

// 엔진이 정한 첫 조각을 열쇠로 쓴다. 걷기와 지운 앞 조각도 연결에 쓰되 목표 시간에는 넣지 않는다.
function giftGroups(runs) {
  const firstOf = countedDayFor(runs, undefined, r => r);
  const groups = new Map();
  for (const r of runs) {
    const first = firstOf(r);
    if (!first) continue;
    if (!groups.has(first)) groups.set(first, { day: recordDay(first), ids: new Set(partIds(first)), parts: [] });
    const group = groups.get(first);
    for (const id of partIds(r)) group.ids.add(id);
    if (isAppliedRun(r)) group.parts.push(r);
  }
  return [...groups.values()].filter(g => g.parts.length && g.day);
}

// 정산한 날과 지금 날짜를 따로 센다. 같은 묶음에서 날짜가 달랐던 조각도 지급은 통째로 잠근다.
function settledDays(goals, week, groups) {
  const saved = goals.giftDaysByWeek?.[week];
  const dates = new Map();
  const end = addDays(week, 6);
  const inWeek = day => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && day >= week && day <= end;
  // 일부만 남기면 그 주를 채운 기록이 빠진다. 한 칸이라도 깨졌으면 날짜를 저장하기 전처럼 센다.
  const byId = Array.isArray(saved) && saved.length && saved.every(row =>
    Array.isArray(row) && row.length === 2 && validId(row[0]) && inWeek(row[1])) ? new Map(saved) : null;
  for (const group of groups) {
    for (const r of group.parts) {
      // 날짜 목록이 없는 옛 정산은 주 경계를 넘어간 조각만 원래 주로 돌린다.
      const day = byId ? partIds(r).map(id => byId.get(id)).find(Boolean)
        : inWeek(group.day) ? group.day : [recordDay(r), ...(r.mergedFrom ?? []).map(p => p.day)].find(inWeek);
      if (day) dates.set(r, day);
    }
  }
  return dates;
}

// 다른 주에도 들어갈 수 있는 묶음부터 빼 본다. 남은 것만으로 목표가 차면 뺀 것은 잠그지 않는다.
function fillingGroups(goals, week, groups, dates, shared) {
  const dayOf = r => dates.get(r);
  const target = targetForWeek(goals, week);
  const enough = list => met(target, weekStats(list.flatMap(g => g.parts), week, undefined, dayOf));
  let chosen = groups.filter(g => g.parts.some(r => dates.has(r)));
  if (!enough(chosen)) return null;
  const rank = g => Number(shared.has(g)) * 2 + Number(g.parts.some(r => mondayKey(recordDay(r)) !== week));
  chosen.sort((a, b) => rank(a) - rank(b) || a.day.localeCompare(b.day));
  for (let i = chosen.length - 1; i >= 0; i--) {
    const rest = chosen.toSpliced(i, 1);
    if (enough(rest)) chosen = rest;
  }
  return chosen;
}

// 이미 준 선물은 그대로 두고, 옛 원장에 빠진 번호만 한 번 채운다.
// 지금도 그 주에 남는 기록부터 쓰고, 모자랄 때만 주 경계를 넘은 묶음을 쓴다.
export function fillWeeklyRunIds(s, ledger = gifts.read(s), groups) {
  const paid = ledger.filter(e => e.kind === 'weekly');
  const used = new Set(paid.filter(hasRunIds).flatMap(e => e.runIds));
  const legacy = paid.filter(e => !hasRunIds(e) && Number.isFinite(Date.parse(e.key + 'T00:00:00Z')));
  if (!legacy.length) return used;
  const goals = s.get('goals');
  if (!goals?.target) return used;
  groups ??= giftGroups(giftRuns(s));
  const filled = new Map();
  for (const { key } of legacy) {
    const free = groups.filter(g => ![...g.ids].some(id => used.has(id)));
    const dates = settledDays(goals, key, free);
    const end = addDays(key, 6);
    const moved = new Set(free.filter(g => g.day < key || g.day > end));
    const chosen = fillingGroups(goals, key, free, dates, moved);
    if (!chosen) continue;
    const ids = chosen.flatMap(g => [...g.ids]);
    filled.set(key, ids);
    for (const id of ids) used.add(id);
  }
  if (filled.size) {
    const raw = s.get('gifts');
    const entries = (Array.isArray(raw) ? raw : raw.entries).map(e =>
      e?.kind === 'weekly' && filled.has(e.key) && !hasRunIds(e) ? { ...e, runIds: filled.get(e.key) } : e);
    s.set('gifts', Array.isArray(raw) ? entries : { ...raw, entries });
  }
  return used;
}

function weeklyGifts(s, runs, ledger, fromKey, now) {
  const goals = s.get('goals');
  if (!goals?.target || !goals.startedWeek) return [];
  const all = giftGroups(runs);
  const used = fillWeeklyRunIds(s, ledger, all);
  const paid = new Set(ledger.filter(e => e.kind === 'weekly').map(e => e.key));
  const groups = all.filter(g => ![...g.ids].some(id => used.has(id)));
  const achieved = new Set(achievedWeeksOf(goals));
  const weeks = [];
  const today = gifts.dayKey(now);
  const start = mondayKey(fromKey);
  for (let key = goals.startedWeek > start ? goals.startedWeek : start; key <= today; key = addDays(key, 7)) {
    if (!lateOpen(key, now) || paid.has(key)) continue;
    const current = new Map();
    for (const g of groups) if (mondayKey(g.day) === key) for (const r of g.parts) current.set(r, g.day);
    const settled = achieved.has(key) ? settledDays(goals, key, groups) : null;
    weeks.push({ key, current, settled });
  }
  const shared = new Set(groups.filter(g => weeks.filter(w =>
    g.parts.some(r => w.current.has(r) || w.settled?.has(r))).length > 1));
  // 이미 확정된 주가 먼저 고른다. 실제 선물은 아래에서 원래대로 날짜순으로 연다.
  weeks.sort((a, b) => Number(!!b.settled) - Number(!!a.settled));
  const todo = [];
  for (const { key, current, settled } of weeks) {
    const free = groups.filter(g => ![...g.ids].some(id => used.has(id)));
    const choices = [settled, current].filter(Boolean)
      .map(dates => fillingGroups(goals, key, free, dates, shared)).filter(Boolean);
    const cost = list => list.filter(g => shared.has(g)).length;
    const selected = choices.sort((a, b) => cost(a) - cost(b))[0];
    if (!selected) continue;
    const runIds = selected.flatMap(g => [...g.ids]);
    for (const id of runIds) used.add(id);
    todo.push({ kind: 'weekly', key, runIds, order: addDays(key, 6) + '~' });
  }
  return todo;
}

// 일일·주간 선물과 주간 한도 모두 같은 기록을 쓴다. 삭제 요약은 날짜만 잇는다.
const giftRuns = store => withoutPastOverlaps(runHistoryForGrowth(store), store.get('settings'))
  .filter(r => r?.applied && !r.past);

/**
 * 받을 선물을 모두 굴려 원장에 잠그고 받은 것을 넣는다. 새로 잠근 원장 줄의 목록을 돌려준다(없으면 []).
 * @param s store 또는 transaction의 draft
 * @param engine 진짜 계산 모듈(giftDays·rollGift·newGiftPity). 없으면 아무것도 하지 않는다
 */
export function grantGifts(s, engine, { now = new Date(), currentWeekOnly = false } = {}) {
  if (!engine?.rollGift || !engine.giftDays || !engine.newGiftPity) return [];
  const profile = s.get('profile');
  if (!profile?.joinedAt || !s.get('app')?.onboarded) return [];
  const since = gifts.ensureSince(s, now);
  const start = gifts.startAt(profile.joinedAt, since);
  if (!start) return [];
  const userId = ensureUserId(s);
  const runs = giftRuns(s);
  const ledger = gifts.read(s);
  const joined = gifts.dayKey(profile.joinedAt);
  const first = gifts.dayKey(start);
  const boundary = Date.parse(joinDayStart(profile.joinedAt));
  const days = currentWeekOnly ? [] : engine.giftDays(runs.map(replayGrowthRun), { now: iso(now) }).filter(key => {
    if (!dailyGiftOpen(key, now)) return false;
    if (first > joined) return key >= first;
    // 가입일과 그 앞의 현지 날짜에는 한국 자정 뒤에 시작한 기록이 있어야 한다.
    return key > joined || runs.some(r => Date.parse(r.startedAt) >= boundary && recordDay(r) === key);
  });
  const daily = dailyGiftKeys(days, ledger, engine.GIFT?.dailyPerWeek ?? 3)
    .map(key => ({ kind: 'daily', key, order: key }));
  const fromKey = currentWeekOnly && gifts.dayKey(now) > first ? gifts.dayKey(now) : first;
  const weekly = weeklyGifts(s, runs, ledger, fromKey, now);
  const todo = [...daily, ...weekly].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  const added = [];
  for (const { kind, key, runIds } of todo) {
    const pity = gifts.lastPity(gifts.read(s)) ?? engine.newGiftPity();
    const rolled = engine.rollGift({ userId, kind, key, grades: gradesOf(s.get('inventory', [])), pity });
    const items = rolled.items.map((item, i) => deliver(s, rolled, item, i, userId, now));
    if (gifts.lock(s, { ...rolled, items, runIds }, now)) added.push(gifts.read(s).find(e => e.kind === kind && e.key === key));
  }
  return added;
}

/**
 * 이 기록의 날이 "이번 주 선물은 다 받았어요"에 해당하는가: 그 날짜가 선물 날이 아니고, 그 주(한국 시간)에 달린 날 선물을 이미 셋 받았을 때.
 */
export function weekFullFor(s, engine, run, now = new Date()) {
  if (!engine?.giftDays || !run?.startedAt) return false;
  const runs = giftRuns(s);
  const days = engine.giftDays(runs.map(replayGrowthRun), { now: iso(now) });
  const day = countedDayFor(runs)(run);
  if (!day) return false;
  const monday = mondayKey(day);
  const cap = engine.GIFT?.dailyPerWeek ?? 3;
  const received = gifts.read(s).filter(entry => entry.kind === 'daily' && mondayKey(entry.key) === monday);
  if (received.some(entry => entry.key === day)) return false;
  if (received.length >= cap) return true;
  return !days.includes(day) && days.filter(d => mondayKey(d) === monday).length >= cap;
}
