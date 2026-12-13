import { clamp, sum } from './constants.js';

/**
 * 작전과 몸이 맞는 정도(양수면 그 작전이 쓰는 능력치가 강함).
 * shape는 "보통 러너"의 능력치 비율이다. v04는 다섯이 같은 몸을 보통으로 봤다. 그런데 실제로 달려 쌓은 몸은 스퍼트가
 * 평균보다 낮은 것이 보통이라(빠르게 달린 날에만 큼, 원칙 2-1), 거의 모두가 "앞에서 끌기"로 나오고 막판 스퍼트는 늘 손해였다.
 * v2는 실제 몸의 보통 비율(sim/a4/s23-matchup.mjs --real)을 기준으로 견준다(2026-12-13).
 */
export function strategyFit(stats, shape = FIT_TUNING.v2.shape) {
  const average = sum(stats) / stats.length;
  const [cardio, , endurance, sprint, legs] = stats.map((value, i) => value - average * shape[i]);
  return {
    front: cardio + 0.25 * legs,
    even: 0.8 * endurance,
    closer: 0.9 * sprint + 0.65 * legs,
  };
}

export function rankedStrategies(stats, shape = FIT_TUNING.v2.shape) {
  const fit = strategyFit(stats, shape);
  // Uniform decimal stats can leave a tiny rounding residue.
  if (Math.max(fit.front, fit.even, fit.closer) < 1e-9) return ['even', 'closer', 'front'];
  fit.even = Math.max(0, fit.even);
  return ['even', 'closer', 'front'].sort((a, b) => fit[b] - fit[a]);
}

export const STRATEGY_TUNING = Object.freeze({
  strength: 0.0014,
  penalty: 0.0010,
  caps: Object.freeze({ front: 0.0022, even: 0.00235, closer: 0.0035 }),
  shape: Object.freeze([1, 1, 1, 1, 1]),
});

/**
 * 규칙판마다의 작전 덤. v04는 sim/v04와 같다.
 * v2(2026-12-13): 덤이 장비 +2보다 두세 배 커서(4~8초) 몸에 맞는 작전 하나가 승부를 정했고, 맞는 작전이 없는 몸(각력형·고른 몸)은
 * 어느 코스에서도 이기기 어려웠다. 덤을 장비 +2쯤으로 줄여 코스와 상대 구성이 작전을 가르게 한다.
 */
export const FIT_TUNING = Object.freeze({
  v04: STRATEGY_TUNING,
  v2: Object.freeze({
    strength: 0.0004,
    penalty: 0.0003,
    caps: Object.freeze({ front: 0.0008, even: 0.0008, closer: 0.0012 }),
    shape: Object.freeze([1.02, 1.04, 1.00, 0.88, 1.06]),
  }),
});

const PHASE_SHARE = { front: 0.30, even: 0.50, closer: 0.20 };

// Gear affects the race stats. Strategy fit uses the runner's trained stats.
export function tunePlan(plan, strategy, stats, tuning = FIT_TUNING.v2) {
  const fit = strategyFit(stats, tuning.shape)[strategy];
  const bonus = clamp(tuning.strength * fit, -tuning.penalty, tuning.caps[strategy]);
  return { ...plan, phaseBonus: bonus / PHASE_SHARE[strategy] };
}
