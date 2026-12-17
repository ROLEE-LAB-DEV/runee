import { firstRunByPart } from '../../engine/lib/runs.js';
import { recordDay } from './kst.js';
import { engineRuns, isAppliedRun } from './run-eligibility.js';
import { replayGrowthRun, rewardRuns } from './run-growth-replay.js';

// 소수 초를 합칠 때 생기는 오차만 허용한다.
export const isStampTime = seconds => seconds >= 600 - 1e-6;

const canGroup = run => run.id && run.source !== 'manual' && run.recordingMethod !== 'manual' &&
  Number.isFinite(run.durationSec) && Number.isFinite(run.distanceM);

// 홈과 인증의 이어 달린 주에는 반영된 달리기만 넣고, 앞서 걸었거나 지운 조각은 따로 넘긴다.
export function streakLinks(history) {
  return history.filter(r => r?.applied && !r.past && !isAppliedRun(r) && canGroup(r)).map(replayGrowthRun);
}

// 앞 기록이 끝나고 한 시간 이상 지나 시작한 기록은 15분 이내에 이어 달린 묶음일 수 없다.
// 흔한 최신순·과거순은 한 번만 훑는다. 순서가 섞였거나 간격이 좁으면 엔진에 맡긴다.
function wellSeparated(group) {
  let direction = 0, previous, end;
  for (const run of group) {
    const start = Date.parse(run.startedAt);
    const finish = start + run.durationSec * 1000;
    if (!Number.isFinite(start) || !(finish > start)) return false;
    if (previous !== undefined) {
      direction ||= Math.sign(start - previous);
      if ((direction > 0 ? start - end : previous - finish) < 3600000) return false;
    }
    previous = start;
    end = finish;
  }
  return true;
}

function firstPartsOf(group) {
  // 엔진은 성장 구간을 쓰고, 날짜를 찾는 쪽은 원래 기록 객체로 조회한다.
  const originals = new Map();
  const inputs = group.map(run => {
    const input = replayGrowthRun(run);
    if (input !== run) originals.set(input, run);
    return input;
  });
  const first = firstPartsForEngine(inputs);
  if (!originals.size) return first;
  const result = new Map();
  for (const [part, start] of first) result.set(originals.get(part) ?? part, originals.get(start) ?? start);
  return result;
}

function firstPartsForEngine(group) {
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
export function withoutPastOverlaps(runs, settings) {
  if (!runs?.some(r => r?.past && !r.deleted)) return runs;
  const start = r => Date.parse(r.startedAt);
  const end = r => start(r) + r.durationSec * 1000;
  const latest = runs.reduce((t, r) => r?.past && !r.deleted ? Math.max(t, end(r) || 0) : t, 0);
  const candidates = runs.filter(r => r && !r.past && !r.deleted && canGroup(r) && start(r) < latest);
  if (!candidates.length) return runs;
  const parts = engineRuns(runs, settings).filter(r => !r.deleted && canGroup(r));
  const past = parts.filter(r => r.past);
  if (!past.length) return runs;
  let kept;
  const blocked = new Set();
  for (const run of candidates) {
    // 대기 기록은 자신만 반영했을 때를 본다.
    const from = start(run);
    const overlapping = past.filter(p => start(p) < from && from < end(p));
    if (!overlapping.length) continue;
    let result;
    if (run.applied) result = kept ??= firstPartsOf(parts);
    else result = firstPartsOf([...parts, run]);
    if (!result.has(run) && overlapping.some(p => result.has(p))) blocked.add(run);
  }
  return blocked.size ? runs.filter(r => !blocked.has(r)) : runs;
}

// 도장과 별도로 거리를 세는 목표도 같은 겹침 규칙을 쓴다.
export function appliedRunsForGoals(runs, settings) {
  return withoutPastOverlaps(rewardRuns(runs) || [], settings).filter(isAppliedRun);
}

// 기록 목록과 인증에는 성장에서 빠진 기록도 실제 날짜로 남긴다.
export function recordDayFor(runs, settings) {
  const dayOf = countedDayFor(runs, settings);
  return run => dayOf(run) ?? recordDay(run);
}

// 걷기는 묶음에 남기고 삭제 기록은 첫날을 잇는 데만 쓴다. 합산 대상은 각 화면에서 가린다.
// 가입 전 기록은 앱이 가입일 0시를 기준으로 past 표시를 해 두므로 따로 묶는다.
export function countedDayFor(runs, settings, baseDay = recordDay) {
  runs = rewardRuns(runs);
  const eligible = withoutPastOverlaps(runs, settings);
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
    if (group.length < 2 || wellSeparated(group)) continue;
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
