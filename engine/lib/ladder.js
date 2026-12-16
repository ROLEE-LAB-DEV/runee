// 리그 칸(design/A4-성장모델.md 3장).
// 달리기 힘 = 장비를 뺀 몸으로 세 코스를 혼자 달린 예상 기록을, 같은 기록을 내는 "고른 몸"의 평균 점수로 바꿔 평균한 값.
// 칸 = 힘 10~50은 2점 폭, 50 위는 1.5점 폭. 네 칸이 한 리그, 리그 8개 위는 "정상".
import { COURSES, GEAR_CAP, GEAR_ORDER, STAT_KEYS, clamp, statObject, statValues, zeros } from './constants.js';
import { gearBonus } from './gear.js';
import { expectedTime, resolveCourse, soloTime } from './race.js';
import { seededRandom, validateSeed } from './rng.js';
import { FIT_TUNING, rankedStrategies } from './strategy.js';

/** @typedef {import('./constants.js').Stats} Stats */

const LOW = 10;            // 칸이 시작하는 힘
const WIDE = 2;            // 힘 50 아래의 칸 폭
const NARROW = 1.5;        // 힘 50 위의 칸 폭
const SPLIT = 50;
const WIDE_CELLS = (SPLIT - LOW) / WIDE;      // 20
const CELLS_PER_LEAGUE = 4;
const LEAGUES = 8;
const SUMMIT_CELL = LEAGUES * CELLS_PER_LEAGUE;   // 32 = 힘 68부터
export const CELL_BUFFER = 0.5;                   // 오늘의 상대는 아래 경계에서 이만큼 더 내려가야 바뀐다
export const ROSTER_SIZE = 10;
export const LINEUP_SIZE = 7;

// 고른 몸(다섯 능력치가 같음)의 수준 0~100에서 코스마다의 예상 기록. 처음 쓸 때 한 번 만든다.
let flatTimes;
function table() {
  if (!flatTimes) {
    flatTimes = COURSES.map((course) => Array.from({ length: 101 }, (_, level) =>
      expectedTime(statObject(Array(5).fill(level)), undefined, course)));
  }
  return flatTimes;
}

/** 그 기록을 내는 고른 몸의 수준(0~100). 기록은 수준이 오를수록 줄어든다. */
function levelFor(times, target) {
  if (target >= times[0]) return 0;
  if (target <= times[100]) return 100;
  let lo = 0;
  let hi = 100;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] > target) lo = mid;
    else hi = mid;
  }
  return lo + (times[lo] - target) / (times[lo] - times[hi]);
}

/** 코스마다 그 기록을 내는 고른 몸의 수준(장비 뺌). 평균이 달리기 힘이고, 평균과의 차이가 그 코스와 맞는 정도다(2026-12-13). @param {Stats} stats */
export function courseLevels(stats) {
  statValues(stats, 100);
  const times = table();
  return COURSES.map((course, i) => levelFor(times[i], expectedTime(stats, undefined, course)));
}

/** 달리기 힘. 장비는 넣지 않는다. @param {Stats} stats */
export function power(stats) {
  const levels = courseLevels(stats);
  return levels.reduce((total, level) => total + level, 0) / levels.length;
}

// 성장 계산에서 이미 순서가 정해진 다섯 값이다. 장비 0을 더하고 기존 reduce와 같은 코스 순으로 더한다.
export function growthPower(values) {
  if (!values.every((value) => Number.isFinite(value) && value >= 0 && value <= 100)) throw new RangeError('Invalid stats');
  const bare = values.map((value) => value + 0);
  const times = table();
  let total = 0;
  for (let i = 0; i < COURSES.length; i++) total += levelFor(times[i], soloTime(bare, COURSES[i]));
  return total / COURSES.length;
}

/** @param {number} cell */
export const cellLow = (cell) => cell < WIDE_CELLS ? LOW + WIDE * cell : SPLIT + NARROW * (cell - WIDE_CELLS);
/** @param {number} cell */
export const cellWidth = (cell) => cell < WIDE_CELLS ? WIDE : NARROW;

