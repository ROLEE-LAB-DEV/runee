// 주간 목표(B2 4-1). 이용자가 직접 고르고, 어떤 목표를 골라도 보상이 같다. 못 채운 주는 아무 표시도 하지 않는다.
// store 'goals': { target:{type:'days'|'minutes', n}, startedWeek:'YYYY-MM-DD'(월요일), settled:[주 시작일...],
//                  achieved: 달성 횟수(누적, 연속 아님), pending:[{no, grade}] 아직 안 쓴 고르기, picks:[{no, grade, itemId, slot, at}],
//                  swapWeek: 마지막으로 종류를 바꾼 주 }
import { isRecordedRun } from './run-eligibility.js';
import { kstDay, kstMonday, recordDay } from './kst.js';

export const TARGET_CHOICES = [
  { type: 'days', n: 2, label: '주 2회' }, { type: 'days', n: 3, label: '주 3회' }, { type: 'days', n: 4, label: '주 4회' },
  { type: 'minutes', n: 60, label: '주 60분' }, { type: 'minutes', n: 90, label: '주 90분' }, { type: 'minutes', n: 120, label: '주 120분' },
];
export const GOAL_SWEAT = 30;
// n번째 달성: 1·2·3번째 좋음(1), 4·6·8번째 뛰어남(2). 그 밖은 고르기 없음
export const gradeForAchievement = n => ([1, 2, 3].includes(n) ? 1 : [4, 6, 8].includes(n) ? 2 : null);
const DAY = 86400000;
const ymd = d => d.toISOString().slice(0, 10);
export const weekKey = date => kstMonday(kstDay(date));
const midnight = key => new Date(key + 'T00:00:00+09:00');
const labelDate = key => new Date(key + 'T00:00:00Z');
export const mondayOf = date => midnight(weekKey(date));

/** 그 주(월~일)의 실제 달린 날 수(하루 10분 이상, 직접 입력 제외)와 달린 분 합계 */
export function weekStats(runs, weekStart) {
  const perDay = new Map();
  for (const r of runs || []) {
    if (!isRecordedRun(r)) continue;
    const k = recordDay(r);
    if (k && kstMonday(k) === weekStart) perDay.set(k, (perDay.get(k) || 0) + (r.durationSec || 0) / 60);
  }
  return { days: [...perDay.values()].filter(m => m >= 10).length, minutes: Math.round([...perDay.values()].reduce((a, b) => a + b, 0)) };
}
/** 지난 4주(이번 주 제외)의 주당 평균 달린 날(회)과 분. 기록이 하나도 없으면 null. */
export function recentAverage(runs, now = new Date(), weeks = 4) {
  const thisMonday = labelDate(weekKey(now));
  let days = 0, minutes = 0, any = false;
  for (let i = 1; i <= weeks; i++) {
    const st = weekStats(runs, ymd(new Date(thisMonday.getTime() - i * 7 * DAY)));
    days += st.days; minutes += st.minutes; if (st.days > 0 || st.minutes > 0) any = true;
  }
  return any ? { days: days / weeks, minutes: minutes / weeks } : null;
}
/** 내 평균에 가장 가까운 칸(같은 갈래 안). 평균이 없으면 null. */
export function recommendedChoice(runs, type, now = new Date()) {
  const avg = recentAverage(runs, now); if (!avg) return null;
  const value = type === 'days' ? avg.days : avg.minutes;
  const list = TARGET_CHOICES.filter(c => c.type === type);
  return list.reduce((best, c) => Math.abs(c.n - value) < Math.abs(best.n - value) ? c : best, list[0]);
}
export const met = (target, st) => !!target && (target.type === 'days' ? st.days >= target.n : st.minutes >= target.n);

export function firstGoalWeek(goals, runs) {
  if (goals?.firstMetWeek) return goals.firstMetWeek;
  if (!goals?.target || !goals.startedWeek) return null;
  const weeks = new Set();
  for (const run of runs || []) {
    const day = recordDay(run);
    if (day) weeks.add(kstMonday(day));
  }
  return [...weeks].sort().find(week => week >= goals.startedWeek && !(goals.settled || []).includes(week) &&
    met(goals.nextTarget && week >= goals.nextTarget.from ? goals.nextTarget : goals.target,
      weekStats(runs, week))) ?? null;
}

