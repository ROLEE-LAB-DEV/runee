// 위치점의 활동 초로 멈춘 구간을 찾는다. 손 일시 정지는 이 시계에서 이미 빠져 있다.
import { haversineM, prepareRoute } from './geo.js';
import { GAP_MS, MIN_STOP_SEC, STOP_SPEED_MS } from './track.js';
import { FAST_RULE, scanFastSegments } from './fast-segments.js';

export const AUTO_PAUSE_RULE = 'ap2';
export const STOP_WINDOW_SEC = 10;
export { MIN_STOP_SEC, STOP_SPEED_MS };
export const RESUME_SPEED_MS = 0.9;
export const NO_FIX_SEC = 15;
export const LONG_STOP_PROMPT_SEC = 15 * 60;
const MOVEMENT_WINDOW_SEC = 60;
const WINDOW_PROGRESS_M = 60;
const MIN_MOVEMENT_SEC = 120;
const MIN_MOVEMENT_M = 300;
const QUIET_AREA_SEC = 60;
const LEGACY_LONG_GAP_SEC = 5 * 60;
export const STOP_DRIFT_DIAMETER_M = 42; // 반경 20m 안에서 서로 반대편으로 찍힌 점도 같은 곳으로 본다.

const timedPoint = point => Number.isFinite(point?.t) && Number.isFinite(point.lat) && Number.isFinite(point.lon);
const atTime = (a, b, t) => {
  if (a.t >= t || a.t === b.t) return a;
  const share = (t - a.t) / (b.t - a.t);
  const lonDelta = ((b.lon - a.lon + 540) % 360) - 180;
  return { lat: a.lat + share * (b.lat - a.lat), lon: a.lon + share * lonDelta };
};

export function joinStops(stops, totalSec) {
  const joined = [];
  for (const { from, to } of stops.filter(s => Number.isFinite(s?.from) && Number.isFinite(s.to)).sort((a, b) => a.from - b.from)) {
    const start = Math.max(0, from), end = Math.min(totalSec, to);
    if (end <= start) continue;
    const last = joined.at(-1);
    if (last && start <= last.to) last.to = Math.max(end, last.to);
    else joined.push({ from: start, to: end });
  }
  return joined;
}

/** 멈춤 밖의 60초 창을 1초 간격으로 검사하고, 겹치는 시간과 거리는 한 번만 센다. */
export function trustedStops(stops, totalSec, points) {
  const joined = joinStops(stops, totalSec);
  if (!joined.length) return joined;
  const samples = points.filter(timedPoint);
  let seconds = 0, meters = 0;

  function addEvidence(first, last, from, to) {
    if (to - from < MOVEMENT_WINDOW_SEC) return false;
    let left = first, right = first, coveredThrough = from, coveredM = 0;
    let leftM = 0, rightM = 0;
    const edgeM = i => haversineM(samples[i], samples[i + 1]);
    const distanceAt = (i, cumulative, at) => i === last ? cumulative :
      cumulative + edgeM(i) * (at - samples[i].t) / (samples[i + 1].t - samples[i].t);
    for (let start = from, end; start <= to - MOVEMENT_WINDOW_SEC; start = Math.min(start + 1, to - MOVEMENT_WINDOW_SEC)) {
      end = start + MOVEMENT_WINDOW_SEC;
      while (left < last && samples[left + 1].t <= start) leftM += edgeM(left++);
      while (right < last && samples[right + 1].t <= end) rightM += edgeM(right++);
      if (haversineM(atTime(samples[left], samples[Math.min(left + 1, last)], start),
        atTime(samples[right], samples[Math.min(right + 1, last)], end)) >= WINDOW_PROGRESS_M) {
        const endM = distanceAt(right, rightM, end);
        seconds += end - Math.max(start, coveredThrough);
        meters += endM - (start < coveredThrough ? coveredM : distanceAt(left, leftM, start));
        coveredThrough = end;
        coveredM = endM;
        if (seconds >= MIN_MOVEMENT_SEC && meters >= MIN_MOVEMENT_M) return true;
      }
      if (start >= to - MOVEMENT_WINDOW_SEC) break;
    }
    return false;
  }

  let stopIndex = 0;
  for (let first = 0, last = 0; first < samples.length; first = last + 1) {
    last = first;
    // 위치가 끊긴 구간은 넘지 않는다. 달리기 속도로 이어진 추정 구간(est)은 이미 거리로 인정된 선이다.
    while (last + 1 < samples.length && samples[last + 1].t > samples[last].t &&
      (!samples[last + 1].segBreak || samples[last + 1].est) && !samples[last + 1].pauseBreak) last++;
    const end = Math.min(totalSec, samples[last].t);
    let start = Math.max(0, samples[first].t);
    while (joined[stopIndex]?.to <= start) stopIndex++;
    while (joined[stopIndex]?.from < end) {
      const stop = joined[stopIndex];
      if (addEvidence(first, last, start, stop.from)) return joined;
      start = Math.max(start, stop.to);
      if (start >= end) break;
      stopIndex++;
    }
    if (addEvidence(first, last, start, end)) return joined;
  }
  return [];
}

