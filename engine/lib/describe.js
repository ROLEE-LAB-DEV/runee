import { COURSES, statValues, sum } from './constants.js';
import { courseLevels } from './ladder.js';
import { gradeAt, resolveCourse } from './race.js';
import { FIT_TUNING, rankedStrategies } from './strategy.js';
import { FORECAST } from './forecast.js';

/** @typedef {import('./race.js').Place} Place */
/** @typedef {{places: Place[], course: {id: string, name: string}, official?: boolean}} Result */

/** @param {import('./constants.js').Stats} stats @param {string | import('./constants.js').Course} course */
export function describeStrategy(stats, course) {
  resolveCourse(course);
  const values = statValues(stats, 100);
  const [suggested] = rankedStrategies(values);
  const reasons = {
    front: '심폐력과 각력을 살려 초반에 앞자리를 잡기 좋아요.',
    even: values[2] > sum(values) / values.length + 1e-9
      ? '지구력을 살려 후반에도 속도를 유지하기 좋아요.'
      : '고르게 달리다가 후반에 남은 힘을 쓰기 좋아요.',
    closer: '스퍼트와 각력을 살려 막판에 치고 나가기 좋아요.',
  };
  return { suggested, why: reasons[suggested] };
}

/**
 * 코스 상성(2026-12-13, briefs/개발-상성-다시맞추기.md). 강변은 스퍼트·지속력, 언덕은 각력, 10km는 지구력이 빛난다(race.js RULES.v2).
 * 내 몸이 코스마다 "같은 기록을 내는 고른 몸"으로 몇 점짜리인지(courseLevels)를 평균과 견준 값에서, 같은 평균의 "보통 몸"(실제로 달려 쌓은
 * 몸의 보통 비율, 리그 상대의 바탕)이 갖는 값을 뺀다. 리그 상대보다 이 코스에서 얼마나 유리한지다.
 * MATCHUP.margin(점) 넘게 높으면 잘 맞음, 그만큼 낮으면 힘듦. 0.1점은 칸 안 상대 한 명 사이(0.2점)의 절반쯤이다.
 * (sim/a4/s23-matchup.mjs --real: 느리게 많이 달린 몸은 10km, 빠르게 짧게는 강변, 언덕은 언덕 코스에서 0.1~0.4점 높다.)
 */
export const MATCHUP = Object.freeze({ margin: 0.1 });
function edgesOf(stats) {
  const levels = courseLevels(stats);
  const mean = levels.reduce((total, level) => total + level, 0) / levels.length;
  return levels.map((level) => level - mean);
}
const COURSE_EDGE = {
  'river-5k': { stats: ['sprint', 'tempo'], line: '평평하고 짧아서 스퍼트와 지속력이 좋은 러너가 유리해요.', short: '이 코스는 스퍼트와 지속력이 좋은 러너가 유리해요.' },
  'hill-5k': { stats: ['legs'], line: '가운데 오르막이 길어서 각력이 센 러너가 유리해요.', short: '이 코스는 각력이 센 러너가 유리해요.' },
  'final-hill-10k': { stats: ['endurance'], line: '거리가 길어서 지구력이 좋은 러너가 유리해요.', short: '이 코스는 지구력이 좋은 러너가 유리해요.' },
};
const COURSE_STAT_KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const FIT_LINE = { good: '내 러너와 잘 맞는 코스예요.', even: '내 러너에겐 무난한 코스예요.' };

/**
 * @param {import('./constants.js').Stats} stats 장비를 뺀 몸 @param {string | import('./constants.js').Course} course
 * @returns {{course: string, favored: string[], fit: 'good' | 'even' | 'bad', edge: number, best: string, bestName: string, line: string, mine: string, tip: string | null}}
 */
