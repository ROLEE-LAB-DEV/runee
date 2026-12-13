import { nonnegative, sum, zeros, clamp } from './constants.js';
import { localDay, offsetMs, timestamp } from './dates.js';
import { RUN_CADENCE_MIN_SHARE } from './constants.js';

/** @typedef {{lat: number, lon: number, t?: number}} Point */
/** @typedef {{id: string, startedAt: string, utcOffsetMinutes?: number, durationSec: number, distanceM: number, climbM?: number, elevGainM?: number, source?: string, recordingMethod?: 'active' | 'auto' | 'manual' | 'unknown', activity?: 'walk' | 'run' | 'treadmill' | 'other', runCadenceShare?: number, zones?: number[] | Record<string, number> | null, route?: Point[] | null}} Run */
/** @typedef {{id: string, start: number, end: number, day: number, seconds: number, distance: number, climb: number, zones: number[] | null, route: Point[] | null, edges: {seconds: number, distance: number}[] | null, manual: boolean, activity: 'walk' | 'run' | undefined, notRun: 'walk' | 'other' | 'cadence' | undefined}} RunPart */
/** @typedef {{start: number, end: number, day: number, parts: RunPart[]}} Session */

const LAST_KOREA_MS = Date.parse('9999-12-31T23:59:59.999+09:00');

/**
 * 기록의 날짜는 그 기록에 적힌 시간대(`utcOffsetMinutes`)로, 없으면 넘겨받은 시간대(기본 한국 시간)로 정한다.
 * 기록에 시간대가 적혀 있으면 이용자가 나중에 다른 시간대로 옮겨도 지난 기록의 날짜와 주가 바뀌지 않는다.
 * 둘째 인자는 `{ offset }`(밀리초) 객체다. 숫자를 그대로 받지 않는다(`runs.map(readRun)`의 배열 번호가 시간대로 읽히지 않게).
 * @param {Run} run @param {{offset?: number}} [zone] @returns {RunPart}
 */
export function readRun(run, zone) {
  const offset = zone !== null && typeof zone === 'object' ? zone.offset : undefined;
  if (typeof run?.id !== 'string' || !run.id || !Number.isFinite(run.durationSec)) {
    throw new RangeError('Invalid run');
  }
  const start = timestamp(run.startedAt);
  const seconds = Math.max(0, run.durationSec);
  const end = start + seconds * 1000;
  const climb = run.climbM === undefined ? run.elevGainM : run.climbM;
  if (!nonnegative(run.distanceM) || (climb !== undefined && !nonnegative(climb))) {
    throw new RangeError('Invalid run');
  }
  if ((seconds > 0 && end <= start) || end > LAST_KOREA_MS) throw new RangeError('Invalid run end');
  let zones = null;
  if (run.zones != null) {
    if (typeof run.zones !== 'object') throw new RangeError('Invalid run zones');
    const provided = run.zones;
    zones = Array.isArray(provided) ? [...provided] : zeros().map((_, i) => {
      const key = 'z' + (i + 1);
      return Object.hasOwn(provided, key) ? provided[key] : 0;
    });
    if (zones.length !== 5 || !zones.every(nonnegative) || !Number.isFinite(sum(zones) * 5)) {
      throw new RangeError('Invalid run zones');
    }
    const total = sum(zones);
    if (total === 0) zones = null;
    else if (total > seconds / 60) {
      const scale = (seconds / 60) / total;
      zones = zones.map((minutes) => minutes * scale);
    }
  }
  const route = Array.isArray(run.route) ? run.route : null;
  const edges = edgesOf(route, seconds);
  // 달리기 판정 세 겹: ① 종류(달리기·러닝머신만 달리기) ② 기록 방식(손 입력은 뺀다) ③ 달리는 발걸음의 몫.
  // 값이 없는 겹은 건너뛴다(예전 기록과 결과가 같다). 발걸음은 '달리기'로 표시된 기록도 걸음으로 돌린다.
  const share = run.runCadenceShare;
  if (share !== undefined && share !== null && !(Number.isFinite(share) && share >= 0 && share <= 1)) throw new RangeError('Invalid run cadence share');
  const notRun = run.activity === 'walk' ? 'walk' : run.activity === 'other' ? 'other'
    : Number.isFinite(share) && share < RUN_CADENCE_MIN_SHARE ? 'cadence' : undefined;
  const activity = notRun ? 'walk' : run.activity === 'run' || run.activity === 'treadmill' ? 'run' : undefined;
  return { id: run.id, start, end, day: localDay(start, run.utcOffsetMinutes === undefined ? offset : offsetMs(run.utcOffsetMinutes)), seconds, edges, activity,
    distance: edges ? sum(edges.map((edge) => edge.distance)) : run.distanceM,
    climb: climb ?? 0, zones, route, notRun, manual: run.source === 'manual' || run.recordingMethod === 'manual' };
}

