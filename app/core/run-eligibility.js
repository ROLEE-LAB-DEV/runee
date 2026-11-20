// 예전 기록에는 activity가 없으므로 걷기라고 표시된 기록만 제외한다.
export const isRecordedRun = run => Boolean(run) && run.source !== 'manual' && run.activity !== 'walk';
export const isAppliedRun = run => Boolean(run?.applied) && isRecordedRun(run);
