import { clamp, GROWTH_SCALE, STAT_KEYS, statObject, sum, zeros } from './constants.js';
import { dateLabel, koreaDay, koreaMidnight, monday, timestamp } from './dates.js';
import { displayStats, newBody, roundTenth, stageOf } from './body.js';
import { dailyCredits, runCurve, XP_NORM } from './growth-curve.js';
import { growthReasons } from './growth-feedback.js';
import { readRun, sessionsThrough } from './runs.js';

/** @typedef {import('./runs.js').Run} Run */
/** @typedef {import('./runs.js').Session} Session */
/** @typedef {import('./body.js').BodyStats} BodyStats */
/** @typedef {{now?: string}} Options */

const WEEKLY_TIERS = [[300, 1], [540, 0.35]];
const ALPHA = 1 / 42;
const DAY_MS = 86_400_000;
const EPSILON = 1e-9;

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

/** @param {Session[]} sessions @param {number | null} asOf @param {number | null} lastDay @param {string} [targetId] @param {number} [summaryDay] */
function calculate(sessions, asOf, lastDay, targetId, summaryDay) {
  const { days, target, battery } = dailyCredits(sessions, targetId, summaryDay);
  const weeks = weeklyCredits(days);
  const body = newBody();
  if (asOf !== null) body.asOf = dateLabel(asOf);
  if (!days.size) return { body, weeks, target, battery };

  const xp = zeros();
  const training = zeros();
  const weekXp = zeros();
  let formAtRest = zeros();
  let recoveryLimit = zeros();
  let acute = 0;
  let chronic = 0;
  let lastRun = -Infinity;
  let returnUntil = -Infinity;
  const recentDays = [];
  let week;
  const start = days.keys().next().value;
  for (let date = start; date <= lastDay; date++) {
    if (date === start || monday(date) === date) week = weeks.get(monday(date));
    const day = days.get(date);
    const since = date - lastRun;
    if (day) {
      if (lastRun !== -Infinity && since >= 14) {
        returnUntil = date + 27;
        recoveryLimit = formAtRest;
      }
      lastRun = date;
      recentDays.push(date);
    } else if (since === 1) {
      formAtRest = training.slice();
    }
    while (recentDays.length && recentDays[0] <= date - 15) recentDays.shift();

    const mean = sum(xp) / 5;
    for (let stat = 0; stat < 5; stat++) {
      const catchUp = mean > 50 && xp[stat] < mean * 0.5 ? 1.5 : 1;
      const earned = day ? day.xp[stat] * week.ratio * catchUp * XP_NORM[stat] : 0;
      xp[stat] += earned;
      weekXp[stat] += earned;
      const gap = earned - training[stat];
      const normal = training[stat] + ALPHA * gap;
      training[stat] = date <= returnUntil && gap > 0 && training[stat] < recoveryLimit[stat]
        ? Math.max(normal, Math.min(recoveryLimit[stat], training[stat] + ALPHA * 3 * gap))
        : normal;
    }
    const raw = day?.raw ?? 0;
    acute += (raw - acute) / 7;
    chronic += (raw - chronic) / 42;
    let goal = 50;
    if (date - lastRun <= 7) {
      const ratio = acute / Math.max(5, chronic);
      if (ratio >= 0.8 && ratio <= 1.3) goal += 8;
      if (recentDays.length >= 2 && recentDays.filter((d) => d > date - 7).length < 7) goal += 10;
      if (ratio > 1.5) goal -= Math.min(20, (ratio - 1.5) * 40);
    }
    body.condition = clamp(body.condition + 0.2 * (goal - body.condition), 30, 75);

    if (date === monday(date) + 6) {
      if (date < asOf && week?.minutes > 0) {
        const bonus = 0.1 * clamp((week.easy / week.minutes - 0.6) / 0.1, 0, 1);
        weekXp.forEach((earned, stat) => { xp[stat] += earned * bonus; });
      }
      weekXp.fill(0);
    }
  }
  body.mastery = statObject(xp.map((value) => 13 * ((1 + value / 100) ** 0.4 - 1)));
  body.training = statObject(training.map((value) => 8 * (value * 7) / (value * 7 + 40)));
  body.stage = stageOf(body);
  return { body, weeks, target, battery };
}

/** @param {string | undefined} now @param {number} [fallback] */
function calculationDays(now, fallback) {
  const time = now === undefined ? fallback : timestamp(now, true);
  if (time === undefined) return { asOf: null, lastDay: null, cutoff: Infinity };
  const asOf = koreaDay(time);
  // At midnight the new day has not yet contributed a daily rest or training value.
  const dateOnly = now?.length === 10;
  const lastDay = dateOnly ? asOf : koreaDay(Math.ceil(time) - 1);
  return { asOf, lastDay, cutoff: dateOnly ? time + DAY_MS - 1 : time };
}

