import { statValues, sum } from './constants.js';
import { gradeAt, resolveCourse } from './race.js';
import { rankedStrategies } from './strategy.js';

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

export function nextTip({ result, meId, stats, course, strategy }) {
  const place = findPlace(result, meId);
  if (!place || place.rank === 1) return null;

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
  if (decisive?.segment === 'final' || lostPlaceAtEnd(result.replay?.frames, meId, place.rank, known.distanceM)) {
    return { key: 'late', text: '막판 스퍼트 작전이면 끝에서 힘을 더 쓸 수 있어요.' };
  }
  return { key: 'course', text: '다른 코스도 골라 봐요.' };
}

/** @param {{result: Result, meId: string, todayCount: number, history?: Result[]}} input */
export function battleReward(input) {
  const { result, meId, todayCount, history = [] } = input ?? {};
  if (typeof meId !== 'string' || !meId || !Number.isSafeInteger(todayCount) || todayCount < 0 || !Array.isArray(history)) {
    throw new RangeError('Invalid reward input');
  }
  const place = findPlace(result, meId);
  if (!place || !Number.isInteger(place.rank) || place.rank < 1 || place.rank > 9) throw new RangeError('Invalid reward rank');
  if (todayCount >= 3 || result.official === false) {
    return { sweat: 0, items: [], title: null, keepsake: null, official: false,
      bonus: {}, breakdown: { place: 0, threeBattles: 0 } };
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
  const placeSweat = [10, 8, 6][place.rank - 1] ?? 4;
  const threeBattles = todayCount === 2 ? 3 : 0;
  return { sweat: placeSweat + threeBattles, items: [], title, keepsake, official: true,
    bonus: threeBattles ? { threeBattles } : {}, breakdown: { place: placeSweat, threeBattles } };
}
