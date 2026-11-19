import { readFileSync, writeFileSync } from 'node:fs';
import { COURSES, STAT_KEYS, STRATEGIES, describeStrategy, makeOpponents } from '../../engine/index.js';
import { raceOrder } from '../../engine/lib/race.js';
import { seededRandom } from '../../engine/lib/rng.js';
import { clamp, sum } from '../../engine/lib/constants.js';
import { STRATEGY_TUNING, strategyFit, tunePlan } from '../../engine/lib/strategy.js';

const plans = STRATEGIES.map(({ id }) => id);
const shapes = [['균형', -1], ['지구력', 2], ['스퍼트', 3], ['심폐', 0], ['각력', 4], ['지속력', 1]];
const candidates = [
  { id: 'base', mode: 'base', strength: 0 },
  ...[0.3, 0.45, 0.6].map((strength, i) => ({ id: 'phase-' + (i + 1), mode: 'phase', strength })),
  ...[0.001, 0.002, 0.003].map((strength, i) => ({ id: 'effort-' + (i + 1), mode: 'effort', strength })),
  ...[
    [0.0014, 0.0012, 0.0028, 0.0029, 0.0042],
    [0.0014, 0.0008, 0.0024, 0.0025, 0.0037],
    [0.0014, 0.0010, 0.0022, 0.00235, 0.0035],
    [0.0014, 0.0006, 0.0022, 0.00225, 0.0038],
    [0.0014, 0.0004, 0.0021, 0.0024, 0.0040],
    [0.0014, 0.0004, 0.0019, 0.0024, 0.0037],
    [0.0014, 0.0008, 0.0020, 0.0021, 0.0035],
  ].map(([strength, penalty, front, even, closer], i) => ({
    id: 'fit-' + (i + 1), mode: 'fit', strength, penalty, caps: { front, even, closer },
  })),
];
const quick = process.argv.includes('--quick');
const selection = process.argv.find((option) => option.startsWith('--cases='))?.slice(8).split(',');
const sample = quick ? { practice: 220, same: 400, mixed: 650, gear: 400 } :
  { practice: 800, same: 1400, mixed: 2600, gear: 3200 };
const salt = quick ? 'screen-20261118' : 'check-20261118';
const seedRng = (...parts) => seededRandom([salt, ...parts].join('|'));
const newSeed = (random) => Math.floor(random() * 2 ** 32) * 2 ** 21 + Math.floor(random() * 2 ** 21);
const tally = () => ({ front: 0, even: 0, closer: 0 });
const addCounts = (first, second) => Object.fromEntries(plans.map((plan) => [plan, first[plan] + second[plan]]));
const rates = (wins, n) => Object.fromEntries(plans.map((plan) => [plan, wins[plan] / n]));
const peak = (row) => Math.max(...Object.values(row));
const pick = (items, random) => items[Math.floor(random() * items.length)];

function planFor({ mode, strength, ...tuning }) {
  if (mode === 'base') return (plan) => plan;
  if (mode === 'fit') {
    const settings = { strength, ...tuning };
    return (plan, strategy, stats) => tunePlan(plan, strategy, stats, settings);
  }
  if (mode === 'effort') {
    return (plan, strategy, stats) => {
      const change = clamp(strength * strategyFit(stats)[strategy], -0.03, 0.03);
      if (strategy === 'front') return { ...plan, initial: plan.initial + change };
      if (strategy === 'even') return { ...plan, adaptiveCap: plan.adaptiveCap + change };
      return { ...plan, kickMultiplier: plan.kickMultiplier * (1 + 30 * change) };
    };
  }
  return (plan, strategy, stats) => {
    const [cardio, , endurance, sprint, legs] = stats;
    const average = sum(stats) / stats.length;
    const raw = { front: 0.375 * (0.7 * cardio + 0.3 * legs - average),
      even: 0.25 * (endurance - average), closer: 0.625 * (0.7 * sprint + 0.3 * legs - average) };
    return { ...plan, phaseBonus: strength * raw[strategy] / 100 };
  };
}

function statsFor(shape, average, boost) {
  const focus = shape[1];
  return Object.fromEntries(STAT_KEYS.map((key, i) => [
    key, average + (focus < 0 ? 0 : i === focus ? boost : -boost / 4),
  ]));
}

function runner(id, stats, strategy = 'even', condition = 50) {
  return { id, name: id, stats, strategy, condition };
}

