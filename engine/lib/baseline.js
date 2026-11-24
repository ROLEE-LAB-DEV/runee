// 지난 기록에서 "내 평소 달리기"를 읽는다(2026-11-22 사용자 결정: 지난 기록은 성장에 넣지 않고 기준으로만).
// 화면에 보여 줄 요약이다. 강도와 알림의 실제 기준은 성장 계산(growth-curve.js)이 같은 기록에서 스스로 잡는다.
import { dateLabel, offsetMs, timestamp } from './dates.js';
import { median, readRun } from './runs.js';

const DAY_MS = 86_400_000;
/** 기준으로 보는 기간: 가장 최근의 지난 기록에서 거슬러 8주. 1년보다 오래된 기록은 쓰지 않는다. */
export const BASELINE = Object.freeze({ windowDays: 56, lookbackDays: 364, minRuns: 3 });

/**
 * @param {import('./runs.js').Run[]} runs
 * @param {{before: string, utcOffsetMinutes?: number}} options before = 가입한 시각. 그 앞에 시작한 달리기만 본다
 * @returns {{count: number, known: boolean, from: string | null, to: string | null, days: number, paceSecPerKm: number | null,
 *   usualMinutes: number | null, usualKm: number | null, longestKm: number | null, runsPerWeek: number | null, stale: boolean}}
 *   known = 기록이 셋 이상이라 기준으로 삼을 만하다. stale = 가장 최근 기록이 가입보다 30일 넘게 앞이라, 첫 달리기에서는 엔진이 이 속도를 그대로 쓰지 못한다
 */
export function baselineFrom(runs, options) {
  if (!Array.isArray(runs) || !options || typeof options.before !== 'string') throw new RangeError('Expected runs and before');
  const offset = offsetMs(options.utcOffsetMinutes);
  const before = timestamp(options.before);
  // 달리기로 판정되고(걷기·손 입력 제외) 10분 이상인 기록만: 성장 계산이 기준 속도에 쓰는 것과 같은 조건
  const all = Array.from(runs, (run) => readRun(run, { offset }))
    .filter((run) => run.start < before && run.start >= before - BASELINE.lookbackDays * DAY_MS
      && !run.manual && run.activity !== 'walk' && run.seconds >= 600 && run.distance / run.seconds >= 1.4 && run.distance / run.seconds <= 6)
    .sort((a, b) => a.start - b.start);
  const empty = { count: 0, known: false, from: null, to: null, days: 0, paceSecPerKm: null, usualMinutes: null, usualKm: null,
    longestKm: null, runsPerWeek: null, stale: false };
  if (!all.length) return empty;
  const last = all.at(-1);
  const used = all.filter((run) => run.start >= last.start - BASELINE.windowDays * DAY_MS);
  const byDay = new Map();
  for (const run of used) {
    const day = byDay.get(run.day) ?? { minutes: 0, metres: 0 };
    day.minutes += run.seconds / 60;
    day.metres += run.distance;
    byDay.set(run.day, day);
  }
  const days = [...byDay.values()];
  const speed = median(used.map((run) => run.distance / run.seconds));
  const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
  const span = Math.max(7, (last.start - used[0].start) / DAY_MS + 1);
  return { count: used.length, known: used.length >= BASELINE.minRuns,
    from: dateLabel(used[0].day), to: dateLabel(last.day), days: days.length,
    paceSecPerKm: Math.round(1000 / speed), usualMinutes: Math.round(median(days.map((day) => day.minutes))),
    usualKm: round(median(days.map((day) => day.metres)) / 1000), longestKm: round(Math.max(...days.map((day) => day.metres)) / 1000),
    runsPerWeek: round(days.length / (span / 7)), stale: before - last.start > 30 * DAY_MS };
}
