// 주간 목표(B2 4-1). 이용자가 직접 고르고, 어떤 목표를 골라도 보상이 같다. 못 채운 주는 아무 표시도 하지 않는다.
// store 'goals': { target:{type:'days'|'minutes', n}, startedWeek:'YYYY-MM-DD'(월요일), settled:[주 시작일...],
//                  achievedWeeks: 정산 때 달성으로 확정된 주(늦은 반영으로 날짜가 바뀌어도 유지),
//                  giftDaysByWeek: 정산 때 그 주로 센 [기록 번호, 날짜] 목록(늦은 지급 기간만 보관),
//                  achieved: 달성 횟수(누적, 연속 아님), pending:[{no, grade}] 아직 안 쓴 고르기, picks:[{no, grade, itemId, slot, at}],
//                  swapWeek: 마지막으로 종류를 바꾼 주,
//                  targetsByWeek: { [월요일]: { type, n } } 지난주까지 확정한 목표,
//                  missed:[{week, type, n}] 못 채우고 정산한 주와 그때의 목표(늦게 들어온 기록으로 다시 볼 주, LATE_DAYS 안),
//                  lateNotice:[주 시작일...] 늦게 채웠는데 아직 알리지 않은 주 }
import { isRecordedRun } from './run-eligibility.js';
import { kstDay, kstMonday } from './kst.js';
import { rewardRun, runHistoryForGrowth } from './run-growth-replay.js';
import { countedDayFor, isStampTime } from './run-days.js';
import { goalLadder } from './features.js';
import { GIFT } from '../../engine/lib/gift.js';
import { VARIANT } from '../copy/terms.js';

export const TARGET_CHOICES = [
  { type: 'days', n: 2, label: '주 2회' }, { type: 'days', n: 3, label: '주 3회' }, { type: 'days', n: 4, label: '주 4회' },
  { type: 'minutes', n: 60, label: '주 60분' }, { type: 'minutes', n: 90, label: '주 90분' }, { type: 'minutes', n: 120, label: '주 120분' },
];
export const GOAL_SWEAT = 30;
// n번째 달성: 1·2·3번째 좋음(1), 4·6·8번째 뛰어남(2). 그 밖은 고르기 없음
export const gradeForAchievement = n => ([1, 2, 3].includes(n) ? 1 : [4, 6, 8].includes(n) ? 2 : null);

/**
 * 주간 목표 사다리(2026-12-12 사용자 결정 "8주 뒤 확정 품질 고르기", 경제 정리 2차). 스위치(features.goalLadder)가 켜졌을 때만.
 * 12번째: 템포 신발 가운데 원하는 종류 하나를 우수로 · 16번째: 템포 의류 하나를 우수로 · 20번째: 원하는 템포 장비 하나를 특선으로.
 * 무작위가 없다. 수치는 선물 장비와 같은 셈(엔진 GIFT.base[칸][2] + qualityBonus). 레이스 등급은 열지 않는다.
 * 같은 종류(칸·템포·능력치)에서 그 품질 이상을 이미 가졌으면 그 종류 대신 미리 정한 기념 인증 틀(코드로 그림)을 받는다.
 * pending 줄: { no, grade: 2, ladder: true, quality, slots }. picks 줄: { no, grade: 2, ladder: true, itemId, slot, quality, stat, at } 또는 기념 틀이면 { …, keepsakeId }.
 */
