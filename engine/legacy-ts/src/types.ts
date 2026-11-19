import type { RACE_DISTANCES } from './constants.ts';

/** 심폐력, 지속력, 지구력, 스퍼트, 각력 순서. */
export type Stats = readonly [number, number, number, number, number];

/** 판정이 끝난 Z1~Z5 분. 걷기 시간은 빼고 전달한다. */
export type ZoneMinutes = readonly [number, number, number, number, number];

export type Strategy = '선행' | '균형' | '추입';
export type CourseKind = '평지' | '언덕' | '막판언덕';
export type RaceDistance = (typeof RACE_DISTANCES)[number];
export type GearSlot = 'shoes' | 'apparel' | 'accessory' | 'history' | 'pet';
export type Gear = Readonly<Partial<Record<GearSlot, Stats>>>;
export type Seed = number | bigint;

export type RaceEntrant = Readonly<{
  name: string;
  stats: Stats;
  strategy: Strategy;
  condition?: number;
  delaySeconds?: number;
  gear?: Gear;
}>;
