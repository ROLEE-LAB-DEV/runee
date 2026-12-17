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

/**
 * "평소보다 많이 달렸어요" 알림의 기준(2026-12-12 본기지 결정, briefs/개발-대결공정감-평소기준.md 할 일 ④).
 * 성장 쪽 기준(usualTime: 최근 30일의 달린 날 열 번)과 따로 둔다 — 성장량은 이번에 바꾸지 않는다.
 * 최근 4주(28일)에 10분 이상 달린 날 모두를 보고(가입 전·가입 뒤를 섞음. 가입 뒤 날이 쌓일수록 가입 전 날은 창 밖으로 밀려난다),
 *   alertUsual = 그날들의 시간 가운데값(최소 20분), habitLong = 오늘 앞 7일씩 네 묶음의 "가장 긴 날" 가운데 두 번째로 긴 값(달린 날이 넷 이상일 때).
 *   주마다 길게 뛰는 습관을 "평소"에 넣는다. 알림은 habitLong의 1.3배를 넘을 때만(growth-feedback.js).
 * 달린 날이 셋보다 적으면 성장 쪽 기준을 그대로 쓴다(가입 직후).
 */
export const ALERT_BASELINE = Object.freeze({ windowDays: 28, minDays: 3, longDays: 4 });

function alertBaseline(habitDays, date, fallback) {
  const recent = habitDays.filter((entry) => entry.date >= date - ALERT_BASELINE.windowDays && entry.date < date);
  if (recent.length < ALERT_BASELINE.minDays) {
    return { alertKnown: fallback.usualKnown, alertUsual: fallback.noticeUsual, habitLong: 0 };
  }
  // 오늘 앞 7일씩 네 묶음마다 가장 길게 달린 날 → 그중 두 번째로 긴 값. 네 주 가운데 두 주 이상 그만큼 달렸다면 습관으로 본다
  // (달리지 않은 묶음은 0, 한 주에 몰린 긴 날은 습관으로 보지 않는다)
  const weeklyLongest = Array.from({ length: ALERT_BASELINE.windowDays / 7 }, (_, k) => Math.max(0,
    ...recent.filter((entry) => entry.date >= date - 7 * (k + 1) && entry.date < date - 7 * k).map((entry) => entry.minutes)));
  return { alertKnown: true, alertUsual: Math.max(20, median(recent.map((entry) => entry.minutes))),
    habitLong: recent.length >= ALERT_BASELINE.longDays ? weeklyLongest.sort((x, y) => y - x)[1] : 0 };
}

/** 성장 쪽 "평소 시간"(하루 성장 곡선이 꺾이는 곳의 기준). 알림 기준은 alertBaseline */
function usualTime(runningDays, date) {
  const recent = runningDays.filter((entry) => entry.date >= date - 30);
  return recent.length >= 3
    ? { usualKnown: true, noticeUsual: Math.max(20, median(recent.map((entry) => entry.minutes))) }
    : { usualKnown: false, noticeUsual: 30 };
}

function dayBattery(todayMinutes, usualMinutes, dayCapHit) {
  return { ...batteryAt(todayMinutes, usualMinutes), usualMinutes, todayMinutes, dayCapHit };
}

