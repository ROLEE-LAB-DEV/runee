// 성능 배지(꾸준함·훈련량)와 기록 기념 표시를 기록에서 얻는다(B2 3-2, B3 4장). 나머지 배지·숨은 배지는 core/badges.js. 기록 전체로 다시 세어도 같은 값이다.
//  도장 날: 그날 실제로 달린 시간이 10분 이상인 날, 한 주에 최대 4일까지만 센다(직접 입력 제외)
//  달리기 땀방울 누적: 지갑의 runSweatEarned
//  기념: 한 번에 5km·10km 이상 달린 기록이 있으면
import { ITEMS } from './catalog.js';
import { kstDay, kstMonday } from './kst.js';
import { rewardRun, runHistoryForGrowth } from './run-growth-replay.js';
import { appliedRunsForGoals, countedDayFor, isStampTime } from './run-days.js';
import { isAppliedRun } from './run-eligibility.js';
import { firstGoalWeek } from './goals.js';

export function stampDays(runs) {
  const dayOf = countedDayFor(runs, undefined, r => kstDay(new Date(r.startedAt)));
  const perDay = new Map();
  for (const r of runs || []) {
    if (!isAppliedRun(r)) continue;
    const k = dayOf(r); if (!k) continue;
    perDay.set(k, (perDay.get(k) || 0) + (rewardRun(r).durationSec || 0));
  }
  const perWeek = new Map();
  for (const [day, seconds] of perDay) if (isStampTime(seconds)) {
    const week = kstMonday(day);
    perWeek.set(week, (perWeek.get(week) || 0) + 1);
  }
  return [...perWeek.values()].reduce((a, n) => a + Math.min(4, n), 0);
}
export function longestRunM(runs) {
  return appliedRunsForGoals(runs).reduce((max, run) => Math.max(max, run.distanceM || 0), 0);
}

/** 새로 얻은 아이템 id 목록을 돌려주고 inventory에 넣는다 */
export function grant(store, { stage = 0 } = {}) {
  const runs = runHistoryForGrowth(store);
  const wallet = store.get('wallet') || {};
  const inv = store.get('inventory', []) || [];
  const have = new Set(inv.map(i => i.id));
  const goals = store.get('goals') || null;
  const weekGoalDone = !!goals && ((goals.achieved || 0) >= 1 || !!firstGoalWeek(goals, runs));   // 주간 목표를 한 번이라도 채웠다(끝난 주 정산 또는 이번 주 채움)
  const days = stampDays(runs), sweat = wallet.runSweatEarned || 0, far = longestRunM(runs);
  const got = [];
  for (const it of ITEMS) {
    if (have.has(it.id)) continue;
    const u = it.unlock;
    const ok = (u?.stampDays && days >= u.stampDays) || (u?.runSweat && sweat >= u.runSweat)
      || (it.id === 'medal-5k' && far >= 5000) || (it.id === 'medal-10k' && far >= 10000)
      || (u?.longestM && far >= u.longestM) || (u?.stage && stage >= u.stage) || (u?.weekGoal && weekGoalDone);   // 완주 패치(한 번에 달린 거리) · 레이스 기념 패치(9단계) · 레이스 킷(7단계) · 하프집(첫 주간 목표). stage = 쌓은 단계(쉬어도 그대로, 2026-12-09 9단계로 옮김. 이미 받은 것은 그대로)
    if (ok) { inv.push({ id: it.id, got: new Date().toISOString(), paid: false, source: it.source }); got.push(it.id); }
  }
  if (got.length) store.set('inventory', inv);
  return got;
}

/** 얻는 조건의 진행: { now, goal, unit } 또는 null */
export function progress(store, item) {
  const u = item.unlock;
  if (!u) return null;
  if (u.stampDays) return { now: stampDays(runHistoryForGrowth(store)), goal: u.stampDays, unit: '일' };
  if (u.longestM) return { now: Math.round(longestRunM(store.get('runs', []) || []) / 100) / 10, goal: Math.round(u.longestM / 100) / 10, unit: 'km' };
  if (u.runSweat) return { now: Math.round((store.get('wallet') || {}).runSweatEarned || 0), goal: u.runSweat, unit: '' };
  return null;
}
