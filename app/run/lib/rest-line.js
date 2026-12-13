// 쉬고 돌아온 첫 달리기 뒤의 한 줄(A5 2-2). 줄어든 숫자를 따로 보이지 않고 되찾은 몫만 말한다.
// 2026-12-12 2달째·오래 쉰 뒤 다듬기: 홈에서 반영할 때만 나오고 달리기 탭("워치 기록 가져오기" → "성장에 반영하기")에서는 빠졌다.
// 두 길이 같은 줄을 쓰도록 홈(screens/home.js)에 있던 셈을 여기로 옮겼다.
import { REST } from '../../copy/ko.js';
import { kstDay, recordDay } from '../../core/kst.js';
import { isRecordedRun, isSampleRun } from '../../core/run-eligibility.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 마지막 달리기(직접 입력 제외) 뒤로 며칠이 지났는지. 기록이 없으면 null. */
export function restDaysOf(now, runs, settings) {
  const today = Date.parse(kstDay(now)) / DAY_MS;
  let latest = -Infinity;
  for (const run of runs ?? []) {
    if (!isRecordedRun(run, settings) || isSampleRun(run)) continue;
    const day = Date.parse(recordDay(run)) / DAY_MS;
    if (day <= today) latest = Math.max(latest, day);
  }
  return latest === -Infinity ? null : today - latest;
}

/** 되찾을 기본기 합(엔진 statParts). 모르면 0. */
export function regainTotal(engine, body) {
  const parts = engine?.statParts?.(body);
  if (!parts) return 0;
  return Object.values(parts).reduce((sum, part) => sum + (Number(part?.toRegain) || 0), 0);
}

/** 반영 전에 잰다: 되찾을 몫과 쉰 날수(이번 기록은 뺀다). */
export function restBefore({ engine, store, runId, now = new Date() }) {
  const runs = (store.get('runs') ?? []).filter(run => run.id !== runId);
  return { regain: regainTotal(engine, store.get('body')), gap: restDaysOf(now, runs, store.get('settings')) };
}

/** 반영 뒤의 한 줄: 되찾은 몫이 있으면 "기본기 +0.4 되찾음", 없고 2주 넘게 쉬었으면 "폼이 다시 올라오고 있어요". */
export function restLineAfter({ engine, store, before }) {
  if (!before) return null;
  if (before.regain > 0.05 && engine?.statParts) {
    const left = regainTotal(engine, store.get('body'));
    const got = Math.max(0, before.regain - left);
    return got >= 0.05 ? REST.regained(before.regain, got) : null;
  }
  return before.gap != null && before.gap >= 14 ? REST.formBack : null;
}

/**
 * 캐릭터 탭 "4주 전과 지금"(2026-12-12 2달째): 쉬는 동안이나 되찾는 중에 줄어든 숫자(평균 능력치 20.3 → 18.9, 달린 날 9일 → 0일)를
 * 표로 견주지 않는다(원칙 9-1). 최근 4주 달린 날이 없으면 'resting', 있는데 평균 능력치가 4주 전보다 낮으면 'regaining', 아니면 null(표를 보인다).
 * 2026-12-13 경제 정리 2차: 최근 4주 안에 달린 날이 있어도 마지막 달리기 뒤로 7일 넘게 쉬는 중(restDays ≥ 7)이면 아직 다시 달리기 전이라
 * "다시 올라오는 중"이 아니라 'resting'으로 본다(한 달 쉰 사람이 쉬는 중에 "올라오는 중"을 보던 일).
 */
export const REST_PAUSE_DAYS = 7;
export function comparisonRest({ pastMean, nowMean, nowDays, restDays = null }) {
  if (!(nowDays > 0)) return 'resting';
  if (restDays != null && restDays >= REST_PAUSE_DAYS && Number(nowMean) < Number(pastMean) - 0.05) return 'resting';
  return Number(nowMean) < Number(pastMean) - 0.05 ? 'regaining' : null;
}
