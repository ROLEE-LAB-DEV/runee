// 헬스 커넥트(폰의 건강 저장소)에서 읽은 운동 기록을 앱의 달린 기록(`runs`)으로 바꿔 넣는다.
// 읽기는 core/native.js의 health.readRuns가 하고, 이 모듈은 모양 바꾸기·중복 거르기·저장만 한다(순수에 가깝게 만들어 node에서 시험).
// 2026-11-22 사용자 결정: 성장은 가입한 뒤에 달린 기록으로만 쌓는다. 가입 전 기록은 `past: true`로 넣어 두고
// "내 평소 달리기"(강도와 알림의 기준)로만 쓴다(core/past-runs.js). 가입 뒤 기록은 전처럼 성장에 반영한다(ctx.applyRun).
import { buildRun, localIsoTime, makeRunId, prepareRoute, routeForStorage } from '../run/lib/geo.js';
import { fastTrackPoints, processTrack } from '../run/lib/track.js';
import { scanFastSegments } from '../run/lib/fast-segments.js';
import { fastSpeedLimit } from './fast-baseline.js';
import * as health from './health.js';
import { recordingMethod } from './health.js';
import { consolidateInto, deletedRunMatcher, mergedIds, transact } from './run-merge.js';
import { baselineOf, joinDayStart, markPastRuns, startedBeforeJoin } from './past-runs.js';
import { hasFirstTotals, isReplayPace } from './run-growth-replay.js';
import { isWaitingRun } from './run-eligibility.js';
import { gate as ageGate } from './friends.js';

const isQuotaError = e => e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014 || /quota/i.test(String(e?.message ?? ''));
const ACTIVITY = { running: 'run', trackAndField: 'run', runningTreadmill: 'treadmill' };

function runIdentity(item) {
  const startMs = Date.parse(item?.startedAt);
  if (!Number.isFinite(startMs)) return null;
  const durationSec = Math.round(item.durationSec);
  const distanceM = Math.round(item.distanceM);
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Number.isFinite(distanceM) || distanceM <= 0) return null;
  const startedAt = localIsoTime(startMs);
  // 같은 기록을 다시 가져와도 한 번만 들어가게, 기록 앱이 붙인 고유 번호를 쓴다(없으면 시작 분·거리)
  const key = item.platformId ? String(item.platformId).replace(/[^\w-]+/g, '') : { startedAt, distanceM, route: null };
  return { startedAt, durationSec, distanceM, key };
}

