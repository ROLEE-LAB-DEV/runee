import { CONDITION as C, GEAR_CAP, GEAR_ORDER, RACE as R, REPLAY, STAT, STAT_NAMES, STRATEGY_PLANS } from './constants.ts';
import { PythonRandom } from './rng.ts';
import type { CourseKind, Gear, GearSlot, RaceDistance, RaceEntrant, Seed, Stats } from './types.ts';

export type Checkpoint = { cp: number; dist_m: number; order: string[]; time_s: number[]; tank_pct: number[] };
export type RaceEvent = { step: number; who: string } & (
  { type: '스퍼트 시작' | '막힘' | '탈진' } | { type: '추월'; n: number }
);
export type RacePlace = { rank: number; name: string; time_s: number };
export type RaceOptions = Readonly<{
  distanceMeters: RaceDistance;
  course?: CourseKind;
  seed: Seed;
  division?: 'open' | 'bare';
}>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const sum = (values: Stats) => values.reduce((total, value) => total + value, 0);

export function characterBand(stats: Stats): number {
  return clamp(Math.floor(sum(stats) / stats.length / STAT.bandWidth), STAT.minBand, STAT.maxBand);
}

export function gearAllocation(gear: Gear = {}) {
  const bonus: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  const bySlot: Partial<Record<GearSlot, Stats>> = {};
  let remaining: number = GEAR_CAP.total;
  for (const slot of GEAR_ORDER) {
    const stats = gear[slot];
    if (!stats) continue;
    const appliedStats: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    for (let s = 0; s < bonus.length; s++) {
      if (!Number.isFinite(stats[s]) || stats[s] < 0) throw new RangeError('Invalid gear bonus');
      const applied = Math.min(stats[s], Math.max(0, GEAR_CAP.perStat - bonus[s]), remaining);
      bonus[s] += applied;
      remaining -= applied;
      appliedStats[s] = applied;
    }
    bySlot[slot] = appliedStats;
  }
  return { total: bonus as Stats, bySlot };
}

export function appliedGear(gear: Gear = {}): Stats {
  return gearAllocation(gear).total;
}

function courseGrade(kind: CourseKind, fraction: number): number {
  if (kind === '언덕' && fraction >= R.hillStart && fraction < R.descentEnd) {
    return fraction < R.descentStart ? R.grade : -R.grade;
  }
  if (kind === '막판언덕' && fraction >= R.finalHillStart && fraction < R.finalHillEnd) return R.grade;
  return 0;
}

/** Python round: ties go to the even digit, including half-marathon distance checkpoints. */
function roundReplay(value: number, digits: 0 | 1): number {
  const fraction = value % 1;
  if (digits === 0 && fraction === 0.5) {
    const lower = Math.floor(value);
    return lower + lower % 2;
  }
  if (digits === 1 && (fraction === 0.25 || fraction === 0.75)) {
    return Math.floor(value) + (fraction === 0.25 ? 0.2 : 0.8);
  }
  return Number(value.toFixed(digits));
}

export function runRace(entrants: readonly RaceEntrant[], options: RaceOptions) {
  return simulateRace(entrants, options, new PythonRandom(options.seed));
}

