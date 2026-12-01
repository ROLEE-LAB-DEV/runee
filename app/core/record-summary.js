import { kstDay, kstMonday, recordDay, shiftDay } from './kst.js';
import { isRecordedRun, isSampleRun } from './run-eligibility.js';

export function weekOf(now, runs) {
  const monday = kstMonday(kstDay(now));
  const days = Array.from({ length: 7 }, (_, i) => ({ date: shiftDay(monday, i), count: 0, meters: 0 }));
  const byDate = new Map(days.map(day => [day.date, day]));
  for (const run of runs) {
    if (!isRecordedRun(run) || isSampleRun(run)) continue;
    const day = byDate.get(recordDay(run));
    if (day) {
      day.count++;
      day.meters += run.distanceM ?? 0;
    }
  }
  return days;
}

export function weekStamps(runs, now = new Date()) {
  return weekOf(now, runs).map(day => day.count > 0);
}

export function weekCopy(cells) {
  return `${cells.map(ran => ran ? '🟧' : '⬜').join('')} 러니 ${cells.filter(Boolean).length}일`;
}

export function runTotals(runs, now = new Date()) {
  const month = kstDay(now).slice(0, 7);
  let monthDistance = 0, monthCount = 0, totalDistance = 0, totalSeconds = 0;
  for (const run of runs) {
    if (isSampleRun(run)) continue;
    const distance = run.distanceM ?? 0;
    totalDistance += distance;
    totalSeconds += run.durationSec ?? 0;
    if (recordDay(run)?.slice(0, 7) === month) {
      monthDistance += distance;
      monthCount++;
    }
  }
  return { monthDistance, monthCount, totalDistance, totalSeconds };
}
