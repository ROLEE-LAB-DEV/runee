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
import { isAppliedRun, mergedParts, partIds, validRunId } from './run-eligibility.js';
import { countedDayFor, isStampTime, withoutPastOverlaps } from './run-days.js';
import { recordDay, storedTime } from './kst.js';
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

// 지운 기록도 당시 선물을 복원할 때는 후보이다. 새로 줄 때는 살아 있는 조각만 센다.
function giftGroups(runs) {
  const firstOf = countedDayFor(runs, undefined, r => r);
  const groups = new Map();
  for (const r of runs) {
    const first = firstOf(r);
    if (!first) continue;
    if (!groups.has(first)) {
      const day = recordDay(first);
      groups.set(first, { day, week: day && mondayKey(day), first, ids: new Set(), parts: [], deleted: [] });
    }
    const group = groups.get(first);
    for (const id of partIds(r)) group.ids.add(id);
    if (isAppliedRun(r)) group.parts.push(r);
    else if (r.deleted) {
      const original = { ...r, deleted: false };
      if (isAppliedRun(original)) group.deleted.push(original);
    }
  }
  return [...groups.values()].filter(g => (g.parts.length || g.deleted.length) && g.day);
}

const inRange = (day, week, end) => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && day >= week && day <= end;
const enough = (target, week, groups, dates) =>
  met(target, weekStats(groups.flatMap(g => g.parts), week, undefined, r => dates.get(r)));

// 날짜 목록이 없는 옛 정산은 주 경계를 넘어간 조각만 원래 주로 돌린다.
function settledDays(goals, week, groups) {
  const saved = goals.giftDaysByWeek?.[week];
  const end = addDays(week, 6);
  const inWeek = day => inRange(day, week, end);
  const dates = new Map();
  if (Array.isArray(saved) && saved.length && saved.every(row =>
    Array.isArray(row) && row.length === 2 && validRunId(row[0]) && inWeek(row[1]))) {
    const byId = new Map(saved);
    for (const g of groups) for (const r of g.parts) {
      const day = partIds(r).map(id => byId.get(id)).find(Boolean);
      if (day) dates.set(r, day);
    }
    // 형식은 맞아도 일부가 사라져 달성을 설명할 수 없으면 옛 계산으로 돌아간다.
    if (enough(targetForWeek(goals, week), week, groups, dates)) return dates;
    dates.clear();
  }
  for (const g of groups) for (const r of g.parts) {
    const day = inWeek(g.day) ? g.day : [recordDay(r), ...mergedParts(r).map(p => p.day)].find(inWeek);
    if (day) dates.set(r, day);
  }
  return dates;
}

const compareGroups = (a, b) => a.day.localeCompare(b.day) ||
  Date.parse(a.first.startedAt) - Date.parse(b.first.startedAt) || String(a.first.id).localeCompare(String(b.first.id));

// 다른 주에도 들어갈 수 있는 묶음부터 빼 본다. 남은 것만으로 목표가 차면 뺀 것은 잠그지 않는다.
function fillingGroups(target, week, groups, dates, shared, keep) {
  let chosen = groups.filter(g => g.parts.some(r => dates.has(r)));
  // 하루에 한 번씩 각자 도장을 채운 주는 날짜순으로 필요한 날만 고르면 된다.
  if (target.type === 'days' && !keep?.size && !shared.size &&
      chosen.every(g => g.parts.length === 1 && g.first.id === g.parts[0].id && isStampTime(g.parts[0].durationSec) &&
        dates.get(g.parts[0]) === g.day && g.week === week) && new Set(chosen.map(g => g.day)).size === chosen.length) {
    return chosen.length >= target.n ? chosen.sort(compareGroups).slice(0, target.n) : null;
  }
  if (!enough(target, week, chosen, dates)) return null;
  const rank = g => Number(shared.has(g)) * 2 + Number(g.parts.some(r => (r === g.first ? g.week : mondayKey(recordDay(r))) !== week));
  chosen.sort((a, b) => rank(a) - rank(b) || compareGroups(a, b));
  for (let i = chosen.length - 1; i >= 0; i--) {
    if (keep?.has(chosen[i])) continue;
    const rest = chosen.toSpliced(i, 1);
    if (enough(target, week, rest, dates)) chosen = rest;
  }
  return chosen;
}

