import { CONTEST as C, RACE, SIM_AGE } from './constants.ts';
import { simulateRace } from './race.ts';
import { PythonRandom } from './rng.ts';
import type { CourseKind, RaceDistance, RaceEntrant, Seed, Stats } from './types.ts';

export type CombinedEntrant = Omit<RaceEntrant, 'delaySeconds'> & Readonly<{
  /** Eligible best record at the contest distance, after age grading. */
  adjustedSeconds: number;
  registered5kSeconds?: number;
  /** Stored registration band after the 90-day history and demotion rules. */
  registeredBand?: number;
  /** Used for immediate promotion in a contest other than 5 km. */
  current5kSeconds?: number;
  routeVerified?: boolean;
  effortXp?: number;
}>;

export type Band = number | 'provisional';
export type Grouping = 'promote' | 'registered' | 'mixed';
export type CombinedMethod = 'handicap' | 'weighted' | 'effort';

export type CombinedOptions = Readonly<{
  seed: Seed;
  distanceMeters?: RaceDistance;
  course?: CourseKind;
  method?: CombinedMethod;
  grouping?: Grouping;
  heatSize?: number;
  /** Fastest band first. Each boundary is the inclusive upper bound in seconds. */
  bandCutoffsSeconds?: readonly number[];
  handicap?: number;
  realWeight?: number;
}>;

const positive = (value: number) => Number.isFinite(value) && value > 0;
const DAY_SECONDS = 24 * 60 * 60;

function validateCutoffs(cutoffs: readonly number[]): void {
  if (cutoffs.some((seconds, i) => !positive(seconds) || (i > 0 && seconds <= cutoffs[i - 1]))) {
    throw new RangeError('Band cutoffs must be positive and strictly increasing');
  }
}

function bandFor(seconds: number | undefined, cutoffs: readonly number[]): Band {
  if (seconds === undefined) return 'provisional';
  const index = cutoffs.findIndex((cutoff) => seconds <= cutoff);
  return index === -1 ? cutoffs.length + 1 : index + 1;
}

function withRegisteredBand(band: Band, registeredBand: number | undefined, cutoffs: readonly number[]): Band {
  if (registeredBand === undefined) return band;
  if (!Number.isSafeInteger(registeredBand) || registeredBand < 1 || registeredBand > cutoffs.length + 1) {
    throw new RangeError('Invalid stored registration band');
  }
  return band === 'provisional' ? registeredBand : Math.min(band, registeredBand);
}

/** Age-graded 5 km seconds, registered result plus immediate promotion. */
export function skillBand(
  cutoffs: readonly number[], registeredSeconds?: number, currentSeconds?: number,
): Band {
  validateCutoffs(cutoffs);
  const fastest = [registeredSeconds, currentSeconds].filter((value): value is number => value !== undefined);
  if (!fastest.every(positive)) throw new RangeError('Invalid age-graded record');
  return bandFor(fastest.length ? Math.min(...fastest) : undefined, cutoffs);
}

export type Dated5k = { day: number; adjustedSeconds: number };

/** The records given here have already passed the same approval rules as contest results. */
export function recentBest5k(asOfDay: number, records: readonly Dated5k[]): number | undefined {
  const eligible = records.filter(({ day, adjustedSeconds }) =>
    day >= asOfDay - C.registrationLookbackDays && day < asOfDay && positive(adjustedSeconds));
  return eligible.reduce<number | undefined>((best, { adjustedSeconds }) =>
    best === undefined ? adjustedSeconds : Math.min(best, adjustedSeconds), undefined);
}

/**
 * Re-evaluates a previously stored band at registration. The caller supplies the
 * certified 5 km history and the current continuous rest-mode duration.
 */
export function registrationBand(
  cutoffs: readonly number[], asOfDay: number, records: readonly Dated5k[],
  previous?: number, restModeDays = 0,
): Band {
  const best = recentBest5k(asOfDay, records);
  const candidate = skillBand(cutoffs, best);
  if (previous === undefined || restModeDays >= C.restResetDays) return candidate;
  if (candidate === 'provisional') return previous;
  if (candidate <= previous) return candidate;
  const slower = records.filter(({ day, adjustedSeconds }) =>
    day >= asOfDay - C.registrationLookbackDays && day < asOfDay &&
    positive(adjustedSeconds) && Number(bandFor(adjustedSeconds, cutoffs)) > previous).length;
  return slower >= C.demotionMinSlowResults ? candidate : previous;
}

