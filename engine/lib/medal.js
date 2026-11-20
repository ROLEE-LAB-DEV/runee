// 대회 메달의 능력치와 배지 수집 보상(설계: design/A6-메달·배지.md, 2026-11-20 사용자 결정 "메달에도 능력치").
// 메달은 "메달 칸"(charm 칸, 최대 0.2)에 하나만 낀다. 장비 보정 상한(총 +2, 능력치 하나당 +1)은 그대로다.
import { COURSES, STAT_KEYS } from './constants.js';

const freeze = Object.freeze;
export const MEDAL_SLOT = 'charm';
/** 같은 코스에서 이만큼 1위를 하면 그 코스의 주인. */
export const COURSE_MASTER_WINS = 5;
/** 메달의 능력치. 뒤로 갈수록 얻기 어렵고 크다. 리그·컵 순위권(0.2)은 그다음 버전. */
export const MEDALS = freeze({
  podium: freeze({ name: '첫 시상대 메달', bonus: freeze({ cardio: 0.05 }) }),
  win: freeze({ name: '첫 우승 메달', bonus: freeze({ sprint: 0.1 }) }),
  course: freeze({
    'river-5k': freeze({ name: '강변의 주인 메달', bonus: freeze({ tempo: 0.15 }) }),
    'hill-5k': freeze({ name: '언덕의 주인 메달', bonus: freeze({ legs: 0.15 }) }),
    'final-hill-10k': freeze({ name: '막판 언덕의 주인 메달', bonus: freeze({ endurance: 0.15 }) }),
  }),
});

const item = (id, kind, { name, bonus }, extra = {}) => ({ id, slot: MEDAL_SLOT, kind, name, bonus: { ...bonus }, ...extra });

/**
 * 공식 판의 결과를 순서대로 넣으면 지금까지 얻은 메달을 돌려준다. 연습 판은 넣지 않는다.
 * @param {{rank: number, course: string}[]} results 오래된 것부터
 * @returns {{id: string, slot: 'charm', kind: 'podium' | 'win' | 'course', name: string, bonus: Record<string, number>, course?: string, at: number}[]} at = 그 메달을 얻은 판의 번호(0부터)
 */
export function medalsFrom(results) {
  if (!Array.isArray(results)) throw new RangeError('Expected contest results');
  const medals = [];
  const wins = {};
  let podium = false;
  let won = false;
  results.forEach((result, at) => {
    const rank = result?.rank;
    if (!Number.isInteger(rank) || rank < 1 || !COURSES.some((course) => course.id === result.course)) throw new RangeError('Invalid contest result');
    if (rank <= 3 && !podium) { podium = true; medals.push(item('medal-podium', 'podium', MEDALS.podium, { at })); }
    if (rank !== 1) return;
    if (!won) { won = true; medals.push(item('medal-win', 'win', MEDALS.win, { at })); }
    wins[result.course] = (wins[result.course] ?? 0) + 1;
    if (wins[result.course] === COURSE_MASTER_WINS) {
      medals.push(item('medal-course-' + result.course, 'course', MEDALS.course[result.course], { course: result.course, at }));
    }
  });
  return medals;
}

/**
 * 메달 칸에 자동으로 끼울 메달: 능력치가 가장 큰 것. 같으면 내 몸에서 가장 센 능력치를 올리는 것, 그래도 같으면 나중에 얻은 것.
 * @param {ReturnType<typeof medalsFrom>} medals @param {Record<string, number>} [stats]
 */
export function bestMedal(medals, stats) {
  const size = (medal) => STAT_KEYS.reduce((sum, key) => sum + (medal.bonus[key] ?? 0), 0);
  const fit = (medal) => stats ? Math.max(...STAT_KEYS.map((key) => medal.bonus[key] ? stats[key] ?? 0 : -Infinity)) : 0;
  return medals.reduce((best, medal) => !best || size(medal) > size(best) + 1e-9
    || (Math.abs(size(medal) - size(best)) <= 1e-9 && (fit(medal) > fit(best) || (fit(medal) === fit(best) && medal.at >= best.at))) ? medal : best, null);
}

/**
 * 배지 수집 보상. 배지 보드에 모은 배지 수(메달은 세지 않는다)가 문턱에 닿을 때마다 한 번씩 받는다.
 * 능력치를 직접 주지 않는다. `gift`는 `rollGift({ kind: 'collection', key })`에 넣을 열쇠다(장비 하나 + 겉모습 조각 하나).
 */
export const BADGE_COLLECTION = freeze([
  freeze({ count: 3, title: '배지 수집가', frame: null, gift: 'badges-3' }),          // 선물: 우수 이상
  freeze({ count: 6, title: '배지 애호가', frame: 'bronze', gift: 'badges-6' }),      // 선물: 특선 + 희귀 겉모습, 프로필 테두리(동)
  freeze({ count: 10, title: '배지 명인', frame: 'silver', gift: 'badges-10' }),      // 선물: 특선 + 희귀 겉모습, 프로필 테두리(은) + 한정 겉모습
]);

/** @param {number} count 모은 배지 수 @returns {{reached: typeof BADGE_COLLECTION[number][], next: typeof BADGE_COLLECTION[number] | null, left: number}} */
export function badgeCollection(count) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid badge count');
  const reached = BADGE_COLLECTION.filter((tier) => count >= tier.count);
  const next = BADGE_COLLECTION.find((tier) => count < tier.count) ?? null;
  return { reached, next, left: next ? next.count - count : 0 };
}