/** 그 힘이 들어가는 칸 번호(0부터). @param {number} value */
export function cellOf(value) {
  if (!Number.isFinite(value)) throw new RangeError('Invalid power');
  if (value < SPLIT) return Math.max(0, Math.floor((value - LOW) / WIDE + 1e-9));
  return WIDE_CELLS + Math.floor((value - SPLIT) / NARROW + 1e-9);
}

/** 오늘의 상대 칸: 위 경계에 닿으면 올라가고, 아래 경계에서 0.5점 더 내려가야 내려간다. */
export function nextOpponentCell(cell, value) {
  let next = cell;
  while (value >= cellLow(next + 1) - 1e-9) next++;
  while (next > 0 && value < cellLow(next) - CELL_BUFFER) next--;
  return next;
}

/**
 * 칸 번호 → 리그와 그 안의 자리.
 * step은 리그 안에서 "4 → 3 → 2 → 1"로 올라가는 번호, 정상에서는 1부터 위로 올라가는 번호다.
 * @param {number} cell
 */
export function leagueOf(cell) {
  if (!Number.isInteger(cell) || cell < 0) throw new RangeError('Invalid cell');
  const low = cellLow(cell);
  const summit = cell >= SUMMIT_CELL;
  return { cell, low, high: low + cellWidth(cell), summit,
    league: summit ? LEAGUES + 1 : Math.floor(cell / CELLS_PER_LEAGUE) + 1,
    step: summit ? cell - SUMMIT_CELL + 1 : CELLS_PER_LEAGUE - cell % CELLS_PER_LEAGUE };
}

/** 그 힘의 리그 정보와 다음 칸까지 남은 힘·강변 5km 기준 초(대략). @param {number} value */
export function ladderAt(value) {
  const info = leagueOf(cellOf(value));
  const river = table()[0];
  const timeAt = (level) => {
    const l = clamp(level, 0, 100);
    const i = Math.min(99, Math.floor(l));
    return river[i] + (river[i + 1] - river[i]) * (l - i);
  };
  return { ...info, power: value, toNext: info.high - value,
    toNextSeconds: Math.max(0, timeAt(value) - timeAt(info.high)) };
}

// ── 칸의 러너 열 명 ──
const FRONT = ['새벽', '달빛', '골목', '푸른', '은빛', '가을', '여울', '산들', '햇살', '별빛', '노을', '아침',
  '풀잎', '구름', '냇물', '솔밭', '잔디', '모래', '보리', '한낮', '개울', '들꽃', '오솔', '바람'];
const BACK = ['바람', '토끼', '제비', '솔', '걸음', '구름', '물결', '나무', '언덕', '참새', '이슬', '달이',
  '새', '발', '돌이', '길', '씨앗', '여우', '다람쥐', '고래', '나비', '별', '강', '마루'];
// 몸 모양: -1 고른 몸, 0 심폐, 1 지속력, 2 지구력, 3 스퍼트, 4 각력. 칸마다 한 칸씩 돌려 코스마다 강한 사람이 달라지게 한다.
const SHAPES = [-1, 2, 3, 0, 4, 1, -1, 3, 2, 4];
const TYPICAL = FIT_TUNING.v2.shape;
const SLOTS = {
  shoes: { max: 0.5, stats: ['tempo', 'sprint', 'legs'] },
  top: { max: 0.4, stats: ['endurance', 'tempo'] },
  accessory: { max: 0.3, stats: ['cardio'] },
  medal: { max: 0.2, stats: STAT_KEYS },
  tattoo: { max: 0.2, stats: STAT_KEYS },
  charm: { max: 0.2, stats: STAT_KEYS },
  pet: { max: 0.2, stats: STAT_KEYS },
};

