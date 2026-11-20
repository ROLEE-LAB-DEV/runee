// 성능 배지(꾸준함·훈련량)와 기록 기념 표시를 기록에서 얻는다(B2 3-2, B3 4장). 나머지 배지·숨은 배지는 core/badges.js. 기록 전체로 다시 세어도 같은 값이다.
//  도장 날: 그날 실제로 달린 시간이 10분 이상인 날, 한 주에 최대 4일까지만 센다(직접 입력 제외)
//  달리기 땀방울 누적: 지갑의 runSweatEarned
//  기념: 한 번에 5km·10km 이상 달린 기록이 있으면
import { ITEMS } from './catalog.js';
import { weekKey } from './goals.js';
import { isAppliedRun } from './run-eligibility.js';

export function stampDays(runs) {
  const perDay = new Map();
  for (const r of runs || []) {
    if (!isAppliedRun(r)) continue;
    const t = new Date(r.startedAt);
    const k = `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`;
    perDay.set(k, { t, min: (perDay.get(k)?.min || 0) + (r.durationSec || 0) / 60 });
  }
  const perWeek = new Map();
  for (const { t, min } of perDay.values()) if (min >= 10) perWeek.set(weekKey(t), (perWeek.get(weekKey(t)) || 0) + 1);
  return [...perWeek.values()].reduce((a, n) => a + Math.min(4, n), 0);
}
export function longestRunM(runs) {
  return (runs || []).reduce((max, run) => isAppliedRun(run) ? Math.max(max, run.distanceM || 0) : max, 0);
}

/** 새로 얻은 아이템 id 목록을 돌려주고 inventory에 넣는다 */
export function grant(store) {
  const runs = store.get('runs', []) || [];
  const wallet = store.get('wallet') || {};
  const inv = store.get('inventory', []) || [];
  const have = new Set(inv.map(i => i.id));
  const days = stampDays(runs), sweat = wallet.runSweatEarned || 0, far = longestRunM(runs);
  const got = [];
  for (const it of ITEMS) {
    if (have.has(it.id)) continue;
    const u = it.unlock;
    const ok = (u?.stampDays && days >= u.stampDays) || (u?.runSweat && sweat >= u.runSweat)
      || (it.id === 'medal-5k' && far >= 5000) || (it.id === 'medal-10k' && far >= 10000);
    if (ok) { inv.push({ id: it.id, got: new Date().toISOString(), paid: false, source: it.source }); got.push(it.id); }
  }
  if (got.length) store.set('inventory', inv);
  return got;
}

/** 얻는 조건의 진행: { now, goal, unit } 또는 null */
export function progress(store, item) {
  const u = item.unlock;
  if (!u) return null;
  if (u.stampDays) return { now: stampDays(store.get('runs', []) || []), goal: u.stampDays, unit: '일' };
  if (u.runSweat) return { now: Math.round((store.get('wallet') || {}).runSweatEarned || 0), goal: u.runSweat, unit: '' };
  return null;
}
