import { kstDay, kstMonday, shiftDay } from './kst.js';
import { isRecordedRun, isSampleRun, isVisibleRun } from './run-eligibility.js';
import { countedDayFor, isStampTime, recordDayFor } from './run-days.js';
import { runTiming } from '../run/lib/auto-pause.js';
import { rewardRun } from './run-growth-replay.js';

export function weekOf(now, runs, settings, history = runs) {
  const monday = kstMonday(kstDay(now));
  const days = Array.from({ length: 7 }, (_, i) => ({ date: shiftDay(monday, i), count: 0, meters: 0, seconds: 0 }));
  const dayOf = countedDayFor(history.filter(run => !isSampleRun(run)), settings);
  const byDate = new Map(days.map(day => [day.date, day]));
  for (const run of runs) {
    if (!isRecordedRun(run, settings) || isSampleRun(run)) continue;
    const day = byDate.get(dayOf(run));
    if (day) {
      day.count++;
      day.meters += run.distanceM ?? 0;
      // 홈 거리 막대는 새 거리로, 도장은 처음 반영한 시간으로 그린다.
      day.seconds += rewardRun(run).durationSec ?? 0;
    }
  }
  return days;
}

export const hasDayStamp = day => isStampTime(day.seconds);

export function weekStamps(runs, now = new Date(), settings) {
  return weekOf(now, runs, settings).map(hasDayStamp);
}

export function weekCopy(cells) {
  return `${cells.map(ran => ran ? '🟧' : '⬜').join('')} 러니 ${cells.filter(Boolean).length}일`;
}

export function runTotals(runs, now = new Date(), settings, dayOf = recordDayFor(runs.filter(r => !isSampleRun(r)), settings)) {
  const month = kstDay(now).slice(0, 7);
  let monthDistance = 0, monthCount = 0, totalDistance = 0, totalSeconds = 0;
  for (const run of runs) {
    if (!isVisibleRun(run) || isSampleRun(run)) continue;
    const distance = run.distanceM ?? 0;
    totalDistance += distance;
    totalSeconds += runTiming(run, settings).movingSec ?? 0;
    if (dayOf(run)?.slice(0, 7) === month) {
      monthDistance += distance;
      monthCount++;
    }
  }
  return { monthDistance, monthCount, totalDistance, totalSeconds };
}
