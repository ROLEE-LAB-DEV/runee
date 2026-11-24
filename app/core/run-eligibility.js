// 예전 기록에는 activity·recordingMethod가 없으므로 값이 있는 기록만 거른다(값이 없으면 달리기로 본다).
// 엔진 2.2의 판정과 같이: 손 입력(source·recordingMethod 'manual')과 걸음·다른 운동(activity 'walk'·'other')은 뺀다.
// 가입 전 기록(past, core/past-runs.js)도 뺀다: 내 평소 달리기의 기준으로만 쓰고 목표·배지·펫에는 세지 않는다.
export const isRecordedRun = run => Boolean(run) && run.past !== true && run.source !== 'manual' && run.recordingMethod !== 'manual' && run.activity !== 'walk' && run.activity !== 'other';
export const isAppliedRun = run => Boolean(run?.applied) && isRecordedRun(run);
/** 가입 전 기록인가 */
export const isPastRun = run => run?.past === true;
/** 아직 성장에 반영하지 않았고, 반영할 수 있는 기록인가(가입 전 기록은 반영 대상이 아니다) */
export const isWaitingRun = run => Boolean(run) && !run.applied && run.past !== true;
/** 계산 모듈에 넘길 기록: 성장에 반영한 기록 + 가입 전 기록(기준용. 계산 모듈이 profile.joinedAt으로 성장에서 뺀다) */
export const engineRuns = runs => (Array.isArray(runs) ? runs : []).filter(run => run && (run.applied || run.past === true));