function splitHeats<T>(items: readonly T[], targetSize: number): T[][] {
  if (!items.length) return [];
  const count = Math.max(1, Math.floor(items.length / targetSize));
  const size = Math.floor(items.length / count);
  const extra = items.length % count;
  let offset = 0;
  return Array.from({ length: count }, (_, index) => {
    const next = offset + size + Number(index < extra);
    const heat = items.slice(offset, next);
    offset = next;
    return heat;
  });
}

/** Merges small bands into a neighboring active band. Prefer the faster neighbor when both exist. */
function mergeSmallBands<T>(bands: { band: Band; entrants: T[] }[]): void {
  while (bands.length > 1) {
    const small = bands.findIndex(({ entrants }) => entrants.length < C.minimumRankedEntries);
    if (small === -1) break;
    const [removed] = bands.splice(small, 1);
    if (small === 0) bands[0].entrants.unshift(...removed.entrants);
    else bands[small - 1].entrants.push(...removed.entrants);
  }
}

export function runCombinedContest(entrants: readonly CombinedEntrant[], options: CombinedOptions) {
  const {
    seed, distanceMeters = C.referenceMeters, course = '평지', method = 'handicap',
    grouping = 'promote', bandCutoffsSeconds, heatSize = C.defaultHeatSize,
    handicap = C.handicap, realWeight = C.realWeight,
  } = options;
  if (!Number.isSafeInteger(heatSize) || heatSize <= 0 ||
      !Number.isFinite(handicap) || handicap < C.minimumHandicap || handicap > C.handicap ||
      !Number.isFinite(realWeight) || realWeight < 0 || realWeight > 1) {
    throw new RangeError('Invalid combined contest settings');
  }
  if (bandCutoffsSeconds) validateCutoffs(bandCutoffsSeconds);
  if (entrants.some((entry) => !positive(entry.adjustedSeconds) ||
    [entry.registered5kSeconds, entry.current5kSeconds].some((value) => value !== undefined && !positive(value)) ||
    (entry.effortXp !== undefined && (!Number.isFinite(entry.effortXp) || entry.effortXp < 0)))) {
    throw new RangeError('Invalid combined contest record');
  }
  if (method === 'effort' && entrants.some((entry) => entry.effortXp === undefined)) {
    throw new RangeError('The effort variant needs accepted XP for every entrant');
  }

  const rng = new PythonRandom(seed);
  const entries = entrants.map((entrant) => {
    const current = entrant.current5kSeconds ?? (distanceMeters === C.referenceMeters ? entrant.adjustedSeconds : undefined);
    const registered = entrant.registered5kSeconds;
    const reference = grouping === 'registered' ? registered : current === undefined ? registered : Math.min(registered ?? Infinity, current);
    const band = bandCutoffsSeconds === undefined || grouping === 'mixed' ? 1
      : withRegisteredBand(bandFor(reference, bandCutoffsSeconds), entrant.registeredBand, bandCutoffsSeconds);
    return { entrant, reference: reference ?? Infinity, band };
  });
  if (grouping === 'mixed') rng.shuffle(entries);
  else entries.sort((a, b) => {
    const bandOrder = (a.band === 'provisional' ? Infinity : a.band) - (b.band === 'provisional' ? Infinity : b.band);
    return bandOrder || a.reference - b.reference;
  });

  const bands: { band: Band; entrants: CombinedEntrant[] }[] = [];
  for (const { entrant, band } of entries) {
    const last = bands.at(-1);
    if (last?.band === band) last.entrants.push(entrant);
    else bands.push({ band, entrants: [entrant] });
  }
  if (bandCutoffsSeconds !== undefined && grouping !== 'mixed') mergeSmallBands(bands);
  const ranked = entrants.length >= C.minimumRankedEntries;
  const heats = bands.flatMap(({ band, entrants }) =>
    splitHeats(entrants, heatSize).map((heat) => ({ band, entrants: heat })));

  return {
    ranked,
    heats: heats.map(({ band, entrants: heat }, heatIndex) => {
      const bestRecord = Math.min(...heat.map(({ adjustedSeconds }) => adjustedSeconds));
      const cruiseSum = heat.reduce((total, entrant) => total + entrant.stats[1], 0);
      const referenceTime = C.referenceMeters / (RACE.cruiseBase + RACE.cruisePerStat * cruiseSum / heat.length);
      const delays = heat.map(({ adjustedSeconds }) =>
        method === 'handicap' ? handicap * referenceTime * (adjustedSeconds / bestRecord - 1) : 0);
      const race = simulateRace(heat.map(({ name, stats, strategy, condition, effortXp }, i) => {
        const boost = method === 'effort' ? Math.min(C.boostCap, C.boostCap * effortXp! / C.boostReferenceXp) : 0;
        const [cardio, cruise, endurance, sprint, leg] = stats;
        const factor = 1 + boost;
        const racingStats: Stats = [cardio * factor, cruise * factor, endurance * factor, sprint * factor, leg * factor];
        return { name, stats: racingStats, strategy, condition, delaySeconds: delays[i] };
      }), { seed, distanceMeters, course, division: 'bare' }, rng, '합산 대회');
      const fastest = Math.min(...race.times);
      // Python run_option returns negative weighted scores so lower always sorts first.
      const scores = method === 'weighted'
        ? heat.map((entrant, i) => -(realWeight * (bestRecord / entrant.adjustedSeconds) * C.scoreScale +
            (1 - realWeight) * (fastest / race.times[i]) * C.scoreScale))
        : race.times;
      const place = (key: (index: number) => number) =>
        heat.map((_, i) => i).toSorted((a, b) => key(a) - key(b));
      let podium = 0;
      return {
        heat: heatIndex + 1, band,
        entrants: heat.map(({ name }, i) => ({ name, delaySeconds: delays[i], score: scores[i] })),
        finish: place((i) => scores[i]).map((i, rank) => ({
          rank: ranked ? rank + 1 : null, name: heat[i].name, score: scores[i],
          podium: ranked && heat[i].routeVerified && podium < C.podiumPlaces ? ++podium : null,
        })),
        realRanking: place((i) => heat[i].adjustedSeconds).map((i, rank) => ({
          rank: ranked ? rank + 1 : null, name: heat[i].name, adjustedSeconds: heat[i].adjustedSeconds,
        })),
        replay: race.replay,
      };
    }),
  };
}

