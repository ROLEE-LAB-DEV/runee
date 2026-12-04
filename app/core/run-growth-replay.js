import { RUN_CADENCE_MIN_SHARE } from '../../engine/lib/constants.js';
import { readRun } from '../../engine/lib/runs.js';
import { isDeletedRun } from './run-eligibility.js';
import { movingPoints, runDistanceRoute, runTiming } from '../run/lib/auto-pause.js';
import { FAST_RULE } from '../run/lib/fast-segments.js';

const RAD = Math.PI / 180;
// 엔진의 거리 계산과 같은 반지름을 쓴다.
const EARTH_DIAMETER = 12_742_000;
const METRES_PER_DEGREE = EARTH_DIAMETER * RAD / 2;
const PACE_FIELDS = ['startedAt', 'durationSec', 'distanceM', 'utcOffsetMinutes', 'activity'];

export function runHistoryForGrowth(store, live = store.get('runs', []) || []) {
  const saved = store.get('deletedRuns');
  if (!Array.isArray(saved)) return live;
  const deleted = saved.filter(run => isDeletedRun(run) && (run.applied || run.past === true));
  return deleted.length ? [...live, ...deleted] : live;
}

/** 계산에 필요한 값만 보관한다. 엔진에서 쓰는 구간 거리와 시간에는 위치나 방향이 없다. */
export function growthReplayOf(run, past = false) {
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
  const input = growthRun(run);
  const { edges } = readRun(input);
  if (edges) replay.pace = input.route.map(({ t }, index) => [t, edges[index].distance]);
  return replay;
}

/** 엔진의 기존 입력 형식에 맞춰, 거리만 같은 가상의 점을 메모리에서 만든다. */
export function growthRun(run) {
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

export function replayGrowthRun(run) {
  return run.deleted && run.pace?.length ? { ...run, route: routeFromPace(run.pace) } : growthRun(run);
}

function routeFromPace(pace) {
  const [first] = pace;
  const route = [{ lat: 0, lon: 0, t: first[0] }];
  for (let i = 1; i < pace.length; i++) {
    const [t, metres] = pace[i];
    // 같은 시각에 원점으로 돌아가는 선은 엔진에서 거리 0으로 센다.
    // 거리마다 원점을 다시 쓰면 작은 구간을 더할 때 생기는 오차가 쌓이지 않는다.
    const seconds = t - pace[i - 1][0];
    const lon = Math.min(180, metres / METRES_PER_DEGREE);
    const distance = EARTH_DIAMETER * Math.asin(Math.sqrt(Math.sin(lon * RAD / 2) ** 2));
    const safeLon = distance > 10 * seconds ? lon * (1 - 2 * Number.EPSILON) : lon;
    route.push({ lat: 0, lon: safeLon, t }, { lat: 0, lon: 0, t });
  }
  return route;
}
