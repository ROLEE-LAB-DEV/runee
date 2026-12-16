import { COURSES, DRAFT_SAVING, PASS_COST, STRATEGIES, VERSION, clamp, statValues, sum, zeros } from './constants.js';
import { gearBonus } from './gear.js';
import { seededRandom, validateSeed } from './rng.js';
import { makeReplay, decisiveSegment } from './replay.js';
import { FIT_TUNING, tunePlan } from './strategy.js';

/** @typedef {import('./constants.js').Stats} Stats */
/** @typedef {import('./constants.js').Strategy} Strategy */
/** @typedef {import('./constants.js').Course} Course */
/** @typedef {{id: string, name: string, stats: Stats, gear?: (import('./gear.js').Item | null)[], strategy: Strategy, condition?: number, isMe?: boolean}} Entrant */
/** @typedef {{rank: number, id: string, name: string, timeSec: number, gapSec: number, strategy: Strategy}} Place */

const STEPS = 100;
const PLANS = {
  front: { initial: 1.02, kickAt: 0.90, kickMultiplier: 0.9, adaptiveCap: 0, phaseBonus: 0 },
  even: { initial: 1, kickAt: 0.88, kickMultiplier: 1, adaptiveCap: 1.02, phaseBonus: 0 },
  closer: { initial: 0.98, kickAt: 0.80, kickMultiplier: 1.3, adaptiveCap: 0, phaseBonus: 0 },
};

/**
 * 코스마다 몸의 어느 쪽이 얼마나 빛나는가(2026-12-13, briefs/개발-상성-다시맞추기.md).
 * v04는 sim/v04(파이썬)와 같은 옛 계산이다. 세 코스가 같은 식이라 같은 힘의 몸끼리 코스를 바꿔도 순위가 거의 그대로였다.
 * v2는 코스마다 다르게 둔다: 강변 5km는 스퍼트·지속력·심폐, 언덕 5km는 각력, 막판 언덕 10km는 지구력.
 *   base·tempo: 순항 속도 = base + tempo × 지속력 / cap: 체력 통 = 60 + cap × (50 + 지구력 − 평균)
 *   eff: 힘 아끼기 = 1 − eff × (심폐 − 평균) / legMix: 초반(심폐)·막판(스퍼트)에 섞이는 각력 몫
 *   early·late·final: 초반(0~30%)·후반(50%~)·막판(80%~) 속도에 붙는 능력치 몫 / hill·hillMin·hillMax: 오르막에서 각력이 덜어 주는 몫
 */
export const RULES = Object.freeze({
  v04: Object.freeze(Object.fromEntries(['flat', 'hill', 'finalHill'].map((kind) => [kind, Object.freeze({
    base: 3.3, tempo: 0.004, cap: 0.5, eff: 0.004, legMix: 0.3, early: 0.375, late: 0.25, final: 0.625, hill: 0.6, hillMin: 0.5, hillMax: Infinity,
  })]))),
  v2: Object.freeze({
    flat: Object.freeze({ base: 3.295, tempo: 0.0041, cap: 0.5, eff: 0.004, legMix: 0.28, early: 0.375, late: 0.235, final: 0.64, hill: 0.6, hillMin: 0.5, hillMax: 1.5 }),
    hill: Object.freeze({ base: 3.3, tempo: 0.004, cap: 0.5, eff: 0.0044, legMix: 0.34, early: 0.39, late: 0.24, final: 0.64, hill: 1.14, hillMin: 0.5, hillMax: 1.5 }),
    finalHill: Object.freeze({ base: 3.305, tempo: 0.0039, cap: 0.5, eff: 0.004, legMix: 0.29, early: 0.37, late: 0.27, final: 0.61, hill: 0.6, hillMin: 0.5, hillMax: 1.5 }),
  }),
});
export const DEFAULT_RULES = 'v2';

/** 그 코스에서의 작전(코스가 작전 값을 덮어쓸 수 있다) */
function planFor(rule, strategy) {
  return rule.plans?.[strategy] ? { ...PLANS[strategy], ...rule.plans[strategy] } : PLANS[strategy];
}

function rulesOf(input) {
  const id = input.rules ?? DEFAULT_RULES;
  if (!Object.hasOwn(RULES, id)) throw new RangeError('Invalid rules');
  return { id, ...RULES[id] };
}

/** @param {string | Course} course @returns {Course} */
export function resolveCourse(course) {
  const id = typeof course === 'string' ? course : course?.id;
  const known = COURSES.find((entry) => entry.id === id);
  if (!known || (typeof course !== 'string' &&
    (course.distanceM !== known.distanceM || course.kind !== known.kind || course.name !== known.name))) {
    throw new RangeError('Invalid course');
  }
  return known;
}

