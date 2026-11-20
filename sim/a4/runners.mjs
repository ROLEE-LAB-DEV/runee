// sim/a4/runners.mjs — 가상 러너의 달리기 기록 만들기(sim/v05 의 일정 만드는 법을 따름).
import { seededRandom } from '../../engine/lib/rng.js';
import { koreaDay } from '../../engine/lib/dates.js';

export const START_MS = Date.parse('2026-01-05T00:00:00+09:00');   // 월요일
export const DAY0 = koreaDay(START_MS);
const DAY = 86_400_000;
export const E2_MIX = [.10, .80, .10, 0, 0];      // 쉬움 위주
export const MIXED = [.10, .70, 0, .15, .05];     // 쉬움 80 / 빠름 20
export const WEEKDAYS = { 1: [5], 2: [2, 5], 3: [1, 3, 5], 4: [0, 2, 4, 6], 5: [0, 1, 3, 4, 6], 7: [0, 1, 2, 3, 4, 5, 6] };

export function record(day, minutes, mix = E2_MIX, speed = 2.5, hill = 4, tag = '') {
  const seconds = Math.round(minutes * 60);
  return { id: `${tag}${day}-8`, startedAt: new Date(START_MS + day * DAY + 8 * 3_600_000).toISOString(),
    durationSec: seconds, distanceM: seconds * speed, zones: mix.map((p) => p * minutes),
    climbM: seconds * speed / 1000 * hill, source: 'health' };
}

/**
 * @param {{freq:number, minutes:number, weeks:number, from?:number, pauses?:number[][], mix?:number[],
 *   speed?:number, hill?:number, seed?:string, skip?:number}} o
 *   from: 시작 주(0부터). pauses: [[시작 주, 끝 주)…] 쉬는 구간. skip: 한 번의 달리기를 빼먹을 확률.
 */
export function schedule(o) {
  const { freq, minutes, weeks, from = 0, pauses = [], mix = E2_MIX, speed = 2.5, hill = 4, seed, skip = 0 } = o;
  const random = seed ? seededRandom(seed) : null;
  const runs = [];
  for (let week = from; week < weeks; week++) {
    const scale = random ? 0.9 + 0.2 * random() : 1;
    const paused = pauses.some(([a, b]) => week >= a && week < b);
    for (const d of WEEKDAYS[freq]) {
      const missed = random && skip ? random() < skip : false;
      if (paused || missed) continue;
      runs.push(record(week * 7 + d, minutes * scale, mix, speed, hill));
    }
  }
  return runs;
}

export const endOfWeek = (week) => DAY0 + week * 7 - 1;   // week 번째 주가 끝난 일요일(1부터)