export function courseFit(stats, course) {
  const known = resolveCourse(course);
  const values = statValues(stats, 100);
  const average = sum(values) / values.length;
  const typical = Object.fromEntries(COURSE_STAT_KEYS.map((key, i) => [key, Math.min(100, average * FIT_TUNING.v2.shape[i])]));
  const own = edgesOf(stats);
  const base = edgesOf(typical);
  const edges = COURSES.map((option, i) => ({ id: option.id, name: option.name, edge: own[i] - base[i] }));
  const here = edges.find(({ id }) => id === known.id);
  const best = edges.reduce((a, b) => b.edge > a.edge + 1e-9 ? b : a);
  const fit = here.edge >= MATCHUP.margin ? 'good' : here.edge <= -MATCHUP.margin ? 'bad' : 'even';
  const edge = COURSE_EDGE[known.id];
  const mine = fit === 'bad' ? '내 러너에겐 조금 힘든 코스예요. ' + best.name + '가 더 잘 맞아요.' : FIT_LINE[fit];
  return { course: known.id, favored: edge.stats, fit, edge: here.edge, best: best.id, bestName: best.name, line: edge.line, mine,
    tip: fit === 'bad' ? edge.short + ' 내 러너에겐 ' + best.name + '가 더 잘 맞아요.' : null };
}

const LINEUP_WHY = {
  front: '이번 상대들과는 처음부터 앞자리를 잡을 때 순위가 가장 좋았어요.',
  even: '이번 상대들과는 고르게 달릴 때 순위가 가장 좋았어요.',
  closer: '이번 상대들과는 힘을 아꼈다가 막판에 치고 나갈 때 순위가 가장 좋았어요.',
};

/**
 * 출전 화면·작전 화면의 추천 작전(2026-12-12). 이번 상대 일곱 명과 미리 달려 본 예상(battleForecast)에서 평균 순위가 가장 좋은 작전.
 * 능력치로 고른 작전(describeStrategy)과 평균 순위가 FORECAST.tie 안이면 능력치 쪽을 그대로 둔다(이유 문구가 더 쉽다).
 * 결과 화면의 "다음 작전"(nextTip)도 같은 값을 받아 쓰므로, 추천을 따른 사람에게 다른 작전을 권하지 않는다.
 * @param {{plans: Record<string, {mean: number, low: number, high: number}>}} forecast
 * @param {import('./constants.js').Stats} stats @param {string | import('./constants.js').Course} course
 */
export function planAdvice(forecast, stats, course) {
  const plans = forecast?.plans;
  const ids = Object.keys(plans ?? {}).filter((id) => PLAN_NAMES[id] && Number.isFinite(plans[id]?.mean));
  if (!ids.length) throw new RangeError('Invalid forecast');
  const fit = describeStrategy(stats, course);
  const best = ids.reduce((a, b) => plans[b].mean < plans[a].mean - 1e-9 ? b : a);
  const keep = plans[fit.suggested] && plans[fit.suggested].mean <= plans[best].mean + FORECAST.tie;
  const suggested = keep ? fit.suggested : best;
  return { suggested, why: keep ? fit.why : LINEUP_WHY[best], source: keep ? 'fit' : 'lineup',
    low: plans[suggested].low, high: plans[suggested].high, plans };
}

/** @param {Result} result @param {string} meId */
function findPlace(result, meId) {
  if (!Array.isArray(result?.places) || !result.course?.id || typeof result.course.name !== 'string') {
    throw new RangeError('Invalid battle result');
  }
  return result.places.find((place) => place?.id === meId);
}

const PLAN_NAMES = { front: '앞에서 끌기', even: '내 페이스', closer: '막판 스퍼트' };

function lostPlaceAtEnd(frames, id, finishRank, distanceM) {
  const index = frames?.[0]?.order.indexOf(id) ?? -1;
  if (index < 0) return false;
  const start = frames.find(({ distM }) => distM[index] >= distanceM * 0.8);
  const rank = (start?.order.indexOf(id) ?? -1) + 1;
  return rank > 0 && rank < finishRank;
}

const rangeText = ({ low, high }) => low === high ? low + '위' : low + '~' + high + '위';

/**
 * 결과 화면의 "다음 작전" 한 줄.
 * advice(planAdvice의 값)를 주면(2026-12-12): 작전은 출전 화면 추천과 같은 판단에서만 권하고, 추천보다 확실히 나빴던 작전을 썼을 때만 바꾸라고 한다.
 * recent(지난 결과들의 tip key, 오래된 것부터)를 주면 같은 말이 세 번 이어지지 않게 다음 후보로 넘긴다.
 * advice가 없으면 예전 규칙(능력치 추천 → 오르막 → 막판)을 그대로 쓴다.
 */
