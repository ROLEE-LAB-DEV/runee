// 시간이 겹치는 기록을 같은 달리기 하나로 합친다(2026-11-21).
// 앱 위치 기록(GPS)과 헬스 커넥트 기록, 헬스 커넥트 안의 다른 출처(삼성 헬스·Strava 등)가 같은 달리기를 둘 다 쓰면
// 성장·도장·선물·배지에 두 번 쓰이므로, 하나만 남기고 나머지는 `mergedRuns`(id → 남긴 기록 id)로 옮긴다.
//
// 기준(바꾸려면 본기지 결정):
//   같은 달리기 = 두 기록이 겹친 시간이 "짧은 쪽 시간"의 50% 이상. 단 둘 다 달린 길이 있으면(앱 GPS·GPX 파일끼리) 따로 기록한 것으로 보고 합치지 않는다. 겹침이 50% 미만이거나 같은 날 따로 달린 두 번은 합치지 않는다.
//   남길 쪽 = ① 달린 길(route)이 있는 쪽 → ② 기록 방식이 확실한 쪽(직접 시작 > 자동 감지 > 모름 > 손 입력) → ③ 더 긴 쪽 → ④ 이미 성장에 반영한 쪽 → ⑤ id 순서.
//   진 쪽이 이미 성장에 반영된 기록이면 남긴 쪽이 "반영됨"을 이어받는다(같은 달리기라서 다시 반영하지 않는다).
//   남긴 기록에는 mergedFrom: [{ id, source, sourceName, recordingMethod, day(날짜가 다를 때) }]이 붙고, 기록장이 "같은 달리기로 합쳤어요"라고 보여 준다.
// 순수 함수라 node에서 시험한다. store를 다루는 것은 consolidateStore 하나.
import { isReplayPace } from './run-growth-replay.js';
import { isAppliedRun, isDeletedRun, isSampleRun, mergedParts, runAliases } from './run-eligibility.js';
import { recordDay, storedTime } from './kst.js';

export const OVERLAP_SHARE = 0.5;
const METHOD_RANK = { active: 3, auto: 2, unknown: 1, manual: 0 };

const startMs = run => Date.parse(run?.startedAt);
// 위치 기록의 겹침은 예전과 같은 활동 시간 범위로 비교한다.
const durationMs = run => (Number(run?.elapsedSec ?? run?.durationSec) || 0) * 1000;
const hasRoute = run => run?.hadRoute === true || (Array.isArray(run?.route) && run.route.length >= 2) ||
  isReplayPace(run?.pace, run?.durationSec) || isReplayPace(run?.growthRoute, run?.durationSec);
const methodRank = run => METHOD_RANK[run?.recordingMethod ?? 'unknown'] ?? 1;
const hasDistance = run => Number(run?.distanceM) > 0;
const isManualRun = run => run?.source === 'manual' || run?.recordingMethod === 'manual';

/** 두 기록이 겹친 시간 ÷ 짧은 쪽 시간 (0~1) */
export function overlapShare(a, b) {
  const sa = startMs(a), sb = startMs(b), da = durationMs(a), db = durationMs(b);
  if (!Number.isFinite(sa) || !Number.isFinite(sb) || !(da > 0) || !(db > 0)) return 0;
  const overlap = Math.min(sa + da, sb + db) - Math.max(sa, sb);
  return overlap > 0 ? overlap / Math.min(da, db) : 0;
}

const isHealth = run => run?.source === 'health';

// 조각과 전체를 혼동하거나 별개의 정상 기록을 지우지 않도록, 원래 거리와 긴 쪽 시간 모두 90% 이상 일치해야 한다.
function sameWhole(a, b) {
  const da = a.rawDistanceM ?? a.distanceM, db = b.rawDistanceM ?? b.distanceM;
  const ta = durationMs(a), tb = durationMs(b);
  return da > 0 && db > 0 && Math.min(da, db) >= 0.9 * Math.max(da, db) &&
    overlapShare(a, b) * Math.min(ta, tb) >= 0.9 * Math.max(ta, tb);
}

