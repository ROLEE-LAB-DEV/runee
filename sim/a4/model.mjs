// sim/a4/model.mjs — 성장 모델 정비(A4)용 계산 틀.
// 하루 경험치까지는 engine/ 을 그대로 부르고(A3 곡선, 주간 한도), 그 뒤의
// "쌓인 것 → 기본기·폼·컨디션" 부분만 여기서 여러 안으로 다시 계산한다.
// engine/ 은 고치지 않는다. 'now' 안은 engine.rebuildBody 와 같은 값이 나와야 한다(verify.mjs).
import { readRun, sessionsThrough } from '../../engine/lib/runs.js';
import { dailyCredits, XP_NORM } from '../../engine/lib/growth-curve.js';
import { monday } from '../../engine/lib/dates.js';

export const STATS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const WEEKLY_TIERS = [[300, 1], [540, 0.35]];
const sum = (a) => a.reduce((t, n) => t + n, 0);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function tiered(start, load, tiers, ramp = Infinity) {
  const end = start + load;
  let lower = start;
  let result = 0;
  for (const [upper, rate] of tiers) {
    const right = Math.min(end, upper);
    if (right <= lower) continue;
    result += Math.max(0, Math.min(right, ramp) - lower) * rate;
    result += Math.max(0, right - Math.max(lower, ramp)) * rate * 0.3;
    lower = right;
  }
  return result;
}

function weeklyCredits(days) {
  const weeks = new Map();
  for (const [date, day] of days) {
    const start = monday(date);
    const week = weeks.get(start) ?? { dailyLoad: 0, sweatLoad: 0, recognized: 0, ratio: 0, minutes: 0, easy: 0 };
    week.dailyLoad += day.load;
    week.sweatLoad += day.sweatLoad;
    week.minutes += day.minutes;
    week.easy += day.easy;
    weeks.set(start, week);
  }
  const activeWeeks = [];
  for (const week of weeks.values()) {
    const reference = activeWeeks.length ? Math.max(200, sum(activeWeeks) / activeWeeks.length) : 400;
    week.recognized = tiered(0, week.dailyLoad, WEEKLY_TIERS, 1.3 * reference);
    week.ratio = week.recognized / week.dailyLoad;
    activeWeeks.push(week.dailyLoad);
    if (activeWeeks.length > 4) activeWeeks.shift();
  }
  return weeks;
}

/** 기록 → 하루 경험치(엔진 그대로). */
export function credits(runs) {
  const sessions = sessionsThrough(Array.from(runs, (run) => readRun(run)), Infinity);
  const { days } = dailyCredits(sessions);
  return { days, weeks: weeklyCredits(days) };
}

export const g = (xp) => 13 * ((1 + xp / 100) ** 0.4 - 1);            // 경험치 → 기본기 점수
export const gInv = (pts) => 100 * ((1 + pts / 13) ** 2.5 - 1);      // 기본기 점수 → 경험치

// 곡선 끝 눕히기: 기본기 35점까지는 지금 식 그대로, 그 위는 75점에 서서히 닿는다(10 + 시작 몫 3 + 75 + 폼 12 = 100)
export const SOFT = { from: 35, span: 40 };
export const bend = (p, soft) => soft && p > soft.from ? soft.from + soft.span * (1 - Math.exp(-(p - soft.from) / soft.span)) : p;
export const bendInv = (p, soft) => soft && p > soft.from ? soft.from - soft.span * Math.log(1 - (p - soft.from) / soft.span) : p;

/** 4판(다섯 쟁점 토론 뒤)의 폼: min(12, 14 × (w/100)^0.75). v = 하루 경험치의 42일 평균. */
export const formNew = (v) => Math.min(12, 14 * Math.min(1, Math.max(0, v) * 7 / 100) ** 0.75);