export type Sex = 'male' | 'female';
export type AgeGradeInput = Readonly<{ age: number; sex: Sex; distanceMeters: RaceDistance }>;
export type AgeGrading = Readonly<{
  version: string;
  /** Multiplier from the supplied table, so smaller adjusted time is better. */
  factor: (input: AgeGradeInput) => number;
}>;

/** v0.3 simulation approximation for comparison only. */
export const simulationAgeGrading: AgeGrading = {
  version: 'sim/v03 approximation',
  factor: ({ age, sex }) =>
    ((1 - SIM_AGE.annual * Math.max(0, age - SIM_AGE.start)) *
      (sex === 'female' ? SIM_AGE.female : 1)) ** SIM_AGE.exponent,
};

export type RouteSegment = Readonly<{
  meters: number; seconds: number; fromAccuracyMeters: number; toAccuracyMeters: number;
}>;

export type ContestWorkout = Readonly<{
  id: string;
  /** Unix seconds using the contest's precomputed window. */
  startSeconds: number;
  receivedSeconds: number;
  elapsedSeconds: number;
  distanceMeters: number;
  source: 'health' | 'manual';
  distanceTimes?: Partial<Readonly<Record<RaceDistance, number>>>;
  kmSplitSeconds?: readonly number[];
  route?: Readonly<{ verified: boolean; distanceMeters?: number; segments?: readonly RouteSegment[] }>;
  /** Upstream hold for signals with no numeric threshold in §5, e.g. near-zero steps. */
  held?: boolean;
}>;

export type RecordEntrant = Readonly<{
  name: string;
  age: number;
  sex: Sex;
  workouts: readonly ContestWorkout[];
  registered5kSeconds?: number;
  registeredBand?: number;
}>;

export type RecordOptions = Readonly<{
  distanceMeters: RaceDistance;
  opensSeconds: number;
  closesSeconds: number;
  ageGrading: AgeGrading;
  bandCutoffsSeconds?: readonly number[];
}>;