const idsOf = groups => groups.flatMap(g => [...g.ids]);
const overlaps = (g, used) => [...g.ids].some(id => used.has(id));

// 기록마다 현재 주와 원래 주에 한 번씩만 넣는다. 복원 불가한 주도 해당 주 안에서만 찾는다.
function indexWeeks(groups) {
  const weeks = new Map();
  for (const g of groups) {
    const keys = new Set([g.week]);
    for (const r of [...g.parts, ...g.deleted]) {
      const day = r === g.first ? g.day : recordDay(r);
      if (day && day !== g.day) keys.add(mondayKey(day));
      for (const p of mergedParts(r)) {
        if (typeof p.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(p.day) && Number.isFinite(Date.parse(p.day))) keys.add(mondayKey(p.day));
      }
    }
    for (const key of keys) {
      if (!weeks.has(key)) weeks.set(key, []);
      weeks.get(key).push(g);
    }
  }
  return weeks;
}

// 같은 달리기의 합치기 전후 시간을 더하지 않고 지급 당시 길이 하나만 쓴다.
function beforeMerge(r, inWeek, listedIds) {
  const original = mergedParts(r).find(p => inWeek(p.day ?? recordDay(r)) &&
    Number.isFinite(p.durationSec) && p.durationSec > 0 &&
    (!listedIds || (listedIds.has(p.id) && p.durationSec > r.durationSec)));
  return original ? { ...r, durationSec: original.durationSec } : r;
}

// 옛 판은 작업 시작과 성장 계산 뒤에 시계를 따로 읽었다. 실제 57밀리초 차이를 포함하되
// 별도 반영까지 섞이지 않도록 반영 시각에만 100밀리초까지 여유를 둔다.
const APPLY_GRACE_MS = 100;
function atPayment(entry, candidates) {
  const opened = storedTime(entry.openedAt);
  const paid = Number.isFinite(opened) ? opened : storedTime(entry.at);
  const end = addDays(entry.key, 6);
  const inWeek = day => inRange(day, entry.key, end);
  const groups = [];
  for (const g of candidates) {
    const parts = [];
    for (const r of [...g.parts, ...g.deleted]) {
      const applied = storedTime(r.appliedAt);
      const late = Number.isFinite(applied) ? applied > paid + APPLY_GRACE_MS : storedTime(r.startedAt) > paid;
      if (late || storedTime(r.deletedAt) < paid) continue;
      parts.push(beforeMerge(r, inWeek));
    }
    if (parts.length) groups.push({ ...g, parts });
  }
  return groups;
}

