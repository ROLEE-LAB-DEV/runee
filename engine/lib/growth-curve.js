import { clamp, GROWTH_SCALE as K, STAT_KEYS, sum, zeros } from './constants.js';
import { monday } from './dates.js';
import { growthNotices } from './growth-feedback.js';
import { median, minuteProfile } from './runs.js';

const DAY_CAP = 190;
const STAT_CAP = 57.9;
const DAY_MS = 86_400_000;
const GRAPH_LIMIT = 240;
const WARMUP_MINUTES = 6;
const BATTERY_FLOOR = 10;

const SPEED = [
  [.10, .20, .60, 0, .10],
  [.20, .25, .45, 0, .10],
  [.25, .45, .20, 0, .10],
  [.45, .25, .05, .15, .10],
  [.20, .05, 0, .45, .30],
];
const PHASE = [
  [.60, .20, 0, 0, .20],
  [.20, .60, .20, 0, 0],
  [0, .10, .70, 0, .20],
  [0, 0, .20, .50, .30],
];
const SHARES = SPEED.map((speed) => PHASE.map((phase) =>
  speed.map((share, stat) => .20 / 5 + .60 * share + .20 * phase[stat])));

export const XP_NORM = [.95, .85, .65, 2.2, 1.3];
function dayFactor(elapsed, usual) {
  if (elapsed <= usual) return 1;
  return Math.max(BATTERY_FLOOR / 100, 1 / (1 + ((elapsed - usual) / (.75 * usual)) ** 1.5));
}

function batteryAt(todayMinutes, usualMinutes) {
  const percent = Math.round(100 * dayFactor(todayMinutes, usualMinutes));
  return { percent, step: Math.ceil(percent / 25), fullMinutesLeft: Math.max(0, usualMinutes - todayMinutes) };
}

export function runCurve({ todayMinutes, usualMinutes, dayCapHit }, beforeMinutes = todayMinutes, perMinute = []) {
  const { percent: after, step, fullMinutesLeft } = batteryAt(todayMinutes, usualMinutes);
  return { usualMinutes, todayMinutes, warmupMinutes: WARMUP_MINUTES, softFrom: usualMinutes, dayCapHit, perMinute,
    battery: { before: batteryAt(beforeMinutes, usualMinutes).percent, after, fullMinutesLeft, floor: BATTERY_FLOOR, step } };
}

function usualTime(runningDays, date) {
  const recent = runningDays.filter((entry) => entry.date >= date - 30);
  return recent.length >= 3
    ? { usualKnown: true, noticeUsual: Math.max(20, median(recent.map((entry) => entry.minutes))) }
    : { usualKnown: false, noticeUsual: 30 };
}

function dayBattery(todayMinutes, usualMinutes, dayCapHit) {
  return { ...batteryAt(todayMinutes, usualMinutes), usualMinutes, todayMinutes, dayCapHit };
}

function creditMinute(day, xp, shares, hill) {
  const offered = shares.map((share, stat) => xp * share + (stat === 4 ? hill : 0));
  const kept = offered.map((amount, stat) => Math.min(amount, Math.max(0, STAT_CAP - day.xp[stat])));
  const total = sum(kept);
  const available = Math.max(0, DAY_CAP - day.totalXp);
  const scale = total > available ? available / total : 1;
  for (let stat = 0; stat < kept.length; stat++) {
    kept[stat] *= scale;
    day.xp[stat] += kept[stat];
  }
  day.totalXp += Math.min(available, total);
  return { retained: Math.min(1, Math.min(total, available) / (xp + hill)),
    statFraction: kept.map((amount, stat) => offered[stat] ? amount / offered[stat] : 0) };
}

function capMark(day) {
  if (day.totalXp >= DAY_CAP - 1e-9) return { xp: DAY_CAP, cap: DAY_CAP };
  const stat = day.xp.findIndex((value) => value >= STAT_CAP - 1e-9);
  return stat < 0 ? null : { xp: STAT_CAP, cap: STAT_CAP, stat: STAT_KEYS[stat] };
}

