import { firstRunByPart } from '../../engine/lib/runs.js';
import { kstDay, recordDay, shiftDay } from './kst.js';
import { engineRuns, isAppliedRun, selectGrowthRuns } from './run-eligibility.js';

// 소수 초를 합칠 때 생기는 오차만 허용한다.
export const isStampTime = seconds => seconds >= 600 - 1e-6;

const canGroup = run => run.id && run.source !== 'manual' && run.recordingMethod !== 'manual' &&
  Number.isFinite(run.durationSec) && Number.isFinite(run.distanceM);

// 홈과 인증의 이어 달린 주에는 반영된 달리기만 넣고, 앞서 걸었거나 지운 조각은 따로 넘긴다.
export function streakLinks(history) {
  return history.filter(r => r?.applied && !r.past && !isAppliedRun(r) && canGroup(r));
}

function firstPartsOf(group) {
  try {
    return firstRunByPart(group);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    // 읽을 수 없는 옛 기록 하나가 다른 기록의 날짜까지 바꾸지 않게 한다.
    return firstRunByPart(group.filter(run => {
      try { firstRunByPart([run]); return true; } catch { return false; }
    }));
  }
}

// 가입 경계는 이어 달리기만 끊는다. 겹침은 가입 전후를 함께 놓고 엔진이 남긴 기록을 따른다.
export function withoutPastOverlaps(runs, settings, joinedAt) {
  if (!runs?.some(r => r?.past && !r.deleted)) return runs;
  const start = r => Date.parse(r.startedAt);
  const end = r => start(r) + r.durationSec * 1000;
  const latest = runs.reduce((t, r) => r?.past && !r.deleted ? Math.max(t, end(r) || 0) : t, 0);
  const candidates = runs.filter(r => r && !r.past && !r.deleted && canGroup(r) && start(r) < latest);
  if (!candidates.length) return runs;
  // 기록만 받는 통계에서는 마지막 past 날짜 다음 날을 가입 경계로 쓴다.
  let day = kstDay(joinedAt);
  if (!day) {
    let lastPast = '';
    for (const r of runs) {
      const date = r?.past && recordDay(r);
      if (date > lastPast) lastPast = date;
    }
    if (!lastPast) return runs;
    day = shiftDay(lastPast, 1);
  }
  const boundary = Date.parse(day + 'T00:00:00+09:00');
  const { runs: selected, cutoff } = selectGrowthRuns(engineRuns(runs, settings), boundary);
  const parts = selected.filter(r => !r.deleted && canGroup(r));
  const past = parts.filter(r => r.past);
  if (!past.length) return runs;
  let kept;
  const blocked = new Set();
  for (const run of candidates) {
    // 대기 기록은 자신만 반영했을 때를 본다. 가입 경계를 더 앞당기면 그 뒤의 과거 기록도 빠진다.
    const from = start(run);
    const overlapping = past.filter(p => start(p) < from && from < end(p));
    if (!overlapping.length) continue;
    let result;
    if (run.applied) result = kept ??= firstPartsOf(parts);
    else {
      const inputs = from < cutoff ? parts.filter(r => !r.past || start(r) < from) : parts;
      result = firstPartsOf([...inputs, run]);
    }
    if (!result.has(run) && overlapping.some(p => result.has(p))) blocked.add(run);
  }
  return blocked.size ? runs.filter(r => !blocked.has(r)) : runs;
}

// 도장과 별도로 거리를 세는 목표도 같은 겹침 규칙을 쓴다.
export function appliedRunsForGoals(runs, settings) {
  return withoutPastOverlaps(runs || [], settings).filter(isAppliedRun);
}

// 기록 목록과 인증에는 성장에서 빠진 기록도 실제 날짜로 남긴다.
export function recordDayFor(runs, settings) {
  const dayOf = countedDayFor(runs, settings);
  return run => dayOf(run) ?? recordDay(run);
}

// 걷기는 묶음에 남기고 삭제 기록은 첫날을 잇는 데만 쓴다. 합산 대상은 각 화면에서 가린다.
// 가입 전 기록은 앱이 가입일 0시를 기준으로 past 표시를 해 두므로 따로 묶는다.
export function countedDayFor(runs, settings, baseDay = recordDay, joinedAt) {
  const eligible = withoutPastOverlaps(runs, settings, joinedAt);
  const live = [], past = [];
  for (const run of engineRuns(eligible, settings)) {
    if (!canGroup(run)) continue;
    if (run.past) past.push(run);
    else live.push(run);
  }
  const firstParts = new Map();
  if (eligible !== runs) {
    const kept = new Set(eligible);
    for (const run of runs) if (!kept.has(run)) firstParts.set(run, null);
  }
  for (const group of [live, past]) {
    if (group.length < 2) continue;
    const counted = firstPartsOf(group);
    for (const [run, first] of counted) if (first !== run) firstParts.set(run, first);
  }
  if (!firstParts.size) return run => baseDay(run);
  // 탈락한 원본과 사본을 구분하고, 사본일 때만 같은 기록을 찾는다.
  const originals = new Set(runs);
  return run => {
    let first = firstParts.get(run);
    if (first === undefined && run && !originals.has(run)) {
      const original = runs.find(r => r?.id === run.id && r.startedAt === run.startedAt);
      first = firstParts.get(original);
    }
    return first === null ? null : baseDay(first ?? run);
  };
}
