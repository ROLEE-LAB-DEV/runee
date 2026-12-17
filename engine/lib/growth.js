import { clamp, GROWTH_SCALE, LOOK_REST, STAT_KEYS, statObject, sum, zeros } from './constants.js';
import { GIFT } from './gift.js';
import { calculationDays, dateLabel, joinedOf, localMidnight, monday, offsetMs } from './dates.js';
import { baseOf, bend, DECAY, displayStats, formOf, newBody, rawBase, rawXp, roundTenth, stageAt, stageFloor, stageOf, START_TOTAL, unbend } from './body.js';
import { clearFoldCache, growthCredits, runCurve, XP_NORM } from './growth-curve.js';
import { growthReasons } from './growth-feedback.js';
import { cellOf, leagueOf, nextOpponentCell, growthPower } from './ladder.js';
import { calendarSessions, clearRunCache, growthRun, growthSessions, sessionsThrough } from './runs.js';

/** @typedef {import('./runs.js').Run} Run */
/** @typedef {import('./runs.js').Session} Session */
/** @typedef {import('./body.js').BodyStats} BodyStats */
/** @typedef {{now?: string, utcOffsetMinutes?: number, profile?: {joinedAt?: string, growth?: {start?: import('./constants.js').Stats}}}} Options */

const WEEKLY_TIERS = [[300, 1], [540, 0.35]];
const ALPHA = 1 / 42;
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

// ───── 몸 계산의 중간 상태 쌓아 두기(2026-12-13, briefs/개발-오래쓴사람-속도.md) ─────
// calculate는 첫 날부터 마지막 날까지 하루씩 몸을 굴린다. 월요일마다 "그날을 굴리기 앞의 상태"를 남겨 두고,
// 다음 계산에서 그 월요일 앞의 날 결과가 모두 같으면(growthCredits가 쌓아 둔 같은 날 값) 그 월요일부터만 굴린다.
// 월요일에서 끊는 까닭: 한 주의 인정 비율(week.ratio)은 그 주의 모든 날에 달려 있어서, 주 중간에서 끊으면 같은 주의 뒷날 기록이 앞날 값을 바꾼다.
// 주말 보너스(date < asOf)는 끊는 월요일이 asOf보다 늦지 않을 때만 다시 쓴다. 굴리는 식은 그대로라 결과는 처음부터 센 것과 같다.
const BODY_CACHE_SIZE = 8;
const bodyCache = [];
/** 쌓아 둔 날 값과 몸 계산 상태를 모두 비운다(시험에서 처음부터 센 값과 견줄 때) */
export function clearGrowthCache() {
  bodyCache.length = 0;
  clearFoldCache();
  clearRunCache();
  calendarMemo = new WeakMap();
}

/** days(Map)의 날짜가 늘 커지는 순서인가(아니면 쌓아 둔 값을 쓰지 않는다) */
function increasingDays(days) {
  let last = -Infinity;
  for (const date of days.keys()) {
    if (!(date > last)) return false;
    last = date;
  }
  return true;
}

/** 다시 쓸 수 있는 가장 늦은 월요일의 상태(없으면 null) */
function bodyResume(dates, entries, startKey, firstDay, asOf, lastDay) {
  let best = null;
  for (const entry of bodyCache) {
    if (entry.startKey !== startKey || entry.firstDay !== firstDay) continue;
    // 처음 달라진 날
    let i = 0;
    const n = Math.min(entry.dates.length, dates.length);
    while (i < n && entry.dates[i] === dates[i] && entry.entries[i] === entries[i]) i++;
    const firstDiff = i < n ? Math.min(entry.dates[i], dates[i]) : i < dates.length ? dates[i] : i < entry.dates.length ? entry.dates[i] : Infinity;
    for (const [date, state] of entry.checkpoints) {
      if (date <= firstDiff && date <= asOf && date <= lastDay + 1 && (!best || date > best.date)) best = { date, state, entry };
    }
  }
  return best;
}

