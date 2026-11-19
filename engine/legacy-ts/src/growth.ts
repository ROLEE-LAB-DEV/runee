import { APPEARANCE_THRESHOLDS, CONDITION as C, GROWTH as G, STAT, STAT_NAMES, WEEK_DAYS, ZONE_SPLIT, ZONE_WEIGHTS } from './constants.ts';
import type { Stats, ZoneMinutes } from './types.ts';

export type GrowthRun = Readonly<{
  day: number;
  minutes: ZoneMinutes;
  distanceKm: number;
  climbMeters?: number;
  manual?: boolean;
  /** 같은 기준의 시작·종료 초. 원본 기록의 중복을 제거할 때 사용한다. */
  interval?: readonly [start: number, end: number];
}>;

export type GrowthInput = Readonly<{
  /** 0일은 월요일. 쉬는 날을 포함해 0부터 days - 1까지 정산한다. */
  days: number;
  runs: readonly GrowthRun[];
  initialLongestKm?: number;
  restModeDays?: readonly number[];
}>;

export type GrowthDay = Readonly<{
  day: number;
  xp: Stats;
  dailyFormXp: Stats;
  stats: Stats;
  masteryAverage: number;
  condition: number;
  appearanceStage: number;
  earnedXp: Stats;
  recognizedDistanceKm: number;
  recognizedLoad: number;
}>;

const zero = (): [number, number, number, number, number] => [0, 0, 0, 0, 0];
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const nonnegative = (value: number) => Number.isFinite(value) && value >= 0;

function tiered(
  start: number, amount: number, tiers: readonly (readonly [number, number])[],
  ramp = Infinity,
): number {
  const end = start + amount;
  let result = 0;
  let lower = start;
  for (const [upper, factor] of tiers) {
    if (lower >= end) break;
    const right = Math.min(end, upper);
    if (right <= lower) continue;
    const beforeRamp = Math.max(0, Math.min(right, ramp) - lower);
    const afterRamp = Math.max(0, right - Math.max(lower, ramp));
    result += beforeRamp * factor + afterRamp * (factor * G.rampFactor);
    lower = right;
  }
  return result;
}

function compareRuns(a: GrowthRun, b: GrowthRun): number {
  const aValues = [a.day, a.interval?.[0] ?? 0, a.distanceKm, a.climbMeters ?? 0, ...a.minutes];
  const bValues = [b.day, b.interval?.[0] ?? 0, b.distanceKm, b.climbMeters ?? 0, ...b.minutes];
  for (let i = 0; i < aValues.length; i++) {
    if (aValues[i] !== bValues[i]) return aValues[i] - bValues[i];
  }
  return 0;
}

function runsByDay(runs: readonly GrowthRun[], days: number): Map<number, GrowthRun[]> {
  const byDay = new Map<number, GrowthRun[]>();
  const validRuns = runs.filter((run) => {
    if (run.manual) return false;
    if (!Number.isSafeInteger(run.day) || run.day < 0 || run.day >= days ||
        run.minutes.length !== STAT_NAMES.length || !run.minutes.every(nonnegative) ||
        !nonnegative(run.distanceKm) || !nonnegative(run.climbMeters ?? 0)) {
      throw new RangeError('Invalid growth run');
    }
    return sum(run.minutes) > 0;
  });

  // Prefer the longest timed record, then earliest start. Keep untimed prepared inputs.
  const timed = validRuns.filter((run) => run.interval !== undefined);
  for (const { interval } of timed) {
    const [start, end] = interval!;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      throw new RangeError('Invalid run interval');
    }
  }
  timed.sort((a, b) =>
    (b.interval![1] - b.interval![0]) - (a.interval![1] - a.interval![0]) ||
    a.interval![0] - b.interval![0] || compareRuns(a, b));
  const kept: GrowthRun[] = [];
  for (const run of timed) {
    const [start, end] = run.interval!;
    if (!kept.some(({ interval }) => start < interval![1] && end > interval![0])) kept.push(run);
  }
  kept.push(...validRuns.filter((run) => run.interval === undefined));
  for (const run of kept.sort(compareRuns)) {
    const list = byDay.get(run.day) ?? [];
    list.push(run);
    byDay.set(run.day, list);
  }
  return byDay;
}

export function mastery(xp: number): number {
  return G.masteryScale * ((1 + xp / G.masteryXpScale) ** G.masteryExponent - 1);
}