/** 그 칸의 보통 장비 합계: 리그 1은 처음 지급, 2는 데일리, 3은 템포, 그 위는 첫 버전에서 닿는 값. */
export function typicalGear(cell) {
  const league = Math.floor(cell / CELLS_PER_LEAGUE) + 1;
  return league <= 1 ? 0.5 : league === 2 ? 0.9 : league === 3 ? 1.25 : league <= 5 ? 1.4 : 1.5;
}

function gearFor(stats, target) {
  const totals = statObject(zeros());
  const gear = [];
  let remaining = target;
  for (const slot of GEAR_ORDER) {
    if (remaining <= 1e-12) break;
    const { max, stats: allowed } = SLOTS[slot];
    const points = Math.round(Math.min(max, remaining) * 100) / 100;
    const key = [...allowed].sort((a, b) => stats[b] - stats[a] || totals[a] - totals[b])
      .find((stat) => totals[stat] + points <= GEAR_CAP.perStat);
    gear.push({ slot, bonus: { [key]: points } });
    totals[key] += points;
    remaining -= points;
  }
  return gear;
}

/** 모양을 지킨 채 달리기 힘이 target이 되게 다섯 능력치를 함께 올리거나 내린다. */
function tuneToPower(shape, target) {
  let lo = -60;
  let hi = 60;
  let best = shape;
  for (let i = 0; i < 24; i++) {
    const shift = (lo + hi) / 2;
    const candidate = statObject(shape.map((value) => clamp(Math.round((value + shift) * 10) / 10, 1, 100)));
    best = candidate;
    if (power(candidate) < target) lo = shift;
    else hi = shift;
  }
  return best;
}

const rosters = new Map();
/**
 * 칸마다 정해진 러너 열 명. 누구에게나 같은 러너다. battle의 entrants에 그대로 넣을 수 있다.
 * @param {number} cell
 */
export function cellRoster(cell) {
  if (!Number.isInteger(cell) || cell < 0 || cell > 200) throw new RangeError('Invalid cell');
  if (rosters.has(cell)) return rosters.get(cell).map((runner) => ({ ...runner, stats: { ...runner.stats }, gear: runner.gear.map((g) => ({ ...g })) }));
  const low = cellLow(cell);
  const width = cellWidth(cell);
  const used = { front: 0, even: 0, closer: 0 };
  const roster = Array.from({ length: ROSTER_SIZE }, (_, k) => {
    const random = seededRandom('cell|' + cell + '|' + k);
    const target = low + (k + 0.5) / ROSTER_SIZE * width;         // 칸의 폭에 고르게
    const focus = SHAPES[(k + cell) % SHAPES.length];
    const boost = 6 + 4 * random();
    // 바탕은 실제로 달려 쌓은 몸의 보통 비율(스퍼트가 조금 낮음, strategy.js FIT_TUNING.v2.shape). 2026-12-13부터.
    const shape = STAT_KEYS.map((_, i) => target * TYPICAL[i] + (focus < 0 ? 0 : i === focus ? boost : -boost / 4) + (random() - 0.5));
    const stats = tuneToPower(shape, target);
    const index = cell * ROSTER_SIZE + k;
    const a = index % FRONT.length;
    const b = (Math.floor(index / FRONT.length) + a * 5) % BACK.length;
    const strategy = rankedStrategies(statValues(stats)).find((plan) => used[plan] < 4);
    used[strategy]++;
    return { id: 'runner-' + cell + '-' + k, name: FRONT[a] + BACK[b], stats, gear: gearFor(stats, typicalGear(cell)),
      strategy, condition: 50, isMe: false, cell, spot: k };
  });
  rosters.set(cell, roster);
  return cellRoster(cell);
}

/**
 * 한 판에 나올 일곱 명. 라이벌은 늘 들어오고, 나머지는 칸의 아래·가운데·위에서 고르게 뽑는다.
 * @param {{cell: number, seed: number, rivalId?: string}} input
 */