/** @param {Entrant} entrant */
export function validateEntrant(entrant) {
  if (typeof entrant?.id !== 'string' || !entrant.id || typeof entrant.name !== 'string' || !entrant.name ||
      !STRATEGIES.some((plan) => plan.id === entrant.strategy)) throw new RangeError('Invalid race entrant');
  if (entrant.condition !== undefined && (!Number.isFinite(entrant.condition) || entrant.condition < 30 || entrant.condition > 75)) {
    throw new RangeError('Invalid condition');
  }
  if (entrant.isMe !== undefined && typeof entrant.isMe !== 'boolean') throw new RangeError('Invalid isMe flag');
  return statValues(entrant.stats, 100);
}

/** @param {number} seed @param {{id: string, condition?: number}} entrant */
export function raceLuck(seed, { id }, scale = LUCK.classic) {
  const random = seededRandom(seed + '|' + id);
  return { noise: (2 * random() - 1) * scale, blockDraw: random() };
}

/**
 * 그날 컨디션 같은 운의 폭(속도의 ±몫). classic은 sim/v04와 같은 값(±2%)이고, league는 리그·연습 대결에 쓰는 값이다.
 * 2026-12-12(briefs/개발-대결공정감-평소기준.md): 칸 안 러너 열 명의 실력 차는 강변 5km에서 십여 초인데 ±2%는 ±30초라서
 * 경기 전 예상과 결과가 거의 상관이 없었다. 앱의 대결은 폭을 줄여 능력치·장비 차이가 결과에 드러나게 한다.
 * 2026-12-13(briefs/결정-2026-12-13-대결.md): ±0.3% → ±0.15%. 같은 실력에서 장비 0 대 +2가 100판에 90판쯤 이기게(sim/a4/s21: 91.8%).
 */
export const LUCK = Object.freeze({ classic: 0.02, league: 0.0015 });

function luckOf(input) {
  if (input.luck === undefined) return LUCK.classic;
  if (!Number.isFinite(input.luck) || input.luck < 0 || input.luck > LUCK.classic) throw new RangeError('Invalid luck');
  return input.luck;
}

/** @param {Course} course @param {number} fraction */
export function gradeAt(course, fraction) {
  if (course.kind === 'hill' && fraction >= 0.3 && fraction < 0.5) {
    return fraction < 0.4 ? 0.03 : -0.03;
  }
  return course.kind === 'finalHill' && fraction >= 0.8 && fraction < 0.92 ? 0.03 : 0;
}

/** @param {number[]} stats @param {Strategy} strategy @param {ReturnType<typeof raceLuck>} luck @param {number} condition */
function makeRunner(stats, strategy, { noise, blockDraw }, condition = 50, plan = PLANS[strategy], rule = RULES.v04.flat) {
  const [cardio, tempo, endurance, sprint, legs] = stats;
  const average = sum(stats) / 5;
  const capacity = 60 + rule.cap * (50 + endurance - average);
  const own = 1 - rule.legMix;
  return {
    strategy, plan, rule, blockDraw, capacity, tank: capacity, elapsed: 0,
    cruise: (rule.base + rule.tempo * tempo) * (1 + 0.0002 * (condition - 50)) * (1 + noise),
    efficiency: clamp(1 - rule.eff * (cardio - average), 0.7, 1.3),
    legRelative: legs - average, early: own * cardio + rule.legMix * legs, tempo, late: endurance,
    final: own * sprint + rule.legMix * legs, kickMax: 0.04 + 0.07 * sprint / 100,
    blockedUntil: -1, kicking: false, tired: false,
  };
}

/** @typedef {ReturnType<typeof makeRunner>} Runner */
/** @typedef {{grade: number, draft: boolean, war: boolean, blocked: boolean, kick: boolean, tired: boolean, legRelative: number}} StepDetail */
/** @typedef {{step: number, index: number, type: 'kick' | 'pass' | 'blocked' | 'lead' | 'tired' | 'finish', n?: number, end?: boolean}} RaceEvent */
/** @typedef {{times: number[], tank: number[], order: number[]}} Checkpoint */

// 속도 보정이 바뀌는 경계는 기존의 30·50·80% 그대로다. 막판에는 후반 몫부터 더한다.
function phaseAt(fraction) {
  return fraction < 0.3 ? 0 : fraction < 0.5 ? 1 : fraction < 0.8 ? 2 : 3;
}