// 이미 받은 선물과 확인되는 번호는 지킨다. 부족할 때만 그 주의 다른 기록으로 채운다.
export function fillWeeklyRunIds(s, ledger = gifts.read(s), groups) {
  const paid = ledger.filter(e => e.kind === 'weekly' && Number.isFinite(Date.parse(e.key + 'T00:00:00Z')));
  const used = new Set();
  if (!paid.length) return used;
  const goals = s.get('goals');
  if (!goals?.target) return used;
  groups ??= giftGroups(giftRuns(s));
  const byWeek = indexWeeks(groups);
  const allIds = new Set(idsOf(groups));
  const repairs = [];
  for (const entry of paid) {
    const { key, runIds } = entry;
    const candidates = byWeek.get(key) ?? [];
    const ids = new Set(Array.isArray(runIds) ? runIds.filter(validRunId) : []);
    const found = new Set([...ids].filter(id => allIds.has(id)));
    for (const id of found) used.add(id);
    const target = targetForWeek(goals, key);
    if (found.size && found.size === runIds.length) {
      const known = candidates.filter(g => overlaps(g, found));
      // 뒤에 붙은 조각이 누락된 번호 대신 목표를 채우지 않도록 적힌 번호만 센다.
      const listed = known.map(g => ({ ...g, parts: [...g.parts, ...g.deleted]
        .filter(r => partIds(r).some(id => found.has(id))) }));
      if (enough(target, key, listed, settledDays(goals, key, listed))) continue;
      // 지급 전 늘어난 시간은 그대로 둔다. 줄어든 기록만 원장에 있는 옛 번호의 시간으로 다시 본다.
      const end = addDays(key, 6);
      const inWeek = day => inRange(day, key, end);
      const original = listed.map(g => ({ ...g, parts: g.parts.map(r => beforeMerge(r, inWeek, found)) }));
      if (enough(target, key, original, settledDays(goals, key, original))) continue;
    }
    repairs.push({ entry, candidates, target, found });
  }
  if (!repairs.length) return used;
  const pending = repairs.map(({ entry, candidates, target, found }) => {
    const key = entry.key;
    const free = atPayment(entry, candidates.filter(g => !overlaps(g, used) || overlaps(g, found)));
    const keep = new Set(free.filter(g => overlaps(g, found)));
    const dates = settledDays(goals, key, free);
    const moved = new Set(free.filter(g => g.week !== key));
    return { key, target, found, groups: free, dates: [dates], moved, keep };
  });
  const filled = new Map();
  const plan = chooseWeeks(pending);
  for (const { key, found, moved } of pending) {
    const chosen = plan.get(key);
    // 원본이 사라져 모자라면 다른 주로 넘어간 기록만 보수적으로 막는다.
    const ids = idsOf(chosen ?? [...moved]);
    for (const id of ids) used.add(id);
    if (chosen) filled.set(key, [...new Set([...found, ...ids])]);
  }
  if (filled.size) {
    const raw = s.get('gifts');
    const entries = (Array.isArray(raw) ? raw : raw.entries).map(e =>
      e?.kind === 'weekly' && filled.has(e.key) ? { ...e, runIds: filled.get(e.key) } : e);
    s.set('gifts', Array.isArray(raw) ? entries : { ...raw, entries });
  }
  return used;
}

// 다른 주와 겹치는 묶음 하나를 양보할 때마다 그 주를 채울 다른 방법을 찾는다.
// 겹치는 묶음 없이도 채워지면 한 가지면 충분하다.
function weekChoices({ key, target, groups, dates, keep, moved }, shared) {
  const choices = new Map();
  const borderOf = list => list.filter(g => shared.has(g.first));
  const signature = list => JSON.stringify(list.map(g => g.first.id).sort());
  const preferLocal = moved ?? new Set(borderOf(groups));
  for (const date of dates) {
    const tried = new Set();
    const remaining = [groups];
    while (remaining.length) {
      const free = remaining.pop();
      const chosen = fillingGroups(target, key, free, date, preferLocal, keep);
      if (!chosen) continue;
      const border = borderOf(chosen);
      if (!border.length) return [{ chosen, border }];
      const id = signature(border);
      if (!choices.has(id)) choices.set(id, { chosen, border });
      for (const g of border) {
        if (keep?.has(g)) continue;
        const rest = free.filter(item => item !== g);
        const next = signature(borderOf(rest));
        if (!tried.has(next)) { tried.add(next); remaining.push(rest); }
      }
    }
  }
  return [...choices.values()].sort((a, b) => a.border.length - b.border.length);
}

