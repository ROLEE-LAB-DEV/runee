// 선물함 (2026-12-08, design/A16 1장). "운영자 쪽에서 오는 것"만 들어온다: 행사 보상(event), 모두에게 선물(all), 테스터 기념품(tester).
// 달린 결과로 바로 오는 것(완주 선물·숨은 배지·마일스톤 옷)은 그 자리에서 받는다.
// 출처는 from 한 칸으로만 가른다. 서버 우편함이 생기면 from 'server'를 서버가 내려 주는 부분만 갈아 끼운다(1-5).
//
// store 'inbox' = {
//   entries: [{ id, from, ref, items, title, note, reason, perf, addedAt, claimedAt }],   // 같은 id는 한 번만 들어온다. 받은 줄은 지우지 않는다
//   rules: { <행사 id>: 처음 본 조건·보상·기간 },     // core/events.js lockRules (2-5)
//   seenNotices: [<공지 id>],                         // ② 방(공지 시트)
//   highWater: ISO | null,                            // 앱이 본 가장 늦은 서버 시각(2-4). 폰 시계로는 올리지 않는다
//   clock: { server, phone } | null,                  // 마지막으로 본 서버·폰 시각 짝(시계 어긋남 판단)
//   feed: { at, updated, data: { events, notices } } | null,   // 원격 목록 사본(② 방이 core/events.js acceptFeed로 넣는다)
//   feedUpdated: ISO | null,                          // 받아들인 가장 새 updated(옛 파일 막기)
// }
import { itemById, eventRewardOk } from './catalog.js';

const KEY = 'inbox';
export const FROMS = ['event', 'all', 'tester'];   // (나중) 'server'
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 테스터 기념품으로 줄 수 있는 것: source 'tester' 아이템 + 인증 2일의 도심 흑백 배색 러닝복(상점에서도 파는 옷이라 행사 보상 검사를 걸지 않는다, A16 1-4) */
export const TESTER_EXTRA = ['outfit-city-mono'];
const testerOk = id => itemById(id)?.source === 'tester' || TESTER_EXTRA.includes(id);

/** 받을 때 다시 보는 허용 목록(A16 3-3의 4: 목록을 받을 때와 [받기]를 누를 때 두 번) */
export function allowed(entry) {
  if (!isObj(entry) || !Array.isArray(entry.items) || !entry.items.length) return false;
  if (entry.from === 'event' || entry.from === 'all') return entry.items.every(eventRewardOk);
  if (entry.from === 'tester') return entry.items.every(testerOk);
  return false;
}

export function normalize(raw) {
  const box = isObj(raw) ? { ...raw } : {};
  box.entries = Array.isArray(box.entries) ? box.entries.filter(isObj) : [];
  box.rules = isObj(box.rules) ? box.rules : {};
  box.seenNotices = Array.isArray(box.seenNotices) ? box.seenNotices.filter(id => typeof id === 'string') : [];
  box.highWater = typeof box.highWater === 'string' && Number.isFinite(Date.parse(box.highWater)) ? box.highWater : null;
  box.clock = isObj(box.clock) ? box.clock : null;
  box.feed = isObj(box.feed) ? box.feed : null;
  box.feedUpdated = typeof box.feedUpdated === 'string' ? box.feedUpdated : null;
  return box;
}
/** store 또는 transaction의 draft에서 읽는다 */
export const read = s => normalize(s?.get?.(KEY));
export const write = (s, box) => s.set(KEY, normalize(box));
export function update(s, fn) {
  const box = fn(read(s)) ?? read(s);
  write(s, box);
  return box;
}

function validEntry(e) {
  return isObj(e) && typeof e.id === 'string' && !!e.id && FROMS.includes(e.from) &&
    Array.isArray(e.items) && e.items.length > 0 && e.items.every(id => typeof id === 'string' && !!id);
}

/** 선물 한 건을 넣는다. 같은 id가 이미 있으면 넣지 않는다(false). */
export function add(s, entry) {
  if (!validEntry(entry)) return false;
  const box = read(s);
  if (box.entries.some(e => e.id === entry.id)) return false;
  box.entries.push({ ref: null, title: '', note: '', reason: '', perf: false, addedAt: new Date().toISOString(), claimedAt: null, ...entry });
  write(s, box);
  return true;
}

export const pending = s => read(s).entries.filter(e => !e.claimedAt);
export const claimed = s => read(s).entries.filter(e => e.claimedAt).sort((a, b) => String(b.claimedAt).localeCompare(String(a.claimedAt)));
export const hasPending = s => pending(s).length > 0;

const inventorySource = from => (from === 'tester' ? 'tester' : 'event');

/** draft 안에서 한 건 받기. 보관함에 넣기와 claimedAt 적기를 같은 저장 묶음에서 한다. */
function claimIn(draft, id, now) {
  const box = read(draft);
  const entry = box.entries.find(e => e.id === id);
  if (!entry) return { ok: false, why: 'missing' };
  if (entry.claimedAt) return { ok: false, why: 'claimed' };
  if (!allowed(entry)) return { ok: false, why: 'blocked' };
  const inv = draft.get('inventory') ?? [];
  const list = Array.isArray(inv) ? inv : [];
  const have = new Set(list.map(item => item?.id));
  const at = new Date(now).toISOString();
  const fresh = [...new Set(entry.items)].filter(itemId => !have.has(itemId));   // 한 줄에 같은 아이템이 두 번 적혀도 한 벌
  if (fresh.length) draft.set('inventory', [...list, ...fresh.map(itemId => ({ id: itemId, got: at, paid: false, source: inventorySource(entry.from) }))]);
  entry.claimedAt = at;
  write(draft, box);
  return { ok: true, entry: { ...entry }, items: [...entry.items], fresh, patch: entry.items.find(itemId => itemById(itemId)?.patch) ?? null };
}

/**
 * [받기]: 보관함(inventory)에 넣고 받은 시각을 적는다(한 트랜잭션). 받을 때 허용 목록을 다시 본다.
 * @returns {{ ok: boolean, why?: 'missing'|'claimed'|'blocked', items?: string[], fresh?: string[], patch?: string|null }}
 */
export function claim(store, id, { now = new Date() } = {}) {
  return store.transaction(draft => claimIn(draft, id, now));
}

/** [모두 받기]: 받을 수 있는 것을 한 번에(한 트랜잭션). 허용 목록에 걸린 것은 남겨 둔다. */
export function claimAll(store, { now = new Date() } = {}) {
  return store.transaction(draft => {
    const results = pending(draft).map(e => claimIn(draft, e.id, now)).filter(r => r.ok);
    return { count: results.length, items: results.flatMap(r => r.items), patch: results.map(r => r.patch).find(Boolean) ?? null, results };
  });
}