export function make(store, wallet) {
  const nextMonday = d => ymd(new Date(labelDate(weekKey(d)).getTime() + 7 * DAY));
  // 바꾼 목표(nextTarget)는 그 주 월요일이 되면 target이 된다
  const promote = (g, now) => { if (g?.nextTarget && weekKey(now) >= g.nextTarget.from) { g.target = { type: g.nextTarget.type, n: g.nextTarget.n }; delete g.nextTarget; return true; } return false; };
  const read = () => store.get('goals') || null;
  const write = g => { store.set('goals', g); return g; };
  return {
    read,
    /** 목표를 정한다(바꾸면 다음 주부터 적용: startedWeek는 처음 한 번만) */
    setTarget(choice, now = new Date()) {
      const g = read() || { startedWeek: weekKey(now), settled: [], achieved: 0, pending: [], picks: [], swapWeek: null };
      promote(g, now);
      // 처음 고르면 바로, 처음 고른 주 안에서 바꿔도 바로(본기지 결정 11-20), 그 뒤로는 다음 주 월요일부터 적용한다
      if (!g.target || g.startedWeek === weekKey(now)) { g.target = { type: choice.type, n: choice.n }; delete g.nextTarget; }
      else if (g.target.type === choice.type && g.target.n === choice.n) delete g.nextTarget;
      else g.nextTarget = { type: choice.type, n: choice.n, from: nextMonday(now) };
      return write(g);
    },
    status(runs, now = new Date()) {
      const g = read(); if (g && promote(g, now)) write(g);
      const wk = weekKey(now); const st = weekStats(runs, wk);
      return { goals: g, weekStart: wk, ...st, target: g?.target || null, nextTarget: g?.nextTarget || null, changeNow: !g?.target || g.startedWeek === wk, met: met(g?.target, st) };
    },
    /** 끝난 주(다음 주 월요일 23:59가 지난 주)를 한 번씩 정산한다. 새로 달성한 횟수를 돌려준다 */
    settle(runs, now = new Date()) {
      const g = read(); if (!g?.target) return 0;
      let gained = 0; const cutoff = now.getTime();
      for (let w = labelDate(g.startedWeek); Number.isFinite(w.getTime()); w = new Date(w.getTime() + 7 * DAY)) {
        const key = ymd(w); const deadline = midnight(key).getTime() + 8 * DAY - 60000; // 다음 주 월요일 23:59
        if (deadline > cutoff) break;
        if (g.settled.includes(key)) continue;
        if (g.nextTarget && key >= g.nextTarget.from) promote(g, midnight(key));
        g.settled.push(key);
        if (met(g.target, weekStats(runs, key))) {
          g.achieved += 1; gained += 1; wallet?.earnBattle(GOAL_SWEAT);
          const grade = gradeForAchievement(g.achieved); if (grade) g.pending.push({ no: g.achieved, grade });
        }
      }
      if (gained || true) write(g);
      return gained;
    },
    /** 이번 고르기에서 고를 수 있는 아이템: 그 등급이 아직 아닌 칸의 같은 등급 아이템 */
    options(entry, items) {
      const g = read(); const doneSlots = new Set((g?.picks || []).filter(p => p.grade === entry.grade).map(p => p.slot));
      const owned = new Set((store.get('inventory', []) || []).map(x => x.id)); // 이미 가진 장비를 또 고르면 보상이 사라진다
      return items.filter(i => ['shoes', 'top', 'accessory'].includes(i.slot) && i.grade === entry.grade && !doneSlots.has(i.slot) && !i.later && !owned.has(i.id));
    },
    choose(no, item) {
      const g = read(); const i = g.pending.findIndex(p => p.no === no); if (i < 0) return false;
      const entry = g.pending.splice(i, 1)[0];
      g.picks.push({ no, grade: entry.grade, itemId: item.id, slot: item.slot, at: new Date().toISOString() });
      const inv = store.get('inventory', []) || []; if (!inv.some(x => x.id === item.id)) inv.push({ id: item.id, got: new Date().toISOString(), paid: false, source: 'weekly-goal' });
      store.set('inventory', inv); write(g); return true;
    },
    /** 같은 칸·같은 등급 안에서 종류 바꾸기(주 1번 무료) */
    canSwap(now = new Date()) { return read()?.swapWeek !== weekKey(now); },
    swap(oldId, newItem, now = new Date()) {
      const g = read(); if (!g || g.swapWeek === weekKey(now)) return false;
      const pk = g.picks.find(p => p.itemId === oldId && p.slot === newItem.slot && p.grade === newItem.grade); if (!pk) return false;
      pk.itemId = newItem.id; g.swapWeek = weekKey(now);
      let inv = (store.get('inventory', []) || []).filter(x => x.id !== oldId); if (!inv.some(x => x.id === newItem.id)) inv.push({ id: newItem.id, got: new Date().toISOString(), paid: false, source: 'weekly-goal' });
      store.set('inventory', inv);
      const ch = store.get('character'); if (ch?.equipped?.[newItem.slot] === oldId) { ch.equipped[newItem.slot] = newItem.id; store.set('character', ch); }
      write(g); return true;
    },
  };
}