export const LADDER = Object.freeze([
  Object.freeze({ no: 12, quality: 'fine', slots: Object.freeze(['shoes']), keepsakeId: 'frame-goal-12' }),
  Object.freeze({ no: 16, quality: 'fine', slots: Object.freeze(['top']), keepsakeId: 'frame-goal-16' }),
  Object.freeze({ no: 20, quality: 'select', slots: Object.freeze(['shoes', 'top', 'accessory']), keepsakeId: 'frame-goal-20' }),
]);
const LADDER_GRADE = 2;
const QUALITY_RANK = { plain: 0, fine: 1, select: 2 };
export const ladderStep = no => LADDER.find(step => step.no === no) ?? null;
/** 보상이 있는 달성 번호(사다리가 켜졌으면 12·16·20을 더함) */
export const rewardCounts = ladderOn => [1, 2, 3, 4, 6, 8, ...(ladderOn ? LADDER.map(step => step.no) : [])];
/** 사다리 장비 하나(보관함 줄 모양). 이름·그림은 같은 칸·템포·능력치의 견본 장비(from)를 빌린다 */
export function ladderGear(step, slot, stat, template) {
  const value = Math.round((GIFT.base[slot][LADDER_GRADE] + GIFT.qualityBonus[slot][step.quality]) * 100) / 100;
  return { id: `ladder-${step.no}-${slot}-${stat}`, from: template?.id ?? null, slot, grade: LADDER_GRADE, quality: step.quality, stat,
    bonus: { [stat]: value }, name: template?.name ? `${VARIANT[stat] ?? ''} ${template.name}`.trim() : null, baseName: template?.name ?? null,
    paid: false, source: 'goal-ladder', ladder: step.no };
}
/** 같은 종류(칸·템포·능력치)에서 그 품질 이상을 이미 가졌는가. 품질이 적힌 장비(선물·사다리)만 센다(주간 목표 4·6·8번째 장비는 일반과 같다) */
export function ownsQuality(inventory, slot, stat, quality) {
  return (inventory || []).some(entry => entry && entry.slot === slot && entry.grade === LADDER_GRADE && !entry.badge && !entry.keepsake
    && (entry.stat ?? Object.keys(entry.bonus || {})[0]) === stat && (QUALITY_RANK[entry.quality] ?? -1) >= (QUALITY_RANK[quality] ?? 0));
}

const DAY = 86400000;
const ymd = d => d.toISOString().slice(0, 10);
export const weekKey = date => kstMonday(kstDay(date));
const midnight = key => new Date(key + 'T00:00:00+09:00');
const labelDate = key => new Date(key + 'T00:00:00Z');
export const mondayOf = date => midnight(weekKey(date));
/**
 * 늦게 들어온 기록을 그 주 목표에 받아 주는 기간(2026-12-14): 그 주가 끝나고(다음 주 월요일 0시) 28일까지.
 * 헬스 커넥트가 따로 허락 없이 읽어 주는 범위(30일)와 거의 같고, 앱을 한 달 넘게 안 연 사람에게 지난 달 보상이 한꺼번에 쏟아지지 않게 한다.
 * 주간 목표 달성 횟수와 주간 완주 선물(core/gift-grant.js goalWeeks)이 같은 기간을 쓴다.
 */
export const LATE_DAYS = 28;
export const lateOpen = (key, now = new Date()) => now.getTime() < midnight(key).getTime() + (7 + LATE_DAYS) * DAY;

/** 그 주(월~일)의 실제 달린 날 수(하루 10분 이상, 직접 입력 제외)와 달린 분 합계 */
export function weekStats(runs, weekStart, settings, dayOf = countedDayFor(runs, settings)) {
  const { stamps, minutes } = weekProgress(runs, weekStart, settings, dayOf);
  return { days: stamps.size, minutes };
}

