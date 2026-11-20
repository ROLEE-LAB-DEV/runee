/** @typedef {{cardio: number, tempo: number, endurance: number, sprint: number, legs: number}} Stats */
/** @typedef {'front' | 'even' | 'closer'} Strategy */
/** @typedef {{id: string, name: string, distanceM: number, kind: string, hint?: string}} Course */

export const VERSION = 'runee-engine/2.6';
/** 달리는 발걸음으로 보는 문턱(분당 걸음 수). 기록을 읽는 쪽이 이 값 이상인 시간의 몫을 `runCadenceShare`로 넘긴다. [추정: 실제 기록으로 맞춘다] */
export const RUN_CADENCE_SPM = 140;
/** 달리는 발걸음의 몫이 이보다 작으면 기록 전체를 걸음으로 본다. 달리다 걷다 하는 초보의 기록(몫 0.3 안팎)은 남긴다. */
export const RUN_CADENCE_MIN_SHARE = 0.2;
export const GROWTH_SCALE = 1.05;
// sim/v04 E3·E5 결과로 정한 값 (design/A2-게임규칙.md 4-3·4-5)
export const DRAFT_SAVING = 0.0075;  // 앞사람 뒤 1초 안이면 힘 소모 -0.75%
export const PASS_COST = 0.1875;     // 한 명 제칠 때마다 힘
export const PRACTICE_RANGE = 0.005; // 연습 상대 예상 기록: 내 것의 ±0.5%
export const STAT_KEYS = Object.freeze(['cardio', 'tempo', 'endurance', 'sprint', 'legs']);
export const STAT_LABELS = Object.freeze({ cardio: '심폐력', tempo: '지속력', endurance: '지구력', sprint: '스퍼트', legs: '각력' });
export const GEAR_CAP = Object.freeze({ total: 2, perStat: 1 });
export const GEAR_ORDER = Object.freeze(['shoes', 'top', 'accessory', 'medal', 'tattoo', 'charm', 'pet']);
export const STAGE_THRESHOLDS = Object.freeze([4, 10, 20, 30]);
export const STRATEGIES = Object.freeze([
  { id: 'front', label: '선행', hint: '처음부터 앞에서 달려요' },
  { id: 'even', label: '균형', hint: '고르게 달리다 막판에 힘을 써요' },
  { id: 'closer', label: '추입', hint: '힘을 아꼈다가 막판에 치고 나가요' },
].map(Object.freeze));
export const COURSES = Object.freeze([
  { id: 'river-5k', name: '강변 5km', distanceM: 5000, kind: 'flat', hint: '평평한 길' },
  { id: 'hill-5k', name: '언덕 5km', distanceM: 5000, kind: 'hill', hint: '중간에 오르막과 내리막' },
  { id: 'final-hill-10k', name: '막판 언덕 10km', distanceM: 10000, kind: 'finalHill', hint: '끝 무렵 오르막' },
].map(Object.freeze));

/** @param {number[]} values */
export const sum = (values) => values.reduce((total, n) => total + n, 0);
/** @param {number} n @param {number} min @param {number} max */
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const zeros = () => [0, 0, 0, 0, 0];
/** @param {number[]} values @returns {Stats} */
export const statObject = (values) => Object.fromEntries(STAT_KEYS.map((key, i) => [key, values[i]]));
/** @param {number} n */
export const nonnegative = (n) => Number.isFinite(n) && n >= 0;
/** @param {Stats} stats @param {number} [max] @returns {number[]} */
export function statValues(stats, max = Infinity) {
  if (!stats || typeof stats !== 'object') throw new RangeError('Expected stats');
  const values = STAT_KEYS.map((key) => stats[key]);
  if (!values.every((n) => nonnegative(n) && n <= max)) throw new RangeError('Invalid stats');
  return values;
}