/** health.health.readRuns의 한 줄 → 앱의 run (쓸 수 없는 기록이면 null) */
export function toRun(item, { fastLimit, filterFast = true } = {}) {
  const identity = runIdentity(item);
  if (!identity) return null;
  // 기록한 앱이 경로를 썼고 읽기 권한이 있으면 지도에 넣는다.
  let points = null, fastScan;
  if (item.routePoints?.length >= 3) {
    try {
      const processed = processTrack(item.routePoints).points;
      if (processed.length >= 3 && prepareRoute(processed).ok) {
        points = processed;
        if (filterFast) {
          const raw = fastTrackPoints(item.routePoints);
          fastScan = scanFastSegments(raw, fastLimit);
        }
      }
    } catch { points = null; }
  }
  const run = buildRun({
    source: 'health', title: '헬스 커넥트 달리기', ...identity, points, fastScan, filterFast,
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
 *     past(이번에 들어온 가입 전 기록 수), ids(성장에 반영할 가입 뒤 기록), routesDropped(공간 부족으로 길을 저장하지 못한 기록 수) }
 */
export function mergeRuns(store, items, { now = new Date(), droppedRouteIds = new Set() } = {}) {
  const existing = store.get('runs') ?? [];
  const ids = new Set(existing.map(r => r.id));
  const gone = mergedIds(store); // 이미 같은 달리기로 합쳐서 치운 기록은 다시 가져와도 되살리지 않는다
  const wasDeleted = deletedRunMatcher(store);
  const fresh = [];
  const byId = new Map(existing.map(r => [r.id, r]));
  const routeUpdates = new Map();
  let skipped = 0, updated = 0, manual = 0;
  for (const item of items.toSorted((a, b) => Date.parse(a?.startedAt) - Date.parse(b?.startedAt))) {
    const identity = runIdentity(item);
    if (!identity) { skipped++; continue; }
    if (recordingMethod(item) === 'manual') manual++;
    const id = makeRunId('health', identity.key);
    const old = byId.get(id);
    // 처음 길을 채우는 기록은 반영 여부와 관계없이 원본 점과 개인 기준으로 다시 센다.
    const backfill = old && !old.route?.length && item.routePoints?.length >= 3 && !routeUpdates.has(id);
    const filterFast = backfill || (!old && !ids.has(id) && !gone.has(id));
    const run = toRun(item, { filterFast, fastLimit: filterFast ? fastSpeedLimit(store, identity.startedAt, fresh) : undefined });
    if (wasDeleted(run)) { skipped++; continue; }
    if (old) {
      if ((!old.recordingMethod || old.recordingMethod === 'unknown') && run.recordingMethod !== 'unknown') {
        byId.set(run.id, { ...old, recordingMethod: run.recordingMethod });
        updated++;
      }
      // 전에 길 없이 가져온 기록에 이번에 읽은 길을 채운다.
      if (backfill && run.route?.length) {
        const update = { route: routeForStorage(run) };
        // 기본 백업에서 길만 뺀 기록은 이미 계산한 구간과 합계를 유지한다.
        if (!old.applied || !(isReplayPace(old.pace, old.durationSec) || old.fastRule || hasFirstTotals(old))) {
          // 반영 전이라면 새 경로를 쓴다. 반영 후에도 뒤늦게 옛 구간으로 돌아가지 않게 한다.
          if (old.pace !== undefined) update.pace = undefined;
          // 합계가 같아도 뒤늦게 온 구간별 속도를 성장에 넣으면 결과가 달라진다.
          if (old.applied) update.growthBeforeRoute = { distanceM: old.distanceM, durationSec: old.durationSec };
          // id, 반영 대기, 합친 출처 등 기존 기록의 상태는 유지한다.
          for (const key of ['distanceM', 'durationSec', 'elapsedSec', 'rawDistanceM', 'fastRule', 'fastSegments', 'fastDistanceM', 'fastSec']) {
            if (key in run) update[key] = run[key];
          }
        }
        routeUpdates.set(run.id, update);
      }
    }
    if (ids.has(run.id) || gone.has(run.id)) { skipped++; continue; }
    run.route = routeForStorage(run);
    ids.add(run.id);
    fresh.push(run);
  }
  // 처음 설정을 마치기 전에는 오늘을 임시 가입일로 본다.
  const joinedAt = store.get('profile')?.joinedAt ?? (store.get('app')?.onboarded ? null : now.toISOString());
  for (const run of fresh) if (startedBeforeJoin(run, joinedAt)) run.past = true;
  if (!fresh.length && !updated && !routeUpdates.size) {
    return { added: 0, skipped, total: items.length, updated, manual, merged: 0, past: 0, ids: [], routesDropped: droppedRouteIds.size };
  }
  const newRoutes = [...fresh, ...routeUpdates.values()].map(run => run.route).filter(route => route?.length);
  const save = withRoutes => transact(store, draft => {
    const runs = existing.map(({ id }) => {
      const run = byId.get(id);
      const update = routeUpdates.get(id);
      if (!update) return run;
      // 공간이 없어 길을 빼고 저장할 때는 기존 요약도 그대로 둔다.
      return withRoutes ? { ...run, ...update } : { ...run, route: update.route };
    });
    draft.set('runs', [...runs, ...fresh]);
    const { merged } = consolidateInto(draft);
    const dropped = [];
    if (!withRoutes) {
      // 저장소가 값을 복사하므로, 합친 뒤에도 경로의 내용으로 이번에 붙인 길을 찾는다.
      const routeKeys = new Set(newRoutes.map(route => JSON.stringify(route)));
      const savedRoutes = new Map(existing.map(run => [run.id, run.route]));
      for (const { id, into } of merged) {
        if (savedRoutes.get(id)?.length && !savedRoutes.get(into)?.length) savedRoutes.set(into, savedRoutes.get(id));
      }
      draft.set('runs', draft.get('runs').map(run => {
        if (!run.route?.length || !routeKeys.has(JSON.stringify(run.route))) return run;
        dropped.push(run.id);
        return { ...run, route: savedRoutes.get(run.id) ?? null };
      }));
    }
    markPastRuns(draft); // 합친 뒤에도 가입 전 기록은 past로
    return { merged, dropped };
  });
  let merged;
  try {
    ({ merged } = save(true));
    updated += routeUpdates.size;
  } catch (error) {
    if (!isQuotaError(error) || !newRoutes.length) throw error;
    const retry = save(false);
    merged = retry.merged;
    for (const id of retry.dropped) droppedRouteIds.add(id);
  }
  const left = new Map((store.get('runs') ?? []).map(r => [r.id, r]));
  for (const id of droppedRouteIds) if (!left.has(id) || left.get(id).route?.length) droppedRouteIds.delete(id);
  const added = fresh.filter(r => left.has(r.id));
  const settings = store.get('settings');
  const waiting = added.filter(r => isWaitingRun(left.get(r.id), settings));
  return { added: added.length, skipped, total: items.length, updated, manual, merged: merged.length,
    past: added.filter(r => left.get(r.id).past).length, ids: waiting.map(r => r.id), routesDropped: droppedRouteIds.size };
}

const WEEK_MS = 7 * 86_400_000;
/** 읽을 범위(주): 가입한 뒤 전부 + 기준으로 쓸 그 앞의 8주. 처음 설정 중이면 지난 8주 */
export function importWeeks(profile, now = Date.now(), baseWeeks = 8) {
  const joined = Date.parse(joinDayStart(profile?.joinedAt));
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
    const mergeOptions = { now: new Date(now), droppedRouteIds: new Set() };
    let result = mergeRuns(ctx.store, items, mergeOptions);
    let baseline = baselineOf(ctx.store, ctx.engine, new Date(now));
    // 쉬다 돌아온 사람: 가까운 8주에 기준으로 삼을 기록이 없으면 지난 1년까지 넓혀 가장 최근 것을 쓴다
    let widened = false;
    if (weeks === undefined && baseline && !baseline.known && range < 52) {
      // 넓혀 읽기만 실패하면 이미 넣은 최근 기록은 그대로 알린다("읽지 못했어요"라고 하면 다시 눌러도 새 기록이 없다고 나왔다, 2026-12-17 버그 사냥 2-8)
      let wide = null;
      try { wide = await health.health.readRuns(env, { weeks: 52, now }); } catch { wide = null; }
      if (wide) {
        const more = mergeRuns(ctx.store, wide, mergeOptions);
        result = { ...more, added: result.added + more.added, past: result.past + more.past, merged: result.merged + more.merged,
          manual: Math.max(result.manual, more.manual), ids: [...result.ids, ...more.ids] };
        baseline = baselineOf(ctx.store, ctx.engine, new Date(now));
        widened = true;
      }
    }
    // 처음 설정을 마친 뒤라면 오래된 기록부터 차례로 성장에 반영한다(처음 설정 중이면 홈의 "새 기록"에서 반영한다)
    let applied = 0;
    let applyDeferred = false;
    if (apply && ctx.store.get('app')?.onboarded && typeof ctx.applyRun === 'function') {
      const byTime = new Map((ctx.store.get('runs') ?? []).map(r => [r.id, Date.parse(r.startedAt)]));
      try {
        for (const id of [...result.ids].sort((a, b) => byTime.get(a) - byTime.get(b))) {
          const out = ctx.applyRun(id);
          if (out?.pending) break;
          if (out) applied++;
        }
      } catch (error) {
        // 기록은 이미 저장했다. 공간이 모자라면 성장 반영만 다음으로 미룬다.
        if (!isQuotaError(error)) throw error;
        applyDeferred = true;
      }
    }
    return { ...result, weeks: widened ? 52 : range, applied, baseline, widened, ...(applyDeferred && { applyDeferred }) };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

/**
 * 앱을 열 때·앞으로 가져올 때 새 기록을 조용히 읽어 온다(2026-12-14, 늦게 가져온 기록도 그 주 목표에 세기).
 * 허락 창은 띄우지 않는다: 처음 설정을 마쳤고, 나이 확인을 지났고, 헬스 커넥트 필수 허락(달린 기록)이 이미 있을 때만 읽는다.
 * 성장 반영은 하지 않는다(apply: false). 들어온 기록은 홈의 "성장에 반영하기"에서 이용자가 반영한다. 주간 목표는 반영 전 기록으로도 센다.
 * 아이폰(HealthKit)은 읽기 허락 여부를 앱에 알려 주지 않아(health.status의 required: null) 여기서는 읽지 않는다. 화면의 가져오기 단추는 그대로.
 * → importHealthRuns의 결과, 읽지 않았으면 null
 */
export async function catchUpHealthRuns(ctx, { env, now = Date.now(), weeks = CATCH_UP_WEEKS, cooldown, afterBirth = false } = {}) {
  if (!ctx?.store?.get('app')?.onboarded || ageGate(ctx.store.get('profile'), new Date(now)) !== 'ok') return null;
  // 나이를 확인한 뒤에만 다음 자동 읽기를 제한한다. 생년월일을 막 저장한 경우는 바로 한 번 읽는다.
  if (cooldown) {
    if (!afterBirth && now < cooldown.until) return null;
    cooldown.until = now + 30 * 60000;
  }
  const avail = await health.health.available(env);
  if (!avail?.available) return null;
  const status = await health.health.status(env);
  if (status?.required !== true) return null;
  return importHealthRuns(ctx, { weeks, env, apply: false, now });
}
/** 조용히 읽는 범위(주): 늦은 기록을 받아 주는 기간(core/goals.js LATE_DAYS 28일 + 그 주 7일)을 덮는다 */
export const CATCH_UP_WEEKS = 5;
