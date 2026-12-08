// 시간이 겹치는 기록을 같은 달리기 하나로 합친다(2026-11-21).
// 앱 위치 기록(GPS)과 헬스 커넥트 기록, 헬스 커넥트 안의 다른 출처(삼성 헬스·Strava 등)가 같은 달리기를 둘 다 쓰면
// 성장·도장·선물·배지에 두 번 쓰이므로, 하나만 남기고 나머지는 `mergedRuns`(id → 남긴 기록 id)로 옮긴다.
//
// 기준(바꾸려면 본기지 결정):
//   같은 달리기 = 두 기록이 겹친 시간이 "짧은 쪽 시간"의 50% 이상. 단 둘 다 달린 길이 있으면(앱 GPS·GPX 파일끼리) 따로 기록한 것으로 보고 합치지 않는다. 겹침이 50% 미만이거나 같은 날 따로 달린 두 번은 합치지 않는다.
//   남길 쪽 = ① 달린 길(route)이 있는 쪽 → ② 기록 방식이 확실한 쪽(직접 시작 > 자동 감지 > 모름 > 손 입력) → ③ 더 긴 쪽 → ④ 이미 성장에 반영한 쪽 → ⑤ id 순서.
//   진 쪽이 이미 성장에 반영된 기록이면 남긴 쪽이 "반영됨"을 이어받는다(같은 달리기라서 다시 반영하지 않는다).
//   남긴 기록에는 mergedFrom: [{ id, source, sourceName, recordingMethod }]이 붙고, 기록장이 "같은 달리기로 합쳤어요"라고 보여 준다.
// 순수 함수라 node에서 시험한다. store를 다루는 것은 consolidateStore 하나.
import { isDeletedRun, isSampleRun } from './run-eligibility.js';

export const OVERLAP_SHARE = 0.5;
const METHOD_RANK = { active: 3, auto: 2, unknown: 1, manual: 0 };

const startMs = run => Date.parse(run?.startedAt);
// 위치 기록의 겹침은 예전과 같은 활동 시간 범위로 비교한다.
const durationMs = run => (Number(run?.elapsedSec ?? run?.durationSec) || 0) * 1000;
const hasRoute = run => run?.hadRoute === true || (Array.isArray(run?.route) && run.route.length >= 2);
const methodRank = run => METHOD_RANK[run?.recordingMethod ?? 'unknown'] ?? 1;

/** 두 기록이 겹친 시간 ÷ 짧은 쪽 시간 (0~1) */
export function overlapShare(a, b) {
  const sa = startMs(a), sb = startMs(b), da = durationMs(a), db = durationMs(b);
  if (!Number.isFinite(sa) || !Number.isFinite(sb) || !(da > 0) || !(db > 0)) return 0;
  const overlap = Math.min(sa + da, sb + db) - Math.max(sa, sb);
  return overlap > 0 ? overlap / Math.min(da, db) : 0;
}

const isHealth = run => run?.source === 'health';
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
export function compareKeep(a, b) {
  return (hasRoute(b) - hasRoute(a)) || (methodRank(b) - methodRank(a)) || (durationMs(b) - durationMs(a)) ||
    (Number(Boolean(b.applied)) - Number(Boolean(a.applied))) || String(a.id).localeCompare(String(b.id));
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
  for (let p = 0; p < order.length; p++) {
    for (let q = p + 1; q < order.length; q++) {
      if (startMs(list[order[q]]) >= startMs(list[order[p]]) + durationMs(list[order[p]])) break; // 이후는 모두 안 겹친다
      if (isSameRun(list[order[p]], list[order[q]])) parent[find(order[q])] = find(order[p]);
    }
  }
  const groups = new Map();
  list.forEach((_, i) => { const root = find(i); (groups.get(root) ?? groups.set(root, []).get(root)).push(i); });
  const drop = new Set(), merged = [], replace = new Map();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const sorted = [...members].sort((x, y) => compareKeep(list[x], list[y]));
    const keeper = { ...list[sorted[0]] };
    const from = [...(keeper.mergedFrom ?? [])];
    for (const i of sorted.slice(1)) {
      const run = list[i];
      from.push(...(run.mergedFrom ?? []), { id: run.id, source: run.source ?? null, sourceName: run.sourceName ?? null, recordingMethod: run.recordingMethod ?? null });
      merged.push({ id: run.id, into: keeper.id });
      if (run.applied && !keeper.applied) { keeper.applied = true; delete keeper.pending; }
      // 성장에 반영한 시각(행사 판정, core/events.js): 둘 다 있으면 이른 쪽을 남긴다(2026-12-08 A16 2-4)
      if (run.appliedAt && (!keeper.appliedAt || Date.parse(run.appliedAt) < Date.parse(keeper.appliedAt))) keeper.appliedAt = run.appliedAt;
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
  const ids = new Set(deleted.flatMap(run => [run.id, ...(run.aliases ?? [])]));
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
  const remap = key => {
    const list = s.get(key);
    if (!Array.isArray(list) || !list.some(item => into.has(item?.runId))) return;
    s.set(key, list.map(item => (into.has(item?.runId) ? { ...item, runId: into.get(item.runId) } : item)));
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
