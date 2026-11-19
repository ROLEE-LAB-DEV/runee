import { GEAR_CAP, GEAR_ORDER, PRACTICE_RANGE, STAT_KEYS, clamp, statObject, statValues, sum, zeros } from './constants.js';
import { gearBonus } from './gear.js';
import { expectedTime, resolveCourse, validateEntrant } from './race.js';
import { seededRandom, validateSeed } from './rng.js';
import { rankedStrategies } from './strategy.js';

const NAMES = ['새벽바람', '달빛토끼', '골목제비', '푸른솔', '은빛발걸음', '가을구름',
  '여울물결', '산들바람', '햇살나무', '별빛언덕', '노을참새', '아침이슬',
  '풀잎걸음', '구름발', '냇물달이', '솔방울발', '잔디새', '모래발자국',
  '보리구름', '한낮바람', '개울돌이', '조약돌발', '들꽃길', '오솔달',
  '달맞이새', '산모퉁이', '바람씨앗', '빗방울발'];
const SHAPES = [-1, 2, 3, 0, 4]; // Balanced, endurance, sprint, cardio, legs.
const STRATEGY_LIMIT = 3;
const GEAR_SLOTS = {
  shoes: { max: 0.5, stats: ['tempo', 'sprint', 'legs'] },
  top: { max: 0.4, stats: ['endurance', 'tempo'] },
  accessory: { max: 0.3, stats: ['cardio'] },
  medal: { max: 0.2, stats: STAT_KEYS },
  tattoo: { max: 0.2, stats: STAT_KEYS },
  charm: { max: 0.2, stats: STAT_KEYS },
  pet: { max: 0.2, stats: STAT_KEYS },
};

function practiceGear(stats, target) {
  const totals = statObject(zeros());
  const gear = [];
  let remaining = target;
  for (const slot of GEAR_ORDER) {
    if (remaining <= 1e-12) break;
    const { max, stats: allowed } = GEAR_SLOTS[slot];
    const points = Math.min(max, remaining);
    const key = [...allowed].sort((a, b) => stats[b] - stats[a] || totals[a] - totals[b])
      .find((stat) => totals[stat] + points <= GEAR_CAP.perStat);
    gear.push({ slot, bonus: { [key]: points } });
    totals[key] += points;
    remaining -= points;
  }
  return gear;
}

function shuffledShapes(random) {
  const deck = [...SHAPES];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** @param {number[]} stats @param {import('./constants.js').Course} course @param {number} target @param {number} minimum */
function tuneStats(stats, course, target, minimum) {
  let lower = -112;
  let upper = 112;
  let closest;
  let error = Infinity;
  for (let i = 0; i < 20; i++) {
    const shift = (lower + upper) / 2;
    const candidate = statObject(stats.map((value) => clamp(value + shift, minimum, 100)));
    const difference = expectedTime(candidate, undefined, course) - target;
    if (Math.abs(difference) < error) {
      error = Math.abs(difference);
      closest = candidate;
    }
    if (difference > 0) lower = shift;
    else upper = shift;
  }
  return closest;
}

/** @param {{me: import('./race.js').Entrant, course: string | import('./constants.js').Course, seed: number, count?: number}} input */
export function makeOpponents(input) {
  const { me, seed, count = 7 } = input ?? {};
  if (!Number.isInteger(count) || count < 0 || count > 8) throw new RangeError('Invalid opponent count');
  validateSeed(seed);
  const course = resolveCourse(input?.course);
  const base = validateEntrant(me);
  const average = sum(base) / base.length;
  const minimum = Math.min(10, ...base);
  const myTime = expectedTime(me.stats, undefined, course);
  const myGear = gearBonus(me.gear).sum;
  const minGear = Math.max(0, myGear - 0.3);
  const maxGear = Math.min(GEAR_CAP.total, myGear + 0.3);
  const names = NAMES.filter((name) => name !== me.name && '연습 ' + name !== me.name);
  const shapeRandom = seededRandom(seed + '|opponent-shapes');
  const shapes = [...shuffledShapes(shapeRandom), ...shuffledShapes(shapeRandom)];
  const assigned = { front: 0, even: 0, closer: 0 };
  let number = 1;
  return Array.from({ length: count }, (_, i) => {
    if ('bot-' + number === me.id) number++;
    const id = 'bot-' + number++;
    const random = seededRandom(seed + '|opponent|' + id);
    const name = '연습 ' + names.splice(Math.floor(random() * names.length), 1)[0];
    const focus = shapes[i];
    const boost = 8 + 4 * random();
    const shaped = base.map((_, index) => average + (focus === -1 ? 0 : index === focus ? boost : -boost / 4));
    const power = random();
    const target = myTime * (1 - PRACTICE_RANGE + 2 * PRACTICE_RANGE * random());
    const stats = tuneStats(shaped, course, target, minimum);
    const gear = practiceGear(stats, minGear + (maxGear - minGear) * power);
    const strategy = rankedStrategies(statValues(stats)).find((plan) => assigned[plan] < STRATEGY_LIMIT);
    assigned[strategy]++;
    return { id, name, stats, gear, strategy, condition: 50, isMe: false };
  });
}
