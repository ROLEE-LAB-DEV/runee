import { clamp, GROWTH_SCALE, LOOK_REST, STAT_KEYS, statObject, sum, zeros } from './constants.js';
import { GIFT } from './gift.js';
import { dateLabel, localDay, localMidnight, monday, offsetMs, timestamp } from './dates.js';
import { baseOf, bend, DECAY, displayStats, formOf, newBody, rawBase, rawXp, roundTenth, stageAt, stageFloor, stageOf, START_TOTAL, unbend } from './body.js';
import { dailyCredits, runCurve, XP_NORM } from './growth-curve.js';
import { growthReasons } from './growth-feedback.js';
import { cellOf, leagueOf, nextOpponentCell, power } from './ladder.js';
import { readRun, sessionsThrough } from './runs.js';

/** @typedef {import('./runs.js').Run} Run */
/** @typedef {import('./runs.js').Session} Session */
/** @typedef {import('./body.js').BodyStats} BodyStats */
/** @typedef {{now?: string, utcOffsetMinutes?: number, profile?: {joinedAt?: string, growth?: {start?: import('./constants.js').Stats}}}} Options */

const WEEKLY_TIERS = [[300, 1], [540, 0.35]];
const ALPHA = 1 / 42;
const DAY_MS = 86_400_000;
const EPSILON = 1e-9;
const DECAY_RATE = 1 - 0.5 ** (1 / DECAY.halfLifeDays);

/** 처음 설정의 시작 몫(다섯 능력치에 나눈 점수, 합계 5 이하). 없으면 0. @param {Options} [options] */
function startOf(options) {
  const start = options?.profile?.growth?.start;
  if (start === undefined || start === null) return zeros();
  if (typeof start !== 'object') throw new RangeError('Invalid start stats');
  const values = STAT_KEYS.map((key) => start[key] ?? 0);
  if (!values.every((n) => Number.isFinite(n) && n >= 0) || sum(values) > START_TOTAL + EPSILON) throw new RangeError('Invalid start stats');
  return values;
}

/**
 * 가입한 시각(처음 설정을 마친 시각). 그 앞에 시작한 달리기는 성장에 넣지 않고 내 기준으로만 쓴다(2026-11-22 사용자 결정).
 * 없으면 모든 기록이 성장에 들어간다(2.8과 같다). @param {Options} [options] @returns {number} 밀리초
 */
function joinedOf(options) {
  const joined = options?.profile?.joinedAt;
  return joined === undefined || joined === null ? -Infinity : timestamp(joined);
}

const emptyCredit = () => ({ minutes: 0, load: 0, ratio: 0 });

/** @param {number} start @param {number} load @param {number[][]} tiers @param {number} [ramp] */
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

/**
 * 기록 전체로 몸을 처음부터 셈한다(design/A4-성장모델.md 2장·3장).
 * @param {Session[]} sessions @param {number | null} asOf @param {number | null} lastDay
 * @param {string} [targetId] @param {number} [summaryDay] @param {number[]} [start] 시작 몫
 */