// 선물 원장도 목표와 같은 10분 기준으로 도장을 채운 기록만 찾는다.
export function weekProgress(runs, weekStart, settings, dayOf) {
  const perDay = new Map();
  for (const r of runs || []) {
    if (!isRecordedRun(r, settings)) continue;
    const k = dayOf(r);
    if (!k || kstMonday(k) !== weekStart) continue;
    const day = perDay.get(k) ?? { seconds: 0, minutes: 0 };
    const seconds = rewardRun(r).durationSec || 0;
    day.seconds += seconds;
    day.minutes += seconds / 60;
    perDay.set(k, day);
  }
  const stamps = new Set();
  let minutes = 0;
  for (const [date, day] of perDay) {
    if (isStampTime(day.seconds)) stamps.add(date);
    minutes += day.minutes;
  }
  // 59분 30초가 60분 목표를 채우지 않게 기존 분 합계를 내린다.
  return { stamps, minutes: Math.floor(minutes + 1e-9) };
}
/** 가입한 주부터 지난주까지 최대 4주의 주당 평균. 끝난 주가 없으면 null. */
export function recentAverage(runs, now = new Date(), weeks = 4, joinedAt, settings) {
  const dayOf = countedDayFor(runs, settings);
  const joinedDay = kstDay(joinedAt);
  let firstDay = joinedDay;
  if (!firstDay) {
    for (const run of runs || []) {
      if (!isRecordedRun(run, settings)) continue;
      const day = dayOf(run);
      if (day && (!firstDay || day < firstDay)) firstDay = day;
    }
  }
  if (!firstDay) return null;

  const thisMonday = labelDate(weekKey(now)).getTime();
  const firstMonday = labelDate(kstMonday(firstDay)).getTime();
  const count = Math.min(4, Math.floor(weeks), (thisMonday - firstMonday) / (7 * DAY));
  if (count <= 0) return null;

  let days = 0, minutes = 0;
  for (let i = 1; i <= count; i++) {
    const st = weekStats(runs, ymd(new Date(thisMonday - i * 7 * DAY)), settings, dayOf);
    days += st.days;
    minutes += st.minutes;
  }
  return { days: days / count, minutes: minutes / count, weeks: count };
}
/** 내 평균에 가장 가까운 칸(같은 갈래 안). 평균이 없으면 null. */
export function recommendedChoice(runs, type, now = new Date(), joinedAt, settings) {
  const avg = recentAverage(runs, now, undefined, joinedAt, settings); if (!avg) return null;
  const value = type === 'days' ? avg.days : avg.minutes;
  const list = TARGET_CHOICES.filter(c => c.type === type);
  return list.reduce((best, c) => Math.abs(c.n - value) < Math.abs(best.n - value) ? c : best, list[0]);
}
export const met = (target, st) => !!target && (target.type === 'days' ? st.days >= target.n : st.minutes >= target.n);

/** 목표를 바꾸기 전 주와 늦게 채운 주는 당시 목표를 쓴다. 옛 저장은 남아 있는 목표로 이어 간다. */
export function targetForWeek(goals, week) {
  return goals.targetsByWeek?.[week] ?? goals.missed?.find(m => m.week === week) ??
    (goals.nextTarget && week >= goals.nextTarget.from ? goals.nextTarget : goals.target);
}

function rememberTarget(g, week) {
  const { type, n } = targetForWeek(g, week);
  (g.targetsByWeek ??= {})[week] = { type, n };
}

/** 이미 채운 목표는 진행 숫자가 내려가도 정산 때 한 번 받을 수 있다. */
export function preserveCompletedWeek(store, deleted, before, after) {
  const goals = store.get('goals');
  const settings = store.get('settings');
  // 삭제 직전에 저장한 요약과 원본이 중복되지 않게 한다.
  const history = runHistoryForGrowth(store, before).filter(r => !r.deleted || r.id !== deleted.id);
  const dayOf = countedDayFor(history, settings);
  const day = dayOf(deleted);
  if (!goals?.target || !goals.startedWeek || !day) return;
  const week = kstMonday(day);
  const completed = goals.completedBeforeDelete ?? [];
  if (week < goals.startedWeek || goals.settled?.includes(week) || completed.includes(week)) return;
  const target = targetForWeek(goals, week);
  if (met(target, weekStats(before, week, settings, dayOf)) && !met(target, weekStats(runHistoryForGrowth(store, after), week, settings))) {
    store.set('goals', { ...goals, completedBeforeDelete: [...completed, week] });
  }
}

export const achievedWeeksOf = goals => Array.isArray(goals?.achievedWeeks) ? goals.achievedWeeks : [];

export function firstGoalWeek(goals, runs, settings) {
  if (goals?.firstMetWeek) return goals.firstMetWeek;
  if (!goals?.target || !goals.startedWeek) return null;
  const dayOf = countedDayFor(runs, settings);
  const achieved = achievedWeeksOf(goals);
  const weeks = new Set([...achieved, ...(goals.completedBeforeDelete ?? [])]);
  for (const run of runs || []) {
    const day = dayOf(run);
    if (day) weeks.add(kstMonday(day));
  }
  return [...weeks].sort().find(week => {
    if (week < goals.startedWeek) return false;
    if (achieved.includes(week)) return true;
    if (goals.settled?.includes(week)) return false;
    return goals.completedBeforeDelete?.includes(week) ||
      met(targetForWeek(goals, week), weekStats(runs, week, settings, dayOf));
  }) ?? null;
}

