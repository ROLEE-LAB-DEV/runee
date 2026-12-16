// 메달(공식 경기 순위)과 배지 수집 보상(6차, 설계 design/A6-메달·배지.md, 계산은 엔진 2.4).
//  - 메달은 기록장(contestLog)의 공식 경기 결과로 매번 다시 센다(engine.medalsFrom). 보관함에 넣지 않으므로 잃지 않는다.
//  - 메달 칸(character.equipped.charm)에는 하나만. 이용자가 고른 적이 없으면 engine.bestMedal로 자동, 고르면 그 선택을 저장한다.
//  - 배지 수집(3·6·10개)은 한 번씩: 칭호·프로필 테두리·수집 선물(완주 선물 원장에 같은 방식으로 잠근다).
// store 'medals' = { seen: [메달 id], picked: id|'none'|null, lastSet: id|null, collection: { '3': { at }, ... } }
import { ITEMS, MEDAL_ITEMS } from './catalog.js';
import { competition as copy } from '../copy/competition.js';
import * as gifts from './gifts.js';
import { ensureUserId, gradesOf } from './gift-grant.js';
import { deliverGift } from './gift-grant.js';

const KEY = 'medals';
const COURSES = new Set(['river-5k', 'hill-5k', 'final-hill-10k']);
export const COLLECTION_SKIN = ITEMS.find(item => item.id === 'acc-dawn-cap');
const emptyState = () => ({ seen: [], picked: null, lastSet: null, collection: {} });
export const read = s => ({ ...emptyState(), ...(s.get(KEY) || {}) });

