// 예전 기록에는 activity·recordingMethod가 없으므로 값이 있는 기록만 거른다(값이 없으면 달리기로 본다).
// 엔진 2.2의 판정과 같이: 손 입력(source·recordingMethod 'manual')과 걸음·다른 운동(activity 'walk'·'other')은 뺀다.
export const isRecordedRun = run => Boolean(run) && run.source !== 'manual' && run.recordingMethod !== 'manual' && run.activity !== 'walk' && run.activity !== 'other';
export const isAppliedRun = run => Boolean(run?.applied) && isRecordedRun(run);