function practiceFields() {
  const cells = [];
  for (const { id: course } of COURSES) {
    for (const shape of shapes.slice(0, 5)) {
      for (const average of [25, 45]) {
        // Same five bodies as app/game/tools/strategy-table.mjs.
        const me = { ...runner('me', statsFor(shape, average, 8)), isMe: true };
        const recommended = describeStrategy(me.stats, course).suggested;
        const random = seedRng('practice', course, shape[0], average);
        const bots = tally();
        let maxBotsInRace = 0;
        const fields = Array.from({ length: sample.practice }, () => {
          const seed = newSeed(random);
          const opponents = makeOpponents({ me, course, seed });
          const perRace = tally();
          for (const { strategy } of opponents) {
            perRace[strategy]++;
            bots[strategy]++;
          }
          maxBotsInRace = Math.max(maxBotsInRace, peak(perRace));
          return { seed, course, entrants: [me, ...opponents] };
        });
        cells.push({ course, shape: shape[0], average, recommended, fields, bots, maxBotsInRace });
      }
    }
  }
  return cells;
}

function measurePractice(cells, tune) {
  return cells.map(({ fields, bots, maxBotsInRace, ...cell }) => {
    const wins = tally();
    const ranks = tally();
    let changed = 0;
    for (const field of fields) {
      const rank = plans.map((strategy) => {
        const entrants = [{ ...field.entrants[0], strategy }, ...field.entrants.slice(1)];
        const place = 1 + raceOrder({ ...field, entrants }, tune).indexOf(0);
        wins[strategy] += Number(place === 1);
        ranks[strategy] += place;
        return place;
      });
      changed += Number(rank[0] !== rank[1] || rank[0] !== rank[2]);
    }
    const n = fields.length;
    return { ...cell, wins, n, changed, rates: rates(wins, n), averageRank: rates(ranks, n) };
  });
}

function pairPractice(rows) {
  const paired = [];
  for (let i = 0; i < rows.length; i += 2) {
    const [low, high] = rows.slice(i, i + 2);
    const { course, shape, recommended } = low;
    const wins = addCounts(low.wins, high.wins);
    const n = low.n + high.n;
    const gap = (2 * wins[recommended] - plans.filter((plan) => plan !== recommended)
      .reduce((total, plan) => total + wins[plan], 0)) / (2 * n);
    paired.push({ course, shape, recommended, n, wins, rates: rates(wins, n), gap });
  }
  return paired;
}

function measureSame(tune) {
  return COURSES.flatMap(({ id: course }) => shapes.map((shape) => {
    const stats = statsFor(shape, 40, 14);
    const entrants = Array.from({ length: 9 }, (_, i) => runner('lane-' + i, stats, plans[i % 3]));
    const random = seedRng('same', course, shape[0]);
    const wins = tally();
    for (let i = 0; i < sample.same; i++) {
      const [winner] = raceOrder({ course, seed: newSeed(random), entrants }, tune);
      wins[entrants[winner].strategy]++;
    }
    return { course, shape: shape[0], n: sample.same, wins, rates: rates(wins, sample.same) };
  }));
}

function measureMixed(tune) {
  return COURSES.map(({ id: course }) => {
    const random = seedRng('mixed', course);
    const wins = tally();
    const entries = tally();
    for (let i = 0; i < sample.mixed; i++) {
      const entrants = Array.from({ length: 8 }, (_, lane) => {
        const stats = statsFor(pick(shapes, random), 37 + 6 * random(), 14);
        return runner('lane-' + lane, stats, pick(plans, random));
      });
      for (const { strategy } of entrants) entries[strategy]++;
      const [winner] = raceOrder({ course, seed: newSeed(random), entrants }, tune);
      wins[entrants[winner].strategy]++;
    }
    const winPerEntry = Object.fromEntries(plans.map((plan) => [plan, wins[plan] / entries[plan]]));
    return { course, n: sample.mixed, wins, entries, winPerEntry };
  });
}

const e4 = JSON.parse(readFileSync(new URL('results/E4.json', import.meta.url)));
const gearCases = e4.repeats.filter((row) => row.fieldSize === 8 && row.budget === 2)
  .sort((a, b) => b.rate - a.rate);