function motionAt(runner, phase, grade, draft, war) {
  const plan = runner.plan;
  let consumption = runner.efficiency * (draft ? 1 - DRAFT_SAVING : 1) * (war ? 1.06 : 1);
  let hillSpeed = 1;
  if (grade > 0) {
    const factor = Math.min(runner.rule.hillMax, Math.max(runner.rule.hillMin, 1 - runner.rule.hill * runner.legRelative / 100));
    consumption *= 1 + 4 * grade * factor;
    hillSpeed -= 3 * grade * factor;
  } else if (grade < 0) {
    consumption *= 1 + 3 * -grade * Math.max(0, 0.5 - runner.legRelative / 100);
    hillSpeed += 1.5 * -grade;
  }

  let phaseSpeed = 1;
  if (phase === 0) phaseSpeed += runner.rule.early * (runner.early - 50) / 100;
  if (phase >= 2) phaseSpeed += runner.rule.late * (runner.late - 50) / 100;
  if (phase === 3) phaseSpeed += runner.rule.final * (runner.final - 50) / 100;
  if ((runner.strategy === 'front' && phase === 0) ||
      (runner.strategy === 'even' && phase >= 2) ||
      (runner.strategy === 'closer' && phase === 3)) phaseSpeed += plan.phaseBonus;
  return { consumption, hillSpeed, phaseSpeed };
}

// 혼자 달릴 때와 대결 때 같은 식으로 한 걸음씩 체력과 시간을 갱신한다.
function move(runner, fraction, k, remaining, step, motion, kicking, blocked) {
  const { consumption, hillSpeed, phaseSpeed } = motion;
  const plan = runner.plan;
  const need = k * consumption * remaining;
  let pace;
  if (kicking) {
    const feasible = (Math.max(0, runner.tank) / need) ** (1 / 3);
    const multiplier = plan.kickMultiplier * (blocked ? 0.5 : 1);
    pace = Math.min(1 + runner.kickMax * multiplier, Math.max(feasible, 0.86));
  } else {
    pace = fraction < 0.3 ? plan.initial : 1;
    if (runner.tank < need) {
      pace = Math.min(pace, Math.max(0.86, (Math.max(0, runner.tank) / need) ** (1 / 3)));
    } else if (plan.adaptiveCap && fraction >= 0.7 && runner.tank > need) {
      pace = Math.max(pace, Math.min(plan.adaptiveCap, (runner.tank / need) ** (1 / 3)));
    }
  }
  if (runner.tank <= 0) {
    pace = 0.86;
    runner.tired = true;
  }

  const speed = runner.cruise * pace * hillSpeed * phaseSpeed;
  if (runner.tank > 0) runner.tank -= k * consumption * pace ** 3 * step;
  runner.elapsed += step / speed;
  return pace;
}

/** @param {Runner} runner @param {number} fraction @param {number} grade @param {number} k
 * @param {number} remaining @param {number} step @param {boolean} draft @param {boolean} war @param {number} nearby @param {boolean} record
 * @returns {{detail: StepDetail, startedKick: boolean, startedBlock: boolean, becameTired: boolean} | undefined} */
function advance(runner, fraction, grade, k, remaining, step, draft, war, nearby, record) {
  const plan = runner.plan;
  const motion = motionAt(runner, phaseAt(fraction), grade, draft, war);
  const startedKick = fraction >= plan.kickAt && !runner.kicking;
  const startedBlock = startedKick && runner.blockDraw < Math.min(0.40, 0.08 * nearby);
  if (startedKick) runner.kicking = true;
  if (startedBlock) runner.blockedUntil = fraction + (1 - plan.kickAt) * 0.5;
  const blocked = fraction < runner.blockedUntil;
  const becameTired = runner.tank <= 0 && !runner.tired;
  const pace = move(runner, fraction, k, remaining, step, motion, runner.kicking, blocked);
  if (!record) return;
  return { detail: { grade, draft, war, blocked, kick: runner.kicking && pace > 1, tired: runner.tired,
    legRelative: runner.legRelative }, startedKick, startedBlock, becameTired };
}

