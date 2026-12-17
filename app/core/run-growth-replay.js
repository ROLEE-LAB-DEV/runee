import { RUN_CADENCE_MIN_SHARE } from '../../engine/lib/constants.js';
import { frozenSummary, growthRoute, summaryValues } from '../../engine/lib/runs.js';
import { isDeletedRun } from './run-eligibility.js';
import { movingPoints, runDistanceRoute, runTiming } from '../run/lib/auto-pause.js';
import { FAST_RULE } from '../run/lib/fast-segments.js';

const RAD = Math.PI / 180;
// 엔진의 거리 계산과 같은 반지름을 쓴다.
const EARTH_DIAMETER = 12_742_000;
const METRES_PER_DEGREE = EARTH_DIAMETER * RAD / 2;
const PACE_FIELDS = ['startedAt', 'durationSec', 'distanceM', 'utcOffsetMinutes', 'activity'];

// 기기에 남은 값도 백업을 읽을 때와 같은 기준으로 거른다.
export function hasFirstTotals(run) {
  const first = run?.growthBeforeRoute;
  if (!first || typeof first !== 'object' || Array.isArray(first) || Object.keys(first).length !== 2 ||
      !run.applied || run.source !== 'health' || run.pace != null ||
      !Number.isFinite(first.distanceM) || first.distanceM <= 0 ||
      !Number.isFinite(first.durationSec) || first.durationSec <= 0) return false;
  // 엔진이 읽을 수 있는 종료 시각이어야 한다.
  const start = Date.parse(run.startedAt);
  const end = start + first.durationSec * 1000;
  return end > start && end <= Date.parse('9999-12-31T23:59:59.999+09:00');
}