// 날짜순으로 한 주씩 이어 본다. 다음 주들이 쓸 수 있는 묶음이 같으면 더 많은 주를 채운 쪽만 남긴다.
// 정산한 주가 하나라도 더 많으면 그쪽이 우선이다. 동점이면 앞 주의 선택을 지킨다.
function chooseWeeks(weeks) {
  const last = new Map(), shared = new Set();
  weeks.sort((a, b) => a.key.localeCompare(b.key));
  for (const w of weeks) for (const { first } of w.groups) {
    if (last.has(first)) shared.add(first);
    last.set(first, w.key);
  }
  const result = new Map();
  if (!shared.size) {
    for (const w of weeks) {
      const [choice] = weekChoices(w, shared);
      if (choice) result.set(w.key, choice.chosen);
    }
    return result;
  }
  let plans = [{ taken: new Set(), score: 0 }];
  for (const w of weeks) {
    const choices = weekChoices(w, shared);
    const next = new Map();
    for (const plan of plans) {
      for (const choice of [...choices, null]) {
        const border = choice?.border.map(g => g.first) ?? [];
        if (border.some(first => plan.taken.has(first))) continue;
        const taken = new Set([...plan.taken, ...border].filter(first => last.get(first) > w.key));
        const state = JSON.stringify([...taken].map(r => r.id).sort());
        const score = plan.score + (choice ? 1 + (w.settled ? weeks.length : 0) : 0);
        if (!next.has(state) || score > next.get(state).score) {
          next.set(state, { taken, score, previous: plan, key: w.key, chosen: choice?.chosen });
        }
      }
    }
    plans = [...next.values()];
  }
  for (let p = plans[0]; p?.key; p = p.previous) if (p.chosen) result.set(p.key, p.chosen);
  return result;
}

function weeklyGifts(s, runs, ledger, fromKey, now) {
  const goals = s.get('goals');
  if (!goals?.target || !goals.startedWeek) return [];
  const all = giftGroups(runs);
  const used = fillWeeklyRunIds(s, ledger, all);
  const paid = new Set(ledger.filter(e => e.kind === 'weekly').map(e => e.key));
  const free = all.filter(g => g.parts.length && !overlaps(g, used));
  const achieved = new Set(achievedWeeksOf(goals));
  const weeks = [];
  const today = gifts.dayKey(now);
  const start = mondayKey(fromKey);
  for (let key = goals.startedWeek > start ? goals.startedWeek : start; key <= today; key = addDays(key, 7)) {
    if (!lateOpen(key, now) || paid.has(key)) continue;
    const current = new Map();
    for (const g of free) if (g.week === key) for (const r of g.parts) current.set(r, g.day);
    const settled = achieved.has(key) ? settledDays(goals, key, free) : null;
    const dates = settled ? [settled, current] : [current];
    const groups = free.filter(g => g.parts.some(r => dates.some(d => d.has(r))));
    weeks.push({ key, target: targetForWeek(goals, key), groups, dates, settled });
  }
  return [...chooseWeeks(weeks)].map(([key, chosen]) => ({
    kind: 'weekly', key, runIds: idsOf(chosen), order: addDays(key, 6) + '~',
  }));
}

// 일일·주간 선물과 주간 한도 모두 같은 기록을 쓴다. 삭제 요약은 날짜만 잇는다.
const giftRuns = store => withoutPastOverlaps(runHistoryForGrowth(store), store.get('settings'))
  .filter(r => r?.applied && !r.past);

/**
 * 받을 선물을 모두 굴려 원장에 잠그고 받은 것을 넣는다. 새로 잠근 원장 줄의 목록을 돌려준다(없으면 []).
 * @param s store 또는 transaction의 draft
 * @param engine 진짜 계산 모듈(giftDays·rollGift·newGiftPity). 없으면 아무것도 하지 않는다
 */
export function grantGifts(s, engine, { now = new Date(), openedAt = now, currentWeekOnly = false } = {}) {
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
    if (gifts.lock(s, { ...rolled, items, runIds }, openedAt)) added.push(gifts.read(s).find(e => e.kind === kind && e.key === key));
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
