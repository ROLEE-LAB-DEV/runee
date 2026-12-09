// 외형 9단계(2026-12-09 사용자 결정, briefs/결정-2026-12-09-몸9단계.md). 단계 수와 옛 5단계 값을 옮기는 규칙을 한 곳에 둔다.
//   순수 모듈(node에서도 불러짐). 엔진 문턱은 engine/lib/constants.js STAGE_THRESHOLDS가 기준이고, 여기 THRESHOLDS는 엔진이 없을 때(임시 계산) 쓰는 같은 값이다.
export const STAGE_COUNT = 9;
export const THRESHOLDS = Object.freeze([0.01, 2, 5, 8, 12, 16, 22, 30]);

/** 1~9 안의 정수로 */
export const clampStage = value => Math.max(1, Math.min(STAGE_COUNT, Math.round(Number(value) || 1)));
/** 1~9의 정수인가 */
export const isStage = value => Number.isInteger(value) && value >= 1 && value <= STAGE_COUNT;

/**
 * 옛 5단계 "그림" → 새 9단계에서 가장 닮은 그림. 그림 방의 목표 간격(시작 대비 변화 폭 L2 30%·L4 53%·L6 74%·L9 100%)이
 * 옛 2·3·4단계(대략 25·50·75%)와 가장 가깝다. "내 모습 고정"(appearance.lockStage)과 옛 친구 코드(g)를 옮길 때 쓴다.
 */
export const LOOK_FROM_OLD = Object.freeze([1, 2, 4, 6, 9]);
/** 새 9단계 → 가장 닮은 옛 그림(1~5). 새 친구 코드의 g(옛 판 앱이 읽는 칸)와, 9단계 그림이 오기 전의 임시 그림 대응에 쓴다. */
export const OLD_LOOK_OF = Object.freeze([1, 2, 3, 3, 4, 4, 4, 5, 5]);
/**
 * 옛 5단계 "문턱"(쌓은 기본기 4·10·20·30) → 같은 문턱의 새 단계(2·5·8·… 가운데 그 값 이하에서 가장 높은 단계).
 * 옛 단계의 바닥(character.stageFloor)을 옮길 때 쓴다. 옛 문턱 4 → 새 3단계(문턱 2), 10 → 5단계(8), 20 → 7단계(16), 30 → 9단계(30).
 */
export const STAGE_FROM_OLD = Object.freeze([1, 3, 5, 7, 9]);

const pick = (table, value) => table[Math.max(1, Math.min(table.length, Math.round(Number(value) || 1))) - 1];
export const lookFromOld = value => pick(LOOK_FROM_OLD, value);
export const oldLookOf = value => pick(OLD_LOOK_OF, value);
export const stageFromOld = value => pick(STAGE_FROM_OLD, value);

/** 엔진 없이 쌓은 기본기 평균으로 단계 셈(임시 계산용) */
export const stageAtAverage = average => 1 + THRESHOLDS.filter(threshold => average >= threshold).length;