export function nextTip({ result, meId, stats, course, strategy, advice, recent }) {
  const place = findPlace(result, meId);
  if (!place || place.rank === 1) return null;
  if (advice?.plans?.[advice.suggested]) return advisedTip({ result, meId, place, course, strategy, advice, recent, stats });

  const known = resolveCourse(course);
  const { suggested } = describeStrategy(stats, known);
  if (strategy !== suggested) {
    return { key: 'strategy', text: '이 코스에서는 ' + PLAN_NAMES[suggested] + ' 작전도 맞을 수 있어요.' };
  }

  const decisive = result.decisive;
  if (decisive) {
    const start = decisive.fromM / known.distanceM;
    const end = decisive.toM / known.distanceM;
    const uphill = Array.from({ length: 100 }, (_, step) => step / 100)
      .some((progress) => progress >= start && progress < end && gradeAt(known, progress) > 0);
    if (uphill) return { key: 'hill', text: '오르막이 많은 코스에선 각력이 빛나요.' };
  }
  if (strategy !== 'closer' && (decisive?.segment === 'final' ||
      lostPlaceAtEnd(result.replay?.frames, meId, place.rank, known.distanceM))) {
    return { key: 'late', text: '막판 스퍼트 작전이면 끝에서 힘을 더 쓸 수 있어요.' };
  }
  return { key: 'course', text: '다른 코스도 골라 봐요.' };
}

function uphillIn(known, decisive) {
  if (!decisive) return false;
  const start = decisive.fromM / known.distanceM;
  const end = decisive.toM / known.distanceM;
  return Array.from({ length: 100 }, (_, step) => step / 100)
    .some((progress) => progress >= start && progress < end && gradeAt(known, progress) > 0);
}

function advisedTip({ result, meId, place, course, strategy, advice, recent, stats }) {
  const known = resolveCourse(course);
  const { plans, suggested } = advice;
  const used = plans[strategy];
  const candidates = [];
  if (strategy !== suggested && (!used || plans[suggested].mean + FORECAST.tie < used.mean)) {
    candidates.push({ key: 'strategy', plan: suggested,
      text: '이번 상대들에겐 ' + PLAN_NAMES[suggested] + ' 작전이 더 맞았어요. 그 작전이면 보통 ' + rangeText(plans[suggested]) + '쯤 해요.' });
  }
  if (used && place.rank > used.high) {
    candidates.push({ key: 'luck', text: '이번엔 운이 따르지 않았어요. 이 상대들과는 보통 ' + rangeText(used) + '쯤 해요.' });
  }
  // 코스가 내 몸과 안 맞았으면 그것부터(상성, 2026-12-13). 다음 판에 코스를 바꿔 볼 수 있게 더 맞는 코스를 말한다
  const fit = stats ? courseFit(stats, known) : null;
  if (fit?.tip) candidates.push({ key: 'matchup', text: fit.tip });
  // 승부가 갈린 구간(결과 화면의 "진 이유" 줄)과 같은 곳을 말한다. 능력치 이야기만 하고 작전은 바꾸라 하지 않는다
  const segment = result.decisive?.segment;
  if (uphillIn(known, result.decisive)) candidates.push({ key: 'hill', text: '오르막이 많은 코스에선 각력이 빛나요.' });
  if (segment === 'final' || (!segment && lostPlaceAtEnd(result.replay?.frames, meId, place.rank, known.distanceM))) {
    candidates.push({ key: 'late', text: '막판에 밀렸어요. 스퍼트와 각력이 오르면 끝에서 버티기 쉬워요.' });
  } else if (segment === 'start' || segment === 'early') {
    candidates.push({ key: 'early', text: '초반에 벌어졌어요. 심폐력과 각력이 오르면 앞자리를 잡기 쉬워요.' });
  } else if (segment === 'middle' || segment === 'late') {
    candidates.push({ key: 'middle', text: '중반에 벌어졌어요. 지속력과 지구력이 오르면 속도를 이어 가기 쉬워요.' });
  }
  candidates.push({ key: 'course', text: '다른 코스도 골라 봐요.' });
  const last = Array.isArray(recent) ? recent.slice(-2) : [];
  const repeated = (key) => last.length === 2 && last.every((previous) => previous === key);
  return candidates.find((tip) => !repeated(tip.key)) ?? candidates[0];
}