const vehicleOnly = run => run.distanceM === 0 && run.fastSec > 0 && run.durationSec === 0 && run.rawDistanceM > 0;
const vehicleCopy = (watch, vehicles) => isHealth(watch) && !hasRoute(watch) && hasDistance(watch) &&
  vehicles.some(run => sameWhole(run, watch));

/** 두 기록의 거리가 비슷한가(짧은 쪽 ÷ 긴 쪽). 거리를 모르면 비슷하다고 본다 */
const similarDistance = (a, b) => {
  const da = Number(a?.distanceM), db = Number(b?.distanceM);
  if (!(da > 0) || !(db > 0)) return true;
  if (Math.min(da, db) / Math.max(da, db) >= 0.7) return true;
  // 한쪽만 빠른 이동을 뺀 경우에도 같은 원본 운동인지 비교한다.
  const rawA = a.fastSegments?.length ? a.rawDistanceM ?? da : da;
  const rawB = b.fastSegments?.length ? b.rawDistanceM ?? db : db;
  return Math.min(rawA, rawB) / Math.max(rawA, rawB) >= 0.7;
};

/**
 * 같은 달리기인가. 견본 기록은 실제 기록과 합치지 않는다(2026-11-25 코드 검수 6).
 * 둘 다 달린 길(route)이 있어도, 한쪽이 헬스 커넥트 기록(워치·다른 앱이 경로까지 쓴 것)이면 같은 달리기일 수 있다:
 * 시간이 50% 넘게 겹치고 거리가 비슷하면 합친다(폰 GPS와 워치가 같은 5km를 둘 다 남긴 경우, 코드 검수 5).
 * 앱 GPS끼리·GPX 파일끼리처럼 둘 다 헬스 기록이 아닌데 길이 둘 다 있으면 따로 기록한 것이라 합치지 않는다.
 */
export const isSameRun = (a, b) => {
  if (isSampleRun(a) || isSampleRun(b)) return false;
  if (hasRoute(a) && hasRoute(b) && !(isHealth(a) || isHealth(b))) return false;
  if (!similarDistance(a, b) && (hasRoute(a) && hasRoute(b))) return false;
  return overlapShare(a, b) >= OVERLAP_SHARE;
};

/** 남길 기록이 앞에 오게 하는 비교 */
export function compareKeep(a, b, vehicles = [a, b].filter(vehicleOnly)) {
  // 차량 원본과 일치하는 경로 없는 워치만 뒤로 보낸다. 거리가 다른 정상 워치는 0m 기록보다 우선한다.
  return (vehicleCopy(a, vehicles) - vehicleCopy(b, vehicles)) ||
    (hasDistance(b) - hasDistance(a)) || (hasRoute(b) - hasRoute(a)) || (methodRank(b) - methodRank(a)) || (durationMs(b) - durationMs(a)) ||
    (Number(Boolean(b.applied)) - Number(Boolean(a.applied))) || String(a.id).localeCompare(String(b.id));
}

// 워치 한 건이 따로 달린 여러 구간을 연결해 버리지 않도록, 한 건씩 합치기 전에 합계로 비교한다.
function splitRecordings(list, pairs) {
  const candidates = new Map();
  for (const [a, b] of pairs) {
    const [long, part] = durationMs(list[a]) > durationMs(list[b]) ? [a, b] : [b, a];
    const whole = list[long], run = list[part];
    if (!isHealth(whole) || isSampleRun(run) || isManualRun(run) || !hasDistance(run) ||
        durationMs(run) >= durationMs(whole) || overlapShare(whole, run) < OVERLAP_SHARE) continue;
    if (!candidates.has(long)) candidates.set(long, []);
    candidates.get(long).push(part);
  }
  const splits = new Map();
  for (const [long, parts] of candidates) {
    if (parts.length < 2) continue;
    parts.sort((a, b) => startMs(list[a]) - startMs(list[b]));
    if (parts.some((i, k) => k && startMs(list[i]) < startMs(list[parts[k - 1]]) + durationMs(list[parts[k - 1]]))) continue;
    const covered = parts.reduce((sum, i) => sum + durationMs(list[i]) * overlapShare(list[long], list[i]), 0);
    const distanceM = parts.reduce((sum, i) => sum + Number(list[i].distanceM), 0);
    if (covered >= durationMs(list[long]) * OVERLAP_SHARE && similarDistance(list[long], { distanceM })) splits.set(long, parts);
  }
  return splits;
}