// 얼린(바뀔 수 없는) 경로는 구간을 한 번만 센다(2026-12-13, 앱은 저장한 경로를 얼려서 넘긴다). 결과는 같은 식으로 센 값이고 함께 얼린다.
const edgeMemo = new WeakMap();
const frozenPoints = (route) => Object.isFrozen(route) && route.every((p) => p !== null && typeof p === 'object' && Object.isFrozen(p));
/** @param {Point[] | null} route @param {number} seconds */
function edgesOf(route, seconds) {
  const compute = () => (timedRoute(route, seconds) ? routeEdges(route, seconds) : null);
  if (!route) return compute();
  let bySeconds = edgeMemo.get(route);
  if (!bySeconds) {
    if (!frozenPoints(route)) return compute();
    bySeconds = new Map();
    edgeMemo.set(route, bySeconds);
  }
  if (!bySeconds.has(seconds)) {
    const edges = compute();
    bySeconds.set(seconds, edges && Object.freeze(edges.map((edge) => Object.freeze(edge))));
  }
  return bySeconds.get(seconds);
}

/** @param {RunPart} a @param {RunPart} b */
function compare(a, b) {
  return a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** @param {RunPart} run */
function detailKey(run) {
  return JSON.stringify([run.distance, run.climb, run.zones, run.route?.map((p) => [p?.lat, p?.lon, p?.t]),
    run.activity === 'walk' ? 0 : run.activity === 'run' ? 1 : 2]);
}

/** @param {RunPart[]} records @param {number} cutoff @returns {Session[]} */
export function sessionsThrough(records, cutoff) {
  const byId = new Map();
  for (const run of records) {
    if (run.manual || run.seconds === 0 || run.end > cutoff) continue;
    const previous = byId.get(run.id);
    if (!previous || run.seconds > previous.seconds || (run.seconds === previous.seconds &&
        (run.start < previous.start || (run.start === previous.start && detailKey(run) < detailKey(previous))))) {
      byId.set(run.id, run);
    }
  }
  // Longest first. A binary search finds the only two accepted neighbors that can overlap.
  const kept = [];
  for (const run of [...byId.values()].sort((a, b) => b.seconds - a.seconds || compare(a, b))) {
    let low = 0;
    let high = kept.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (kept[middle].start < run.start) low = middle + 1;
      else high = middle;
    }
    if ((low > 0 && kept[low - 1].end > run.start) || (low < kept.length && kept[low].start < run.end)) continue;
    kept.splice(low, 0, run);
  }

  const sessions = [];
  for (const run of kept) {
    const previous = sessions.at(-1);
    if (previous && run.start - previous.end <= 15 * 60_000) {
      previous.end = run.end;
      previous.parts.push(run);
    } else {
      sessions.push({ start: run.start, end: run.end, day: run.day, parts: [run] });
    }
  }
  return sessions;
}

/** @param {Point} a @param {Point} b */
function distanceBetween(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(clamp(h, 0, 1)));
}

/** @param {Point[] | null | undefined} route @param {number} duration */
function timedRoute(route, duration) {
  return Array.isArray(route) && route.length > 1 &&
    route.every((p, i) => Number.isFinite(p?.lat) && Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 && nonnegative(p.t) &&
      p.t <= duration && (!i || p.t >= route[i - 1].t)) &&
    route.at(-1).t > route[0].t;
}

/** @param {number} speed @param {number} baseline */
function intensity(speed, baseline) {
  const ratio = speed / baseline;
  if (ratio < 0.92) return 0;
  if (ratio < 1.04) return 1;
  if (ratio < 1.10) return 2;
  if (ratio < 1.18) return 3;
  return 4;
}

