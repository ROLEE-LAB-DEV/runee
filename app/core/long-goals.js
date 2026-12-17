// 오래 쓴 사람이 다음에 쫓을 것(2026-12-12, briefs/개발-3달째이후-경험.md). 화면 없음, node에서도 불러진다.
// 새 성장 수단을 만들지 않는다(원칙 2): 이미 있는 배지(보드)·배지 수집 단계·펫 친해지기를 끌어올리고,
// 배지가 끝난 뒤에는 "달린 날·누적 거리 이정표"(보상 없는 기념 표시)를 이어 준다. 모든 값은 기록 전체로 다시 세어도 같다.
import { evaluate, totalKm } from './badges.js';
import { runHistoryForGrowth } from './run-growth-replay.js';
import { stampDays } from './milestones.js';
import { appliedRunsForGoals } from './run-days.js';
import { LONG_GOALS as COPY } from '../copy/long-goals.js';

/** 누적 거리 이정표(km). 누적 50km는 배지가 맡는다. 끝에 닿으면 1,000km마다 */
export const KM_MARKS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000];
/** 달린 날 이정표(배지와 같은 셈: 한 주 최대 4일). 100일까지는 꾸준함 배지가 맡는다. 끝에 닿으면 100일마다 */
export const DAY_MARKS = [150, 200, 250, 300, 365, 400, 500, 600, 730, 1000];
export const nextMark = (marks, now, step) => marks.find(mark => mark > now) ?? (Math.floor(now / step) + 1) * step;

/**
 * 다음에 쫓을 것: [{ key, kind, title, now, goal, unit, left, reward }] — 남은 비율이 작은 것부터 max개.
 * engine: petBond·badgeCollection(없으면 그 항목만 뺀다) · pet: 함께 달리는 펫 { name, sweat } 또는 null
 * 숨은 배지는 이름을 드러내지 않고 hiddenLeft(개수)로만 돌려준다.
 */
export function longGoals(store, engine = {}, { pet = null, max = 3 } = {}) {
  const runs = runHistoryForGrowth(store);
  const list = [];
  const board = evaluate(store);
  const earned = store.get('badges')?.earned || {};
  for (const b of board) {
    if (b.met || earned[b.id] || b.hidden) continue;
    list.push({ key: b.id, kind: 'badge', title: COPY.badge(b.name), now: b.now, goal: b.goal, unit: b.unit, reward: b.reward ?? null });
  }
  const hiddenLeft = board.filter(b => b.hidden && !b.met && !earned[b.id]).length;
  // 배지 수집 단계(3·6·10개): 칭호·테두리·수집 선물
  const count = Object.keys(earned).length;
  try {
    const info = engine.badgeCollection?.(count);
    if (info?.next) list.push({ key: 'collection', kind: 'collection', title: COPY.collection(info.next.count, info.next.title), now: count, goal: info.next.count, unit: '개' });
  } catch { /* 엔진이 없으면 뺀다 */ }
  // 이정표: 같은 종류의 배지를 다 모은 뒤부터
  const days = stampDays(runs);
  if (days >= 100) { const goal = nextMark(DAY_MARKS, days, 100); list.push({ key: 'days-' + goal, kind: 'days', title: COPY.days(goal), now: days, goal, unit: '일' }); }
  const km = Math.floor(totalKm(runs));
  if (km >= 50) { const goal = nextMark(KM_MARKS, km, 1000); list.push({ key: 'km-' + goal, kind: 'km', title: COPY.km(goal), now: km, goal, unit: 'km' }); }
  // 함께 달리는 펫의 다음 친해지는 단계
  try {
    const bond = pet && engine.petBond?.(pet.sweat || 0);
    if (bond?.next) list.push({ key: 'pet', kind: 'pet', title: COPY.pet(pet.name, bond.next.label), now: Math.floor(pet.sweat || 0), goal: bond.next.at, unit: '땀방울' });
  } catch { /* 펫 계산이 없으면 뺀다 */ }
  for (const goal of list) goal.left = Math.max(0, Math.ceil(goal.goal - goal.now));
  const rest = goal => goal.left / Math.max(1, goal.goal);
  // 이정표(보상 없음)는 같은 남은 비율이면 배지·펫 뒤에
  const order = { badge: 0, collection: 1, pet: 2, days: 3, km: 4 };
  const sorted = list.filter(goal => goal.left > 0).sort((a, b) => rest(a) - rest(b) || order[a.kind] - order[b.kind]);
  return { goals: sorted.slice(0, max), hiddenLeft, badgesDone: !board.some(b => !b.met && !earned[b.id]) };
}

/** 내 기록(자기 기록 도전용 표시): 가장 긴 달리기, 5km 넘게 달린 날 가장 빠른 페이스(초/km), 달린 날(배지와 같은 셈), 누적 km. 지시하지 않고 보여 주기만 한다. */
export function myRecords(runs, displayed = runs) {
  // 도장과 겹침 판정은 처음 반영한 값으로, 개인 기록은 내 기록 화면과 같은 값으로 센다.
  const updated = new Map(displayed.filter(r => r.growthBeforeRoute).map(r => [r.id, r]));
  let longest = 0, best = null, meters = 0;
  for (const original of appliedRunsForGoals(runs)) {
    const run = updated.get(original.id) ?? original;
    const m = run.distanceM || 0, s = run.durationSec || 0;
    meters += m;
    longest = Math.max(longest, m);
    if (m >= 5000 && s > 0) { const pace = s / (m / 1000); if (best == null || pace < best) best = pace; }
  }
  // 경로 계산의 작은 오차로 3km가 2km가 되지 않게 합계만 1m 단위로 맞춘다.
  return { longestKm: Math.round(longest / 100) / 10, best5kPace: best, days: stampDays(runs), km: Math.floor(Math.round(meters) / 1000) };
}

export const paceText = sec => { const r = Math.round(sec); return `${Math.floor(r / 60)}'${String(r % 60).padStart(2, '0')}"`; };