/** @param {import('./runs.js').Session} session @param {string | undefined} targetId */
function targetRun(session, targetId) {
  if (targetId === undefined) return undefined;
  let offset = 0;
  for (const part of session.parts) {
    const minutes = part.seconds / 60;
    if (part.id === targetId) return { start: offset, end: offset + minutes, part, minutes,
      raw: 0, load: 0, time: 0, beforeSoft: 0, afterSoft: 0,
      contributions: zeros(), backEndurance: 0, backSprint: 0,
      dayCut: 0, unordered: false, perMinute: Array(Math.min(GRAPH_LIMIT, Math.ceil(minutes))).fill(0) };
    offset += minutes;
  }
}

function creditTarget(target, position, minute, weight, beforeSoft, phase, hill, retention) {
  const { zone, loadZone, fraction, unordered } = minute;
  const start = Math.max(position, target.start);
  const end = Math.min(position + fraction, target.end);
  if (start >= end) return;
  const overlap = end - start;
  const portion = overlap / fraction;
  const rate = loadZone + 1;
  const xp = weight * rate * portion * K;
  target.raw += rate * overlap;
  target.load += weight * rate * portion * retention.retained;
  target.time += weight * portion * retention.retained;
  target.dayCut += (1 - retention.retained) * (xp + hill * portion);
  target.unordered ||= Boolean(unordered);
  target.beforeSoft += beforeSoft * rate * portion;
  target.afterSoft += weight * rate * portion;
  const [cardio, tempo, enduranceShare, sprintShare, legs] = retention.statFraction;
  target.contributions[4] += hill * portion * legs;
  if (phase === 0) target.contributions[0] += xp * .20 * PHASE[phase][0] * cardio;
  if (phase === 1) target.contributions[1] += xp * .20 * PHASE[phase][1] * tempo;
  if (phase === 2 || zone < 2) {
    const endurance = xp * (.60 * SPEED[zone][2] + .20 * PHASE[phase][2]) * enduranceShare;
    target.contributions[2] += endurance;
    if (phase === 2) target.backEndurance += endurance;
  }
  if (zone >= 3) {
    const sprint = xp * (.60 * SPEED[zone][3] + .20 * PHASE[phase][3]) * sprintShare;
    target.contributions[3] += sprint;
    if (phase === 3) target.backSprint += sprint;
  }

  let local = start - target.start;
  const limit = Math.min(end - target.start, target.perMinute.length);
  while (local < limit) {
    const i = Math.floor(local);
    const next = Math.min(i + 1, limit);
    target.perMinute[i] += (weight / fraction) * (next - local) / Math.min(1, target.minutes - i);
    local = next;
  }
}

