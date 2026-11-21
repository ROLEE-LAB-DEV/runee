// 헬스 커넥트(폰의 건강 저장소)에서 읽은 운동 기록을 앱의 달린 기록(`runs`)으로 바꿔 넣는다.
// 읽기는 core/native.js의 health.readRuns가 하고, 이 모듈은 모양 바꾸기·중복 거르기·저장만 한다(순수에 가깝게 만들어 node에서 시험).
// 지난 8주 가져오기(briefs/v0.4-사용자피드백-11-19.md 3번)는 보통 기록과 똑같이 `runs`에 넣고,
// 성장 반영은 앱을 열 때·기록 화면의 기존 경로(ctx.applyRun / refreshBody)가 한다. 하루·주간 한도는 그대로 적용된다.
import { buildRun, localIsoTime } from '../run/lib/geo.js';
import * as health from './health.js';
import { recordingMethod } from './health.js';
import { consolidateInto, mergedIds, transact } from './run-merge.js';

const MIN_DISTANCE_M = 100;
const ACTIVITY = { running: 'run', trackAndField: 'run', runningTreadmill: 'treadmill' };

/** health.health.readRuns의 한 줄 → 앱의 run (쓸 수 없는 기록이면 null) */
export function toRun(item) {
  const startMs = Date.parse(item?.startedAt);
  if (!Number.isFinite(startMs)) return null;
  const durationSec = Math.round(item.durationSec);
  const distanceM = Math.round(item.distanceM);
  if (!(durationSec > 0) || !(distanceM >= MIN_DISTANCE_M)) return null;
  const startedAt = localIsoTime(startMs);
  // 같은 기록을 다시 가져와도 한 번만 들어가게, 기록 앱이 붙인 고유 번호를 쓴다(없으면 시작 분·거리)
  const key = item.platformId ? String(item.platformId).replace(/[^\w-]+/g, '') : { startedAt, distanceM, route: null };
  const run = buildRun({
    source: 'health', title: '헬스 커넥트 달리기', startedAt, points: null, durationSec, distanceM, key,
    activity: ACTIVITY[item.workoutType] ?? 'run',
    // 기록 방식(직접 시작·자동 감지·손 입력): 고친 플러그인(안드로이드)·HKWasUserEntered(아이폰)에서 읽는다. 모르면 'unknown'. 손 입력(manual)은 엔진이 성장에서 뺀다.
    recordingMethod: recordingMethod(item),
  });
  if (Number.isFinite(item.avgHeartRate)) run.avgHeartRate = item.avgHeartRate;
  if (item.sourceName) run.sourceName = String(item.sourceName);
  return run;
}

/**
 * 읽은 기록들을 저장소에 합친다. 이미 있는 것은 건너뛴다.
 * 단, 이미 들어와 있는데 기록 방식이 'unknown'(예전 가져오기)이면 이번에 읽은 방식으로 채운다(`updated`).
 * → { added, skipped, total, updated, manual(이번에 읽은 것 중 손 입력으로 보는 기록 수), merged(같은 달리기로 합친 기록 수), ids }
 */
export function mergeRuns(store, items) {
  const existing = store.get('runs') ?? [];
  const ids = new Set(existing.map(r => r.id));
  const gone = mergedIds(store); // 이미 같은 달리기로 합쳐서 치운 기록은 다시 가져와도 되살리지 않는다
  const fresh = [];
  const byId = new Map(existing.map(r => [r.id, r]));
  let skipped = 0, updated = 0, manual = 0;
  for (const item of items) {
    const run = toRun(item);
    if (run?.recordingMethod === 'manual') manual++;
    if (run && ids.has(run.id)) {
      const old = byId.get(run.id);
      if (old && (!old.recordingMethod || old.recordingMethod === 'unknown') && run.recordingMethod !== 'unknown') { old.recordingMethod = run.recordingMethod; updated++; }
    }
    if (!run || ids.has(run.id) || gone.has(run.id)) { skipped++; continue; }
    ids.add(run.id);
    fresh.push(run);
  }
  if (!fresh.length && !updated) return { added: 0, skipped, total: items.length, updated, manual, merged: 0, ids: [] };
  // 시간이 겹치는 기록(앱 GPS ↔ 헬스 커넥트, 헬스 커넥트 안의 다른 출처)은 한 번에 저장하면서 하나로 합친다(core/run-merge.js)
  const { merged } = transact(store, draft => {
    draft.set('runs', [...existing, ...fresh]);
    return consolidateInto(draft);
  });
  const left = new Map((store.get('runs') ?? []).map(r => [r.id, r]));
  const added = fresh.filter(r => left.has(r.id));
  return { added: added.length, skipped, total: items.length, updated, manual, merged: merged.length, ids: added.filter(r => !left.get(r.id).applied).map(r => r.id) };
}

/**
 * 지난 N주를 읽어 넣는다. 허락은 먼저 `ctx.permissions.ensure(ctx, 'health')`로 받은 뒤 부른다.
 * 오류는 { error } 로 돌려준다(저장된 기록은 그대로).
 */
export async function importHealthRuns(ctx, { weeks = 8, env, apply = true } = {}) {
  try {
    const items = await health.health.readRuns(env, { weeks });
    const result = mergeRuns(ctx.store, items);
    // 처음 설정을 마친 뒤라면 오래된 기록부터 차례로 성장에 반영한다(처음 설정 중이면 홈의 "새 기록"에서 반영한다)
    let applied = 0;
    if (apply && ctx.store.get('app')?.onboarded && typeof ctx.applyRun === 'function') {
      const byTime = new Map((ctx.store.get('runs') ?? []).map(r => [r.id, Date.parse(r.startedAt)]));
      for (const id of [...result.ids].sort((a, b) => byTime.get(a) - byTime.get(b))) {
        const out = ctx.applyRun(id);
        if (out?.pending) break;
        if (out) applied++;
      }
    }
    return { ...result, weeks, applied };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}