// 긴 정지는 점이 뜸하거나 잠깐 튀어도 같은 작은 범위에 머문 구간으로 잡는다.
function quietAreas(samples, stopSpeed, maxGap) {
  const areas = [];
  let open = null;
  let probe = 1;
  for (let first = 0; first < samples.length - 1; first++) {
    const start = samples[first];
    probe = Math.max(probe, first + 1);
    while (probe < samples.length && samples[probe].t - start.t < QUIET_AREA_SEC) probe++;
    if (probe === samples.length) break;
    if (haversineM(start, samples[probe]) > STOP_DRIFT_DIAMETER_M) continue;
    let last = first;
    while (last + 1 < samples.length) {
      const p = samples[last + 1], previous = samples[last];
      if (p.est || p.pauseBreak || p.t - previous.t > maxGap || haversineM(start, p) > STOP_DRIFT_DIAMETER_M ||
          p.segBreak && haversineM(previous, p) >= stopSpeed * (p.t - previous.t)) break;
      last++;
    }
    if (samples[last].t - start.t < QUIET_AREA_SEC) continue;
    if (last === samples.length - 1) open = start.t;
    else areas.push({ from: start.t, to: samples[last].t });
    first = last - 1;
  }
  return { areas, open };
}

// 창 앞쪽에서 아직 정지 위치로 다가가던 점을 멈춤에 포함하지 않는다.
function stopEdge(points, start, end, windowAt, quiet, shortWindow, stopSpeed, radius) {
  const last = points[end];
  if (haversineM(quiet, last) > radius) {
    for (let i = start + 1; i < end && points[i].t <= windowAt + shortWindow; i++) {
      if (haversineM(quiet, points[i]) > stopSpeed * (points[i].t - windowAt) &&
          haversineM(points[i], last) <= radius) return points[i].t;
    }
  }
  return windowAt;
}

// 재개를 확인한 창에서 정지 위치를 벗어나기 직전 점까지 경계를 되돌린다.
function resumeEdge(points, start, end, quiet, radius) {
  for (let i = end - 1; i > start; i--) {
    if (haversineM(quiet, points[i]) <= radius) return points[i].t;
  }
  return points[start].t;
}