/** @param {import('./runs.js').Session} session */
function creditSession(session, day, usual, baseline, allowHard, hardYesterday, targetId, paceKnown) {
  const profile = minuteProfile(session, baseline, allowHard, paceKnown);
  const target = targetRun(session, targetId);
  const spike = target ? target.part.distance / target.part.seconds : 0;
  const creditable = target && target.part.activity !== 'walk' && spike <= profile.speedLimit;
  const climbRate = profile.climbMinutes ? profile.climb / profile.climbMinutes / 10 : 0;
  let position = 0;
  let runPosition = 0;
  let estimatedZ5 = 0;
  let running = false;
  for (const minute of profile.minutes) {
    const { zone, loadZone, fraction } = minute;
    const decay = dayFactor(day.elapsed + position, usual);
    if (minute.running) {
      running = true;
      estimatedZ5 += minute.paceFast;
      const rate = loadZone + 1;   // 총량은 속도로 본 강도로(심박과 무관)
      const i = Math.floor(runPosition + 1e-9);
      const warmup = .6 + .4 * Math.min(1, i / WARMUP_MINUTES);
      const phasePosition = i / usual;
      const phase = phasePosition < .3 ? 0 : phasePosition < .8 ? 1 : zone >= 3 ? 3 : 2;
      let beforeSoft = fraction * warmup;
      if (loadZone >= 3) {
        const limit = loadZone === 4 ? 6 : 15;
        beforeSoft /= 1 + Math.max(0, day.zoneTime[loadZone] - limit) / limit;
        if (hardYesterday) {
          const full = clamp(10 - day.hard, 0, fraction);
          beforeSoft *= (full + (fraction - full) * .5) / fraction;
        }
        day.zoneTime[loadZone] += fraction;
        day.hard += fraction;
      }
      const weight = beforeSoft * decay;
      const load = weight * rate;
      const hill = Math.min(K * climbRate * decay * fraction, Math.max(0, 20 - day.hill));
      day.hill += hill;
      const retention = creditMinute(day, K * load, SHARES[zone][phase], hill);
      const sweatTime = clamp(1.5 * usual - day.elapsed - position, 0, fraction);
      day.raw += rate * fraction;
      day.load += load * retention.retained;
      day.sweatLoad += load * retention.retained * sweatTime / fraction;
      day.time += weight * retention.retained;
      if (loadZone < 2) day.easy += weight * retention.retained;
      if (creditable) creditTarget(target, position, minute, weight, beforeSoft, phase, hill, retention);
    }
    position += fraction;
    if (minute.advancesPhase) runPosition += fraction;
  }

  day.elapsed += profile.seconds / 60;
  if (running) day.distance += profile.metres;
  if (target) {
    target.enduranceAtBack = !target.unordered && target.backEndurance > target.contributions[2] / 2;
    target.sprintAtBack = !target.unordered && target.backSprint > target.contributions[3] / 2;
    target.contributions = target.contributions.map((value, stat) => value * XP_NORM[stat]);
    target.spike = creditable ? 0 : spike;
  }
  return { profile, target, estimatedZ5 };
}

/**
 * @param {import('./runs.js').Session[]} sessions @param {string} [targetId] @param {number} [summaryDay]
 * @param {number} [since] 가입한 시각(밀리초). 그 앞에 시작한 달리기는 기준(평소 속도·시간·거리, 알림)에만 쓰고 성장·땀방울·도장에는 넣지 않는다.
 */