/** 기록장 → 엔진에 넣을 공식 경기 결과(오래된 것부터). 코스를 모르는 옛 기록은 강변 5km로 본다. */
export function results(log) {
  return (log || []).filter(e => e && e.rewardEligible && Number.isInteger(e.rank) && e.rank >= 1)
    .map(e => ({ rank: e.rank, course: COURSES.has(e.courseId) ? e.courseId : 'river-5k', at: e.endedAt, raceId: e.raceId }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** 지금까지 딴 메달 목록: 카탈로그 아이템 + earnedAt(딴 날) + raceId(딴 경기 번호) */
export function earned(s, engine) {
  if (!engine?.medalsFrom) return [];
  const list = results(s.get('contestLog', []) || []);
  let medals;
  try { medals = engine.medalsFrom(list.map(({ rank, course }) => ({ rank, course }))); } catch { return []; }
  return medals.map(m => {
    const base = MEDAL_ITEMS.find(i => i.id === m.id);
    return base ? { ...base, earnedAt: list[m.at]?.at ?? null, raceId: list[m.at]?.raceId ?? null, order: m.at } : null;
  }).filter(Boolean).sort((a, b) => a.order - b.order);
}

/** 코스별 1위 횟수(공식 경기만) */
export function courseWins(s) {
  const out = {};
  for (const r of results(s.get('contestLog', []) || [])) if (r.rank === 1) out[r.course] = (out[r.course] ?? 0) + 1;
  return out;
}

/** 메달 칸에 끼울 메달 id: 고른 것(있고 땄으면) > 엔진 자동 > 없음 */
export function pickId(s, engine, medals = earned(s, engine), st = read(s)) {
  if (st.picked === 'none') return null;
  if (st.picked && medals.some(m => m.id === st.picked)) return st.picked;
  if (!medals.length) return null;
  let stats = null;
  try { stats = engine.displayStats(s.get('body')); } catch { /* 능력치를 몰라도 고른다 */ }
  return engine.bestMedal(medals, stats)?.id ?? null;
}

/**
 * 메달 칸을 맞춘다(여러 번 불러도 같은 결과). 이용자가 꾸미기에서 직접 바꾼 것은 선택으로 저장한다.
 * @returns {{ equipped: string|null, newMedals: object[] }} newMedals = 아직 보여 주지 않은 메달(연출용, 표시는 markSeen)
 */
export function sync(s, engine) {
  const medals = earned(s, engine);
  const st = read(s);
  const character = s.get('character');
  const isMedalId = id => MEDAL_ITEMS.some(i => i.id === id);
  let changed = false;
  if (character) {
    const cur = character.equipped?.charm ?? null;
    if (cur !== st.lastSet) {
      // 마지막으로 맞춘 값과 다르면 이용자가 바꾼 것
      if (cur && medals.some(m => m.id === cur)) { st.picked = cur; changed = true; }
      else if (!cur && st.lastSet) { st.picked = 'none'; changed = true; }
    }
    const target = pickId(s, engine, medals, st);
    // 메달이 아닌 것이 charm 칸에 남아 있으면(옛 자료) 비운다
    if ((character.equipped?.charm ?? null) !== target && (target || isMedalId(cur) || cur)) {
      s.set('character', { ...character, equipped: { ...(character.equipped || {}), charm: target } });
    }
    if (st.lastSet !== target) { st.lastSet = target; changed = true; }
  }
  // 처음 한 번은 이미 딴 메달을 조용히 "본 것"으로 둔다(옛 이용자에게 지난 메달 연출을 몰아 보이지 않게)
  const firstTime = !s.get(KEY);
  if (firstTime) { st.seen = medals.map(m => m.id); changed = true; }
  const newMedals = medals.filter(m => !st.seen.includes(m.id));
  if (changed || firstTime) s.set(KEY, st);
  return { equipped: st.lastSet, newMedals };
}

/** 연출을 보여 준 메달을 "본 것"으로 */
export function markSeen(s, ids) {
  const st = read(s);
  const seen = new Set([...st.seen, ...ids]);
  s.set(KEY, { ...st, seen: [...seen] });
}

/** 한 판에서 같이 딴 메달 가운데 연출할 큰 것 하나(능력치 합이 가장 큰 것, 같으면 나중) */
export function biggest(list) {
  const size = m => Object.values(m.bonus || {}).reduce((a, v) => a + v, 0);
  return [...list].sort((a, b) => size(b) - size(a) || b.order - a.order)[0] ?? null;
}

/** 메달 칸 능력치를 짧게: "스퍼트 +0.1" */
export function bonusText(item, statNames) {
  const [stat, value] = Object.entries(item?.bonus || {})[0] ?? [];
  return stat ? `${statNames[stat]?.name ?? stat} +${value}` : '';
}

// ───── 배지 수집 ─────
/** 모은 배지 수: 배지 보드의 공개 배지 + 숨은 배지(메달·기록 기념 표시는 세지 않는다) */
export const badgeCount = s => Object.keys(s.get('badges')?.earned || {}).length;

/**
 * 모은 수가 3·6·10에 닿았는데 아직 받지 않은 단계를 한 번씩 준다(칭호·테두리 기록, 수집 선물을 원장에 잠금).
 * 같은 단계는 다시 주지 않는다(store 'medals'.collection과 원장의 kind+key 둘 다로 막는다).
 * @returns {{ tier: object, gift: object|null }[]} 이번에 새로 받은 단계
 */
export function grantCollection(s, engine, { now = new Date() } = {}) {
  if (!engine?.badgeCollection || !engine.rollGift) return [];
  const count = badgeCount(s);
  const { reached } = engine.badgeCollection(count);
  const st = read(s);
  const out = [];
  for (const tier of reached) {
    const id = String(tier.count);
    const inventory = s.get('inventory', []) || [];
    const skin = tier.count === 10 && !inventory.some(item => item?.id === COLLECTION_SKIN.id) ? COLLECTION_SKIN : null;
    if (skin) s.set('inventory', [...inventory, { id: skin.id, got: new Date(now).toISOString(), paid: false, source: 'badge' }]);
    // 예전에 10개 보상을 받은 사람도 스킨은 한 번 받는다.
    if (st.collection[id] && skin) out.push({ tier, gift: null, skin });
    if (st.collection[id]) continue;
    let gift = null;
    const ledger = gifts.read(s);
    if (s.get('profile')?.joinedAt && !gifts.has(ledger, 'collection', tier.gift)) {
      const userId = ensureUserId(s);
      const pity = gifts.lastPity(ledger) ?? engine.newGiftPity();
      const rolled = engine.rollGift({ userId, kind: 'collection', key: tier.gift, grades: gradesOf(s.get('inventory', [])), pity });
      const items = rolled.items.map((item, i) => deliverGift(s, rolled, item, i, userId, now));
      // 수집 선물은 달린 날 선물의 보장 횟수(pity)를 건드리지 않는다
      if (gifts.lock(s, { ...rolled, items, pity: null }, now)) gift = gifts.read(s).find(e => e.kind === 'collection' && e.key === tier.gift) ?? null;
    }
    st.collection[id] = { at: (now instanceof Date ? now : new Date(now)).toISOString() };
    out.push({ tier, gift, skin });
  }
  if (out.length) s.set(KEY, st);
  return out;
}

/** 받은 수집 단계 가운데 가장 높은 것: 칭호·테두리 */
export function collectionStatus(s, engine) {
  const st = read(s);
  const count = badgeCount(s);
  const info = engine?.badgeCollection ? engine.badgeCollection(count) : { reached: [], next: null, left: 0 };
  const got = info.reached.filter(t => st.collection[String(t.count)]);
  const top = got.at(-1) ?? null;
  const frameTier = [...got].reverse().find(t => t.frame) ?? null;
  return { count, ...info, got, title: top?.title ?? null, frame: frameTier?.frame ?? null };
}

/** 배지 수집 단계를 새로 받은 날의 한 줄: "배지 6개를 모았어요 · 칭호 「배지 애호가」 · 프로필 테두리 · 수집 선물" */
export function collectionLine(list) {
  const last = list?.at?.(-1)?.tier;
  if (!last) return null;
  const parts = [`배지 ${last.count}개를 모았어요`, `칭호 「${last.title}」`];
  if (last.frame) parts.push(last.frame === 'silver' ? '은 테두리' : '동 테두리');
  if (list.some(entry => entry.gift)) parts.push('수집 선물이 도착했어요');
  const skin = list.find(entry => entry.skin)?.skin;
  if (skin) parts.push(copy.collectionSkin(skin.name));
  return parts.join(' · ');
}

/** 이용자의 선택을 지우고 다시 자동으로(메달 칸을 엔진 추천 메달로) */
export function resetPick(s) {
  const st = read(s);
  s.set(KEY, { ...st, picked: null });
}
