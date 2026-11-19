import { clamp, sum } from './constants.js';

// Positive fit means the runner is stronger in the stats this plan uses.
export function strategyFit(stats) {
  const average = sum(stats) / stats.length;
  const [cardio, , endurance, sprint, legs] = stats;
  const legDelta = legs - average;
  return {
    front: cardio - average + 0.25 * legDelta,
    even: 0.8 * (endurance - average),
    closer: 0.9 * (sprint - average) + 0.65 * legDelta,
  };
}

export function rankedStrategies(stats) {
  const fit = strategyFit(stats);
  // Uniform decimal stats can leave a tiny rounding residue.
  if (Math.max(fit.front, fit.even, fit.closer) < 1e-9) return ['even', 'closer', 'front'];
  fit.even = Math.max(0, fit.even);
  return ['even', 'closer', 'front'].sort((a, b) => fit[b] - fit[a]);
}

export const STRATEGY_TUNING = Object.freeze({
  strength: 0.0014,
  penalty: 0.0010,
  caps: Object.freeze({ front: 0.0022, even: 0.00235, closer: 0.0035 }),
});

const PHASE_SHARE = { front: 0.30, even: 0.50, closer: 0.20 };

// Gear affects the race stats. Strategy fit uses the runner's trained stats.
export function tunePlan(plan, strategy, stats, tuning = STRATEGY_TUNING) {
  const fit = strategyFit(stats)[strategy];
  const bonus = clamp(tuning.strength * fit, -tuning.penalty, tuning.caps[strategy]);
  return { ...plan, phaseBonus: bonus / PHASE_SHARE[strategy] };
}