function measureGear(tune) {
  return gearCases.map(({ amount, type, course, strategy, condition, bonus, rate: oldRate }, index) => {
    const stats = statsFor(shapes.find(([shape]) => shape === type), amount, 14);
    const random = seedRng('gear', index);
    const pairCounts = [0, 0, 0];
    for (let i = 0; i < sample.gear / 2; i++) {
      const seed = newSeed(random);
      const entrants = Array.from({ length: 8 }, (_, lane) =>
        runner('twin-lane-' + lane, stats, lane < 2 ? strategy : pick(plans, random), condition));
      const gear = [{ slot: 'shoes', bonus }];
      const first = raceOrder({ course, seed, entrants: [{ ...entrants[0], gear }, ...entrants.slice(1)] }, tune);
      const second = raceOrder({ course, seed, entrants: [{ ...entrants[1], gear }, entrants[0], ...entrants.slice(2)] }, tune);
      pairCounts[Number(first.indexOf(0) < first.indexOf(1)) + Number(second.indexOf(0) < second.indexOf(1))]++;
    }
    const wins = pairCounts[1] + 2 * pairCounts[2];
    const rate = wins / sample.gear;
    const pairs = sample.gear / 2;
    const variance = (0.25 * pairCounts[1] + pairCounts[2] - pairs * rate ** 2) / (pairs - 1);
    const margin = 1.96 * Math.sqrt(variance / pairs);
    return { amount, type, course, strategy, condition, bonus, oldRate, wins, rate, n: sample.gear,
      pairCounts, ci95: [rate - margin, rate + margin] };
  });
}

function evaluate(cells, tuning) {
  const tune = planFor(tuning);
  const practice = measurePractice(cells, tune);
  const pooled = pairPractice(practice);
  const same = measureSame(tune);
  const mixed = measureMixed(tune);
  const gear = measureGear(tune);
  const fitCells = pooled.filter((cell) => cell.gap >= 0.04).length;
  const fitByAverage = Object.fromEntries([25, 45].map((average) => {
    const count = practice.filter((cell) => cell.average === average &&
      (3 * cell.wins[cell.recommended] - Object.values(cell.wins).reduce((a, b) => a + b)) >= 0.08 * cell.n).length;
    return [average, count];
  }));
  const practicePeak = Math.max(...practice.map((cell) => peak(cell.rates)));
  const samePeak = Math.max(...same.map((cell) => peak(cell.rates)));
  const mixedRates = mixed.flatMap((cell) => Object.values(cell.winPerEntry));
  const mixedMin = Math.min(...mixedRates);
  const mixedMax = Math.max(...mixedRates);
  const gearPeak = Math.max(...gear.map((cell) => cell.rate));
  const pass = { practice: fitCells >= 10 && practicePeak <= 0.30, same: samePeak <= 0.55,
    mixed: mixedMin >= 0.10 && mixedMax <= 0.15, gear: gearPeak <= 0.65 };
  return { tuning, summary: { fitCells, fitByAverage, practicePeak, samePeak, mixedMin, mixedMax, gearPeak, pass },
    practice, pooled, same, mixed, gear };
}

const requested = candidates.filter(({ id }) => !selection || selection.includes(id));
if (!requested.length) throw new Error('No matching candidates');

if (process.argv.includes('--nine-only')) {
  for (const tuning of requested) {
    const [top] = measureSame(planFor(tuning)).sort((a, b) => peak(b.rates) - peak(a.rates));
    console.log(tuning.id, JSON.stringify(top));
  }
  process.exit(0);
}

const cells = practiceFields();
console.error('연습 상대 생성 완료');
const evaluated = requested.map((tuning) => {
  const result = evaluate(cells, tuning);
  console.error(tuning.id, JSON.stringify(result.summary));
  if (quick && tuning.mode === 'fit') {
    console.error('  8명 격차', result.pooled.map((row) => (100 * row.gap).toFixed(1)).join(' '));
    console.error('  9명 최고', result.same.sort((a, b) => peak(b.rates) - peak(a.rates)).slice(0, 3)
      .map(({ course, shape, rates }) => [course, shape, rates]));
  }
  return result;
});
const botDistribution = [];
for (let i = 0; i < cells.length; i += 2) {
  const [low, high] = cells.slice(i, i + 2);
  const { course, shape } = low;
  const counts = addCounts(low.bots, high.bots);
  const races = low.fields.length + high.fields.length;
  const entries = 7 * races;
  botDistribution.push({ course, shape, counts, entries, races, rates: rates(counts, entries) });
}
const result = { salt, sample, botDistribution, maxBotsInRace: Math.max(...cells.map((cell) => cell.maxBotsInRace)),
  candidates: evaluated };

if (!quick && !selection) {
  const { strength, penalty, caps } = STRATEGY_TUNING;
  const selected = candidates.find((candidate) => candidate.mode === 'fit' &&
    candidate.strength === strength && candidate.penalty === penalty &&
    plans.every((plan) => candidate.caps[plan] === caps[plan]));
  if (!selected) throw new Error('Engine tuning is missing from the experiment grid');
  writeFileSync(new URL('results/strategy_depth.json', import.meta.url),
    JSON.stringify({ selected: selected.id, ...result }, null, 2) + '\n');
}