function calculate(sessions, asOf, lastDay, targetId, summaryDay, start = zeros(), since = -Infinity) {
  const { days, target, battery } = dailyCredits(sessions, targetId, summaryDay, since);
  const weeks = weeklyCredits(days);
  const body = newBody();
  body.start = statObject(start);
  const statsAt = (liveXp, form) => statObject(liveXp.map((value, i) => Math.min(100, 10 + start[i] + baseOf(value) + formOf(form[i]))));
  // 달리기 힘과 칸: 처음에는 시작 몫만 든 몸
  let strength = power(statsAt(zeros(), zeros()));
  let peak = strength;
  let cell = cellOf(strength);
  body.power = strength;
  body.peakPower = peak;
  body.cell = cell;
  if (asOf !== null) body.asOf = dateLabel(asOf);
  if (!days.size) return { body, weeks, target, battery };

  const xp = zeros();          // 평생 경험치 → 쌓은 기본기(줄지 않음)
  const live = zeros();        // 지금 경험치 → 지금 기본기
  const training = zeros();    // 하루 경험치의 42일 평균 → 폼
  const weekXp = zeros();
  let formAtRest = zeros();
  let recoveryLimit = zeros();
  let lastRun = -Infinity;
  let returnUntil = -Infinity;
  let idle = 0;                // 하루 10분 이상 달린 날이 없이 지난 날 수
  // 보이는 모습(2026-12-09): look = 외형 쪽 진척(쌓은 기본기 평균과 같은 눈금). 쉬지 않으면 쌓은 것과 늘 같다.
  let look = 0;
  let masteryBefore = 0;
  let comeback = false;        // 쉼으로 한 단계 이상 내려간 뒤 아직 다시 달리지 않았다
  let stamped = false;         // 가입 뒤 10분 이상 달린 날이 하루라도 있었다(2단계의 조건, 2026-12-09)
  let week;
  const regain = (stat, amount) => { live[stat] += amount + Math.min(xp[stat] - live[stat], (DECAY.regain - 1) * amount); };
  const firstDay = days.keys().next().value;
  for (let date = firstDay; date <= lastDay; date++) {
    if (date === firstDay || monday(date) === date) week = weeks.get(monday(date));
    const day = days.get(date);
    const since = date - lastRun;
    if (day) {
      if (lastRun !== -Infinity && since >= 14) {
        returnUntil = date + 27;
        recoveryLimit = formAtRest;
      }
      lastRun = date;
    } else if (since === 1) {
      formAtRest = training.slice();
    }
    idle = day?.stamp ? 0 : idle + 1;
    if (day?.stamp) stamped = true;

    const mean = sum(xp) / 5;
    for (let stat = 0; stat < 5; stat++) {
      const catchUp = mean > 50 && xp[stat] < mean * 0.5 ? 1.5 : 1;
      const earned = day ? day.xp[stat] * week.ratio * catchUp * XP_NORM[stat] : 0;
      if (earned > 0) {
        // 빠진 몫이 있는 동안에는 얻은 경험치의 3배로 되찾는다(쌓은 것을 넘지 않게)
        regain(stat, earned);
        xp[stat] += earned;
        weekXp[stat] += earned;
      } else if (idle > DECAY.graceDays) {
        // 28일 넘게 쉬면 쌓은 기본기의 80%(화면 점수 기준)를 향해 천천히 줄어든다
        const floor = rawXp(unbend(DECAY.floor * bend(rawBase(xp[stat]))));
        if (live[stat] > floor) live[stat] -= (live[stat] - floor) * DECAY_RATE;
      }
      const gap = earned - training[stat];
      const normal = training[stat] + ALPHA * gap;
      training[stat] = date <= returnUntil && gap > 0 && training[stat] < recoveryLimit[stat]
        ? Math.max(normal, Math.min(recoveryLimit[stat], training[stat] + ALPHA * 3 * gap))
        : normal;
    }

    if (date === monday(date) + 6) {
      if (date < asOf && week?.minutes > 0) {
        const bonus = 0.1 * clamp((week.easy / week.minutes - 0.6) / 0.1, 0, 1);
        weekXp.forEach((earned, stat) => {
          const extra = earned * bonus;
          regain(stat, extra);
          xp[stat] += extra;
        });
      }
      weekXp.fill(0);
    }

    // 보이는 모습: 다시 달린 날 한 단계 → 얻은 진척의 3배(쌓은 것까지) → 오래 쉬면 21일마다 한 단계
    const masteryNow = sum(xp.map(baseOf)) / 5;
    const behind = look < masteryBefore;
    if (day?.stamp && comeback) {
      look = Math.max(look, stageFloor(stageAt(look) + 1));
      comeback = false;
    }
    look = behind || look > masteryNow ? Math.min(masteryNow, look + LOOK_REST.regain * Math.max(0, masteryNow - masteryBefore)) : masteryNow;
    if (idle > LOOK_REST.graceDays && (idle - LOOK_REST.graceDays) % LOOK_REST.stepDays === 0 && stageAt(look) > 1) {
      look = stageFloor(stageAt(look) - 1);
      comeback = true;
    }
    masteryBefore = masteryNow;

    strength = power(statsAt(live, training));
    peak = Math.max(peak, strength);
    cell = nextOpponentCell(cell, strength);
  }
  body.mastery = statObject(xp.map(baseOf));
  body.base = statObject(live.map(baseOf));
  body.training = statObject(training.map(formOf));
  body.stamped = stamped;
  body.stage = stageOf(body);
  body.lookAverage = Math.min(look, sum(xp.map(baseOf)) / 5);
  body.visibleStage = Math.min(body.stage, stageAt(body.lookAverage));
  body.power = strength;
  body.peakPower = peak;
  body.cell = cell;
  return { body, weeks, target, battery };
}