/** Shares a seeded stream across heats, as the Python comparison does. */
export function simulateRace(
  entrants: readonly RaceEntrant[], options: RaceOptions, rng: PythonRandom,
  kind: '캐릭터 대회' | '합산 대회' = '캐릭터 대회',
) {
  const { distanceMeters, course = '평지', division = 'bare', seed } = options;
  if (!(distanceMeters > 0) || !Number.isFinite(distanceMeters) || entrants.length === 0 ||
      new Set(entrants.map(({ name }) => name)).size !== entrants.length) {
    throw new RangeError('Race needs a positive distance and at least one uniquely named entrant');
  }
  const step = distanceMeters / R.segments;
  const k = R.baselineTankUse * (R.tankBase + R.tankPerStat * R.statCenter) / distanceMeters;
  const runners = entrants.map((e) => {
    const condition = e.condition ?? C.base;
    const delay = e.delaySeconds ?? 0;
    if (e.stats.length !== STAT_NAMES.length || !e.stats.every((stat) => Number.isFinite(stat) && stat >= 0) ||
        !Number.isFinite(condition) || !Number.isFinite(delay) || delay < 0) {
      throw new RangeError('Invalid race entrant');
    }
    const bonus = division === 'open' ? appliedGear(e.gear) : undefined;
    const stats: Stats = bonus ? [
      e.stats[0] + bonus[0], e.stats[1] + bonus[1], e.stats[2] + bonus[2],
      e.stats[3] + bonus[3], e.stats[4] + bonus[4],
    ] : [...e.stats];
    const [cardio, cruise, endurance, sprint, leg] = stats;
    const average = sum(stats) / stats.length;
    const amplitude = R.sigma * clamp(1 - (condition - C.base) * C.noiseSlope, C.noiseMin, C.noiseMax);
    const noise = rng.uniform(-amplitude, amplitude);
    const capacity = R.tankBase + R.tankPerStat * (R.statCenter + endurance - average);
    const legRelative = leg - average;
    return {
      name: e.name, stats, condition, capacity, tank: capacity, time: delay, delay,
      cruiseSpeed: (R.cruiseBase + R.cruisePerStat * cruise) * (1 + noise),
      efficiency: clamp(1 - R.efficiencyPerStat * (cardio - average), R.efficiencyMin, R.efficiencyMax),
      legRelative, kickMax: R.kickBase + R.kickPerStat * sprint / R.statScale,
      plan: STRATEGY_PLANS[e.strategy], strategy: e.strategy,
      early: R.mainStatShare * cardio + R.legShare * leg,
      late: endurance, final: R.mainStatShare * sprint + R.legShare * leg,
      blockedUntil: -1, kicking: false, exhausted: false,
    };
  });

  const checkpoints: Checkpoint[] = [];
  const events: RaceEvent[] = [];
  const indices = runners.map((_, i) => i);
  let order = indices;
  const every = R.segments / REPLAY.checkpoints;
  for (let j = 0; j < R.segments; j++) {
    const fraction = j / R.segments;
    const remaining = distanceMeters - j * step;
    const started = runners.map((runner) => runner.time);
    order = indices.toSorted((a, b) => started[a] - started[b]);
    const rankBefore = indices.slice();
    order.forEach((i, rank) => { rankBefore[i] = rank; });
    const leaderTime = started[order[0]];
    const frontLeaders = j > 0 && fraction < R.warUntil
      ? order.filter((i) => started[i] - leaderTime <= R.warGap && runners[i].strategy === '선행').length
      : 0;
    const grade = courseGrade(course, fraction);

    for (const [rank, i] of order.entries()) {
      const runner = runners[i];
      const draft = j > 0 && rank > 0 && started[i] - started[order[rank - 1]] <= R.draftGap;
      const war = frontLeaders >= R.warMinRunners && runner.strategy === '선행' && started[i] - leaderTime <= R.warGap;
      let consumption = runner.efficiency * (draft ? 1 - R.draftSaving : 1) * (war ? 1 + R.warCost : 1);
      let hillSpeed = 1;
      if (grade > 0) {
        const factor = Math.max(R.upLegFloor, 1 - R.upLegFactor * runner.legRelative / R.statScale);
        consumption *= 1 + R.upCost * grade * factor;
        hillSpeed -= R.upSlow * grade * factor;
      } else if (grade < 0) {
        consumption *= 1 + R.downCost * (-grade) * Math.max(0, R.downLegBase - runner.legRelative / R.statScale);
        hillSpeed += R.downFast * (-grade);
      }
      const need = k * consumption * remaining;
      const feasible = (Math.max(0, runner.tank) / need) ** (1 / R.consumptionExponent);
      const { plan } = runner;
      let pace: number;
      if (fraction >= plan.kickAt) {
        if (!runner.kicking) {
          runner.kicking = true;
          const nearby = order.slice(0, rank).filter((ahead) => started[i] - started[ahead] <= R.blockGap).length;
          if (rng.random() < Math.min(R.blockMax, R.blockChance * nearby)) {
            runner.blockedUntil = fraction + (1 - plan.kickAt) * R.blockFraction;
            events.push({ step: j, who: runner.name, type: '막힘' });
          }
          events.push({ step: j, who: runner.name, type: '스퍼트 시작' });
        }
        const multiplier = plan.kickMultiplier * (fraction < runner.blockedUntil ? R.blockFactor : 1);
        pace = Math.min(1 + runner.kickMax * multiplier, Math.max(feasible, R.exhaustedPace));
      } else {
        const phase = fraction < R.phases[0] ? 0 : fraction < R.phases[1] ? 1 : 2;
        pace = plan.pace[phase];
        if (plan.adaptiveCap !== undefined && fraction >= R.phases[1] && runner.tank > need) {
          pace = Math.max(pace, Math.min(plan.adaptiveCap, feasible));
        }
        if (runner.tank < need) pace = Math.min(pace, Math.max(feasible, R.exhaustedPace));
      }
      if (runner.tank <= 0) {
        pace = R.exhaustedPace;
        if (!runner.exhausted) {
          runner.exhausted = true;
          events.push({ step: j, who: runner.name, type: '탈진' });
        }
      }

      let phaseSpeed = 1;
      if (fraction < R.phases[0]) phaseSpeed += R.earlyEffect * (runner.early - R.statCenter) / R.statScale;
      if (fraction >= R.lateFrom) phaseSpeed += R.lateEffect * (runner.late - R.statCenter) / R.statScale;
      if (fraction >= R.finalFrom) phaseSpeed += R.finalEffect * (runner.final - R.statCenter) / R.statScale;
      const speed = runner.cruiseSpeed * pace * hillSpeed * phaseSpeed;
      if (runner.tank > 0) runner.tank -= k * consumption * pace ** R.consumptionExponent * step;
      runner.time += step / speed;
    }

    order = indices.toSorted((a, b) => runners[a].time - runners[b].time);
    for (const [rank, i] of order.entries()) {
      const passed = j > 0 ? rankBefore[i] - rank : 0;
      if (passed <= 0) continue;
      runners[i].tank -= R.passCost * passed;
      if (rank < REPLAY.passLogPlaces) events.push({ step: j, who: runners[i].name, type: '추월', n: passed });
    }
    if ((j + 1) % every === 0) {
      checkpoints.push({
        cp: checkpoints.length + 1,
        dist_m: roundReplay((j + 1) * step, 0),
        order: order.map((i) => runners[i].name),
        time_s: order.map((i) => roundReplay(runners[i].time, 1)),
        tank_pct: order.map((i) => roundReplay(Math.max(0, runners[i].tank) / runners[i].capacity * R.statScale, 0)),
      });
    }
  }

  const result: RacePlace[] = order.map((i, rank) => ({ rank: rank + 1, name: runners[i].name, time_s: runners[i].time }));
  const replay = {
    format: REPLAY.format,
    race: { kind, dist_m: distanceMeters, course, seed: typeof seed === 'bigint' ? seed.toString() : seed, sigma: R.sigma, engine: REPLAY.engine },
    entrants: runners.map((runner) => ({
      name: runner.name, stats: Object.fromEntries(STAT_NAMES.map((name, i) => [name, runner.stats[i]])),
      strat: runner.strategy, cond: runner.condition, ...(runner.delay ? { delay_s: runner.delay } : {}),
    })),
    checkpoints, events,
    result: result.map((place) => ({ ...place, time_s: roundReplay(place.time_s, 1) })),
    playback: {
      seconds: REPLAY.seconds,
      rule: `체크포인트 ${REPLAY.checkpoints}개를 ${REPLAY.seconds / REPLAY.checkpoints}초씩. 이벤트는 해당 체크포인트에서 자막으로.`,
    },
  };
  return { times: runners.map(({ time }) => time), result, replay };
}