/**
 * 기록 전체로 몸을 처음부터 셈한다(design/A4-성장모델.md 2장·3장).
 * @param {Session[]} sessions @param {number | null} asOf @param {number | null} lastDay
 * @param {string} [targetId] @param {number} [summaryDay] @param {number[]} [start] 시작 몫
 */
function calculate(sessions, asOf, lastDay, targetId, summaryDay, start = zeros(), since = -Infinity) {
  const { days, target, battery } = growthCredits(sessions, targetId, summaryDay, since);
  const weeks = weeklyCredits(days);
  const body = newBody();
  body.start = statObject(start);
  // 능력치 순서와 식을 유지한 채 객체로 바꿨다가 다시 배열로 읽는 과정을 덜어 낸다.
  const statsAt = (liveXp, form) => liveXp.map((value, i) => Math.min(100, 10 + start[i] + baseOf(value) + formOf(form[i])));
  // 달리기 힘과 칸: 처음에는 시작 몫만 든 몸
  let strength = growthPower(statsAt(zeros(), zeros()));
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
  const startKey = start.join(',');
  const cacheable = asOf !== null && increasingDays(days);
  const checkpoints = new Map();
  const snapshot = () => ({ xp: xp.slice(), live: live.slice(), training: training.slice(), weekXp: weekXp.slice(),
    formAtRest: formAtRest.slice(), recoveryLimit: recoveryLimit.slice(), lastRun, returnUntil, idle, look, masteryBefore,
    comeback, stamped, strength, peak, cell });
  let from = firstDay;
  // 계산 중 날짜표는 변하지 않는다. 재개 지점을 찾은 배열을 그대로 보관한다.
  const dates = cacheable ? Array.from(days.keys()) : null;
  const entries = cacheable ? Array.from(days.values()) : null;
  const resume = cacheable ? bodyResume(dates, entries, startKey, firstDay, asOf, lastDay) : null;
  if (resume) {
    const s = resume.state;
    xp.splice(0, 5, ...s.xp); live.splice(0, 5, ...s.live); training.splice(0, 5, ...s.training); weekXp.splice(0, 5, ...s.weekXp);
    formAtRest = s.formAtRest.slice(); recoveryLimit = s.recoveryLimit.slice();
    ({ lastRun, returnUntil, idle, look, masteryBefore, comeback, stamped, strength, peak, cell } = s);
    for (const [date, state] of resume.entry.checkpoints) if (date <= resume.date) checkpoints.set(date, state);
    from = resume.date;
  }
  for (let date = from; date <= lastDay; date++) {
    if (cacheable && date !== firstDay && monday(date) === date && date <= asOf && !checkpoints.has(date)) checkpoints.set(date, snapshot());
    if (date === from || monday(date) === date) week = weeks.get(monday(date));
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

    strength = growthPower(statsAt(live, training));
    peak = Math.max(peak, strength);
    cell = nextOpponentCell(cell, strength);
  }
  if (cacheable) {
    bodyCache.unshift({ startKey, firstDay, dates, entries, checkpoints });
    if (bodyCache.length > BODY_CACHE_SIZE) bodyCache.pop();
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

/**
 * 도장 날(가입 뒤 하루 10분 이상 달린 날, 오래 쉬면 모습이 되돌아가는 규칙의 기준)과 계산 기준 날. rebuildBody와 같은 입력·같은 길로 센다.
 * 앱의 업데이트 바닥이 엔진과 같은 날에 쉼으로 내려가게 쓴다(2026-12-17). 결과에 영향은 없다.
 * @param {Run[]} runs @param {Options} [options] @returns {{ stamps: string[], lastDay: string | null }}
 */
export function stampCalendar(runs, options = {}) {
  if (!Array.isArray(runs) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const offset = offsetMs(options.utcOffsetMinutes);
  const records = Array.from(runs, (run) => growthRun(run, offset));
  const since = joinedOf(options);
  let sessions, clock;
  if (options.now !== undefined) {
    clock = calculationDays(options.now, undefined, offset);
    sessions = growthSessions(records, clock.cutoff, since);
  } else {
    sessions = growthSessions(records, Infinity, since);
    clock = calculationDays(undefined, sessions.at(-1)?.end, offset);
  }
  const { days } = growthCredits(sessions, undefined, undefined, since);
  const { lastDay } = clock;
  const stamps = calendarOf(days).stamps.filter((day) => lastDay === null || day <= lastDay).map(dateLabel);
  return { stamps, lastDay: lastDay === null ? null : dateLabel(lastDay) };
}

/** @param {Run[]} runs @param {Options} [options] */
export function rebuildBody(runs, options = {}) {
  if (!Array.isArray(runs) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const offset = offsetMs(options.utcOffsetMinutes);
  const records = Array.from(runs, (run) => growthRun(run, offset));
  const start = startOf(options);
  const since = joinedOf(options);
  if (options.now !== undefined) {
    const { asOf, lastDay, cutoff } = calculationDays(options.now, undefined, offset);
    return calculate(growthSessions(records, cutoff, since), asOf, lastDay, undefined, undefined, start, since).body;
  }
  const sessions = growthSessions(records, Infinity, since);
  const { asOf, lastDay } = calculationDays(undefined, sessions.at(-1)?.end, offset);
  return calculate(sessions, asOf, lastDay, undefined, undefined, start, since).body;
}

/** @param {Run[]} runs @param {Options} options */
function recordedSessions(runs, options, { calendar = false, links = [] } = {}) {
  if (!Array.isArray(runs) || options?.now === undefined) throw new RangeError('Expected runs and now');
  const offset = offsetMs(options.utcOffsetMinutes);
  const { asOf, cutoff } = calculationDays(options.now, undefined, offset);
  const since = joinedOf(options);
  const sessions = calendar || links.length ? calendarSessions(runs, offset, cutoff, since, { links })
    : growthSessions(Array.from(runs, run => growthRun(run, offset)), cutoff, since);
  return { asOf, offset, since, sessions };
}

/** @param {Run[]} runs @param {Options} options */
export function growthBattery(runs, options) {
  const { asOf, offset, sessions, since } = recordedSessions(runs, options);
  const { battery } = growthCredits(sessions, undefined, asOf, since);
  return { ...battery, resetsAt: localMidnight(asOf + 1, offset) };
}

// 가장 최근 날짜표 한 벌의 주별 집계와 도장 날짜만 기억한다. 주는 기존 Map 순서, 도장은 날짜 순서다.
let calendarMemo = new WeakMap();
function calendarOf(days) {
  const saved = calendarMemo.get(days);
  if (saved) return saved;
  const weeks = new Set();
  const stamps = [];
  for (const [date, day] of days) {
    weeks.add(monday(date));
    if (day.stamp) stamps.push(date);
  }
  stamps.sort((a, b) => a - b);
  let previous = -Infinity;
  let streak = 0;
  let best = 0;
  for (const week of weeks) {
    streak = week === previous + 7 ? streak + 1 : 1;
    best = Math.max(best, streak);
    previous = week;
  }
  const calendar = { weeks, previous, streak, best, stamps, gifts: null };
  calendarMemo = new WeakMap([[days, calendar]]);
  return calendar;
}

/** @param {Run[]} runs @param {Options} options @param {Run[]} [links] 날짜만 잇는 걷기와 삭제 요약 */
export function weeklyStreak(runs, options, links = []) {
  const { asOf, sessions, since } = recordedSessions(runs, options, { links });
  const { days } = growthCredits(sessions, undefined, undefined, since);
  const start = monday(asOf);
  const { weeks, previous, streak, best } = calendarOf(days);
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
  const { days } = growthCredits(sessions, undefined, undefined, since);
  let last = -Infinity;
  // 기록별 시간대 때문에 오늘보다 뒤인 도장도 있을 수 있다.
  const { stamps } = calendarOf(days);
  for (let i = stamps.length - 1; i >= 0; i--) {
    if (stamps[i] <= asOf) { last = stamps[i]; break; }
  }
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
  const { sessions, since } = recordedSessions(runs, options, { calendar: true });
  const { days } = growthCredits(sessions, undefined, undefined, since);
  const calendar = calendarOf(days);
  // 호출자가 선물 배열을 바꿔도 다음 결과에는 영향이 없게 사본을 준다.
  if (calendar.gifts) return calendar.gifts.slice();
  const perWeek = new Map();
  const out = [];
  for (const day of calendar.stamps) {
    const week = monday(day);
    const got = perWeek.get(week) ?? 0;
    if (got >= GIFT.dailyPerWeek) continue;
    perWeek.set(week, got + 1);
    out.push(dateLabel(day));
  }
  calendar.gifts = out;
  return out.slice();
}

/** @param {Run} run @param {Run[]} recentRuns @param {Options} options @param {boolean} [applying] */
function runInput(run, recentRuns, options, applying = false) {
  if (!Array.isArray(recentRuns) || !options || typeof options !== 'object') throw new RangeError('Invalid growth input');
  const offset = offsetMs(options.utcOffsetMinutes);
  const current = growthRun(run, offset);
  const since = joinedOf(options);
  let clock = calculationDays(options.now, current.end, offset);
  let records = Array.from(recentRuns, (record) => growthRun(record, offset));
  const cutoff = options.now === undefined ? Infinity : clock.cutoff;
  const canCount = record => !record.manual && record.seconds > 0 && record.end <= cutoff;
  const eligible = canCount(current);
  const sameId = record => record.id === current.id && canCount(record);
  if (options.now === undefined) {
    // 옛 기록을 뒤늦게 반영할 때만, 이미 센 뒷날의 끝까지 본다. 손 입력·겹침 탈락은 시계를 밀지 않는다.
    const later = record => record.day > clock.lastDay && record.start > current.start && record.end > current.end;
    if (applying && records.some(later)) {
      // 실제 반영처럼 같은 id가 이미 있으면 현재 기록은 겹침 판정에도 넣지 않는다.
      const add = eligible && !records.some(sameId);
      const sessions = sessionsThrough(add ? [...records, current] : records, cutoff, since);
      if (sessions.some(session => session.parts.some(later))) {
        clock = calculationDays(undefined, sessions.at(-1).end, offset);
      }
    }
    records = records.filter(record => record.day <= clock.lastDay);
  }
  const { asOf, lastDay } = clock;
  const duplicate = eligible && records.some(sameId);
  return { current, asOf, lastDay, cutoff, records, eligible, duplicate, since };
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
  const { current, cutoff, records, eligible, duplicate, since } = runInput(partialRun, recentRuns, options);
  const add = eligible && !duplicate;
  const sessions = growthSessions(add ? [...records, current] : records, cutoff, since);
  const { target, battery } = growthCredits(sessions, add ? current.id : undefined, current.day, since);
  return feedback(target, battery);
}

/** @param {BodyStats | null | undefined} body @param {Run} run @param {Run[]} [recentRuns] @param {Options} [options] */
export function applyRun(body, run, recentRuns = [], options = {}) {
  if (body != null) displayStats(body);
  const { current, asOf, lastDay, cutoff, records, eligible, duplicate, since } = runInput(run, recentRuns, options, true);
  const start = startOf(options);
  const past = current.start < since;   // 가입 전 기록: 몸을 바꾸지 않고 기준에만 쓰인다
  const before = calculate(growthSessions(records, cutoff, since), asOf, lastDay, undefined, current.day, start, since);
  const after = duplicate || !eligible ? before
    : calculate(growthSessions([...records, current], cutoff, since), asOf, lastDay, current.id, undefined, start, since);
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