export function form(dailyFormXp: number): number {
  const weeklyXp = dailyFormXp * WEEK_DAYS;
  return G.formMax * weeklyXp / (weeklyXp + G.formHalf);
}

/** 기록이 늦게 도착하면 그 기록을 추가한 전체 입력으로 다시 정산할 수 있다. */
export function calculateGrowth(input: GrowthInput): GrowthDay[] {
  const { days, runs, initialLongestKm = G.newDistanceKm, restModeDays = [] } = input;
  if (!Number.isSafeInteger(days) || days < 0 || !nonnegative(initialLongestKm) ||
      restModeDays.some((day) => !Number.isSafeInteger(day) || day < 0 || day >= days)) {
    throw new RangeError('Invalid growth calendar or initial distance');
  }
  const byDay = runsByDay(runs, days);
  const restDays = new Set(restModeDays);
  const output: GrowthDay[] = [];
  const xp = zero();
  const formXp = zero();
  const weekXp = zero();
  let formBeforeRest = zero();
  let lastRun = -Infinity;
  let returnUntil = -Infinity;
  let lastHardDay = -Infinity;
  const distances = new Map([[-1, initialLongestKm]]);
  const activeWeeks: number[] = [];
  let weekLoad = 0;
  let weekMinutes = 0;
  let weekEasy = 0;
  let weekRunDays = 0;
  let condition: number = C.base;
  let acute = 0;
  let chronic = 0;
  let runDays: number[] = [];
  const alpha = 1 / G.formDays;

  for (let day = 0; day < days; day++) {
    const today = byDay.get(day);
    const earnedXp = zero();
    let rawLoad = 0;
    let recognizedDistanceKm = 0;
    let recognizedLoad = 0;
    if (today) {
      const minutes = zero();
      let distance = 0;
      let climb = 0;
      for (const run of today) {
        for (let i = 0; i < minutes.length; i++) minutes[i] += run.minutes[i];
        distance += run.distanceKm;
        climb += run.climbMeters ?? 0;
      }
      const totalMinutes = sum(minutes);
      const loadByZone = minutes.map((minutes, zone) => minutes * ZONE_WEIGHTS[zone]);
      rawLoad = sum(loadByZone);
      const hard = minutes[3] + minutes[4];
      if (hard > G.hardMinutes) {
        if (lastHardDay === day - 1) {
          const factor = 1 - (hard - G.hardMinutes) / hard * (1 - G.repeatedHardFactor);
          loadByZone[3] *= factor;
          loadByZone[4] *= factor;
        }
        lastHardDay = day;
      }

      for (const previous of distances.keys()) {
        if (previous < day - G.distanceLookbackDays) distances.delete(previous);
      }
      const base = distances.size ? Math.max(...distances.values()) : G.newDistanceKm;
      recognizedDistanceKm = Math.min(distance, base * G.distanceMultiplier);
      distances.set(day, recognizedDistanceKm);
      const distanceFraction = distance > 0 ? recognizedDistanceKm / distance : 1;
      const hardAdjustedLoad = sum(loadByZone);
      const distanceLoad = hardAdjustedLoad * distanceFraction;
      const dailyLoad = tiered(0, distanceLoad, G.dailyTiers);
      const history = activeWeeks.slice(-G.rampWeeks);
      const rampBase = history.length ? Math.max(G.rampFloor, sum(history) / history.length) : G.initialRampBase;
      recognizedLoad = tiered(weekLoad, dailyLoad, G.weeklyTiers, rampBase * G.rampRatio);
      weekLoad += dailyLoad;

      for (let z = 0; z < minutes.length; z++) {
        if (loadByZone[z] === 0) continue;
        const share = loadByZone[z] / hardAdjustedLoad * recognizedLoad;
        for (let s = 0; s < earnedXp.length; s++) {
          earnedXp[s] += share * (G.commonShare / earnedXp.length + (1 - G.commonShare) * ZONE_SPLIT[z][s]);
        }
      }
      if (totalMinutes > G.longMinutes) {
        const fraction = (totalMinutes - G.longMinutes) / totalMinutes * G.longRedistribution;
        let enduranceXp = 0;
        for (let s = 0; s < earnedXp.length; s++) {
          if (s === 2) continue;
          const moved = earnedXp[s] * fraction;
          earnedXp[s] -= moved;
          enduranceXp += moved;
        }
        earnedXp[2] += enduranceXp;
      }
      const climbXp = Math.min(G.climbXpCap, climb / G.climbMetersPerXp);
      if (distanceLoad > 0) earnedXp[4] += climbXp * distanceFraction * (recognizedLoad / distanceLoad);

      const averageXp = sum(xp) / xp.length;
      for (let s = 0; s < earnedXp.length; s++) {
        if (averageXp > G.catchupFloor && xp[s] < G.catchupRatio * averageXp) {
          earnedXp[s] *= G.catchupMultiplier;
        }
        earnedXp[s] *= G.statNorm[s];
      }
      const recognizedFraction = recognizedLoad / rawLoad;
      weekMinutes += totalMinutes * recognizedFraction;
      weekEasy += (minutes[0] + minutes[1]) * recognizedFraction;
      weekRunDays++;
      if (Number.isFinite(lastRun) && day - lastRun >= G.returnGap) returnUntil = day + G.returnDays;
      lastRun = day;
      runDays.push(day);
    }

    const sinceLastRun = day - lastRun;
    const restMode = restDays.has(day);
    for (let s = 0; s < xp.length; s++) {
      xp[s] += earnedXp[s];
      weekXp[s] += earnedXp[s];
    }
    if (!restMode) {
      if (earnedXp.some((value) => value > 0)) {
        for (let s = 0; s < xp.length; s++) {
          const gap = earnedXp[s] - formXp[s];
          const normal = formXp[s] + alpha * gap;
          if (day <= returnUntil && formXp[s] < formBeforeRest[s] && gap > 0) {
            const fast = formXp[s] + alpha * G.returnSpeed * gap;
            formXp[s] = Math.max(normal, Math.min(fast, formBeforeRest[s]));
          } else {
            formXp[s] = normal;
          }
        }
      } else {
        if (sinceLastRun === 1 && day > returnUntil) formBeforeRest = [...formXp];
        for (let s = 0; s < xp.length; s++) formXp[s] -= alpha * formXp[s];
      }
    }

    acute += (rawLoad - acute) / C.acuteDays;
    chronic += (rawLoad - chronic) / C.chronicDays;
    runDays = runDays.filter((runDay) => runDay > day - C.recentDays);
    let target: number = C.base;
    if (sinceLastRun < C.inactivityDays && !restMode) {
      const ratio = acute / Math.max(chronic, C.chronicFloor);
      if (ratio >= C.balanceLow && ratio <= C.balanceHigh) target += C.balanceBonus;
      if (runDays.length >= C.minRunDays && runDays.filter((runDay) => runDay > day - WEEK_DAYS).length < WEEK_DAYS) {
        target += C.restBonus;
      }
      if (ratio > C.overloadStart) target -= Math.min(C.overloadCap, (ratio - C.overloadStart) * C.overloadSlope);
    }
    condition = Math.max(C.min, Math.min(C.max, condition + C.smoothing * (target - condition)));

    if ((day + 1) % WEEK_DAYS === 0) {
      if (weekRunDays > 0) {
        const easyShare = weekMinutes > 0 ? weekEasy / weekMinutes : 0;
        const fraction = Math.max(0, Math.min(1, (easyShare - G.easyShareStart) / G.easyShareSpan));
        if (weekRunDays < WEEK_DAYS) {
          for (let s = 0; s < xp.length; s++) xp[s] += weekXp[s] * G.easyBonus * fraction;
        }
        activeWeeks.push(weekLoad);
        if (activeWeeks.length > G.retainedWeeks) activeWeeks.shift();
      }
      weekLoad = weekMinutes = weekEasy = weekRunDays = 0;
      weekXp.fill(0);
    }

    const masteryAverage = sum(xp.map(mastery)) / xp.length;
    const stats = zero();
    for (let s = 0; s < stats.length; s++) stats[s] = Math.min(STAT.max, STAT.start + mastery(xp[s]) + form(formXp[s]));
    output.push({
      day, xp: [...xp], dailyFormXp: [...formXp], stats, masteryAverage, condition,
      appearanceStage: 1 + APPEARANCE_THRESHOLDS.filter((threshold) => masteryAverage >= threshold).length,
      earnedXp, recognizedDistanceKm, recognizedLoad,
    });
  }

  return output;
}