// 옛 [시각, 거리] 쌍과 v:1도 읽고, 저장하거나 엔진에 넘길 때는 v:2로 맞춘다.
// 저장소가 얼린 v:2만 기억한다. 기록 시간을 고치면 마지막 점은 다시 확인한다.
const paceCache = new WeakMap();
function paceSummary(pace) {
  if (!pace || typeof pace !== 'object') return null;
  const known = paceCache.get(pace);
  if (known) return known;
  let source = pace;
  if (Array.isArray(pace)) {
    if (pace.length < 2 || !pace.every(pair => Array.isArray(pair) && pair.length === 2 &&
        Number.isFinite(pair[0]) && Number.isFinite(pair[1]))) return null;
    source = { v: 1, td: pace.flat() };
  }
  try {
    const td = summaryValues(source);
    if (!td) return null;
    const summary = source.v === 2 ? source : growthRoute({ growthRoute: source });
    const entry = { summary, last: td.at(-2) };
    if (frozenSummary(source)) {
      Object.freeze(summary);
      paceCache.set(pace, entry);
    }
    return entry;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function isReplayPace(pace, durationSec) {
  return Number.isFinite(durationSec) && paceSummary(pace)?.last <= durationSec;
}

// 좌표가 있는 기록은 그대로 둔다. 이미 요약인 값만 옮기며 원본은 바꾸지 않는다.
export function storedSummaries(run) {
  if (run?.growthRoute?.v === 1) run = { ...run, growthRoute: growthRoute({ growthRoute: run.growthRoute }) };
  if (run?.pace != null && run.pace.v !== 2) {
    const entry = paceSummary(run.pace);
    if (entry) run = { ...run, pace: entry.summary };
  }
  return run;
}

function replaySummary(run) {
  if ((run.route?.length && !run.applied) || !Number.isFinite(run.durationSec)) return null;
  const entry = paceSummary(run.pace);
  return entry && entry.last <= run.durationSec ? entry.summary : null;
}

// 경로가 늦게 온 워치는 처음 반영한 합계로 보상을 센다. 표시용 길과 차량 구간은 빼 둔다.
export function rewardRun(run) {
  if (!hasFirstTotals(run)) return run;
  const { growthBeforeRoute, elapsedSec, rawDistanceM, fastRule, fastSegments, fastDistanceM, fastSec, ...original } = run;
  return { ...original, distanceM: growthBeforeRoute.distanceM, durationSec: growthBeforeRoute.durationSec, route: null };
}

export function rewardRuns(runs) {
  return runs?.some(run => run?.growthBeforeRoute) ? runs.map(rewardRun) : runs;
}

export function runHistoryForGrowth(store, live = store.get('runs', []) || []) {
  live = rewardRuns(live);
  const saved = store.get('deletedRuns');
  if (!Array.isArray(saved)) return live;
  const deleted = saved.filter(run => isDeletedRun(run) && (run.applied || run.past === true));
  return deleted.length ? [...live, ...deleted] : live;
}

/** 계산에 필요한 값만 보관한다. 엔진에서 쓰는 구간 거리와 시간에는 위치나 방향이 없다. */
export function growthReplayOf(run, past = false) {
  run = rewardRun(run);
  const replay = past ? { past: true } : { applied: true };
  if (past && (run.source === 'manual' || run.recordingMethod === 'manual')) replay.source = 'manual';
  const fields = past ? PACE_FIELDS : [...PACE_FIELDS, 'climbM', 'elevGainM'];
  for (const field of fields) {
    if (run[field] != null) replay[field] = run[field];
  }
  if (replay.climbM !== undefined) delete replay.elevGainM;
  // 발걸음의 원래 비율 대신 성장 계산에서 걸음으로 보는지만 둔다.
  if (Number.isFinite(run.runCadenceShare) && run.runCadenceShare < RUN_CADENCE_MIN_SHARE) replay.runCadenceShare = 0;
  if (!past && run.zones != null) {
    replay.zones = Array.isArray(run.zones) ? run.zones : ['z1', 'z2', 'z3', 'z4', 'z5']
      .map(key => Object.hasOwn(run.zones, key) ? run.zones[key] : 0);
  }
  // 기본 백업을 복원한 뒤 지울 때도 같은 구간을 쓴다.
  const existing = replaySummary(run);
  if (existing) return { ...replay, pace: existing };
  // 차량 구간을 뺀 뒤 엔진에 넘기는 길을 쓴다. 튄 점을 빼면 원본과 점 수가 다를 수 있다.
  const pace = growthRoute(growthRun(run));
  if (isReplayPace(pace, run.durationSec)) replay.pace = pace;
  return replay;
}

/** 성장에만 쓸 입력. 이미 차량을 뺀 구간은 다시 자르지 않는다. */
export function growthRun(run) {
  if (hasFirstTotals(run)) return rewardRun(run);
  // 좌표로 되바꾸면 거리 끝자리가 달라질 수 있다.
  // 반영 뒤 다시 받은 좌표는 지도에만 쓴다.
  const summary = replaySummary(run);
  if (summary) {
    const { pace, ...rest } = run;
    return { ...rest, route: null, growthRoute: summary };
  }
  if (run.route == null && run.growthRoute != null) return run;
  if (run.fastRule !== FAST_RULE || !run.fastSegments?.length) return run;
  const timing = runTiming(run);
  const prepared = runDistanceRoute(run, timing);
  if (!(prepared.totalM > 0 && prepared.durationSec > 0 && run.distanceM > 0 && run.durationSec > 0)) return { ...run, route: null };
  const timed = movingPoints(run, prepared, timing);
  const scale = run.distanceM / prepared.totalM;
  const pace = timed.map((point, i) => [point.t, i ? (point.d - timed[i - 1].d) * scale : 0]);
  // 경계를 가로지른 선분은 앱 거리에는 남는다. 엔진에서 다시 잘릴 때는 저장 합계를 쓴다.
  if (pace.some(([t, metres], i) => !Number.isFinite(t) || i && metres > 10 * (t - pace[i - 1][0]))) return { ...run, route: null };
  return { ...run, route: routeFromPace(pace) };
}

export const replayGrowthRun = growthRun;

function routeFromPace(pace) {
  const [first] = pace;
  const route = [{ lat: 0, lon: 0, t: first[0] }];
  for (let i = 1; i < pace.length; i++) {
    const [t, metres] = pace[i];
    // 원점으로 돌아가는 선은 실제 이동이 아니다. 끊김으로 표시해 긴 구간이 튐으로 빠지지 않게 한다.
    // 거리마다 원점을 다시 쓰면 작은 구간을 더할 때 생기는 오차가 쌓이지 않는다.
    const seconds = t - pace[i - 1][0];
    const lon = Math.min(180, metres / METRES_PER_DEGREE);
    const distance = EARTH_DIAMETER * Math.asin(Math.sqrt(Math.sin(lon * RAD / 2) ** 2));
    const safeLon = distance > 10 * seconds ? lon * (1 - 2 * Number.EPSILON) : lon;
    route.push({ lat: 0, lon: safeLon, t }, { lat: 0, lon: 0, t, segBreak: true });
  }
  return route;
}
