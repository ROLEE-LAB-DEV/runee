import { shownCharacter } from '../../core/appearance.js';
import { stampDates, totalKm } from '../../core/badges.js';
import { kstDay, kstMonday, kstWeekday, recordClock, recordDay, shiftDay } from '../../core/kst.js';
import { runTotals } from '../../core/record-summary.js';
import { isAppliedRun, isPastRun, isSampleRun } from '../../core/run-eligibility.js';
import { weeklyStreak } from '../../../engine/lib/growth.js';
import { orderedShareRuns } from './share-rules.js';

const isStage = value => Number.isInteger(value) && value >= 1 && value <= 5;
const timeOf = run => Date.parse(run?.startedAt);
const weekOf = run => kstMonday(recordDay(run));
const offsetOf = run => (recordClock(run.startedAt, run.utcOffsetMinutes) - timeOf(run)) / 60000;
const isPromotionFor = (event, run) => event.runId == null ? Date.parse(event.at) === timeOf(run) : event.runId === run.id;
const MONTH_INCLUDE_PAST = true; // 본기지에서 정할 때까지 내 기록 화면처럼 가입 전 기록도 센다.
const countsForMonth = (run, includePast) => !isSampleRun(run) && (includePast || !isPastRun(run));

function joinedRuns(store) {
  const joined = Date.parse(store.get('profile')?.joinedAt);
  return (store.get('runs') ?? []).filter(run => {
    const time = timeOf(run);
    return Number.isFinite(time) && !run.past && !isSampleRun(run)
      && (!Number.isFinite(joined) || time >= joined);
  }).sort((a, b) => timeOf(a) - timeOf(b));
}