/** 성장 모델 안. 숫자는 design/A4-성장모델.md 3장. */
export const MODELS = {
  // 지금(엔진 1.8): 숙련 고정, 단련 최대 8, 컨디션 옛 식
  now: { label: '지금', formMax: 8, formHalf: 40, decay: null, regain: 1, cond: 'old' },
  // 안 가: 폼만 크게(기본기는 안 줄어듦)
  form12: { label: '가 폼만 크게(12)', formMax: 12, formHalf: 40, decay: null, regain: 1, cond: 'new', soft: SOFT },
  // 안 나: 기본기도 천천히 + 바닥 80% + 되찾기 3배 (채택. 엔진 2.1과 같다). 폼은 4판의 식.
  slow80: { label: '나 천천히·바닥 80% (4판 폼)', formMax: 12, formHalf: 40, formFn: formNew,
    decay: { graceDays: 28, halfLifeDays: 56, floor: 0.80 }, regain: 3, cond: 'new', soft: SOFT },
  // 3판의 '나': 폼 12 × w/(w+40). design/A4의 3판 표(s1~s14)는 이 식으로 계산했다.
  slow80v3: { label: '나 (3판 폼 12·w/(w+40))', formMax: 12, formHalf: 40,
    decay: { graceDays: 28, halfLifeDays: 56, floor: 0.80 }, regain: 3, cond: 'new', soft: SOFT },
  // 안 다: 현실에 가깝게(빨리, 깊게)
  real60: { label: '다 현실형·바닥 60%', formMax: 15, formHalf: 40,
    decay: { graceDays: 14, halfLifeDays: 42, floor: 0.60 }, regain: 2, cond: 'new', soft: SOFT },
  // 견줌용: 곡선 끝을 눕히지 않은 '나'
  slow80raw: { label: '나(곡선 끝 그대로)', formMax: 12, formHalf: 40,
    decay: { graceDays: 28, halfLifeDays: 56, floor: 0.80 }, regain: 3, cond: 'new' },
};

const ALPHA = 1 / 42;

/**
 * 하루씩 굴린다.
 * @param {{days: Map, weeks: Map}} credit  credits() 결과
 * @param {object} model  MODELS 의 하나
 * @param {{lastDay:number, pool?:number[], rest?:Set<number>, onDay?:(date:number,s:object)=>void}} opt
 *   pool: 처음 설정의 시작 몫(점수, 5칸). rest: "쉬는 중" 기간들 [[첫날, 끝날], …]. 그 안에서 달리면 그날로 그 기간은 끝난다.
 */
export function evolve(credit, model, opt) {
  const { days, weeks } = credit;
  const pool = opt.pool ?? [0, 0, 0, 0, 0];
  const rest = opt.rest ?? [];
  const restEnded = new Set();      // 달려서 풀린 "쉬는 중" 기간
  let idle = 0;                     // 달리지 않은 날 수("쉬는 중"인 날은 세지 않는다)
  const X = [0, 0, 0, 0, 0];        // 평생 경험치(안 줄어듦) → 쌓은 기본기
  const L = [0, 0, 0, 0, 0];        // 지금 경험치 → 지금 기본기
  const tr = [0, 0, 0, 0, 0];       // 폼의 재료: 하루 경험치의 42일 지수평균
  const weekXp = [0, 0, 0, 0, 0];
  let formAtRest = [0, 0, 0, 0, 0];
  let recoveryLimit = [0, 0, 0, 0, 0];
  let acute = 0, chronic = 0, n = 0, runAvg = 0, runCount = 0;
  const lightDays = [];             // 쉰 날·가볍게 달린 날
  let lastRun = -Infinity, returnUntil = -Infinity, cond = 50;
  const recentDays = [];
  if (!days.size) return null;
  const start = days.keys().next().value;
  let week;
  const decayRate = model.decay ? 1 - 0.5 ** (1 / model.decay.halfLifeDays) : 0;
  const state = { X, L, tr, pool, model, get cond() { return cond; }, lastRun: () => lastRun, start };

  for (let date = start; date <= opt.lastDay; date++) {
    if (date === start || monday(date) === date) week = weeks.get(monday(date));
    const day = days.get(date);
    rest.forEach(([a, b], i) => { if (day && date >= a && date <= b) restEnded.add(i); });
    const resting = rest.some(([a, b], i) => date >= a && date <= b && !restEnded.has(i));
    if (day) idle = 0; else if (!resting) idle++;
    const since = date - lastRun;
    if (day) {
      if (lastRun !== -Infinity && since >= 14) { returnUntil = date + 27; recoveryLimit = formAtRest; }
      lastRun = date;
      recentDays.push(date);
    } else if (since === 1) formAtRest = tr.slice();
    while (recentDays.length && recentDays[0] <= date - 15) recentDays.shift();

    const mean = sum(X) / 5;
    for (let s = 0; s < 5; s++) {
      const catchUp = mean > 50 && X[s] < mean * 0.5 ? 1.5 : 1;
      const earned = day ? day.xp[s] * week.ratio * catchUp * XP_NORM[s] : 0;
      const gap = X[s] - L[s];
      X[s] += earned;
      weekXp[s] += earned;
      // 기본기: 달린 날은 되찾기(빠진 몫이 있을 때 regain 배), 오래 쉰 날은 바닥 쪽으로 천천히
      if (earned > 0) L[s] += earned + Math.min(gap, (model.regain - 1) * earned);
      else if (model.decay && !resting && idle > model.decay.graceDays) {
        // 바닥은 화면에 보이는 점수 기준: 쌓은 기본기(평생)의 floor 배
        const floorXp = gInv(bendInv(model.decay.floor * bend(g(X[s]), model.soft), model.soft));
        if (L[s] > floorXp) L[s] -= (L[s] - floorXp) * decayRate;
      }
      // 폼: 엔진의 단련과 같은 식(쉬는 중인 날은 그대로 둔다)
      if (!resting) {
        const d = earned - tr[s];
        const normal = tr[s] + ALPHA * d;
        tr[s] = date <= returnUntil && d > 0 && tr[s] < recoveryLimit[s]
          ? Math.max(normal, Math.min(recoveryLimit[s], tr[s] + ALPHA * 3 * d)) : normal;
      }
    }
    // 컨디션
    const raw = day?.raw ?? 0;
    if (!resting) {
      if (!day || (runCount >= 3 && raw <= 0.6 * runAvg)) lightDays.push(date);
      while (lightDays.length && lightDays[0] <= date - 7) lightDays.shift();
      if (day) { runCount++; runAvg += (raw - runAvg) / Math.min(runCount, 12); }
      n++;
      acute += (raw - acute) / 7;
      chronic += (raw - chronic) / 42;
      let goal = 50;
      const ran7 = recentDays.filter((d) => d > date - 7).length;
      if (model.cond === 'old') {
        if (date - lastRun <= 7) {
          const ratio = acute / Math.max(5, chronic);
          if (ratio >= 0.8 && ratio <= 1.3) goal += 8;
          if (recentDays.length >= 2 && ran7 < 7) goal += 10;
          if (ratio > 1.5) goal -= Math.min(20, (ratio - 1.5) * 40);
        }
        cond = clamp(cond + 0.2 * (goal - cond), 30, 75);
      } else {
        // 새 식: 지수평균의 첫 몇 주 치우침을 바로잡고, 첫 4주는 "갑자기 늘었다" 감점을 하지 않는다
        if (date - lastRun <= 7) {
          const a = acute / (1 - (6 / 7) ** n);
          const c = chronic / (1 - (41 / 42) ** n);
          const ratio = a / Math.max(5, c);
          const settled = date - start >= 28;
          if (!settled ? ran7 >= 2 : ratio >= 0.8 && ratio <= 1.3) goal += 15;   // 리듬
          if (recentDays.length >= 2 && lightDays.length > 0) goal += 10;        // 쉬어 가기(쉰 날이나 가벼운 날)
          if (settled && ratio > 1.5) goal -= Math.min(20, (ratio - 1.5) * 40);  // 갑자기 늘림
        }
        cond = clamp(cond + 0.2 * (goal - cond), 30, 75);   // 범위는 엔진 약속(30~75) 그대로
      }
    }
    if (date === monday(date) + 6) {
      if (date < opt.lastDay && week?.minutes > 0) {
        const bonus = 0.1 * clamp((week.easy / week.minutes - 0.6) / 0.1, 0, 1);
        for (let s = 0; s < 5; s++) {
          const add = weekXp[s] * bonus;
          const gap = X[s] - L[s];
          X[s] += add;
          L[s] += add + Math.min(gap, (model.regain - 1) * add);
        }
      }
      weekXp.fill(0);
    }
    opt.onDay?.(date, state);
  }
  return state;
}