function routeEdges(route, duration) {
  const edges = [{ seconds: route[0].t, distance: 0 }];
  for (let i = 1; i < route.length; i++) {
    const seconds = route[i].t - route[i - 1].t;
    const distance = distanceBetween(route[i - 1], route[i]);
    edges.push({ seconds, distance: distance > 10 * seconds ? 0 : distance });
  }
  edges.push({ seconds: duration - route.at(-1).t, distance: 0 });
  return edges;
}

function routeSplits(edges) {
  const splits = [];
  let metres = 0;
  let elapsed = 0;
  for (const edge of edges) {
    let { distance, seconds } = edge;
    while (metres + distance >= 1000) {
      const step = 1000 - metres;
      const time = seconds * (step / distance);
      splits.push({ seconds: elapsed + time, distance: 1000 });
      distance -= step;
      seconds -= time;
      metres = 0;
      elapsed = 0;
    }
    metres += distance;
    elapsed += seconds;
  }
  if (metres > 0 || elapsed > 0) splits.push({ seconds: elapsed, distance: metres });
  return splits;
}

/** @param {number[]} speeds */
export function median(speeds) {
  const ordered = speeds.toSorted((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}

// Work in active time. Join adjacent heart-rate blocks before mixing their zones.
// Classify the minute by its midpoint so a short final minute stays inside the run.
/** @param {Session} session @param {number} baseline @param {boolean} allowHard */
export function minuteProfile(session, baseline, allowHard, paceKnown = true) {
  const speedLimit = allowHard ? Math.min(6, baseline * 1.5) : 6;
  const isRunning = (speed) => speed >= 1.4 && speed <= speedLimit;
  const parts = session.parts.map((part) => {
    const speed = part.distance / part.seconds;
    const usable = part.activity !== 'walk' && speed <= speedLimit;
    const splits = usable && part.edges ? routeSplits(part.edges) : null;
    const runningByAverage = usable && (part.activity === 'run' || isRunning(speed));
    const runningSeconds = splits ? sum(splits.filter((split) => isRunning(split.distance / split.seconds))
      .map((split) => split.seconds)) : runningByAverage ? part.seconds : 0;
    const contributes = Boolean(splits) ? isRunning(speed) || runningSeconds > 0 : runningByAverage;
    return { part, speed, splits, timed: Boolean(splits) && contributes, contributes, runningSeconds };
  });
  // A whole walking record uses up daily time, but cannot warm up, set the pace of,
  // or supply heart-rate and climb credit to a neighboring running record.
  const valid = parts.filter(({ contributes }) => contributes);
  const untimed = valid.filter(({ timed }) => !timed);
  const average = untimed.length ? sum(untimed.map(({ part }) => part.distance)) / sum(untimed.map(({ part }) => part.seconds)) : 0;
  const distances = [];
  const measurements = [];
  const boundaries = new Set([0]);
  let seconds = 0;
  for (const { part, contributes } of parts) {
    if (!contributes) boundaries.add(seconds);
    seconds += part.seconds;
    if (!contributes) boundaries.add(seconds);
    const zones = contributes && part.zones ? part.zones : null;
    const previous = measurements.at(-1);
    if (previous && Boolean(previous.zones) === Boolean(zones)) {
      previous.end = seconds;
      if (zones) for (let z = 0; z < 5; z++) previous.zones[z] += zones[z];
    } else measurements.push({ end: seconds, zones: zones?.slice() ?? null });
  }

  // Do not restart a kilometer when a device splits the same timed route into two records.
  let elapsed = 0;
  for (let index = 0; index < parts.length;) {
    const { part, speed, contributes, timed, splits: ownSplits } = parts[index++];
    if (!timed) {
      elapsed += part.seconds;
      distances.push({ end: elapsed, speed: contributes ? average : speed, running: contributes, advancesPhase: contributes });
      continue;
    }
    const joined = [part];
    let end = elapsed + part.seconds;
    while (parts[index]?.timed) {
      joined.push(parts[index].part);
      end += parts[index++].part.seconds;
    }
    const splits = joined.length === 1 ? ownSplits : routeSplits(joined.flatMap((part) => part.edges));
    for (const [i, split] of splits.entries()) {
      elapsed += split.seconds;
      const pace = split.distance / split.seconds;
      distances.push({ end: i === splits.length - 1 ? end : elapsed, speed: pace,
        running: isRunning(pace), advancesPhase: true });
    }
    elapsed = end;
  }

  const climbMinutes = Math.ceil(sum(session.parts.filter((part) => part.activity !== 'walk')
    .map((part) => part.seconds)) / 60);
  for (const { end } of measurements) boundaries.add(end);
  const times = [...boundaries].sort((a, b) => a - b);
  let runningSeconds = 0;
  let previousEnd = 0;
  for (const distance of distances) {
    if (distance.running) runningSeconds += distance.end - previousEnd;
    previousEnd = distance.end;
  }
  function* minutes() {
    if (!runningSeconds) return;
    let split = 0;
    let boundary = 0;
    let hardLeft = 20;
    let fastNoticeLeft = 20;
    let blockStart = 0;
    for (const { end, zones } of measurements) {
      const slots = [];
      while (times[boundary] < end) {
        const start = times[boundary++];
        const stop = times[boundary];
        for (let left = start; left < stop; left += 60) {
          const right = Math.min(left + 60, stop);
          slots.push({ center: (left + right) / 2, fraction: (right - left) / 60 });
        }
      }
      const blockMinutes = (end - blockStart) / 60;
      const targets = zones && [...zones, Math.max(0, blockMinutes - sum(zones))];
      const seen = targets?.map(() => 0);
      blockStart = end;
      for (const [i, { center, fraction }] of slots.entries()) {
        while (split + 1 < distances.length && distances[split].end < center) split++;
        const { speed, running, advancesPhase } = distances[split];
        // 내 기준 속도를 아직 모를 때(10분 이상 기록이 셋 모이기 전)는 시작값(2.5m/s)보다 느려도 보통 강도로 본다.
        // 느린 초보의 첫 달리기들이 가장 낮은 강도로 깎이지 않게 한다.
        const paceZone = running ? Math.min(Math.max(intensity(speed, baseline), paceKnown ? 0 : 1), allowHard ? 4 : 2) : 0;
        const paceFast = paceZone === 4 ? Math.min(fastNoticeLeft, fraction) : 0;
        if (paceZone >= 3) fastNoticeLeft = Math.max(0, fastNoticeLeft - fraction);
        // 총량(인정 부하·땀방울)을 정하는 강도. 누구나 내주는 기록(시간·거리)에서만 나온다: 심박을 내준 사람과 아닌 사람이 같다(A4 결정 7).
        function* paced(time) {
          if (paceZone >= 3) {
            const hard = Math.min(hardLeft, time);
            hardLeft -= hard;
            if (hard) yield [paceZone, hard];
            if (hard < time) yield [2, time - hard];
          } else yield [paceZone, time];
        }
        function* portions() {
          let left = fraction;
          while (targets && left > 1e-9) {
            let bucket = -1;
            let largest = -Infinity;
            for (let z = 0; z < targets.length; z++) {
              if (targets[z] - seen[z] <= 1e-9) continue;
              const shortfall = targets[z] * (i + 1) / slots.length - seen[z];
              if (shortfall > largest) {
                largest = shortfall;
                bucket = z;
              }
            }
            if (bucket < 0) break;
            const take = Math.min(left, targets[bucket] - seen[bucket]);
            seen[bucket] += take;
            left -= take;
            yield [bucket === 5 ? null : bucket, take];
          }
          if (left) yield [null, left];
        }
        for (const [measured, time] of portions()) {
          // zone = 다섯 능력치로 나누는 데 쓰는 강도(심박이 있으면 심박), loadZone = 총량을 정하는 강도(늘 속도).
          for (const [loadZone, part] of paced(time)) {
            yield measured !== null
              ? { zone: measured, loadZone, fraction: part, running, advancesPhase, paceFast: paceFast * (part / fraction), unordered: true }
              : { zone: loadZone, loadZone, fraction: part, running, advancesPhase, paceFast: paceFast * (part / fraction) };
          }
        }
      }
    }
  }
  return { seconds, climbMinutes, minutes: minutes(), runningMinutes: runningSeconds / 60, metres: sum(valid.map(({ part }) => part.distance)),
    climb: sum(valid.map(({ part }) => part.climb)),
    paceSamples: valid.filter(({ part, runningSeconds }) => part.seconds >= 600 && runningSeconds > 0)
      .map(({ part, speed }) => ({ start: part.start, speed })),
    speedLimit };
}