// 한 세션 안에서 배열을 덮어쓴다. 합계는 sum처럼 0에서 능력치 순서로 더한다.
function creditMinute(day, xp, shares, hill, kept, statFraction) {
  let total = 0;
  for (let stat = 0; stat < shares.length; stat++) {
    const amount = xp * shares[stat] + (stat === 4 ? hill : 0);
    if (statFraction) statFraction[stat] = amount;
    kept[stat] = Math.min(amount, Math.max(0, STAT_CAP - day.xp[stat]));
    total += kept[stat];
  }
  const available = Math.max(0, DAY_CAP - day.totalXp);
  const scale = total > available ? available / total : 1;
  for (let stat = 0; stat < kept.length; stat++) {
    kept[stat] *= scale;
    day.xp[stat] += kept[stat];
    if (statFraction) statFraction[stat] = statFraction[stat] ? kept[stat] / statFraction[stat] : 0;
  }
  day.totalXp += Math.min(available, total);
  return Math.min(1, Math.min(total, available) / (xp + hill));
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

function creditTarget(target, position, minute, weight, beforeSoft, phase, hill, retained, statFraction) {
  const { zone, loadZone, fraction, unordered } = minute;
  const start = Math.max(position, target.start);
  const end = Math.min(position + fraction, target.end);
  if (start >= end) return;
  const overlap = end - start;
  const portion = overlap / fraction;
  const rate = loadZone + 1;
  const xp = weight * rate * portion * K;
  target.raw += rate * overlap;
  target.load += weight * rate * portion * retained;
  target.time += weight * portion * retained;
  target.dayCut += (1 - retained) * (xp + hill * portion);
  target.unordered ||= Boolean(unordered);
  target.beforeSoft += beforeSoft * rate * portion;
  target.afterSoft += weight * rate * portion;
  const [cardio, tempo, enduranceShare, sprintShare, legs] = statFraction;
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
  let firstRunningMinute;
  // 상세 비율은 목표 기록에만 쓰며 다음 조각을 받기 전에 모두 반영한다.
  const kept = zeros();
  const statFraction = creditable ? zeros() : null;
  profile.forEachMinute((minute) => {
    const { zone, loadZone, fraction } = minute;
    const decay = dayFactor(day.elapsed + position, usual);
    if (minute.running) {
      if (!running) firstRunningMinute = position;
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
      const retained = creditMinute(day, K * load, SHARES[zone][phase], hill, kept, statFraction);
      const sweatTime = clamp(1.5 * usual - day.elapsed - position, 0, fraction);
      day.raw += rate * fraction;
      day.load += load * retained;
      day.sweatLoad += load * retained * sweatTime / fraction;
      day.time += weight * retained;
      if (loadZone < 2) day.easy += weight * retained;
      if (creditable) creditTarget(target, position, minute, weight, beforeSoft, phase, hill, retained, statFraction);
    }
    position += fraction;
    if (minute.advancesPhase) runPosition += fraction;
  });

  day.elapsed += profile.seconds / 60;
  if (running) day.distance += profile.metres;
  if (target) {
    target.enduranceAtBack = !target.unordered && target.backEndurance > target.contributions[2] / 2;
    target.sprintAtBack = !target.unordered && target.backSprint > target.contributions[3] / 2;
    target.contributions = target.contributions.map((value, stat) => value * XP_NORM[stat]);
    target.spike = creditable ? 0 : spike;
  }
  return { profile, target, estimatedZ5, firstRunningMinute };
}

// ───── 날마다 센 값 쌓아 두기(2026-12-13, briefs/개발-오래쓴사람-속도.md) ─────
// dailyCredits는 기록을 날짜 순서로 하루씩 접어 가는 계산이라, 어떤 날의 결과는 그날까지의 기록에만 달려 있다.
// 그래서 날마다 "그날을 세기 앞의 상태"를 남겨 두고, 다음에 앞부분(같은 날의 같은 기록들)이 같은 입력이 오면
// 처음 달라진 날부터만 다시 센다. 세는 식은 그대로라 결과는 처음부터 센 것과 한 자리도 다르지 않다
// (시험: engine/test/fold-cache.test.js가 무작위 기록 여러 벌로 처음부터 센 값과 견준다).
//  - 날의 열쇠: 그날 기록들의 계산에 쓰이는 값 전부(달린 길은 경로 내용, 얼린 경로면 같은 배열인지로).
//  - 목표 기록(targetId)·요약 날(summaryDay)은 날의 결과를 바꾸지 않으므로, 쌓은 값에서 그 날만 다시 세거나 골라 읽는다.
const FOLD_CACHE_SIZE = 8;
const foldCache = [];
/** 쌓아 둔 날 값을 비운다(시험에서 처음부터 센 값과 견줄 때) */
export function clearFoldCache() {
  foldCache.length = 0;
  lastFold = new WeakMap();
  signatures = new WeakMap();
  signatureCount = 0;
}
let lastFold = new WeakMap();
let signatures = new WeakMap();
let signatureCount = 0;
const routeIds = new WeakMap();   // 길과 요약에서 만든 얼린 구간 배열 → 번호. 같은 배열이면 내용을 다시 읽지 않는다
let nextRouteId = 1;

const num = (n) => (Object.is(n, -0) ? '-0' : String(n));
function routeSig(edges) {
  // 얼린 입력의 구간은 같은 배열을 다시 받는다. 바뀔 수 있는 입력은 합이 같아도 구간마다 비교한다.
  if (!Object.isFrozen(edges)) return JSON.stringify(edges.map(({ seconds, distance }) => [seconds, distance]));
  let id = routeIds.get(edges);
  if (!id) {
    id = nextRouteId++;
    routeIds.set(edges, id);
  }
  return '#' + id;
}
/** @param {import('./runs.js').RunPart} part */
const makePartSig = (part) => [JSON.stringify(part.id), num(part.start), num(part.end), part.day, num(part.seconds), num(part.distance),
  num(part.climb), part.zones ? part.zones.map(num).join(',') : 'n', part.activity ?? 'u', part.notRun ?? 'u', part.manual ? 1 : 0,
  part.edges ? routeSig(part.edges) : 'n'].join('\u0001');
// 성장 쪽에서 얼려 둔 기록은 구간·심박까지 변하지 않으므로 같은 문자열을 다시 쓴다.
function partSig(part) {
  if (!Object.isFrozen(part) || !Object.isFrozen(part.zones) || !Object.isFrozen(part.edges)) return makePartSig(part);
  const saved = signatures.get(part);
  if (saved !== undefined) return saved;
  const sig = makePartSig(part);
  if (signatureCount >= 2048) {
    signatures = new WeakMap();
    signatureCount = 0;
  }
  signatures.set(part, sig);
  signatureCount++;
  return sig;
}
/** @param {import('./runs.js').Session} session */
const sessionSig = (session) => `${num(session.start)}:${num(session.end)}:${session.day}:${session.parts.map(partSig).join('\u0002')}`;

const newFold = () => ({ speeds: [], distances: [], runningDays: [], habitDays: [], hardDay: -Infinity, ranBefore: false });
const copyFold = (s) => ({ speeds: s.speeds.slice(), distances: s.distances.slice(), runningDays: s.runningDays.slice(),
  habitDays: s.habitDays.slice(), hardDay: s.hardDay, ranBefore: s.ranBefore });

/** first부터 k 직전까지의 날로 days·rawWeeks·pastRaw를 다시 만든다(처음부터 센 것과 같은 순서·같은 덧셈) */
function booksFrom(outs, k, first = 0) {
  const days = new Map();
  const rawWeeks = new Map();
  const pastRaw = new Map();
  for (let i = first; i < k; i++) {
    const out = outs[i];
    const weekStart = monday(out.date);
    rawWeeks.set(weekStart, (rawWeeks.get(weekStart) ?? 0) + out.dayRaw + out.pastRaw);
    if (out.pastRaw > 0) pastRaw.set(out.date, out.pastRaw);
    if (out.entry) days.set(out.date, out.entry);
  }
  return { days, rawWeeks, pastRaw };
}

/**
 * 기록을 날(같은 날짜가 이어진 묶음)마다 센 결과. 앞부분이 같은 앞선 결과가 있으면 그 뒤부터만 센다.
 * @param {import('./runs.js').Session[]} sessions @param {number} since
 */
function foldDays(sessions, since) {
  // 선물은 가입 경계 없이, 홈은 가입 경계를 주고 같은 날을 센다. 가입 전 묶음이 없을 때만
  // 쌓아 둔 날짜표의 열쇠를 공유한다. 실제 계산에는 받은 경계를 그대로 쓴다.
  const cacheSince = Number.isFinite(since) && sessions.every(s => s.start >= since) ? -Infinity : since;
  const groups = [];
  for (let i = 0; i < sessions.length;) {
    const date = sessions[i].day;
    let j = i;
    let sig = '';
    while (j < sessions.length && sessions[j].day === date) sig += sessionSig(sessions[j++]) + '\u0003';
    groups.push({ date, from: i, to: j, sig });
    i = j;
  }
  let base = null;
  let keep = 0;
  for (const entry of foldCache) {
    if (!Object.is(entry.cacheSince, cacheSince)) continue;
    const n = Math.min(entry.sigs.length, groups.length);
    let k = 0;
    while (k < n && entry.sigs[k] === groups[k].sig) k++;
    if (!base || k > keep) {
      base = entry;
      keep = k;
    }
  }
  if (base && keep === groups.length && keep === base.sigs.length) {
    foldCache.splice(foldCache.indexOf(base), 1);
    foldCache.unshift(base);
    return { fold: base, groups };
  }
  const outs = base ? base.outs.slice(0, keep) : [];
  const snaps = base ? base.snaps.slice(0, keep) : [];
  const state = copyFold(!base || keep === 0 ? newFold() : keep < base.snaps.length ? base.snaps[keep] : base.final);
  const books = booksFrom(outs, keep);
  for (let g = keep; g < groups.length; g++) {
    snaps.push(copyFold(state));
    outs.push(creditDate(sessions, groups[g].from, groups[g].to, state, books, sessions[0].day, since, undefined).out);
  }
  // 시간대가 섞여 날짜가 되돌아간 경우에는 목표 기록과 배터리 모두 원래 순서로 끝까지 살핀다.
  const increasing = groups.every((group, i) => !i || group.date > groups[i - 1].date);
  const fold = { cacheSince, increasing, sigs: groups.map((group) => group.sig), outs, snaps, final: copyFold(state), days: books.days };
  foldCache.unshift(fold);
  if (foldCache.length > FOLD_CACHE_SIZE) foldCache.pop();
  return { fold, groups };
}

/**
 * @param {import('./runs.js').Session[]} sessions @param {string} [targetId] @param {number} [summaryDay]
 * @param {number} [since] 가입한 시각(밀리초). 그 앞에 시작한 달리기는 기준(평소 속도·시간·거리, 알림)에만 쓰고 성장·땀방울·도장에는 넣지 않는다.
 */
export function dailyCredits(sessions, targetId, summaryDay, since = -Infinity) {
  const result = creditsFrom(foldDays(sessions, since), sessions, targetId, summaryDay, since);
  return { ...result, days: new Map(result.days) };
}

// growthSessions가 대조한 세션 배열과 날짜표는 성장 계산 안에서만 읽고 공개 함수 밖으로 내보내지 않는다.
// dailyCredits는 날짜표를 복사하며, 날짜별 값과 그 안의 xp 배열은 이미 얼려 두었다.
export function growthCredits(sessions, targetId, summaryDay, since) {
  let saved = lastFold.get(sessions);
  if (!saved || !Object.is(saved.since, since)) {
    saved = { ...foldDays(sessions, since), since };
    lastFold = new WeakMap([[sessions, saved]]);
  }
  return creditsFrom(saved, sessions, targetId, summaryDay, since);
}

function creditsFrom({ fold, groups }, sessions, targetId, summaryDay, since) {
  let target;
  if (targetId !== undefined) {
    // 목표 기록이 든 날만 쌓아 둔 그 앞 상태에서 다시 센다(그 밖의 날 결과는 목표와 상관없다)
    for (let g = groups.length - 1; g >= 0 && target === undefined; g--) {
      const { from, to } = groups[g];
      if (!sessions.slice(from, to).some((session) => session.parts.some((part) => part.id === targetId))) continue;
      // 목표 날만 다시 셀 때 알림은 앞 6일과 직전 4주만 읽는다. 필요한 월요일부터 원래 순서로 더한다.
      let first = 0;
      if (fold.increasing) {
        const earliest = monday(groups[g].date) - 28;
        first = g;
        while (first > 0 && groups[first - 1].date >= earliest) first--;
      }
      const books = booksFrom(fold.outs, g, first);
      target = creditDate(sessions, from, to, copyFold(fold.snaps[g]), books, sessions[0].day, since, targetId).target;
    }
  }
  let battery;
  if (summaryDay !== undefined) {
    const freshBattery = (runningDays) => dayBattery(0, Math.min(60, usualTime(runningDays, summaryDay).noticeUsual), false);
    // 날짜가 증가하고 마지막 날 이후를 물으면 그 앞에는 일치하거나 더 늦은 날이 없다.
    const last = groups.length - 1;
    const first = fold.increasing && last >= 0 && groups[last].date <= summaryDay ? last : 0;
    for (let g = first; g < groups.length; g++) {
      if (groups[g].date > summaryDay && !battery) battery = freshBattery(fold.snaps[g].runningDays);
      if (groups[g].date === summaryDay) battery = dayBattery(fold.outs[g].elapsed, fold.outs[g].usual, fold.outs[g].capHit);
    }
    if (!battery) battery = freshBattery(fold.final.runningDays);
  }
  return { days: fold.days, target, battery };
}

/**
 * 한 날(같은 날짜가 이어진 기록 묶음 sessions[from..to))을 센다. state(최근 속도·거리·달린 날 등)와 books(days·rawWeeks·pastRaw)를 고친다.
 * @returns {{out: object, target: object | undefined}} out = 그날 결과(쌓아 두는 값), target = 목표 기록의 몫
 */
function creditDate(sessions, from, to, state, books, firstDay, since, targetId) {
  const { speeds, distances, runningDays, habitDays } = state;
  const { days, rawWeeks, pastRaw } = books;
  let target;
  {
    const date = sessions[from].day;
    const book = () => ({ raw: 0, load: 0, sweatLoad: 0, time: 0, easy: 0, elapsed: 0, xp: zeros(), totalXp: 0,
      hill: 0, hard: 0, zoneTime: zeros(), distance: 0 });
    const day = book();
    const pastDay = book();     // 가입 전 달리기는 따로 적는다(가입한 날에 둘이 섞여도 성장에 들어가지 않게)
    let minutesJoined = 0;
    const weekStart = monday(date);
    while (distances.length && distances[0].date < date - 30) distances.shift();
    const growthBasis = usualTime(runningDays, date);
    const { usualKnown, noticeUsual } = growthBasis;
    const usual = Math.min(60, noticeUsual);
    let minutesToday = 0;

    for (let index = from; index < to;) {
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
      const noCreditYet = day.raw === 0 && pastDay.raw === 0;
      const elapsedBeforeSession = past ? pastDay.elapsed : day.elapsed;
      const { profile, target: credit, estimatedZ5, firstRunningMinute } = creditSession(session, past ? pastDay : day, usual, baseline, allowHard, state.hardDay === date - 1, targetId, paceKnown);
      speeds.push(...profile.paceSamples);
      // 걷기만 한 앞 기록은 건너뛰고, 첫 달리기 몫이 시작된 기록에만 알린다.
      // 초를 합쳐 분으로 바꾼 값과 기록마다 분으로 바꿔 더한 값의 끝자리 차이를 허용한다.
      const firstToday = noCreditYet && credit?.raw > 0 && firstRunningMinute + 1e-9 >= credit.start;
      minutesToday += profile.runningMinutes;
      if (!past) minutesJoined += profile.runningMinutes;
      if (!credit || past) continue;

      // 알림에만 쓰는 값이다. 두 목록 모두 오늘 기록을 넣기 전이라 목표 기록을 찾은 뒤 세어도 같다.
      const { alertKnown, alertUsual, habitLong } = alertBaseline(habitDays, date, growthBasis);
      let longest = 0;
      for (const entry of distances) longest = Math.max(longest, entry.distance);
      const mark = capMark(day);
      const curve = runCurve({ usualMinutes: usual, todayMinutes: elapsedBeforeSession + credit.end,
        dayCapHit: Boolean(mark) }, elapsedBeforeSession + credit.start, credit.perMinute);
      let recentRaw = day.raw + pastDay.raw;
      for (let i = 1; i <= 6; i++) recentRaw += (days.get(date - i)?.raw ?? 0) + (pastRaw.get(date - i) ?? 0);
      let weeklyBaseline = 0;
      if (weekStart - monday(firstDay) >= 28) {
        for (let i = 1; i <= 4; i++) weeklyBaseline += (rawWeeks.get(weekStart - 7 * i) ?? 0) / 4;
      }
      target = { ...credit, date, weekStart, distanceOver: longest > 0 && day.distance + pastDay.distance >= longest * 1.3,
        soft: credit.beforeSoft ? clamp(1 - credit.afterSoft / credit.beforeSoft, 0, 1) : 0,
        curve,
        notices: credit.part.activity === 'walk' ? [] : growthNotices({ usual, noticeUsual, usualKnown, alertKnown, alertUsual, habitLong, firstRecord: !state.ranBefore && firstToday, welcomeBack: state.ranBefore && !longest && firstToday, today: day.elapsed + pastDay.elapsed, distance: day.distance + pastDay.distance, longest,
          estimatedZ5, recentRaw, weeklyBaseline, mark, baseline,
          spike: credit.spike, battery: curve.battery.after,
          speedLimit: profile.speedLimit }) };
    }

    // 요약 날의 성장 여유(dailyCredits가 골라 읽는다)
    const out = { date, elapsed: day.elapsed, usual, capHit: Boolean(capMark(day)), dayRaw: day.raw, pastRaw: pastDay.raw, entry: null };
    if (minutesToday >= 10 - 1e-9) {
      runningDays.push({ date, minutes: minutesToday });
      if (runningDays.length > 10) runningDays.shift();
      habitDays.push({ date, minutes: minutesToday });
      while (habitDays.length && habitDays[0].date < date - ALERT_BASELINE.windowDays) habitDays.shift();
    }
    if (day.hard + pastDay.hard > 10) state.hardDay = date;
    const metres = day.distance + pastDay.distance;
    if (metres > 0) distances.push({ date, distance: metres });
    if (day.raw + pastDay.raw > 0 || metres > 0) state.ranBefore = true;
    // 주간 부하는 목표 기록의 알림에만 읽히지만, 쌓아 둔 값을 목표와 상관없이 쓰려고 늘 적는다(결과는 같다)
    rawWeeks.set(weekStart, (rawWeeks.get(weekStart) ?? 0) + day.raw + pastDay.raw);
    if (pastDay.raw > 0) pastRaw.set(date, pastDay.raw);
    if (day.load) {
      out.entry = Object.freeze({ raw: day.raw, load: day.load, sweatLoad: day.sweatLoad,
        minutes: day.time, easy: day.easy, xp: Object.freeze(day.xp),
        stamp: minutesJoined >= 10 - 1e-9 });   // 하루 10분 이상 달린 날(쉼을 세는 기준). 가입 전 달리기는 세지 않는다
      days.set(date, out.entry);
    }
    return { out, target };
  }
}