/** 상태 → 화면 값들. */
export function view(state) {
  const { X, L, tr, pool, model } = state;
  const peak = X.map((x) => bend(g(x), model.soft));         // 최고 기본기
  const base = L.map((x) => bend(g(x), model.soft));         // 지금 기본기
  // formFn 이 있으면 그것을 쓴다(토론용 견줌: 폼을 덜 눕힌 식)
  const form = tr.map(model.formFn ?? ((v) => model.formMax * (v * 7) / (v * 7 + model.formHalf)));
  const stat = base.map((b, s) => Math.min(100, 10 + pool[s] + b + form[s]));
  const avg = (a) => sum(a) / 5;
  return { peak, base, form, stat, peakAvg: avg(peak), baseAvg: avg(base), formAvg: avg(form),
    statAvg: avg(stat), cond: state.cond, stage: 1 + [4, 10, 20, 30].filter((t) => avg(peak) >= t).length };
}

export const statObject = (values) => Object.fromEntries(STATS.map((k, i) => [k, Math.round(values[i] * 10) / 10]));

/** 주마다(그 주 일요일이 끝났을 때) 화면 값. out[w] = w주가 끝났을 때. day0 = 0주의 월요일. */
export function weeklyViews(credit, model, weeks, day0, opt = {}) {
  const out = [];
  evolve(credit, model, { ...opt, lastDay: day0 + weeks * 7 - 1, onDay: (date, s) => {
    const d = date - day0 + 1;
    if (d > 0 && d % 7 === 0) out[d / 7] = view(s);
  } });
  for (let w = 1; w <= weeks; w++) out[w] ??= null;
  return out;
}