export function scanStops(points, {
  windowSec = STOP_WINDOW_SEC,
  stopSpeed = STOP_SPEED_MS,
  resumeSpeed = RESUME_SPEED_MS,
  minStopSec = MIN_STOP_SEC,
  sparse = false,
} = {}) {
  const samples = points.filter(timedPoint);
  const stops = [];
  const close = (from, to) => { if (to - from >= minStopSec) stops.push({ from, to }); };
  let segment = 0, left = 0, shortLeft = 0, from = null, confirmed = false, pending = false;
  // 짧은 창은 화면 시계를 잡아 두고, 방향을 돌아온 직후의 이동도 가려낸다.
  const shortWindow = windowSec / 3;
  const radius = stopSpeed * windowSec / 2;

  for (let i = 1; i < samples.length; i++) {
    const p = samples[i], prev = samples[i - 1];
    const gap = p.t - prev.t;
    if (p.est || p.segBreak || (sparse && gap > windowSec)) {
      if (from !== null) {
        const end = confirmed && p.pauseBreak && Number.isFinite(p.pauseAt) ? Math.max(prev.t, Math.min(p.pauseAt, p.t)) : prev.t;
        close(from, end);
      }
      if (!p.est && !p.pauseBreak) {
        if (sparse) {
          // 줄인 길의 공백은 양끝이 아주 오래 같은 곳에 머문 경우에만 멈춤으로 본다.
          if (gap > LEGACY_LONG_GAP_SEC && haversineM(prev, p) <= STOP_DRIFT_DIAMETER_M) close(prev.t, p.t);
        } else if (p.segBreak && gap > GAP_MS / 1000 && haversineM(prev, p) < stopSpeed * gap) {
          close(prev.t, p.t);
        }
      }
      segment = left = shortLeft = i;
      from = null;
      confirmed = pending = false;
      continue;
    }
    if (gap <= 0) continue;
    const shortAt = p.t - shortWindow;
    while (shortLeft + 1 < i && samples[shortLeft + 1].t <= shortAt) shortLeft++;
    const recentSpeed = shortAt >= samples[segment].t
      ? haversineM(p, atTime(samples[shortLeft], samples[shortLeft + 1], shortAt)) / shortWindow : Infinity;
    pending = recentSpeed <= stopSpeed;

    const windowAt = p.t - windowSec;
    if (windowAt < samples[segment].t) continue;
    while (left + 1 < i && samples[left + 1].t <= windowAt) left++;
    const quiet = atTime(samples[left], samples[left + 1], windowAt);
    const speed = haversineM(quiet, p) / windowSec;
    if (from === null && speed <= stopSpeed && recentSpeed < resumeSpeed) {
      // 위치 간격이 창보다 길면 창 시작은 두 점 사이의 추정 시각이다. 직전 점부터 제자리였으면 그때부터 뺀다.
      from = gap > windowSec && haversineM(prev, p) <= stopSpeed * gap
        ? prev.t : stopEdge(samples, left, i, windowAt, quiet, shortWindow, stopSpeed, radius);
    } else if (from !== null && speed >= resumeSpeed) {
      const to = resumeEdge(samples, left, i, quiet, radius);
      close(from, to);
      from = null;
      confirmed = false;
    }
    if (from !== null && p.t - from >= minStopSec && speed <= stopSpeed && recentSpeed < resumeSpeed) confirmed = true;
  }
  const quiet = quietAreas(samples, stopSpeed, sparse ? windowSec : Infinity);
  // 짧은 창에서 경계를 잡았다면 긴 창이 접근·출발 시간까지 넓히지 않게 한다.
  const nearEdges = confirmed ? [...stops, { from, to: Infinity }] : stops;
  const snapSec = QUIET_AREA_SEC / 2;
  let edge = 0;
  function snapQuiet(area) {
    while (nearEdges[edge]?.to <= area.from) edge++;
    const first = nearEdges[edge];
    if (first && first.from < area.to && first.from - area.from <= snapSec) area.from = Math.max(area.from, first.from);
    for (let i = edge; nearEdges[i]?.from < area.to; i++) {
      const last = nearEdges[i];
      if (last.to < area.to && area.to - last.to <= snapSec) { area.to = last.to; break; }
    }
    return area;
  }
  const areas = quiet.areas.map(snapQuiet);
  const quietFrom = quiet.open === null ? null : snapQuiet({ from: quiet.open, to: Infinity }).from;
  const open = confirmed && (quietFrom === null || from < quietFrom) ? from : quietFrom;
  return { stops: joinStops([...stops, ...areas], Infinity), from: open, pending: pending || from !== null };
}

// 점이 끊겨도 마지막 창에서 멈춤을 확인했다면 전체 활동 시간의 끝까지 멈춤으로 잇는다.
export function stopsThrough({ stops, from }, totalSec, minStopSec = MIN_STOP_SEC) {
  const all = from !== null && totalSec - from >= minStopSec ? [...stops, { from, to: totalSec }] : stops;
  return joinStops(all, totalSec);
}

export function detectStops(points, opts = {}) {
  const lastSec = points.findLast(timedPoint)?.t ?? 0;
  const totalSec = opts.sparse ? Math.min(opts.totalSec ?? lastSec, lastSec) : (opts.totalSec ?? lastSec);
  return stopsThrough(scanStops(points, opts), totalSec, opts.minStopSec);
}

export function movingSeconds(totalSec, stops) {
  const stopped = joinStops(stops, totalSec).reduce((sum, { from, to }) => sum + to - from, 0);
  return Math.max(0, totalSec - stopped);
}

export function retime(points, stops) {
  const joined = joinStops(stops, Infinity);
  let index = 0, removed = 0;
  return points.map(point => {
    const { t } = point;
    if (!Number.isFinite(t)) return { ...point };
    while (joined[index]?.to <= t) {
      removed += joined[index].to - joined[index].from;
      index++;
    }
    const current = joined[index];
    return { ...point, t: Math.max(0, t - removed - (current ? Math.max(0, t - current.from) : 0)) };
  });
}

