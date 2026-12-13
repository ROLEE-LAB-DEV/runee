// 함께 달린 신발(2026-12-12 사용자 결정, 2026-12-13 경제 정리 2차). 성능 0·닳지 않는 기념 표시다.
// 기록에 적힌 "그날 낀 장비"(run.gearWorn, 경제 정리 1차부터)로 신발마다 함께 달린 km를 센다. 그 전 기록은 세지 않는다(거슬러 지어내지 않음).
//   - 100·300·500km에 기념 표시. 500km 넘은 신발은 "은퇴 선반"에 올려 둘 수 있다(언제든 다시 신음, 자유 선택).
//   - 같은 칸·등급에서 더 좋은 선물 장비로 저절로 갈아 낄 때(겹친 선물 장비 정리)는 앞 신발의 km를 이어 간다:
//     store 'gearLine' = { [새 장비 id]: 처음 장비 id }. 직접 바꿔 낄 때는 잇지 않는다(다른 신발이다).
//   - store 'shoeShelf' = { ids: [은퇴 선반의 신발 id] }
import { isAppliedRun } from './run-eligibility.js';

export const SHOE_MARKS = Object.freeze([100, 300, 500]);
export const RETIRE_KM = 500;

/** 자동으로 갈아 낀 장비가 앞 장비의 km를 이어 가게 적는다 */
export function carryShoeKm(s, fromId, toId) {
  if (!fromId || !toId || fromId === toId) return;
  const line = { ...(s.get('gearLine') || {}) };
  line[toId] = line[fromId] ?? fromId;
  s.set('gearLine', line);
}
export const rootOf = (line, id) => line?.[id] ?? id;

/** 처음 장비 id → 함께 달린 km. 반영한(applied) 실제 기록만, 직접 입력·지운 기록·가입 전 기록은 빼고 */
export function shoeKmMap(runs, line) {
  const out = new Map();
  for (const run of runs || []) {
    const shoe = run?.gearWorn?.shoes;
    if (!shoe || !isAppliedRun(run) || run.source === 'manual' || run.recordingMethod === 'manual') continue;
    const root = rootOf(line, shoe);
    out.set(root, (out.get(root) || 0) + (Number(run.distanceM) || 0) / 1000);
  }
  return out;
}
/** 신발 하나가 함께 달린 km(소수 첫째 자리) */
export function shoeKm(store, id, map = shoeKmMap(store.get('runs') || [], store.get('gearLine'))) {
  return Math.round((map.get(rootOf(store.get('gearLine'), id)) || 0) * 10) / 10;
}
/** 닿은 가장 큰 기념 거리(0·100·300·500) */
export const shoeMark = km => SHOE_MARKS.filter(mark => km >= mark).at(-1) ?? 0;

export const shelfIds = store => store.get('shoeShelf')?.ids ?? [];
export const onShelf = (store, id) => shelfIds(store).includes(id);
/** 은퇴 선반에 올린다: 500km 넘은 신발, 지금 신고 있지 않은 것만 */
export function shelve(store, id) {
  if (!id || onShelf(store, id) || shoeKm(store, id) < RETIRE_KM) return false;
  if (store.get('character')?.equipped?.shoes === id) return false;
  store.set('shoeShelf', { ids: [...shelfIds(store), id] });
  return true;
}
/** 선반에서 내린다(다시 신을 때도 부른다) */
export function unshelve(store, id) {
  if (!onShelf(store, id)) return false;
  store.set('shoeShelf', { ids: shelfIds(store).filter(x => x !== id) });
  return true;
}

/**
 * 이 기록으로 그날 신은 신발이 100·300·500km를 넘었으면 그 거리(인증 카드에 작게 "이 신발로 300km"). 아니면 0.
 * 그날 신발의 처음 장비(rootOf)로 이 기록까지(시작 시각 순) 쌓인 km를 센다.
 */
export function shoeMarkOn(runs, line, runId) {
  const run = (runs || []).find(r => r?.id === runId);
  const shoe = run?.gearWorn?.shoes;
  if (!shoe || !isAppliedRun(run) || run.source === 'manual') return 0;
  const root = rootOf(line, shoe);
  const at = Date.parse(run.startedAt);
  const before = shoeKmMap((runs || []).filter(r => r !== run && (Date.parse(r?.startedAt) < at || (Date.parse(r?.startedAt) === at && String(r.id) < String(run.id)))), line).get(root) || 0;
  const after = before + (Number(run.distanceM) || 0) / 1000;
  return SHOE_MARKS.filter(mark => before < mark && after >= mark).at(-1) ?? 0;
}