/**
 * runs 안의 겹치는 기록을 묶어 하나만 남긴다.
 * → { runs: 남은 기록(원래 순서), merged: [{ id, into }], changed }
 */
export function consolidate(runs) {
  const list = Array.isArray(runs) ? runs : [];
  const parent = list.map((_, i) => i);
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const order = list.map((_, i) => i).filter(i => Number.isFinite(startMs(list[i])) && durationMs(list[i]) > 0).sort((x, y) => startMs(list[x]) - startMs(list[y]));
  const pairs = [];
  for (let p = 0; p < order.length; p++) {
    for (let q = p + 1; q < order.length; q++) {
      if (startMs(list[order[q]]) >= startMs(list[order[p]]) + durationMs(list[order[p]])) break; // 이후는 모두 안 겹친다
      pairs.push([order[p], order[q]]);
    }
  }
  // 같은 운동을 통째로 기록한 워치끼리 먼저 묶는다. 1초 짧은 사본도 폰 조각에 섞이면 안 된다.
  for (const [a, b] of pairs) {
    const x = find(a), y = find(b);
    const left = list[x], right = list[y];
    if (x === y || !isHealth(left) || !isHealth(right) || isManualRun(left) || isManualRun(right) ||
        !hasDistance(left) || !hasDistance(right) || !sameWhole(left, right)) continue;
    // 이미 반영한 전체 기록이 있으면 그 기록을 기준으로 조각을 처리한다.
    const keep = Number(Boolean(right.applied)) - Number(Boolean(left.applied)) || compareKeep(left, right);
    if (keep <= 0) parent[y] = x;
    else parent[x] = y;
  }
  const representative = list.map((_, i) => find(i));
  const uniquePairs = pairs.filter(([a, b]) => representative[a] === a && representative[b] === b);
  const splits = splitRecordings(list, uniquePairs);
  const priority = new Map();
  for (const [long, parts] of splits) {
    // 워치 전체에 이미 보상을 줬으면 그 한 건을 유지한다. 아니면 폰 구간별 반영 상태를 그대로 두고
    // 워치 id만 첫 구간에 연결해, 다시 가져와도 누적·보상에 들어오지 않게 한다.
    if (list[long].applied && !isManualRun(list[long]) && hasDistance(list[long])) {
      priority.set(long, -1);
      for (const part of parts) parent[find(part)] = find(long);
    } else {
      priority.set(long, 1);
      parent[find(long)] = find(parts[0]);
    }
  }
  for (const [a, b] of uniquePairs) {
    if (!splits.has(a) && !splits.has(b) && isSameRun(list[a], list[b])) parent[find(b)] = find(a);
  }
  const groups = new Map();
  list.forEach((_, i) => { const root = find(i); (groups.get(root) ?? groups.set(root, []).get(root)).push(i); });
  const drop = new Set(), merged = [], replace = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // 세 건 이상도 같은 기준으로 정렬하도록 묶음 전체에서 차량 원본을 찾는다.
    const vehicles = members.map(i => list[i]).filter(vehicleOnly);
    const rank = i => priority.get(representative[i]) ?? 0;
    const sorted = [...members].sort((x, y) => rank(x) - rank(y) || compareKeep(list[x], list[y], vehicles));
    const keeper = { ...list[sorted[0]] };
    const from = mergedParts(keeper);
    for (const i of sorted.slice(1)) {
      const run = list[i];
      // 옛 원장을 읽기 전에 합쳐져도 자정 건너편에서 선물에 쓴 날을 찾을 수 있게 한다.
      const day = recordDay(run);
      from.push(...mergedParts(run), { id: run.id, source: run.source ?? null, sourceName: run.sourceName ?? null,
        // 이미 받은 분 목표 선물을 복원할 때만 합치기 전 시간을 쓴다.
        ...(isAppliedRun(run) && run.durationSec !== keeper.durationSec && { durationSec: run.durationSec }),
        recordingMethod: run.recordingMethod ?? null, ...(day && day !== recordDay(keeper) && { day }) });
      // 손 입력은 성장에 들어가지 않으므로, 뒤늦게 들어온 실제 기록이 손 입력의 "반영됨"을 이어받으면 보상을 잃는다(2026-12-17 버그 사냥)
      const manualOnly = isManualRun(run) && !isManualRun(keeper);
      merged.push({ id: run.id, into: keeper.id, ...(manualOnly ? { manual: true } : {}) });
      if (manualOnly) { drop.add(i); continue; }
      if (run.applied && !keeper.applied) { keeper.applied = true; delete keeper.pending; }
      // 성장에 반영한 시각(행사 판정, core/events.js): 둘 다 있으면 이른 쪽을 남긴다(2026-12-08 A16 2-4)
      const applied = storedTime(run.appliedAt), kept = storedTime(keeper.appliedAt);
      if (Number.isFinite(applied) && (!Number.isFinite(kept) || applied < kept)) keeper.appliedAt = run.appliedAt;
      drop.add(i);
    }
    keeper.mergedFrom = from.filter((entry, k) => from.findIndex(other => other.id === entry.id) === k);
    replace.set(sorted[0], keeper);
  }
  if (!merged.length) return { runs: list, merged: [], changed: false };
  return { runs: list.map((run, i) => replace.get(i) ?? run).filter((_, i) => !drop.has(i)), merged, changed: true };
}

