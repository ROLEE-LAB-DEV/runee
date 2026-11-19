import type { GearSlot, Stats, Strategy } from './types.ts';

// design/A-게임핵심.md, 다른 방이 받아 쓸 숫자 §1~3 및 §7-3 A-4b.
export const STAT_NAMES = ['심폐력', '지속력', '지구력', '스퍼트', '각력'] as const;
export const STAT = { start: 10, max: 100, bandWidth: 10, minBand: 1, maxBand: 8 } as const;
export const APPEARANCE_THRESHOLDS = [4, 10, 20, 30] as const;
export const GEAR_CAP = { total: 3, perStat: 1.5 } as const;
export const GEAR_ORDER: readonly GearSlot[] = ['shoes', 'apparel', 'accessory', 'history', 'pet'];

// §2-1~3 및 부록 A-1. 부록의 초기 부하, 복귀 경계, 조건식까지 사용한다.
export const WEEK_DAYS = 7;
export const ZONE_WEIGHTS: Stats = [1, 2, 3, 4, 5];
export const ZONE_SPLIT: readonly Stats[] = [
  [0.10, 0.20, 0.60, 0, 0.10],
  [0.20, 0.25, 0.45, 0, 0.10],
  [0.25, 0.45, 0.20, 0, 0.10],
  [0.45, 0.25, 0.05, 0.15, 0.10],
  [0.20, 0.05, 0, 0.45, 0.30],
];
export const GROWTH = {
  commonShare: 0.25,
  dailyTiers: [[150, 1], [300, 0.5], [Infinity, 0]],
  weeklyTiers: [[300, 1], [540, 0.35], [Infinity, 0]],
  rampWeeks: 4, retainedWeeks: 8, rampFloor: 200, initialRampBase: 400,
  rampRatio: 1.3, rampFactor: 0.3,
  distanceLookbackDays: 30, distanceMultiplier: 1.10, newDistanceKm: 5,
  hardMinutes: 10, repeatedHardFactor: 0.5,
  easyShareStart: 0.60, easyShareSpan: 0.10, easyBonus: 0.10,
  longMinutes: 60, longRedistribution: 0.5,
  climbMetersPerXp: 10, climbXpCap: 20,
  catchupFloor: 50, catchupRatio: 0.5, catchupMultiplier: 1.5,
  statNorm: [0.95, 0.85, 0.65, 2.2, 1.3],
  masteryScale: 13, masteryXpScale: 100, masteryExponent: 0.4,
  formMax: 8, formHalf: 40, formDays: 42,
  returnGap: 14, returnDays: 28, returnSpeed: 3,
} as const;
export const CONDITION = {
  base: 50, min: 30, max: 75, smoothing: 0.2,
  acuteDays: 7, chronicDays: 42, chronicFloor: 5, inactivityDays: 7,
  balanceLow: 0.8, balanceHigh: 1.3, balanceBonus: 8,
  recentDays: 15, minRunDays: 2, restBonus: 10,
  overloadStart: 1.5, overloadSlope: 40, overloadCap: 20,
  noiseSlope: 0.01, noiseMin: 0.8, noiseMax: 1.2,
} as const;

// §3-1 및 부록 A-2. 능력치와 위치는 아래 기준값으로 환산한다.
// 21097m는 sim/v03의 하프 비교에 쓰는 정수 거리다.
export const RACE_DISTANCES = [3000, 5000, 10000, 21097, 21097.5] as const;
export const RACE = {
  segments: 100, statCenter: 50, statScale: 100,
  cruiseBase: 3.3, cruisePerStat: 0.004,
  phases: [0.30, 0.70], lateFrom: 0.50, finalFrom: 0.80,
  mainStatShare: 0.70, legShare: 0.30,
  earlyEffect: 0.375, lateEffect: 0.25, finalEffect: 0.625,
  tankBase: 60, tankPerStat: 0.5, baselineTankUse: 0.92,
  efficiencyPerStat: 0.004, efficiencyMin: 0.7, efficiencyMax: 1.3,
  kickBase: 0.04, kickPerStat: 0.07,
  draftGap: 1, draftSaving: 0.06,
  warGap: 1, warCost: 0.06, warUntil: 0.50, warMinRunners: 2,
  passCost: 0.25, blockGap: 3, blockChance: 0.08, blockMax: 0.40,
  blockFactor: 0.5, blockFraction: 0.5,
  upCost: 4, upSlow: 3, upLegFloor: 0.5, upLegFactor: 0.6,
  downCost: 3, downFast: 1.5, downLegBase: 0.5,
  hillStart: 0.30, descentStart: 0.40, descentEnd: 0.50,
  finalHillStart: 0.80, finalHillEnd: 0.92, grade: 0.03,
  exhaustedPace: 0.86, consumptionExponent: 3, sigma: 0.02,
} as const;
export const STRATEGY_PLANS: Readonly<Record<Strategy, {
  pace: readonly [number, number, number]; kickAt: number; kickMultiplier: number; adaptiveCap?: number;
}>> = {
  선행: { pace: [1.02, 1, 1], kickAt: 0.90, kickMultiplier: 0.9 },
  균형: { pace: [1, 1, 1], kickAt: 0.88, kickMultiplier: 1, adaptiveCap: 1.02 },
  추입: { pace: [0.98, 1, 1], kickAt: 0.80, kickMultiplier: 1.3 },
};
// §3-3 및 부록 A-3.
export const REPLAY = {
  checkpoints: 20, seconds: 45, passLogPlaces: 3, format: 'runee-race-replay/0.1', engine: 'runee-ts/0.1',
} as const;

// §4~6 (합산 비교안, 순위, 체급, 기록 인정 및 자동 보류).
export const CONTEST = {
  referenceMeters: 5000, defaultHeatSize: 8, minimumRankedEntries: 4, podiumPlaces: 3,
  registrationLookbackDays: 90, demotionMinSlowResults: 2, restResetDays: 4 * WEEK_DAYS,
  handicap: 1, minimumHandicap: 0.5, realWeight: 0.7, boostCap: 0.08, boostReferenceXp: 300,
  scoreScale: 100, deliveryGraceHours: 24,
  fastestKmSeconds: 150, gpsSpeedLimitMps: 12, routeDistanceDeviation: 0.10,
} as const;
// §5 및 §8의 가상 검산. WMA 표는 운영에서 별도로 전달한다.
export const SIM_AGE = { start: 35, annual: 0.0075, female: 0.89, exponent: 0.85 } as const;