/** @param {string | undefined} now @param {number} [fallback] @param {number} [offset] 밀리초 */
function calculationDays(now, fallback, offset) {
  const time = now === undefined ? fallback : timestamp(now, true, offset);
  if (time === undefined) return { asOf: null, lastDay: null, cutoff: Infinity };
  const asOf = localDay(time, offset);
  // At midnight the new day has not yet contributed a daily rest or training value.
  const dateOnly = now?.length === 10;
  const lastDay = dateOnly ? asOf : localDay(Math.ceil(time) - 1, offset);
  return { asOf, lastDay, cutoff: dateOnly ? time + DAY_MS - 1 : time };
}

/** @param {Run[]} runs @param {Options} [options] */
export function rebuildBody(runs, options = {}) {
  if (!Array.isArray(runs) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const offset = offsetMs(options.utcOffsetMinutes);
  const records = Array.from(runs, (run) => readRun(run, { offset }));
  const start = startOf(options);
  if (options.now !== undefined) {
    const { asOf, lastDay, cutoff } = calculationDays(options.now, undefined, offset);
    return calculate(sessionsThrough(records, cutoff), asOf, lastDay, undefined, undefined, start, joinedOf(options)).body;
  }
  const sessions = sessionsThrough(records, Infinity);
  const { asOf, lastDay } = calculationDays(undefined, sessions.at(-1)?.end, offset);
  return calculate(sessions, asOf, lastDay, undefined, undefined, start, joinedOf(options)).body;
}

/** @param {Run[]} runs @param {Options} options */
function recordedSessions(runs, options) {
  if (!Array.isArray(runs) || options?.now === undefined) throw new RangeError('Expected runs and now');
  const offset = offsetMs(options.utcOffsetMinutes);
  const { asOf, cutoff } = calculationDays(options.now, undefined, offset);
  return { asOf, offset, since: joinedOf(options), sessions: sessionsThrough(Array.from(runs, (run) => readRun(run, { offset })), cutoff) };
}

/** @param {Run[]} runs @param {Options} options */
export function growthBattery(runs, options) {
  const { asOf, offset, sessions, since } = recordedSessions(runs, options);
  const { battery } = dailyCredits(sessions, undefined, asOf, since);
  return { ...battery, resetsAt: localMidnight(asOf + 1, offset) };
}

/** @param {Run[]} runs @param {Options} options */
export function weeklyStreak(runs, options) {
  const { asOf, sessions, since } = recordedSessions(runs, options);
  const { days } = dailyCredits(sessions, undefined, undefined, since);
  const start = monday(asOf);
  const weeks = new Set(Array.from(days.keys(), monday));
  let previous = -Infinity;
  let streak = 0;
  let best = 0;
  for (const week of weeks) {
    streak = week === previous + 7 ? streak + 1 : 1;
    best = Math.max(best, streak);
    previous = week;
  }
  return { current: previous >= start - 7 ? streak : 0, best, totalWeeks: weeks.size,
    thisWeekRan: weeks.has(start), weekStart: dateLabel(start) };
}

/** 공식 판은 오늘을 넣어 최근 이만큼의 날 안에 도장 날이 있는 사람에게 열린다(2026-11-20 사용자 결정 "달린 사람만"). */
export const OFFICIAL_WINDOW_DAYS = 7;

/**
 * 공식 판(메달·순위 보상이 걸린 판)에 나갈 수 있는가. 도장 날(하루 10분 이상 달린 날)이 오늘을 넣어 최근 7일 안에 있어야 한다.
 * 닫혀 있어도 연습 판은 늘 열려 있다(앱의 일). 걷기로 판정된 기록과 손 입력은 세지 않는다.
 * @param {Run[]} runs @param {Options} [options]
 * @returns {{open: boolean, lastRunDay: string | null, openUntil: string | null}} openUntil = 더 달리지 않아도 열려 있는 마지막 날
 */
export function officialEntry(runs, options) {
  const { asOf, sessions, since } = recordedSessions(runs, options);
  const { days } = dailyCredits(sessions, undefined, undefined, since);
  let last = -Infinity;
  for (const [day, value] of days) if (value.stamp && day <= asOf && day > last) last = day;
  if (last === -Infinity) return { open: false, lastRunDay: null, openUntil: null };
  const until = last + OFFICIAL_WINDOW_DAYS - 1;
  return { open: asOf <= until, lastRunDay: dateLabel(last), openUntil: dateLabel(until) };
}

/**
 * 달린 날의 선물을 받는 날짜들. 도장 날(하루 10분 이상 달린 날) 가운데 그 주의 앞 사흘까지다.
 * 걷기로 판정된 기록과 손 입력은 세지 않는다. 주간 목표 선물은 목표를 아는 쪽(앱)이 따로 준다.
 * @param {Run[]} runs @param {Options} [options] @returns {string[]} 'YYYY-MM-DD'
 */
export function giftDays(runs, options) {
  const { sessions, since } = recordedSessions(runs, options);
  const { days } = dailyCredits(sessions, undefined, undefined, since);
  const perWeek = new Map();
  const out = [];
  for (const day of Array.from(days.keys()).sort((a, b) => a - b)) {
    if (!days.get(day).stamp) continue;
    const week = monday(day);
    const got = perWeek.get(week) ?? 0;
    if (got >= GIFT.dailyPerWeek) continue;
    perWeek.set(week, got + 1);
    out.push(dateLabel(day));
  }
  return out;
}

/** @param {Run} run @param {Run[]} recentRuns @param {Options} options */
function runInput(run, recentRuns, options) {
  if (!Array.isArray(recentRuns) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const offset = offsetMs(options.utcOffsetMinutes);
  const current = readRun(run, { offset });
  const { asOf, lastDay, cutoff: endCutoff } = calculationDays(options.now, current.end, offset);
  // Without a supplied clock, retain the existing Korean-date window for stored records.
  const hasNow = options.now !== undefined;
  const cutoff = hasNow ? endCutoff : Infinity;
  const records = Array.from(recentRuns, (record) => readRun(record, { offset })).filter((record) => hasNow || record.day <= lastDay);
  const eligible = !current.manual && current.seconds > 0 && current.end <= cutoff;
  const duplicate = eligible && records.some((record) =>
    record.id === current.id && !record.manual && record.seconds > 0 && record.end <= cutoff);
  return { current, asOf, lastDay, cutoff, records, eligible, duplicate };
}

/** 이번 기록으로 내 리그(가장 높이 오른 칸)가 올랐는지 */
function ladderChange(before, after, walking) {
  const from = cellOf(before.peakPower);
  const to = walking ? from : cellOf(after.peakPower);
  return { cell: to, promoted: to > from, leagueUp: leagueOf(to).league > leagueOf(from).league,
    opponentCell: after.cell };
}

function feedback(target, battery) {
  return { notices: target?.notices ?? [], curve: target?.curve ?? runCurve(battery) };
}

/** @param {Run} partialRun @param {Run[]} [recentRuns] @param {Options} [options] */
export function checkRun(partialRun, recentRuns = [], options = {}) {
  const { current, cutoff, records, eligible, duplicate } = runInput(partialRun, recentRuns, options);
  const add = eligible && !duplicate;
  const sessions = sessionsThrough(add ? [...records, current] : records, cutoff);
  const { target, battery } = dailyCredits(sessions, add ? current.id : undefined, current.day, joinedOf(options));
  return feedback(target, battery);
}

/** @param {BodyStats | null | undefined} body @param {Run} run @param {Run[]} [recentRuns] @param {Options} [options] */
export function applyRun(body, run, recentRuns = [], options = {}) {
  if (body != null) displayStats(body);
  const { current, asOf, lastDay, cutoff, records, eligible, duplicate } = runInput(run, recentRuns, options);
  const start = startOf(options);
  const since = joinedOf(options);
  const past = current.start < since;   // 가입 전 기록: 몸을 바꾸지 않고 기준에만 쓰인다
  const before = calculate(sessionsThrough(records, cutoff), asOf, lastDay, undefined, current.day, start, since);
  const after = duplicate || !eligible ? before
    : calculate(sessionsThrough([...records, current], cutoff), asOf, lastDay, current.id, undefined, start, since);
  const target = after.target;
  const overlap = !target && eligible && !duplicate && !past;
  const f = after.weeks.get(target?.weekStart)?.ratio ?? 1;
  const recognized = target ? { minutes: target.time * f, load: target.load * f,
    ratio: target.raw ? clamp(target.load * f / target.raw, 0, 1) : 0 } : emptyCredit();
  const capped = { day: (target?.soft ?? 0) > 0, week: recognized.load > 0 && f < 1 - EPSILON,
    distance: target?.distanceOver ?? false, duplicate: duplicate || overlap, manual: current.manual, past,
    dayCap: target?.curve.dayCapHit ?? false, soft: target?.soft ?? 0 };
  const walking = current.activity === 'walk' || past;
  if (target) {
    target.weekCut = GROWTH_SCALE * target.load * (1 - f);
    target.contributions = target.contributions.map((amount) => amount * f);
  }
  const oldStats = displayStats(before.body);
  const newStats = displayStats(after.body);
  const gains = Object.fromEntries(STAT_KEYS.map((key) => [key,
    walking ? 0 : roundTenth(newStats[key] - oldStats[key]) || 0]));
  const sweatTotal = (weeks) => Math.round(0.3 * sum(Array.from(weeks.values(), (week) => week.sweatLoad * week.ratio)));
  const reasons = past
    ? [{ code: 'before-join', text: '가입하기 전의 기록이라 성장에 넣지 않았어요. 내 평소 달리기를 아는 데만 써요.' }]
    : walking
    ? [current.notRun === 'cadence'
      ? { code: 'cadence-walk', text: '걸음에 가까운 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }
      : current.notRun === 'other'
        ? { code: 'activity-other', text: '달리기 기록이 아니라서 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }
        : { code: 'activity-walk', text: '걷기 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }]
    : growthReasons(capped, target, overlap, current.seconds);
  return { body: after.body, gains, recognized, capped, reasons,
    rewards: { sweat: walking ? 0 : Math.max(0, sweatTotal(after.weeks) - sweatTotal(before.weeks)) },
    // 외형(2026-12-09): stageUp = 처음 보는 모습으로 올랐다, stageBack = 쉬어서 내려갔던 모습이 돌아왔다. 둘 다 보이는 단계 기준.
    stageUp: !walking && after.body.visibleStage > Math.max(before.body.visibleStage, before.body.stage),
    stageBack: !walking && after.body.visibleStage > before.body.visibleStage && before.body.visibleStage < before.body.stage,
    look: { from: before.body.visibleStage, to: walking ? before.body.visibleStage : after.body.visibleStage, built: after.body.stage },
    ladder: ladderChange(before.body, after.body, walking), ...feedback(target, before.battery) };
}