export function dailyCredits(sessions, targetId, summaryDay, since = -Infinity) {
  const days = new Map();
  const speeds = [];
  const distances = [];
  const runningDays = [];
  const rawWeeks = new Map();
  const pastRaw = new Map();   // 가입 전 날의 부하(주간 알림의 기준에만 쓴다)
  let hardDay = -Infinity;
  let target;
  let battery;
  const freshBattery = () => dayBattery(0, Math.min(60, usualTime(runningDays, summaryDay).noticeUsual), false);
  let ranBefore = false; // 이전 날짜에 달린 기록이 한 번이라도 있었는지(첫 기록 알림 판정)
  for (let index = 0; index < sessions.length;) {
    const date = sessions[index].day;
    if (summaryDay !== undefined && date > summaryDay && !battery) battery = freshBattery();
    const book = () => ({ raw: 0, load: 0, sweatLoad: 0, time: 0, easy: 0, elapsed: 0, xp: zeros(), totalXp: 0,
      hill: 0, hard: 0, zoneTime: zeros(), distance: 0 });
    const day = book();
    const pastDay = book();     // 가입 전 달리기는 따로 적는다(가입한 날에 둘이 섞여도 성장에 들어가지 않게)
    let minutesJoined = 0;
    const weekStart = monday(date);
    while (distances.length && distances[0].date < date - 30) distances.shift();
    let longest = 0;
    const { usualKnown, noticeUsual } = usualTime(runningDays, date);
    const usual = Math.min(60, noticeUsual);
    let minutesToday = 0;
    for (const entry of distances) longest = Math.max(longest, entry.distance);

    while (index < sessions.length && sessions[index].day === date) {
      const session = sessions[index++];
      while (speeds.length && speeds[0].start < session.start - 90 * DAY_MS) speeds.shift();
      const recent = speeds.filter((entry) => entry.start >= session.start - 30 * DAY_MS).slice(-10);
      const enough = recent.length >= 3;
      const shortPace = enough ? median(recent.map((entry) => entry.speed)) : 2.5;
      const longPace = speeds.length ? median(speeds.map((entry) => entry.speed)) * .9 : 0;
      const allowHard = (longPace > shortPace ? speeds.length : recent.length) >= 5;
      const baseline = Math.max(shortPace, longPace);
      const paceKnown = enough || longPace > shortPace;
      const past = session.start < since;
      const elapsedBeforeSession = past ? pastDay.elapsed : day.elapsed;
      const { profile, target: credit, estimatedZ5 } = creditSession(session, past ? pastDay : day, usual, baseline, allowHard, hardDay === date - 1, targetId, paceKnown);
      speeds.push(...profile.paceSamples);
      const firstToday = minutesToday === 0;
      minutesToday += profile.runningMinutes;
      if (!past) minutesJoined += profile.runningMinutes;
      if (!credit || past) continue;

      const mark = capMark(day);
      const curve = runCurve({ usualMinutes: usual, todayMinutes: elapsedBeforeSession + credit.end,
        dayCapHit: Boolean(mark) }, elapsedBeforeSession + credit.start, credit.perMinute);
      let recentRaw = day.raw + pastDay.raw;
      for (let i = 1; i <= 6; i++) recentRaw += (days.get(date - i)?.raw ?? 0) + (pastRaw.get(date - i) ?? 0);
      let weeklyBaseline = 0;
      if (weekStart - monday(sessions[0].day) >= 28) {
        for (let i = 1; i <= 4; i++) weeklyBaseline += (rawWeeks.get(weekStart - 7 * i) ?? 0) / 4;
      }
      target = { ...credit, date, weekStart, distanceOver: longest > 0 && day.distance + pastDay.distance >= longest * 1.3,
        soft: credit.beforeSoft ? clamp(1 - credit.afterSoft / credit.beforeSoft, 0, 1) : 0,
        curve,
        notices: credit.part.activity === 'walk' ? [] : growthNotices({ usual, noticeUsual, usualKnown, firstRecord: !ranBefore && firstToday && credit.raw > 0, welcomeBack: ranBefore && !longest && firstToday && credit.raw > 0, today: day.elapsed + pastDay.elapsed, distance: day.distance + pastDay.distance, longest,
          estimatedZ5, recentRaw, weeklyBaseline, mark, baseline,
          spike: credit.spike, battery: curve.battery.after,
          speedLimit: profile.speedLimit }) };
    }

    if (date === summaryDay) battery = dayBattery(day.elapsed, usual, Boolean(capMark(day)));
    if (minutesToday >= 10 - 1e-9) {
      runningDays.push({ date, minutes: minutesToday });
      if (runningDays.length > 10) runningDays.shift();
    }
    if (day.hard + pastDay.hard > 10) hardDay = date;
    const metres = day.distance + pastDay.distance;
    if (metres > 0) distances.push({ date, distance: metres });
    if (day.raw + pastDay.raw > 0 || metres > 0) ranBefore = true;
    if (targetId !== undefined) rawWeeks.set(weekStart, (rawWeeks.get(weekStart) ?? 0) + day.raw + pastDay.raw);
    if (pastDay.raw > 0) pastRaw.set(date, pastDay.raw);
    if (!day.load) continue;
    days.set(date, { raw: day.raw, load: day.load, sweatLoad: day.sweatLoad,
      minutes: day.time, easy: day.easy, xp: day.xp,
      stamp: minutesJoined >= 10 - 1e-9 });   // 하루 10분 이상 달린 날(쉼을 세는 기준). 가입 전 달리기는 세지 않는다
  }
  if (summaryDay !== undefined && !battery) battery = freshBattery();
  return { days, target, battery };
}