/** @param {Runner[]} runners @param {Course} course @param {boolean} record */
function simulate(runners, course, record) {
  const order = runners.map((_, i) => i);
  const times = runners.map(() => 0);
  const previousRanks = runners.map(() => 0);
  const compare = (a, b) => runners[a].elapsed - runners[b].elapsed || a - b;
  const step = course.distanceM / STEPS;
  const k = 0.92 * 85 / course.distanceM;
  /** @type {Checkpoint[]} */
  const checkpoints = record ? [{ times: [...times], tank: runners.map(() => 100), order: [...order] }] : [];
  /** @type {RaceEvent[]} */
  const events = [];
  /** @type {StepDetail[][]} */
  const details = [];
  for (let j = 0; j < STEPS; j++) {
    const fraction = j / STEPS;
    const remaining = course.distanceM - j * step;
    const grade = gradeAt(course, fraction);
    for (let i = 0; i < runners.length; i++) times[i] = runners[i].elapsed;
    const previousLeader = order[0];
    const leaderTime = times[previousLeader];
    let frontCount = 0;
    if (j > 0 && fraction < 0.5) {
      for (let rank = 0; rank < order.length && times[order[rank]] - leaderTime <= 1; rank++) {
        if (runners[order[rank]].strategy === 'front') frontCount++;
      }
    }
    const row = record ? [] : null;
    for (let rank = 0; rank < order.length; rank++) {
      const index = order[rank];
      const runner = runners[index];
      const at = times[index];
      const draft = j > 0 && rank > 0 && at - times[order[rank - 1]] <= 1;
      const war = frontCount >= 2 && runner.strategy === 'front' && at - leaderTime <= 1;
      let nearby = 0;
      if (!runner.kicking && fraction >= runner.plan.kickAt) {
        for (let ahead = rank - 1; ahead >= 0 && at - times[order[ahead]] <= 3; ahead--) nearby++;
      }
      previousRanks[index] = rank;
      const state = advance(runner, fraction, grade, k, remaining, step, draft, war, nearby, record);
      if (row && state) {
        row[index] = state.detail;
        if (state.startedBlock) events.push({ step: j, index, type: 'blocked' });
        if (state.startedKick) events.push({ step: j, index, type: 'kick' });
        if (state.becameTired) events.push({ step: j, index, type: 'tired' });
      }
    }
    order.sort(compare);
    if (j > 0) {
      for (let rank = 0; rank < order.length; rank++) {
        const index = order[rank];
        const passed = previousRanks[index] - rank;
        if (passed <= 0) continue;
        runners[index].tank -= PASS_COST * passed;
        if (record) events.push({ step: j, index, type: 'pass', n: passed, end: true });
      }
      if (record && order[0] !== previousLeader) events.push({ step: j, index: order[0], type: 'lead', end: true });
    }
    if (row) {
      details.push(row);
      checkpoints.push({ times: runners.map((runner) => runner.elapsed),
        tank: runners.map((runner) => clamp(100 * runner.tank / runner.capacity, 0, 100)), order: [...order] });
    }
  }
  if (record) order.forEach((index) => events.push({ step: STEPS - 1, index, type: 'finish', end: true }));
  return { order, checkpoints, details, events };
}

/** @param {{entrants: Entrant[], course: string | Course, seed: number}} input */
function runRace(input, tune, record) {
  if (!input || !Array.isArray(input.entrants) || input.entrants.length < 2 || input.entrants.length > 9) {
    throw new RangeError('Race needs 2 to 9 entrants');
  }
  const { entrants, seed } = input;
  validateSeed(seed);
  const luck = luckOf(input);
  const rules = rulesOf(input);
  const { id, name, distanceM, kind } = resolveCourse(input.course);
  const course = { id, name, distanceM, kind };
  const ids = new Set();
  let perspective;
  const runners = Array.from(entrants, (entrant, index) => {
    const stats = validateEntrant(entrant);
    if (ids.has(entrant.id)) throw new RangeError('Duplicate entrant id');
    ids.add(entrant.id);
    if (entrant.isMe && perspective === undefined) perspective = index;
    const gear = statValues(gearBonus(entrant.gear).total);
    const plan = tune(planFor(rules[kind], entrant.strategy), entrant.strategy, stats, FIT_TUNING[rules.id]);
    return makeRunner(stats.map((value, i) => value + gear[i]), entrant.strategy, raceLuck(seed, entrant, luck), entrant.condition, plan, rules[kind]);
  });
  return { course, runners, perspective, ...simulate(runners, course, record) };
}

// Internal experiment path. It runs the same race without constructing a replay.
export function raceOrder(input, tune = tunePlan) {
  return runRace(input, tune, false).order;
}