/** @param {Run[]} runs @param {Options} [options] */
export function rebuildBody(runs, options = {}) {
  if (!Array.isArray(runs) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const records = Array.from(runs, readRun);
  if (options.now !== undefined) {
    const { asOf, lastDay, cutoff } = calculationDays(options.now);
    return calculate(sessionsThrough(records, cutoff), asOf, lastDay).body;
  }
  const sessions = sessionsThrough(records, Infinity);
  const { asOf, lastDay } = calculationDays(undefined, sessions.at(-1)?.end);
  return calculate(sessions, asOf, lastDay).body;
}

/** @param {Run[]} runs @param {Options} options */
function recordedSessions(runs, options) {
  if (!Array.isArray(runs) || options?.now === undefined) throw new RangeError('Expected runs and now');
  const { asOf, cutoff } = calculationDays(options.now);
  return { asOf, sessions: sessionsThrough(Array.from(runs, readRun), cutoff) };
}

/** @param {Run[]} runs @param {Options} options */
export function growthBattery(runs, options) {
  const { asOf, sessions } = recordedSessions(runs, options);
  const { battery } = dailyCredits(sessions, undefined, asOf);
  return { ...battery, resetsAt: koreaMidnight(asOf + 1) };
}

/** @param {Run[]} runs @param {Options} options */
export function weeklyStreak(runs, options) {
  const { asOf, sessions } = recordedSessions(runs, options);
  const { days } = dailyCredits(sessions);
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

/** @param {Run} run @param {Run[]} recentRuns @param {Options} options */
function runInput(run, recentRuns, options) {
  if (!Array.isArray(recentRuns) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const current = readRun(run);
  const { asOf, lastDay, cutoff: endCutoff } = calculationDays(options.now, current.end);
  // Without a supplied clock, retain the existing Korean-date window for stored records.
  const hasNow = options.now !== undefined;
  const cutoff = hasNow ? endCutoff : Infinity;
  const records = Array.from(recentRuns, readRun).filter((record) => hasNow || record.day <= lastDay);
  const eligible = !current.manual && current.seconds > 0 && current.end <= cutoff;
  const duplicate = eligible && records.some((record) =>
    record.id === current.id && !record.manual && record.seconds > 0 && record.end <= cutoff);
  return { current, asOf, lastDay, cutoff, records, eligible, duplicate };
}

function feedback(target, battery) {
  return { notices: target?.notices ?? [], curve: target?.curve ?? runCurve(battery) };
}

/** @param {Run} partialRun @param {Run[]} [recentRuns] @param {Options} [options] */
export function checkRun(partialRun, recentRuns = [], options = {}) {
  const { current, cutoff, records, eligible, duplicate } = runInput(partialRun, recentRuns, options);
  const add = eligible && !duplicate;
  const sessions = sessionsThrough(add ? [...records, current] : records, cutoff);
  const { target, battery } = dailyCredits(sessions, add ? current.id : undefined, current.day);
  return feedback(target, battery);
}

/** @param {BodyStats | null | undefined} body @param {Run} run @param {Run[]} [recentRuns] @param {Options} [options] */
export function applyRun(body, run, recentRuns = [], options = {}) {
  if (body != null) displayStats(body);
  const { current, asOf, lastDay, cutoff, records, eligible, duplicate } = runInput(run, recentRuns, options);
  const before = calculate(sessionsThrough(records, cutoff), asOf, lastDay, undefined, current.day);
  const after = duplicate || !eligible ? before
    : calculate(sessionsThrough([...records, current], cutoff), asOf, lastDay, current.id);
  const target = after.target;
  const overlap = !target && eligible && !duplicate;
  const f = after.weeks.get(target?.weekStart)?.ratio ?? 1;
  const recognized = target ? { minutes: target.time * f, load: target.load * f,
    ratio: target.raw ? clamp(target.load * f / target.raw, 0, 1) : 0 } : emptyCredit();
  const capped = { day: (target?.soft ?? 0) > 0, week: recognized.load > 0 && f < 1 - EPSILON,
    distance: target?.distanceOver ?? false, duplicate: duplicate || overlap, manual: current.manual,
    dayCap: target?.curve.dayCapHit ?? false, soft: target?.soft ?? 0 };
  const walking = current.activity === 'walk';
  if (target) {
    target.weekCut = GROWTH_SCALE * target.load * (1 - f);
    target.contributions = target.contributions.map((amount) => amount * f);
  }
  const oldStats = displayStats(before.body);
  const newStats = displayStats(after.body);
  const gains = Object.fromEntries(STAT_KEYS.map((key) => [key,
    walking ? 0 : roundTenth(newStats[key] - oldStats[key]) || 0]));
  const sweatTotal = (weeks) => Math.round(0.3 * sum(Array.from(weeks.values(), (week) => week.sweatLoad * week.ratio)));
  const reasons = walking
    ? [{ code: 'activity-walk', text: '걷기 기록이라 성장에 넣지 않았어요. 기록은 그대로 저장돼요.' }]
    : growthReasons(capped, target, overlap, current.seconds);
  return { body: after.body, gains, recognized, capped, reasons,
    rewards: { sweat: walking ? 0 : Math.max(0, sweatTotal(after.weeks) - sweatTotal(before.weeks)) },
    stageUp: !walking && after.body.stage > before.body.stage, ...feedback(target, before.battery) };
}