export function pickLineup(input) {
  const { cell, seed, rivalId, settling = false } = input ?? {};
  validateSeed(seed);
  const roster = cellRoster(cell);
  const random = seededRandom(seed + '|lineup|' + cell);
  const rival = roster.find((runner) => runner.id === rivalId);
  if (settling && cell > 0) return settlingLineup(roster, cellRoster(cell - 1), rival, random);
  const rest = roster.filter((runner) => runner !== rival);
  const thirds = [rest.filter((r) => r.spot < 3), rest.filter((r) => r.spot >= 3 && r.spot < 7), rest.filter((r) => r.spot >= 7)];
  for (const group of thirds) {
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [group[i], group[j]] = [group[j], group[i]];
    }
  }
  // 아래 2 · 가운데 3 · 위 2 (라이벌이 있으면 그 자리가 속한 묶음에서 하나 덜 뽑는다)
  const quota = [2, 3, 2];
  if (rival) quota[rival.spot < 3 ? 0 : rival.spot < 7 ? 1 : 2]--;
  const picked = thirds.flatMap((group, i) => group.slice(0, quota[i]));
  return [...(rival ? [rival] : []), ...picked].sort((x, y) => x.spot - y.spot);
}

/** 승급 직후 몇 경기(SETTLING.battles)는 새 칸 아래쪽과 바로 아래 칸 위쪽에서 섞어 뽑는다(2026-12-12 할 일 ②). */
export const SETTLING = Object.freeze({ battles: 3, upper: 4, lower: 3 });

function shuffled(list, random) {
  const deck = [...list];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/**
 * 막 올라온 사람은 새 칸의 맨 아래에 서서 열 명 모두에게 예상 기록이 뒤진다. 그래서 첫 몇 경기는
 * 새 칸 아래쪽 다섯 자리에서 넷(라이벌 포함) + 바로 아래 칸 위쪽 네 자리에서 셋을 뽑는다. 여전히 넷은 나보다 앞이라 "도전"이고,
 * 리그·칸(peakPower, 내려가지 않음)은 그대로다.
 */
function settlingLineup(roster, below, rival, random) {
  const upper = shuffled(roster.filter((runner) => runner !== rival && runner.spot < 5), random)
    .slice(0, SETTLING.upper - (rival ? 1 : 0));
  const lower = shuffled(below.filter((runner) => runner.spot >= 6), random).slice(0, SETTLING.lower);
  return [...lower, ...(rival ? [rival] : []), ...upper].sort((x, y) => x.cell - y.cell || x.spot - y.spot);
}

/**
 * 그 코스에서 칸의 러너 열 명과 나의 예상 기록 비교(양쪽 장비 포함).
 * @param {{stats: Stats, gear?: (import('./gear.js').Item | null)[]}} me
 * @param {number} cell @param {string | import('./constants.js').Course} course
 */
export function cellStanding(me, cell, course) {
  const known = resolveCourse(course);
  const mine = expectedTime(me.stats, gearBonus(me.gear ?? []).total, known);
  const runners = cellRoster(cell).map((runner) => {
    const timeSec = expectedTime(runner.stats, gearBonus(runner.gear).total, known);
    return { id: runner.id, name: runner.name, spot: runner.spot, timeSec, gapSec: mine - timeSec };   // 양수면 내가 그만큼 뒤
  }).sort((x, y) => x.timeSec - y.timeSec);
  const ahead = runners.filter((runner) => runner.gapSec < 0).length;     // 내가 앞선 러너 수
  const next = runners.filter((runner) => runner.gapSec >= 0).at(-1) ?? null;   // 바로 앞 러너
  return { timeSec: mine, ahead, of: runners.length, next, runners };
}

export const LADDER = Object.freeze({ low: LOW, wide: WIDE, narrow: NARROW, split: SPLIT, cellsPerLeague: CELLS_PER_LEAGUE,
  leagues: LEAGUES, summitCell: SUMMIT_CELL, buffer: CELL_BUFFER });
