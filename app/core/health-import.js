// 헬스 커넥트(폰의 건강 저장소)에서 읽은 운동 기록을 앱의 달린 기록(`runs`)으로 바꿔 넣는다.
// 읽기는 core/native.js의 health.readRuns가 하고, 이 모듈은 모양 바꾸기·중복 거르기·저장만 한다(순수에 가깝게 만들어 node에서 시험).
// 2026-11-22 사용자 결정: 성장은 가입한 뒤에 달린 기록으로만 쌓는다. 가입 전 기록은 `past: true`로 넣어 두고
// "내 평소 달리기"(강도와 알림의 기준)로만 쓴다(core/past-runs.js). 가입 뒤 기록은 전처럼 성장에 반영한다(ctx.applyRun).
import { buildRun, localIsoTime, prepareRoute } from '../run/lib/geo.js';
import { processTrack } from '../run/lib/track.js';
import * as health from './health.js';
import { recordingMethod } from './health.js';
import { consolidateInto, mergedIds, transact } from './run-merge.js';
import { baselineOf, markPastRuns, startedBeforeJoin } from './past-runs.js';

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
  // 기록한 앱이 헬스 커넥트에 경로를 같이 썼고 경로 읽기 권한이 있으면 달린 길을 넣는다(미니맵 인증이 열린다). 못 쓰는 경로면 길 없이 넣는다.
  let points = null;
  if (item.routePoints?.length >= 3) {
    try {
      const processed = processTrack(item.routePoints).points;
      if (processed.length >= 3 && prepareRoute(processed).ok) points = processed;
    } catch { points = null; }
  }
  const run = buildRun({
    source: 'health', title: '헬스 커넥트 달리기', startedAt, points, durationSec, distanceM, key,
    activity: ACTIVITY[item.workoutType] ?? 'run',
    // 기록 방식(직접 시작·자동 감지·손 입력): 고친 플러그인(안드로이드)·HKWasUserEntered(아이폰)에서 읽는다. 모르면 'unknown'. 손 입력(manual)은 엔진이 성장에서 뺀다.
    recordingMethod: recordingMethod(item),
  });
  if (Number.isFinite(item.avgHeartRate)) run.avgHeartRate = item.avgHeartRate;
  if (item.sourceName) run.sourceName = String(item.sourceName);
  // 출처: sourceId는 기록한 앱의 패키지 이름(같은 달리기 합치기가 출처를 가르는 데 쓴다), device는 기기 이름
  if (item.sourceId) run.sourceId = String(item.sourceId);
  if (item.device) run.device = String(item.device);
  return run;
}

/**
 * 읽은 기록들을 저장소에 합친다. 이미 있는 것은 건너뛴다.
 * 단, 이미 들어와 있는데 기록 방식이 'unknown'(예전 가져오기)이면 이번에 읽은 방식으로 채운다(`updated`).
 * 가입 전에 시작한 기록(처음 설정 중이면 모두)은 `past: true`로 넣는다: 성장에 반영하지 않고 기준으로만 쓴다.
 * → { added, skipped, total, updated, manual(이번에 읽은 것 중 손 입력으로 보는 기록 수), merged(같은 달리기로 합친 기록 수),
 *     past(이번에 들어온 가입 전 기록 수), ids(성장에 반영할 가입 뒤 기록) }
 */
export function mergeRuns(store, items, { now = new Date() } = {}) {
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
      if (old && !old.route?.length && run.route?.length) { old.route = run.route; updated++; }   // 전에 길 없이 가져온 기록에 이번에 읽은 길을 채운다
    }
    if (!run || ids.has(run.id) || gone.has(run.id)) { skipped++; continue; }
    ids.add(run.id);
    fresh.push(run);
  }
  // 처음 설정을 마치기 전에는 가입 시각이 없다: 지금 읽은 기록은 모두 가입 전의 것이다
  const joinedAt = store.get('profile')?.joinedAt ?? (store.get('app')?.onboarded ? null : now.toISOString());
  for (const run of fresh) if (startedBeforeJoin(run, joinedAt)) run.past = true;
  if (!fresh.length && !updated) return { added: 0, skipped, total: items.length, updated, manual, merged: 0, past: 0, ids: [] };
  // 시간이 겹치는 기록(앱 GPS ↔ 헬스 커넥트, 헬스 커넥트 안의 다른 출처)은 한 번에 저장하면서 하나로 합친다(core/run-merge.js)
  const { merged } = transact(store, draft => {
    draft.set('runs', [...existing, ...fresh]);
    const out = consolidateInto(draft);
    markPastRuns(draft); // 합친 뒤에도 가입 전 기록은 past로
    return out;
  });
  const left = new Map((store.get('runs') ?? []).map(r => [r.id, r]));
  const added = fresh.filter(r => left.has(r.id));
  const waiting = added.filter(r => !left.get(r.id).applied && !left.get(r.id).past);
  return { added: added.length, skipped, total: items.length, updated, manual, merged: merged.length,
    past: added.filter(r => left.get(r.id).past).length, ids: waiting.map(r => r.id) };
}

const WEEK_MS = 7 * 86_400_000;
/** 읽을 범위(주): 가입한 뒤 전부 + 기준으로 쓸 그 앞의 8주. 처음 설정 중이면 지난 8주 */
export function importWeeks(profile, now = Date.now(), baseWeeks = 8) {
  const joined = Date.parse(profile?.joinedAt);
  return Number.isFinite(joined) && joined < now ? Math.min(104, Math.ceil((now - joined) / WEEK_MS) + baseWeeks) : baseWeeks;
}

/**
 * 지난 N주를 읽어 넣는다. 허락은 먼저 `ctx.permissions.ensure(ctx, 'health')`로 받은 뒤 부른다.
 * 오류는 { error } 로 돌려준다(저장된 기록은 그대로).
 */
export async function importHealthRuns(ctx, { weeks, env, apply = true, now = Date.now() } = {}) {
  try {
    const profile = ctx.store.get('profile');
    const range = weeks ?? importWeeks(profile, now);
    let items = await health.health.readRuns(env, { weeks: range, now });
    let result = mergeRuns(ctx.store, items, { now: new Date(now) });
    let baseline = baselineOf(ctx.store, ctx.engine, new Date(now));
    // 쉬다 돌아온 사람: 가까운 8주에 기준으로 삼을 기록이 없으면 지난 1년까지 넓혀 가장 최근 것을 쓴다
    let widened = false;
    if (weeks === undefined && baseline && !baseline.known && range < 52) {
      items = await health.health.readRuns(env, { weeks: 52, now });
      const more = mergeRuns(ctx.store, items, { now: new Date(now) });
      result = { ...more, added: result.added + more.added, past: result.past + more.past, merged: result.merged + more.merged,
        manual: Math.max(result.manual, more.manual), ids: [...result.ids, ...more.ids] };
      baseline = baselineOf(ctx.store, ctx.engine, new Date(now));
      widened = true;
    }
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
    return { ...result, weeks: widened ? 52 : range, applied, baseline, widened };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}