function stageHistory(store) {
  return (store.get('history') ?? []).filter(event => isStage(event?.stageUp?.from)
    && isStage(event.stageUp.to) && event.stageUp.to > event.stageUp.from && Number.isFinite(Date.parse(event.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** 단계별 처음 된 날짜. 시작 단계는 가입일, 가입일이 없는 옛 자료는 첫 기록일을 쓴다. */
export function stageDates(store) {
  const runs = joinedRuns(store);
  const records = new Map(runs.map(run => [run.id, run]));
  const dates = {};
  const first = kstDay(store.get('profile')?.joinedAt) ?? recordDay(runs[0]);
  if (first) dates[1] = first;
  for (const { at, runId, stageUp } of stageHistory(store)) {
    const run = runId == null ? runs.find(run => timeOf(run) === Date.parse(at)) : records.get(runId);
    dates[stageUp.to] ??= recordDay({ startedAt: at, utcOffsetMinutes: run?.utcOffsetMinutes });
  }
  return dates;
}

/** 저장할 때의 성장 단계와 그림 고정 여부를, 실제로 그린 겉모습과 함께 남긴다. */
export function snapshotLook(store, who) {
  const stage = store.get('character')?.stage ?? 1;
  return { ...who, stage, stageSince: stageDates(store)[stage] ?? null,
    stageLocked: isStage(store.get('appearance')?.lockStage) || who.look.bodyChangeVisible === false };
}

function stageOf(run, saved, history) {
  const reached = history.filter(event => isPromotionFor(event, run) || Date.parse(event.at) < timeOf(run));
  if (reached.length) return Math.max(...reached.map(event => event.stageUp.to));
  return history[0]?.stageUp.from ?? saved?.stage ?? 1;
}

function promotedLook(saved, stage, stageSince) {
  return { ...saved, stage, stageSince, look: saved.stageLocked === false ? { ...saved.look, stage } : saved.look };
}

/** 성장 반영 때 그 기록의 저장된 코디를 새 단계에 맞춘다. */
export function lookAfterPromotion(store, run, saved) {
  if (!saved?.look) return saved;
  const event = stageHistory(store).find(entry => isPromotionFor(entry, run));
  if (!event) return saved;
  const stage = event.stageUp.to;
  const since = stageDates(store)[stage];
  return saved.stage === stage && saved.stageSince === since ? saved : promotedLook(saved, stage, since);
}

function stackLook(store, run, stage, saved) {
  const lock = store.get('appearance')?.lockStage;
  const legacyLock = store.get('settings')?.bodyChangeVisible === false;
  const fixedStage = isStage(lock) ? lock : legacyLock ? 1 : null;
  const character = store.get('character');
  const current = saved?.look ? lookAfterPromotion(store, run, saved)
    : character ? { look: shownCharacter(store, { ...character, stage }) } : null;
  if (!current || !fixedStage) return current;
  if (current.look.stage === fixedStage && (fixedStage === 1 || current.look.bodyChangeVisible !== false)) return current;
  return { ...current, look: { ...current.look, stage: fixedStage, bodyChangeVisible: true } };
}

/** 지정한 날까지의 한 주 결산. 요일 번호는 앱 달력과 같은 일요일 0, 토요일 6이다. */
export function shareWeek(store, now = new Date()) {
  return weekSummary(store, kstMonday(kstDay(now)), now);
}

function weekSummary(store, week, now, offset = 540) {
  const runs = joinedRuns(store).filter(run => isAppliedRun(run) && timeOf(run) <= +now && weekOf(run) <= week);
  const thisWeek = runs.filter(run => weekOf(run) === week);
  const days = stampDates(thisWeek).map(({ day }) => day);
  const end = Date.parse(`${shiftDay(week, 7)}T00:00:00Z`) - 1;
  // 같은 주의 기록을 가장 늦게 마감하는 시간대까지 포함한다.
  const latestOffset = -720;
  const through = Math.min(+now, end - latestOffset * 60000);
  const streakOffset = through > end - offset * 60000 ? latestOffset : offset;
  const streakRuns = runs.map(run => ({ ...run, utcOffsetMinutes: offsetOf(run) }));
  return { week, days, weekdays: days.map(kstWeekday), km: totalKm(thisWeek),
    streak: weeklyStreak(streakRuns, { now: new Date(through).toISOString(), utcOffsetMinutes: streakOffset }).current,
    count: thisWeek.length, runDays: [...new Set(thisWeek.map(run => kstWeekday(recordDay(run))))] };
}

export function weekForRun(store, run, now = new Date()) {
  const day = recordDay(run);
  if (!day || timeOf(run) > +now) return null;
  return weekSummary(store, kstMonday(day), now, offsetOf(run));
}

/** 이 기록이 든 달의 1일부터 말일까지. 내 기록 화면처럼 가입 전 기록도 기본으로 센다. */
export function monthForRun(store, run, { includePast = MONTH_INCLUDE_PAST } = {}) {
  const currentDay = recordDay(run);
  if (!currentDay) return null;
  const clock = recordClock(run.startedAt, run.utcOffsetMinutes);
  const year = clock.getUTCFullYear();
  const month = clock.getUTCMonth() + 1;
  const first = new Date(`${currentDay}T00:00:00Z`);
  first.setUTCDate(1);
  const firstDay = first.toISOString().slice(0, 10);
  const last = new Date(first);
  last.setUTCMonth(month, 0);
  const startColumn = (kstWeekday(firstDay) + 6) % 7;
  const days = Array.from({ length: last.getUTCDate() }, (_, index) => ({
    date: shiftDay(firstDay, index), day: index + 1, column: (startColumn + index) % 7,
    row: Math.floor((startColumn + index) / 7), meters: 0, count: 0, pastCount: 0, longest: null,
  }));
  const byDay = new Map(days.map(day => [day.date, day]));
  const through = timeOf(run);
  const records = (store.get('runs') ?? []).filter(record => timeOf(record) <= through
    && countsForMonth(record, includePast) && byDay.has(recordDay(record)));
  const { monthDistance: meters, monthCount: count } = runTotals(records, first);
  for (const record of records) {
    const day = byDay.get(recordDay(record));
    const distance = record.distanceM ?? 0;
    day.meters += distance;
    day.count++;
    if (isPastRun(record)) day.pastCount++;
    if (!day.longest || distance > (day.longest.distanceM ?? 0)) day.longest = record;
  }
  return { year, month, currentDay, rows: days.at(-1).row + 1, days, meters, count };
}

function closingMonthSuggestion(store, day, now, seen) {
  const month = day.slice(0, 7);
  const monthEnd = shiftDay(day, 1).slice(0, 7) !== month && recordClock(now, 540).getUTCHours() >= 17;
  const previous = shiftDay(`${month}-01`, -1).slice(0, 7);
  // 다음 달 첫 인증은 1일을 넘겨 달린 사람에게도 지난달을 권한다.
  const key = monthEnd ? month : previous;
  if (seen.month?.includes(key)) return null;
  let last;
  for (const run of store.get('runs') ?? []) {
    const time = timeOf(run);
    if (time <= +now && countsForMonth(run, MONTH_INCLUDE_PAST)
      && recordDay(run)?.slice(0, 7) === key && (!last || time >= timeOf(last))) last = run;
  }
  return last ? { template: 'month', key, run: last } : null;
}

export function stackForRun(store, run) {
  if (!run || run.past || isSampleRun(run)) return null;
  const ordered = orderedShareRuns(store.get('runs'));
  const index = ordered.findIndex(record => record.id === run.id);
  if (index < 1) return null;
  const runs = ordered.slice(0, index + 1);
  const firstDay = recordDay(runs[0]);
  const lastDay = recordDay(run);
  if (!firstDay || !lastDay) return null;
  const firstWeek = kstMonday(firstDay);
  const lastWeek = kstMonday(lastDay);
  const [startWeek, endWeek] = [firstWeek, lastWeek].sort();
  const weekIndex = week => (Date.parse(week) - Date.parse(startWeek)) / (7 * 86400000);
  const weeks = weekIndex(endWeek) + 1;
  const weeklyDays = Array(weeks).fill(0);
  const days = new Set(runs.map(recordDay).filter(Boolean));
  for (const day of days) {
    const i = weekIndex(kstMonday(day));
    if (i >= 0 && i < weeks) weeklyDays[i]++;
  }
  const saved = store.get('runLooks')?.[run.id];
  const history = stageHistory(store);
  const stage = stageOf(run, saved, history);
  const current = stackLook(store, run, stage, saved);
  return { count: runs.length, firstDay, lastDay,
    km: runs.reduce((sum, record) => sum + (Number.isFinite(record.distanceM) ? record.distanceM : 0), 0) / 1000,
    weeks, weeklyDays, currentWeek: weekIndex(lastWeek), stage: current || history.length ? stage : null, current,
    promoted: history.some(event => isPromotionFor(event, run)) };
}

export function shareSuggestions(store, run, stack, now = new Date()) {
  const settings = store.get('settings') ?? {};
  const runDay = recordDay(run);
  if (settings.shareSuggest === false || !isAppliedRun(run) || isSampleRun(run) || !runDay || timeOf(run) > +now) return [];
  const seen = settings.shareSuggestionsSeen ?? {};
  const suggestions = [];
  const day = kstDay(now);
  const month = closingMonthSuggestion(store, day, now, seen);
  if (month) return [month];
  const week = kstMonday(day);
  const weekday = kstWeekday(day);
  const runWeek = kstMonday(runDay);
  const sundayEvening = weekday === 0 && recordClock(now, 540).getUTCHours() >= 17;
  // 월요일 첫 인증은 막 끝난 주의 마지막 기록으로 결산을 연다.
  const closingWeek = weekday === 1 ? shiftDay(week, -7) : sundayEvening ? week : null;
  if (closingWeek && seen.monthShownOn !== day && !seen.week?.includes(closingWeek)) {
    const closingRun = closingWeek === runWeek ? run : joinedRuns(store).findLast(candidate =>
      isAppliedRun(candidate) && weekOf(candidate) === closingWeek && timeOf(candidate) <= +now);
    if (closingRun) suggestions.push({ template: 'week', key: closingWeek, run: closingRun });
  }
  if (stack?.promoted && !seen['then-now']?.includes(run.id)) {
    suggestions.push({ template: 'then-now', key: run.id, run });
  }
  return suggestions;
}

export function seenShareSuggestions(settings, suggestions, now = new Date()) {
  const seen = { ...settings.shareSuggestionsSeen };
  for (const { template, key } of suggestions) {
    seen[template] = [...new Set([...(seen[template] ?? []), key])];
    if (template === 'month') seen.monthShownOn = kstDay(now);
  }
  return { ...settings, shareSuggestionsSeen: seen };
}