/**
 * 대결 땀방울(2026-12-12 사용자 결정, briefs/결정-2026-12-12-경제.md): 한국 시간 월~일 한 주에 첫 공식 판 세 번만 5씩(주 15).
 * 순위별 차등과 셋째 판 보너스는 없다. 최근 7일 안에 도장 날이 있을 때만 붙는다(officialEntry). 공식 대결 자체는 늘 열려 있고
 * 메달·칭호·기록은 땀방울과 상관없이 남는다(원칙 9-1).
 */
export const BATTLE_SWEAT = Object.freeze({ perBattle: 5, perWeek: 3 });

/**
 * @param {{result: Result, meId: string, todayCount: number, history?: Result[], weekOfficial?: number, weekPaid?: number, ranRecently?: boolean}} input
 *   weekOfficial: 이번 주(한국 시간 월~일)에 이미 치른 공식 판 수. 땀방울은 그 주 첫 공식 세 판에만 붙는다. 안 달린 채 치른 판도
 *   세 판에 든다(2026-12-17 대표 결정 ㉯: 나중에 달려도 넷째 판부터는 0). 없으면 weekPaid를 그 값으로 쓴다(엔진 3.3까지의 호출).
 *   weekPaid: 이번 주에 땀방울을 받은 공식 판 수(돌려줄 때 받은 판만큼 더한다). ranRecently: 오늘을 넣어 최근 7일 안에 도장 날이 있는가
 */
export function battleReward(input) {
  const { result, meId, todayCount, history = [], weekPaid = 0, ranRecently = true } = input ?? {};
  const weekOfficial = input?.weekOfficial ?? weekPaid;
  if (typeof meId !== 'string' || !meId || !Number.isSafeInteger(todayCount) || todayCount < 0 || !Array.isArray(history)
    || !Number.isSafeInteger(weekPaid) || weekPaid < 0 || !Number.isSafeInteger(weekOfficial) || weekOfficial < 0
    || typeof ranRecently !== 'boolean') {
    throw new RangeError('Invalid reward input');
  }
  const place = findPlace(result, meId);
  if (!place || !Number.isInteger(place.rank) || place.rank < 1 || place.rank > 9) throw new RangeError('Invalid reward rank');
  if (todayCount >= 3 || result.official === false) {
    return { sweat: 0, items: [], title: null, keepsake: null, official: false,
      bonus: {}, breakdown: { weekly: 0 }, sweatNote: null, weekPaid, weekOfficial };
  }

  let completions = 0;
  let wins = 0;
  let courseWins = 0;
  for (const past of history) {
    if (past?.official === false) continue;
    const earlier = findPlace(past, meId);
    if (!earlier) continue;
    completions++;
    if (earlier.rank !== 1) continue;
    wins++;
    if (past.course.id === result.course.id) courseWins++;
  }
  let title = null;
  let keepsake = null;
  if (place.rank === 1 && courseWins === 4) {
    title = result.course.name + '의 주인';
    keepsake = { id: 'keepsake-course-' + result.course.id, name: title + ' 기념 훈장',
      slot: 'medal', bonus: {}, keepsake: true };
  } else if (place.rank === 1 && wins === 0) {
    title = '첫 우승';
    keepsake = { id: 'medal-win', name: '첫 우승 기념 훈장', slot: 'medal', bonus: {}, keepsake: true };
  } else if (completions === 0) title = '첫 출전';
  // sweatNote: 'paid' 땀방울을 받음 · 'week-done' 이번 주 공식 세 판을 이미 치름 · 'rest' 최근 7일 안에 달린 날이 없음
  const firstThree = weekOfficial < BATTLE_SWEAT.perWeek;
  const paid = ranRecently && firstThree;
  const sweat = paid ? BATTLE_SWEAT.perBattle : 0;
  return { sweat, items: [], title, keepsake, official: true, bonus: {}, breakdown: { weekly: sweat },
    sweatNote: paid ? 'paid' : !firstThree ? 'week-done' : 'rest', weekPaid: weekPaid + (paid ? 1 : 0), weekOfficial: weekOfficial + 1 };
}