export function make(store, wallet, { onLadderGear } = {}) {
  const nextMonday = d => ymd(new Date(labelDate(weekKey(d)).getTime() + 7 * DAY));
  // 월요일 홈 조회가 정산보다 빨라도, 여러 주 만에 열어도 바꾸기 전의 목표가 남는다.
  const promote = (g, now) => {
    if (!g?.nextTarget || weekKey(now) < g.nextTarget.from) return false;
    const { type, n, from } = g.nextTarget;
    const start = labelDate(g.startedWeek).getTime();
    for (let w = labelDate(from).getTime() - 7 * DAY; w >= start; w -= 7 * DAY) {
      const key = ymd(new Date(w));
      if (!g.targetsByWeek?.[key]) rememberTarget(g, key);
    }
    g.target = { type, n };
    delete g.nextTarget;
    return true;
  };
  const read = () => store.get('goals') || null;
  // 사다리 칸에 닿았는데 아직 대기·고른 목록에 없으면 넣는다(스위치를 나중에 켠 사람도 이미 지난 칸을 한 번씩 받는다)
  const ensureLadder = g => {
    if (!g || !goalLadder(store)) return false;
    let added = false;
    for (const step of LADDER) {
      if ((g.achieved ?? 0) < step.no) continue;
      if ((g.pending || []).some(p => p.no === step.no && p.ladder) || (g.picks || []).some(p => p.no === step.no && p.ladder)) continue;
      (g.pending ||= []).push({ no: step.no, grade: LADDER_GRADE, ladder: true, quality: step.quality, slots: [...step.slots] });
      added = true;
    }
    if (added) g.pending.sort((a, b) => a.no - b.no);
    return added;
  };
  const write = g => { store.set('goals', g); return g; };
  // 사다리 고르기: 무작위 없이 고른 그대로. 같은 종류에서 그 품질 이상이 있으면 기념 틀을 넣는다(이미 있으면 아무것도 더하지 않음).
  // 장비를 넣은 뒤에는 겹친 선물 장비 정리(onLadderGear: gift-grant의 tidyGiftGear)를 부른다. 사다리 장비 자체는 정리 대상이 아니다.
  const chooseLadder = (g, index, option) => {
    const entry = g.pending[index];
    const step = ladderStep(entry.no);
    if (!step || !option || !step.slots.includes(option.slot) || !GIFT.variants[option.slot]?.includes(option.stat)) return false;
    const inv = store.get('inventory', []) || [];
    const at = new Date().toISOString();
    g.pending.splice(index, 1);
    if (ownsQuality(inv, option.slot, option.stat, step.quality)) {
      if (!inv.some(x => x.id === step.keepsakeId)) inv.push({ id: step.keepsakeId, got: at, paid: false, source: 'goal-ladder' });
      g.picks.push({ no: entry.no, grade: LADDER_GRADE, ladder: true, slot: option.slot, stat: option.stat, quality: step.quality, keepsakeId: step.keepsakeId, at });
      store.set('inventory', inv); write(g); return { keepsake: step.keepsakeId };
    }
    const { baseName, ...gear } = ladderGear(step, option.slot, option.stat, option.from ? { id: option.from, name: option.baseName } : null);
    if (!inv.some(x => x.id === gear.id)) inv.push({ ...gear, got: at });
    g.picks.push({ no: entry.no, grade: LADDER_GRADE, ladder: true, itemId: gear.id, slot: gear.slot, stat: gear.stat, quality: gear.quality, at });
    store.set('inventory', inv); write(g);
    onLadderGear?.(store);
    return { itemId: gear.id };
  };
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
    ladderOn: () => goalLadder(store),
    status(runs, now = new Date()) {
      const g = read(); if (g && (promote(g, now) | ensureLadder(g))) write(g);
      const wk = weekKey(now);
      const settings = store.get('settings');
      const history = runHistoryForGrowth(store, runs);
      const st = weekStats(history, wk, settings);
      const target = g && targetForWeek(g, wk);
      const done = Boolean(achievedWeeksOf(g).includes(wk) || g?.completedBeforeDelete?.includes(wk)) || met(target, st);
      return { goals: g, weekStart: wk, ...st, target: target || null, nextTarget: g?.nextTarget || null, changeNow: !g?.target || g.startedWeek === wk, met: done };
    },
    /**
     * 끝난 주(다음 주 월요일 23:59가 지난 주)를 한 번씩 정산한다. 새로 달성한 횟수를 돌려준다(늦게 채운 주 포함).
     * 못 채운 주는 그 주의 목표와 함께 missed에 적어 두고, 그 주가 끝나고 LATE_DAYS 안에 그 주 기록이 늦게 들어와 채우면
     * 그때 달성으로 센다(2026-12-14 사용자 결정 "달린 시각이 그 주 안이면 늦게 가져와도 센다"). 늦게 센 주는 lateNotice에 모아
     * 화면이 한 번 알린다. 한 번 센 주는 missed에서 빠지므로 두 번 세지 않는다. 이미 준 것은 거두지 않는다.
     */
    settle(runs, now = new Date()) {
      const g = read(); if (!g?.target) return 0;
      const settings = store.get('settings');
      const dayOf = countedDayFor(runHistoryForGrowth(store, runs), settings);
      let gained = 0; const cutoff = now.getTime();
      // 옛 저장은 미달 목록이 아직 남는 기간 안에서만 달성 여부를 알 수 있다.
      if (g.achievedWeeks === undefined) {
        g.achievedWeeks = g.achieved && Array.isArray(g.missed)
          ? g.settled.filter(w => lateOpen(w, now) && !g.missed.some(m => m.week === w)) : [];
      } else g.achievedWeeks = achievedWeeksOf(g);
      // 대기 기록이 반영되면 이어 달린 첫날이 달라질 수 있다. 선물은 반영된 뒤에만 준다.
      const dates = Object.fromEntries(Object.entries(g.giftDaysByWeek ?? {})
        .filter(([week, rows]) => lateOpen(week, now) && Array.isArray(rows)));
      if (g.giftDaysByWeek) g.giftDaysByWeek = dates;
      const count = week => {
        if (lateOpen(week, now)) {
          dates[week] = [];
          for (const r of runs) {
            if (!isRecordedRun(r, settings)) continue;
            const day = dayOf(r);
            if (day && kstMonday(day) === week) dates[week].push([r.id, day]);
          }
          g.giftDaysByWeek = dates;
        }
        g.achievedWeeks.push(week);
        g.achieved += 1; gained += 1; wallet?.earnBattle(GOAL_SWEAT);
        const grade = gradeForAchievement(g.achieved); if (grade) g.pending.push({ no: g.achieved, grade });
      };
      // 옛 저장(missed가 없음): 받아 주는 기간 안의 정산된 주 가운데 지금 기록으로도 못 채운 주만 적어 둔다(이미 채운 주는 센 것으로 본다)
      if (!Array.isArray(g.missed)) {
        g.missed = (g.settled || []).filter(key => lateOpen(key, now) && !g.completedBeforeDelete?.includes(key))
          .flatMap(week => {
            const { type, n } = targetForWeek(g, week);
            return met({ type, n }, weekStats(runs, week, settings, dayOf)) ? [] : [{ week, type, n }];
          });
      }
      // 1) 전에 못 채운 주를 다시 본다(정산 차례보다 먼저: 달성 번호가 주 차례에 가깝게)
      const still = [];
      for (const miss of g.missed) {
        if (!miss?.week || !lateOpen(miss.week, now)) continue;   // 받아 주는 기간이 지나면 지운다
        if (g.completedBeforeDelete?.includes(miss.week) || met(miss, weekStats(runs, miss.week, settings, dayOf))) {
          rememberTarget(g, miss.week);
          count(miss.week);
          g.lateNotice = [...(g.lateNotice || []), miss.week].slice(-10);
        } else still.push(miss);
      }
      g.missed = still;
      // 2) 새로 끝난 주를 정산한다
      for (let w = labelDate(g.startedWeek); Number.isFinite(w.getTime()); w = new Date(w.getTime() + 7 * DAY)) {
        const key = ymd(w); const deadline = midnight(key).getTime() + 8 * DAY - 60000; // 다음 주 월요일 23:59
        if (deadline > cutoff) break;
        if (g.settled.includes(key)) continue;
        const { type, n } = targetForWeek(g, key);
        g.settled.push(key);
        if (g.completedBeforeDelete?.includes(key) || met({ type, n }, weekStats(runs, key, settings, dayOf))) count(key);
        else if (lateOpen(key, now)) g.missed.push({ week: key, type, n });
      }
      promote(g, now);
      ensureLadder(g);
      write(g);
      return gained;
    },
    /** 늦게 채운 주(아직 알리지 않은 것)를 꺼내고 지운다. 없으면 [] */
    takeLateNotice() {
      const g = read(); const weeks = g?.lateNotice || [];
      if (weeks.length) { delete g.lateNotice; write(g); }
      return weeks;
    },
    /** 이번 고르기에서 고를 수 있는 아이템: 그 등급이 아직 아닌 칸의 같은 등급 아이템 */
    options(entry, items) {
      if (entry?.ladder) return this.ladderOptions(entry, items);
      const g = read(); const doneSlots = new Set((g?.picks || []).filter(p => p.grade === entry.grade && !p.ladder).map(p => p.slot));
      const owned = new Set((store.get('inventory', []) || []).map(x => x.id)); // 이미 가진 장비를 또 고르면 보상이 사라진다
      return items.filter(i => ['shoes', 'top', 'accessory'].includes(i.slot) && i.grade === entry.grade && !doneSlots.has(i.slot) && !i.later && !owned.has(i.id));
    },
    /**
     * 사다리 칸에서 고를 수 있는 것: 칸마다 템포 장비 종류(능력치)마다 하나. 같은 종류에서 그 품질 이상을 이미 가졌으면
     * owned: true와 기념 틀(keepsake)을 붙인다(고르면 장비 대신 기념 틀을 받는다).
     */
    ladderOptions(entry, items) {
      const step = ladderStep(entry.no); if (!step) return [];
      const inv = store.get('inventory', []) || [];
      const template = (slot, stat) => (items || []).find(i => i.slot === slot && i.grade === LADDER_GRADE && i.bonus?.[stat] !== undefined && i.source !== 'gift')
        || (items || []).find(i => i.slot === slot && i.grade === LADDER_GRADE && i.source !== 'gift') || null;
      return step.slots.flatMap(slot => GIFT.variants[slot].map(stat => {
        const gear = ladderGear(step, slot, stat, template(slot, stat));
        return { ...gear, art: template(slot, stat)?.art ?? null, proto: template(slot, stat)?.proto ?? null,
          owned: ownsQuality(inv, slot, stat, step.quality), keepsakeId: step.keepsakeId };
      }));
    },
    choose(no, item) {
      const g = read(); const i = g.pending.findIndex(p => p.no === no); if (i < 0) return false;
      if (g.pending[i].ladder) return chooseLadder(g, i, item);
      const entry = g.pending.splice(i, 1)[0];
      g.picks.push({ no, grade: entry.grade, itemId: item.id, slot: item.slot, at: new Date().toISOString() });
      const inv = store.get('inventory', []) || []; if (!inv.some(x => x.id === item.id)) inv.push({ id: item.id, got: new Date().toISOString(), paid: false, source: 'weekly-goal' });
      store.set('inventory', inv); write(g); return true;
    },
    /** 같은 칸·같은 등급 안에서 종류 바꾸기(주 1번 무료) */
    canSwap(now = new Date()) { return read()?.swapWeek !== weekKey(now); },
    swap(oldId, newItem, now = new Date()) {
      const g = read(); if (!g || g.swapWeek === weekKey(now)) return false;
      const pk = g.picks.find(p => !p.ladder && p.itemId === oldId && p.slot === newItem.slot && p.grade === newItem.grade); if (!pk) return false;   // 사다리로 확정한 장비는 바꾸지 않는다
      pk.itemId = newItem.id; g.swapWeek = weekKey(now);
      let inv = (store.get('inventory', []) || []).filter(x => x.id !== oldId); if (!inv.some(x => x.id === newItem.id)) inv.push({ id: newItem.id, got: new Date().toISOString(), paid: false, source: 'weekly-goal' });
      store.set('inventory', inv);
      const ch = store.get('character'); if (ch?.equipped?.[newItem.slot] === oldId) { ch.equipped[newItem.slot] = newItem.id; store.set('character', ch); }
      write(g); return true;
    },
  };
}