/** 지웠던 원본·합쳐진 원본·같은 달리기는 다시 들이지 않는다. */
export function deletedRunMatcher(store) {
  const saved = store.get('deletedRuns');
  const deleted = Array.isArray(saved) ? saved.filter(isDeletedRun) : [];
  const ids = new Set(deleted.flatMap(run => [run.id, ...runAliases(run)]));
  const applied = deleted.filter(run => run.applied);
  return (run, aliases = []) => !isSampleRun(run) && (
    ids.has(run.id) || aliases.some(id => ids.has(id)) || applied.some(old => isSameRun(old, run)));
}

/** 이미 합쳐서 치운 기록의 id 모음(다시 가져와도 되살아나지 않게) */
export const mergedIds = store => new Set((store.get('mergedRuns') ?? []).map(entry => entry.id));

/**
 * store(또는 transaction draft)의 runs 를 합친다. 합친 기록은 mergedRuns 에 적고,
 * 지워진 기록을 가리키던 인증(certs)·성장 기록(history)은 남긴 기록으로 옮긴다.
 * → { merged: [{ id, into }] }
 */
export function consolidateInto(s) {
  const out = consolidate(s.get('runs') ?? []);
  if (!out.changed) return { merged: [] };
  const into = new Map(out.merged.map(({ id, into }) => [id, into]));
  const manual = new Set(out.merged.filter(entry => entry.manual).map(entry => entry.id));
  const remap = key => {
    const list = s.get(key);
    if (!Array.isArray(list) || !list.some(item => into.has(item?.runId))) return;
    // 성장 기록(history)에서 손 입력 몫은 옮기지 않고 지운다: 남은 실제 기록이 처음 반영되는 것으로 보이게
    s.set(key, list.filter(item => !(key === 'history' && manual.has(item?.runId)))
      .map(item => (into.has(item?.runId) ? { ...item, runId: into.get(item.runId) } : item)));
  };
  s.set('runs', out.runs);
  s.set('mergedRuns', [...(s.get('mergedRuns') ?? []), ...out.merged].slice(-500));
  remap('certs'); remap('history');
  return { merged: out.merged };
}

/** 한 번에 저장하는 transaction 이 없는 단순한 store(시험용 가짜 등)에서는 그냥 차례로 쓴다. */
export function transact(store, fn) {
  return typeof store.transaction === 'function' ? store.transaction(fn) : fn(store);
}

/** store 에서 한 번에 저장한다. transaction 안(draft)에서는 consolidateInto 를 바로 부른다. */
export function consolidateStore(store) {
  return transact(store, consolidateInto);
}