export function runTiming(run, settings, fastLimit) {
  const growthSec = run.durationSec ?? null;
  if (run.fastRule === FAST_RULE && run.fastSegments?.length) {
    const elapsedSec = run.elapsedSec ?? growthSec;
    const fastSec = run.fastSec ?? 0;
    const stops = run.autoPauses ?? [];
    return { movingSec: growthSec, elapsedSec, stoppedSec: Math.max(0, elapsedSec - growthSec - fastSec),
      stops, fastSegments: run.fastSegments, fastSec, fastDistanceM: run.fastDistanceM ?? 0, growthSec, recomputed: false };
  }
  // 가져온 옛 기록의 빠른 구간은 조회할 때만 계산한다. 성장과 저장은 원래 값을 쓴다.
  if (run.fastRule !== FAST_RULE && fastLimit !== undefined && growthSec > 0 && ['health', 'gpx'].includes(run.source) && run.route?.length > 1) {
    const { segments, distanceM } = scanFastSegments(run.route, fastLimit, { sparse: false }); // 옛 기록에는 띄엄띄엄 구간 규칙(12-16)을 소급하지 않는다.
    const span = run.route.at(-1).t;
    if (segments.length && span > 0) {
      const fastSec = (span - movingSeconds(span, segments)) * Math.min(1, growthSec / span);
      return { movingSec: growthSec - fastSec, elapsedSec: growthSec, stoppedSec: 0, stops: [],
        fastSegments: segments, fastSec, fastDistanceM: Math.min(run.distanceM ?? Infinity, distanceM), growthSec, recomputed: true };
    }
  }
  if (run.source === 'gps' && Array.isArray(run.autoPauses)) {
    const elapsedSec = run.elapsedSec ?? growthSec;
    return { movingSec: growthSec, elapsedSec, stoppedSec: Math.max(0, elapsedSec - growthSec),
      stops: run.autoPauses, growthSec, recomputed: false };
  }
  const recomputed = run.source === 'gps' && settings?.autoPause !== false &&
    (run.recordingMethod == null || run.recordingMethod === 'active') && growthSec > 0 &&
    Array.isArray(run.route) && run.route.filter(timedPoint).length >= 2;
  const stops = recomputed ? trustedStops(detectStops(run.route, { totalSec: growthSec, sparse: true }), growthSec, run.route) : [];
  const movingSec = recomputed ? movingSeconds(growthSec, stops) : growthSec;
  return { movingSec, elapsedSec: growthSec, stoppedSec: growthSec - movingSec, stops, growthSec, recomputed };
}

export function movingPoints(run, prepared, timing) {
  const offset = run.route?.find(point => Number.isFinite(point.t))?.t ?? 0;
  const exclusions = [...timing.stops, ...(timing.fastSegments ?? [])];
  const timed = retime(prepared.pts.map(point => ({ ...point, t: point.t + offset })), exclusions);
  const end = timed.at(-1)?.t;
  const scale = run.source === 'health' && end > 0 ? Math.min(1, timing.movingSec / end) : 1;
  return timed.map(point => ({ ...point, t: Math.min(point.t * scale, timing.movingSec) }));
}

export function runDistanceRoute(run, timing, prepared) {
  if (!timing.stops.length && !timing.fastSegments?.length) return prepared ?? prepareRoute(run.route);
  const stops = joinStops([...timing.stops, ...(timing.fastSegments ?? [])], Infinity);
  const useMovingDistance = !(timing.recomputed && timing.fastSegments?.length) &&
    Array.isArray(run.route) && run.route.length >= 2 && run.route.every(point => Number.isFinite(point?.movingM));
  return prepareRoute(run.route, { stops, useMovingDistance });
}

export function runDisplayDistanceM(run, timing, distanceRoute) {
  // ap2로 저장하거나 이주한 거리는 이미 멈춤 거리를 뺀 값이다.
  const stored = Number.isFinite(run.distanceM) ? run.distanceM : null;
  if (stored !== null && timing.recomputed && timing.fastSegments?.length) return Math.max(0, stored - timing.fastDistanceM);
  if (stored !== null && (run.fastRule === FAST_RULE || !timing.stops.length || run.autoPauseRule === AUTO_PAUSE_RULE)) return stored;
  const route = distanceRoute ?? runDistanceRoute(run, timing);
  return stored === null ? route.totalM : Math.max(0, stored - (route.stoppedM ?? 0));
}
