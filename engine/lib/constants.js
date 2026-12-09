/** @typedef {{cardio: number, tempo: number, endurance: number, sprint: number, legs: number}} Stats */
/** @typedef {'front' | 'even' | 'closer'} Strategy */
/** @typedef {{id: string, name: string, distanceM: number, kind: string, hint?: string}} Course */

export const VERSION = 'runee-engine/3.1';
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
/**
 * 외형 9단계의 문턱(쌓은 기본기 다섯 개의 평균). 2026-12-09 사용자 결정(briefs/결정-2026-12-09-몸9단계.md).
 * 첫 값 0.01은 "가입 뒤 성장이 붙은 첫 달리기"를 뜻한다(걷기·직접 입력·가입 전 기록은 경험치가 0이라 닿지 않는다).
 * 3분 달리기의 평균도 약 0.04라 성장이 붙은 달리기라면 길이와 상관없이 넘는다. 0이 아닌 까닭은 소수점 찌꺼기를 막기 위해서다.
 */
export const STAGE_THRESHOLDS = Object.freeze([0.01, 2, 5, 8, 12, 16, 22, 30]);
/** 외형 단계 수 */
export const STAGE_COUNT = STAGE_THRESHOLDS.length + 1;
/** 쉬면 보이는 모습이 되돌아가는 규칙: 도장 날(10분 이상 달린 날) 없이 28일은 그대로, 그 뒤 21일마다 한 단계, 다시 달리면 바로 한 단계 + 외형 진척 3배. */
export const LOOK_REST = Object.freeze({ graceDays: 28, stepDays: 21, regain: 3 });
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