export function adjustedRecordSeconds(seconds: number, input: AgeGradeInput, grading: AgeGrading): number {
  const factor = grading.factor(input);
  if (!positive(factor) || !positive(seconds) || !positive(seconds * factor)) {
    throw new RangeError('Age grading requires a positive time and coefficient');
  }
  return seconds * factor;
}

function workoutHolds(workout: ContestWorkout): string[] {
  const reasons: string[] = [];
  if (workout.held) reasons.push('검토 필요');
  if (workout.kmSplitSeconds?.some((seconds) => seconds < C.fastestKmSeconds)) reasons.push('빠른 구간');
  if (workout.route?.segments?.some((segment) =>
    segment.meters > segment.seconds * C.gpsSpeedLimitMps &&
    segment.meters > segment.fromAccuracyMeters + segment.toAccuracyMeters)) reasons.push('순간 이동');
  if (workout.route?.distanceMeters !== undefined &&
      Math.abs(workout.route.distanceMeters - workout.distanceMeters) > C.routeDistanceDeviation * workout.distanceMeters) {
    reasons.push('경로 거리 차이');
  }
  return reasons;
}

export function runRecordContest(entrants: readonly RecordEntrant[], options: RecordOptions) {
  const { distanceMeters, opensSeconds, closesSeconds, ageGrading, bandCutoffsSeconds } = options;
  if (!Number.isFinite(opensSeconds) || !Number.isFinite(closesSeconds) || opensSeconds >= closesSeconds) {
    throw new RangeError('Invalid record contest window');
  }
  if (bandCutoffsSeconds) validateCutoffs(bandCutoffsSeconds);
  const held: { name: string; workoutId: string; reasons: string[] }[] = [];
  const cutoff = closesSeconds + C.deliveryGraceHours * DAY_SECONDS / 24;
  const records = entrants.flatMap((entrant) => {
    const candidates = entrant.workouts.flatMap((workout) => {
      if (workout.source !== 'health' || !(workout.startSeconds >= opensSeconds && workout.startSeconds < closesSeconds) ||
          !(workout.receivedSeconds <= cutoff && workout.receivedSeconds >= workout.startSeconds) ||
          !positive(workout.elapsedSeconds) || !positive(workout.distanceMeters) || workout.distanceMeters < distanceMeters) return [];
      const reasons = workoutHolds(workout);
      if (reasons.length) {
        held.push({ name: entrant.name, workoutId: workout.id, reasons });
        return [];
      }

      const exact = workout.distanceMeters === distanceMeters ? workout.elapsedSeconds : workout.distanceTimes?.[distanceMeters];
      if (exact !== undefined && (!positive(exact) || exact > workout.elapsedSeconds)) {
        throw new RangeError('Invalid distance split');
      }
      const seconds = exact ?? workout.elapsedSeconds * distanceMeters / workout.distanceMeters;
      return [{
        workoutId: workout.id, seconds, estimated: exact === undefined,
        routeVerified: workout.route?.verified ?? false,
      }];
    });
    const best = candidates.toSorted((a, b) => a.seconds - b.seconds)[0];
    if (!best) return [];
    const adjustedSeconds = adjustedRecordSeconds(best.seconds, { age: entrant.age, sex: entrant.sex, distanceMeters }, ageGrading);
    const band = bandCutoffsSeconds === undefined ? undefined : withRegisteredBand(
      skillBand(bandCutoffsSeconds, entrant.registered5kSeconds, distanceMeters === C.referenceMeters ? adjustedSeconds : undefined),
      entrant.registeredBand, bandCutoffsSeconds,
    );
    return [{ name: entrant.name, ...best, adjustedSeconds, band }];
  });

  const ranked = records.length >= C.minimumRankedEntries;
  const rank = (key: 'seconds' | 'adjustedSeconds') => {
    let podium = 0;
    return records.toSorted((a, b) => a[key] - b[key]).map((entry, index) => ({
      ...entry,
      rank: ranked ? index + 1 : null,
      podium: ranked && entry.routeVerified && podium < C.podiumPlaces ? ++podium : null,
    }));
  };
  return { ranked, ageGradingVersion: ageGrading.version, absolute: rank('seconds'), adjusted: rank('adjustedSeconds'), held };
}
