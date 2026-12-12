// 경기 전 예상 순위(2026-12-12, briefs/개발-대결공정감-평소기준.md 할 일 ①·③).
// 같은 상대·같은 코스·같은 작전으로 운(그날 컨디션·막힘)만 바꿔 여러 번 달려 본 순위 분포에서 "보통 a~b위"를 낸다.
// 실제 경기는 그 분포에서 한 번 뽑힌 판이라, 범위가 분포의 80% 이상을 덮으면 결과도 그만큼 범위 안에 든다.
import { STRATEGIES } from './constants.js';
import { LUCK, raceOrder } from './race.js';
import { validateSeed } from './rng.js';

/** runs: 작전 하나에 달려 보는 판 수, cover: 범위가 덮을 몫, tie: 이 차이(평균 순위)보다 작으면 같은 성적으로 본다 */
export const FORECAST = Object.freeze({ runs: 32, cover: 0.8, tie: 0.25 });

const PLAN_IDS = STRATEGIES.map(({ id }) => id);

/** 예상용 판의 씨앗. 실제 경기의 씨앗(k와 상관없이 seed 자체)과 겹치지 않는다. */
export function forecastSeed(seed, k) {
  validateSeed(seed);
  return (seed % 4294967296 + 104729 * (k + 1)) % 4294967296;
}

/**
 * 순위별 판 수에서 cover 몫 이상을 덮는 가장 좁은 이어진 범위. 폭이 같으면 더 많이 덮는 쪽, 그래도 같으면 앞쪽.
 * @param {number[]} counts counts[r] = r위였던 판 수(0번 칸은 비움)
 */
export function rankRange(counts, cover = FORECAST.cover) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) throw new RangeError('Empty forecast');
  let best = null;
  for (let low = 1; low < counts.length; low++) {
    let mass = 0;
    for (let high = low; high < counts.length; high++) {
      mass += counts[high];
      if (mass < cover * total - 1e-9) continue;
      const width = high - low;
      if (!best || width < best.high - best.low || (width === best.high - best.low && mass > best.mass)) best = { low, high, mass };
      break;
    }
  }
  return { low: best.low, high: best.high, share: best.mass / total };
}

/**
 * 작전 하나로 같은 판을 runs번 달려 본 순위 분포.
 * @param {{entrants: import('./race.js').Entrant[], course: string | import('./constants.js').Course, seed: number, luck?: number, runs?: number}} input
 * @param {import('./constants.js').Strategy} strategy 내(isMe) 작전
 */
export function forecastPlan(input, strategy) {
  const { entrants, course, seed, luck = LUCK.league, runs = FORECAST.runs, cover = FORECAST.cover } = input ?? {};
  if (!PLAN_IDS.includes(strategy)) throw new RangeError('Invalid strategy');
  if (!Number.isSafeInteger(runs) || runs < 1 || runs > 400) throw new RangeError('Invalid forecast runs');
  const me = Array.isArray(entrants) ? entrants.findIndex((entrant) => entrant?.isMe) : -1;
  if (me < 0) throw new RangeError('Forecast needs an isMe entrant');
  const field = entrants.map((entrant, i) => i === me ? { ...entrant, strategy } : entrant);
  const counts = Array(entrants.length + 1).fill(0);
  let total = 0;
  for (let k = 0; k < runs; k++) {
    const rank = raceOrder({ entrants: field, course, seed: forecastSeed(seed, k), luck }).indexOf(me) + 1;
    counts[rank]++;
    total += rank;
  }
  return { strategy, runs, counts, mean: total / runs, ...rankRange(counts, cover) };
}

/** 세 작전(또는 고른 작전들)의 예상. 화면은 작전마다 나눠 셀 수도 있다(forecastPlan). */
export function battleForecast(input, strategies = PLAN_IDS) {
  const plans = {};
  for (const strategy of strategies) plans[strategy] = forecastPlan(input, strategy);
  return { luck: input?.luck ?? LUCK.league, runs: input?.runs ?? FORECAST.runs, plans };
}
