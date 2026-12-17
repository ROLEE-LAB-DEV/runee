import { runTiming } from '../run/lib/auto-pause.js';
import { RUN_CADENCE_MIN_SHARE } from '../../engine/lib/constants.js';

export const SHORT_RUN_M = 300;
export const SHORT_RUN_SEC = 120;

export function isTooShortRun(run, settings) {
  if (!run || isSampleRun(run)) return false;
  if (Number.isFinite(run.distanceM) && run.distanceM < SHORT_RUN_M) return true;
  const { movingSec } = runTiming(run, settings);
  return Number.isFinite(movingSec) && movingSec < SHORT_RUN_SEC;
}

const isUnappliedShortRun = (run, settings) => !run.applied && isTooShortRun(run, settings);

// 반영 때 남긴 엔진 판정. 표시가 없는 옛 기록·반영 전 기록도 발걸음 자료가 있으면 같은 기준으로 본다.
export const isCadenceWalk = run => run?.growthExclusion === 'cadence-walk' ||
  (Number.isFinite(run?.runCadenceShare) && run.runCadenceShare < RUN_CADENCE_MIN_SHARE);

// 예전 기록에는 activity·recordingMethod가 없으므로 값이 있는 기록만 거른다(값이 없으면 달리기로 본다).
// 엔진 2.2의 판정과 같이: 손 입력(source·recordingMethod 'manual')과 걸음·다른 운동(activity 'walk'·'other')은 뺀다.
// 가입 전 기록(past, core/past-runs.js)도 뺀다: 내 평소 달리기의 기준으로만 쓰고 목표·배지·펫에는 세지 않는다.
// 달리기 탭의 "견본으로 해 보기"로 연 기록(source 'sample', 반영 안 됨)은 목표·합치기에 넣지 않는다(2026-11-25 코드 검수 6). 견본 모드의 이야기(이미 반영된 견본 기록)는 그대로 센다.
export const isDeletedRun = run => run?.deleted === true;
export const isVisibleRun = run => Boolean(run) && !isDeletedRun(run);
export const isRecordedRun = (run, settings) => isVisibleRun(run) && run.past !== true &&
  !(run.source === 'sample' && !run.applied) && run.source !== 'manual' && run.recordingMethod !== 'manual' &&
  run.activity !== 'walk' && run.activity !== 'other' && !isCadenceWalk(run) && !isUnappliedShortRun(run, settings);
export const isAppliedRun = run => Boolean(run?.applied) && isRecordedRun(run);
// 합치기 정보는 선택 사항이다. 깨진 값은 건너뛰고 확인할 수 있는 번호만 쓴다.
export const validRunId = id => typeof id === 'string' && id.trim().length > 0;
export const mergedParts = run => Array.isArray(run?.mergedFrom)
  ? run.mergedFrom.filter(p => validRunId(p?.id)) : [];
export const runAliases = run => Array.isArray(run?.aliases) ? run.aliases.filter(validRunId) : [];
export const partIds = run => [run.id, ...mergedParts(run).map(p => p.id), ...runAliases(run)].filter(validRunId);
// 반영한 기록이라도 걷기처럼 실제로 자라지 않은 경우가 있다.
export const hasGrowthGain = row => Object.values(row?.gains ?? {}).reduce((sum, n) => sum + (Number(n) || 0), 0) > 0;
/** 가입 전 기록인가 */
export const isPastRun = run => run?.past === true;
/** 견본 기록(달리기 탭의 "견본으로 해 보기")인가: 보여 주기용이라 성장·지갑·선물·목표에 넣지 않는다 */
export const isSampleRun = run => run?.source === 'sample';
/** 아직 성장에 반영하지 않았고, 반영할 수 있는 기록인가(가입 전 기록·견본 기록은 반영 대상이 아니다) */
export const isWaitingRun = (run, settings) => isVisibleRun(run) && !run.applied && run.past !== true && !isSampleRun(run) && !isTooShortRun(run, settings);
/**
 * 이 기록이 성장에 들어가는가, 안 들어가면 왜인가(요약의 "제외 K개"를 세는 기준):
 * 'target' 성장 대상 · 'short' 아주 짧음 · 'past' 가입 전 · 'manual' 손 입력 · 'sample' 견본 · 'other' 걸음·다른 운동 · 'applied' 이미 반영
 */
export function growthCategory(run, settings) {
  if (!run) return 'other';
  if (isUnappliedShortRun(run, settings)) return 'short';
  if (run.past === true) return 'past';
  if (isSampleRun(run)) return 'sample';
  if (run.source === 'manual' || run.recordingMethod === 'manual') return 'manual';
  if (run.activity === 'walk' || run.activity === 'other' || isCadenceWalk(run)) return 'other';
  return run.applied ? 'applied' : 'target';
}
/** 계산 모듈에 넘길 기록: 성장에 반영한 기록 + 가입 전 기록(기준용. 계산 모듈이 profile.joinedAt으로 성장에서 뺀다) */
export const engineRuns = (runs, settings) => (Array.isArray(runs) ? runs : [])
  .filter(run => run && (run.applied || (run.past === true && !isTooShortRun(run, settings))));