/** @param {{entrants: Entrant[], course: string | Course, seed: number}} input */
export function battle(input) {
  const { course, runners, perspective, order, checkpoints, events, details } = runRace(input, tunePlan, true);
  const { entrants, seed } = input;
  const winnerTime = runners[order[0]].elapsed;
  /** @type {Place[]} */
  const places = order.map((index, rank) => ({
    rank: rank + 1, id: entrants[index].id, name: entrants[index].name,
    timeSec: runners[index].elapsed, gapSec: runners[index].elapsed - winnerTime, strategy: entrants[index].strategy,
  }));
  let withoutGear = null;
  if (perspective !== undefined && entrants[perspective].gear?.some((item) => item !== null)) {
    const unequipped = entrants.map((entrant, index) => index === perspective ? { ...entrant, gear: [] } : entrant);
    const comparison = runRace({ ...input, entrants: unequipped }, tunePlan, false);
    const timeSec = comparison.runners[perspective].elapsed;
    withoutGear = { rank: comparison.order.indexOf(perspective) + 1, timeSec,
      gapSec: timeSec - runners[perspective].elapsed };
  }
  return { version: VERSION, seed, course, places, withoutGear,
    decisive: decisiveSegment(perspective ?? order[0], course, checkpoints, details, events, runners),
    replay: makeReplay(entrants, course, checkpoints, events, seed) };
}

/**
 * 같은 판(같은 상대·같은 씨앗)을 내 몸이나 장비만 바꿔 다시 달린 결과. 재생 자료는 만들지 않는다.
 * "4주 전의 나였다면 N위", "이 신발이 없었다면 N위"에 쓴다.
 * @param {{entrants: Entrant[], course: string | Course, seed: number}} input
 * @param {{stats?: Stats, gear?: (import('./gear.js').Item | null)[]}} change
 */
export function battleWhatIf(input, change) {
  const me = Array.isArray(input?.entrants) ? input.entrants.findIndex((entrant) => entrant?.isMe) : -1;
  if (me < 0) throw new RangeError('What-if needs an isMe entrant');
  if (!change || typeof change !== 'object' || (change.stats === undefined && change.gear === undefined)) {
    throw new RangeError('What-if needs stats or gear');
  }
  const entrants = input.entrants.map((entrant, i) => i !== me ? entrant
    : { ...entrant, ...(change.stats === undefined ? {} : { stats: change.stats }), ...(change.gear === undefined ? {} : { gear: change.gear }) });
  const { runners, order } = runRace({ ...input, entrants }, tunePlan, false);
  return { rank: order.indexOf(me) + 1, timeSec: runners[me].elapsed };
}

/** @param {Stats} stats @param {Stats | undefined} gearTotal @param {string | Course} course */
export function expectedTime(stats, gearTotal, course, rules = DEFAULT_RULES) {
  const base = statValues(stats, 100);
  const gear = gearTotal === undefined ? zeros() : statValues(gearTotal, 1);
  if (sum(gear) > 2 + 1e-12) throw new RangeError('Gear bonus exceeds cap');
  const known = resolveCourse(course);
  const rule = rulesOf({ rules })[known.kind];
  return soloTime(base.map((value, i) => value + gear[i]), known, rule);
}

// 장비가 없는 성장 계산에서는 검증한 다섯 값을 세 코스가 함께 쓴다.
export function soloTime(values, known, rule = RULES[DEFAULT_RULES][known.kind]) {
  const runner = makeRunner(values, 'even', { noise: 0, blockDraw: 1 }, 50, planFor(rule, 'even'), rule);
  const step = known.distanceM / STEPS;
  const k = 0.92 * 85 / known.distanceM;
  let motion;
  let lastPhase;
  let lastGrade;
  for (let j = 0; j < STEPS; j++) {
    const fraction = j / STEPS;
    const grade = gradeAt(known, fraction);
    const phase = phaseAt(fraction);
    // 혼자 달리면 견제·바람막이·진로 방해가 없다. 경사와 구간이 같은 동안 보정값도 같다.
    if (phase !== lastPhase || grade !== lastGrade) {
      motion = motionAt(runner, phase, grade, false, false);
      lastGrade = grade;
      lastPhase = phase;
    }
    move(runner, fraction, k, known.distanceM - j * step, step, motion, fraction >= runner.plan.kickAt, false);
  }
  return runner.elapsed;
}

/** @param {Stats} stats @param {(import('./gear.js').Item | null)[]} items @param {string | Course} course */
export function gearTimeDelta(stats, items = [], course) {
  const withGear = expectedTime(stats, gearBonus(items).total, course);
  const bare = expectedTime(stats, undefined, course);
  const perItem = items.flatMap((item, index) => {
    if (item === null) return [];
    const remaining = items.filter((_, i) => i !== index);
    const withoutItem = expectedTime(stats, gearBonus(remaining).total, course);
    return [{ id: item.id, slot: item.slot, seconds: withoutItem - withGear }];
  });
  return { seconds: withGear - bare, perItem };
}
