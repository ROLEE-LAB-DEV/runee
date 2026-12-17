import { isRouteSpike } from '../../../engine/lib/runs.js';
import { slimRoute } from './route-slim.js';
import { joinStops, movingSeconds } from './auto-pause.js';
import { FAST_RULE, scanFastSegments } from './fast-segments.js';
import { runCadenceShare as cadenceFromPoints } from './gpx.js';
export const SLIM_FROM_POINTS = 200;
import { markPastRuns } from '../../core/past-runs.js';
import { consolidateInto, deletedRunMatcher, transact } from '../../core/run-merge.js';

const EARTH_M = 6371008.8;
const RAD = Math.PI / 180;
const KM_EPSILON = 1e-6;

export function haversineM(a, b) {
  const lat = (b.lat - a.lat) * RAD;
  const lon = (b.lon - a.lon) * RAD;
  const h = Math.sin(lat / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(lon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function bearingDeg(a, b) {
  const from = a.lat * RAD;
  const to = b.lat * RAD;
  const lon = (b.lon - a.lon) * RAD;
  const y = Math.sin(lon) * Math.cos(to);
  const x = Math.cos(from) * Math.sin(to) - Math.sin(from) * Math.cos(to) * Math.cos(lon);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

const invalidRoute = (message) => ({ pts: [], totalM: 0, durationSec: null, ok: false, message });

export function prepareRoute(points, { stops = [], useMovingDistance = false, omitStoppedElevation = false } = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    return invalidRoute('기록된 위치가 너무 적어요.');
  }
  const breaks = new Set(points.segBreaks);
  const pts = [];
  let lastTime = -Infinity;
  let totalM = 0;
  let stoppedM = 0;
  let stopIndex = 0;
  let elevationGain = 0;
  let hasElevation = false;
  let lastElevation = null;
  for (let i = 0; i < points.length; i++) {
    const { lat, lon, t = null, ele } = points[i] ?? {};
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return invalidRoute('위도와 경도를 숫자로 읽을 수 없어요.');
    }
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      const swapped = Math.abs(lat) <= 180 && Math.abs(lon) <= 90;
      return invalidRoute(swapped ? '위도와 경도가 바뀐 것 같아요.' : '위도와 경도의 범위를 확인해 주세요.');
    }
    if (t !== null) {
      if (!Number.isFinite(t)) return invalidRoute('시간을 읽을 수 없어요.');
      if (t < lastTime) return invalidRoute('시간이 거꾸로 가는 곳이 있어요.');
      lastTime = t;
    }
    const previous = pts.at(-1);
    const next = points[i + 1];
    // est: 위치가 30초 넘게 끊겼다 달리기 속도로 이어진 곳(직선 추정). 길은 이어 긋지 않고(점선으로만 보임) 거리에는 센다.
    const est = Boolean(previous && points[i].est);
    let segBreak = Boolean(previous && (points[i].segBreak || breaks.has(i) || est));
    const step = previous && (!segBreak || est) ? haversineM(previous, { lat, lon }) : 0;
    if (!useMovingDistance && step > 300 && next && !next.segBreak && !breaks.has(i + 1) &&
        isRouteSpike(previous, points[i], next)) continue;
    // Keep an isolated spike out as above, and break any remaining implausibly long leg.
    // 50km 넘는 한 걸음은 추정 구간(est)이어도 거리에 넣지 않는다(2026-12-18 결정 ⑫, 엔진 runs.js와 같음).
    const tooLong = step > 50_000;
    if (tooLong) segBreak = true;
    let stopped = false;
    if (useMovingDistance) totalM = points[i].movingM;
    else if (!tooLong && (!segBreak || est)) {
      // 멈춤 경계를 건너는 선분은 이동 거리로 센다. 같은 멈춤 안의 떠돎만 뺀다.
      const start = previous?.t;
      if (stops.length && Number.isFinite(start) && Number.isFinite(t)) {
        while (stops[stopIndex]?.to < start) stopIndex++;
        const stop = stops[stopIndex];
        stopped = stop?.from <= start && t <= stop.to;
        if (stopped) stoppedM += step;
        else totalM += step;
      } else {
        totalM += step;
      }
    }
    if (!segBreak && !(omitStoppedElevation && stopped) && Number.isFinite(ele) && Number.isFinite(lastElevation)) {
      elevationGain += Math.max(0, ele - lastElevation);
      hasElevation = true;
    }
    lastElevation = ele;
    pts.push({ lat, lon, t, d: totalM, ...(Number.isFinite(ele) && { ele }), ...(segBreak && { segBreak: true }), ...(est && !tooLong && { est: true }), ...(points[i].pauseBreak && { pauseBreak: true, pauseAt: points[i].pauseAt }) });
  }

  const timed = pts.filter((point) => point.t !== null).map(({ t, d }) => ({ t, d }));
  let durationSec = null;
  if (timed.length >= 2 && timed.length * 2 >= pts.length) {
    let right = 0;
    const start = timed[0].t;
    for (const point of pts) {
      if (point.t === null) {
        const a = timed[right - 1];
        const b = timed[right];
        if (!a || !b) point.t = (a ?? b).t - start;
        else {
          const fraction = b.d > a.d ? (point.d - a.d) / (b.d - a.d) : 0;
          point.t = a.t + fraction * (b.t - a.t) - start;
        }
      } else {
        right++;
        point.t -= start;
      }
    }
    durationSec = pts.at(-1).t;
  } else {
    for (const point of pts) point.t = null;
  }
  return { pts, totalM, durationSec, ok: true, ...(stoppedM > 0 && { stoppedM }), ...(hasElevation && { elevGainM: elevationGain }) };
}

export function timeAt(pts, distance) {
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (pts[mid].d <= distance) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[lo + 1];
  return b ? a.t + (b.t - a.t) * (distance - a.d) / (b.d - a.d) : a.t;
}

export function computeStats({ pts, totalM, durationSec }) {
  const splits = [];
  let lastTime = 0;
  const fullKm = Math.floor((totalM + KM_EPSILON) / 1000);
  for (let km = 1; km <= fullKm; km++) {
    const end = Math.min(km * 1000, totalM);
    const time = durationSec === null ? null : timeAt(pts, end);
    const sec = time === null ? null : time - lastTime;
    splits.push({ km, sec, paceSecPerKm: sec, partial: false });
    lastTime = time;
  }
  const distM = totalM - fullKm * 1000;
  if (distM >= 50 - KM_EPSILON) {
    const sec = durationSec === null ? null : durationSec - lastTime;
    splits.push({ km: fullKm + 1, sec, paceSecPerKm: sec === null ? null : sec * 1000 / distM,
      partial: true, distM });
  }
  return { distanceM: totalM, durationSec,
    avgPaceSecPerKm: durationSec === null || !totalM ? null : durationSec * 1000 / totalM, splits };
}

export function formatPace(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '–';
  const rounded = Math.round(sec);
  return `${Math.floor(rounded / 60)}'${String(rounded % 60).padStart(2, '0')}"`;
}

export function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '–';
  const rounded = Math.round(sec);
  const minutes = Math.floor(rounded / 60);
  const seconds = String(rounded % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}

export function formatKm(m) {
  return Number.isFinite(m) ? (m / 1000).toFixed(2) : '–';
}

function longitudeDelta(delta) {
  return Math.abs(delta) <= 180 ? delta : ((delta + 540) % 360) - 180;
}

function interpolate(a, b, ratio, lonDelta) {
  if (ratio === 0) return a;
  if (ratio === 1) return b;
  return {
    lat: a.lat + (b.lat - a.lat) * ratio,
    lon: longitudeDelta(a.lon + lonDelta * ratio),
    t: a.t === null ? null : a.t + (b.t - a.t) * ratio,
    d: a.d + (b.d - a.d) * ratio,
  };
}

// Use a conservative local circle for the straight lines drawn by the map. The longitude
// scale bounds the spherical chord distance from below throughout the hiding disk.
function privacyCircle(center, radius) {
  const angle = Math.min(Math.PI, radius / EARTH_M);
  const lat = center.lat * RAD;
  const poleInRange = Math.abs(lat) + angle >= Math.PI / 2;
  if (poleInRange) return { center, radius, lonScale: 0 };
  const cosProduct = Math.cos(lat) * Math.cos(Math.abs(lat) + angle);
  const sineRatio = Math.sin(angle / 2) / Math.sqrt(cosProduct);
  const halfLon = Math.asin(Math.min(1, sineRatio));
  const lonScale = halfLon > 0 ? radius / (2 * halfLon * Math.max(1, sineRatio)) : EARTH_M * Math.cos(lat);
  return { center, radius, lonScale };
}

function circleCuts(a, b, lonDelta, { center, radius, lonScale }, cuts) {
  const mid = longitudeDelta(a.lon + lonDelta / 2 - center.lon);
  const left = mid - lonDelta / 2;
  const right = mid + lonDelta / 2;
  const y = (a.lat - center.lat) * RAD * EARTH_M;
  const dx = lonDelta * RAD * lonScale;
  const dy = (b.lat - a.lat) * RAD * EARTH_M;
  const length = Math.hypot(dx, dy);
  const edgeMax = Math.max(left, right);
  const edgeMin = Math.min(left, right);
  const shifts = edgeMax > 180 ? [0, -360] : edgeMin < -180 ? [0, 360] : [0];
  for (const shift of shifts) {
    const x = (left + shift) * RAD * lonScale;
    if (!length) {
      if (Math.hypot(x, y) < radius) cuts.push([0, 1]);
      continue;
    }
    const cross = (x * dy - y * dx) / length;
    if (Math.abs(cross) >= radius) continue;
    const along = -(x * dx + y * dy) / length;
    const offset = Math.sqrt(radius ** 2 - cross ** 2);
    const from = Math.max(0, (along - offset) / length);
    const to = Math.min(1, (along + offset) / length);
    if (from < to) cuts.push([from, to]);
  }
}

function clipRoute(pts, circles, buildSegments = false) {
  const segments = [];
  let current = null;
  let hiddenM = 0;
  function addSpan(a, b, from, to, lonDelta) {
    if (!buildSegments) return;
    if (!current || from > 0) {
      current = [interpolate(a, b, from, lonDelta)];
      segments.push(current);
    }
    current.push(interpolate(a, b, to, lonDelta));
  }

  for (let i = 0; i < pts.length; i++) {
    const b = pts[i];
    const a = pts[i - 1];
    if (!a || b.segBreak) {
      current = null;
      if (buildSegments && (!pts[i + 1] || pts[i + 1].segBreak)) {
        const cuts = [];
        for (const circle of circles) circleCuts(b, b, 0, circle, cuts);
        if (!cuts.length) segments.push([b]);
      }
      continue;
    }
    const lonDelta = longitudeDelta(b.lon - a.lon);
    const cuts = [];
    for (const circle of circles) circleCuts(a, b, lonDelta, circle, cuts);
    cuts.sort((first, second) => first[0] - second[0]);
    let cursor = 0;
    for (const [from, to] of cuts) {
      if (to <= cursor) continue;
      if (from > cursor) addSpan(a, b, cursor, from, lonDelta);
      hiddenM += (to - Math.max(cursor, from)) * (b.d - a.d);
      cursor = to;
      current = null;
    }
    if (cursor < 1) addSpan(a, b, cursor, 1, lonDelta);
  }
  return { segments, hiddenM };
}

function endpointJitter(seed, side) {
  if (!seed) return 0;
  let hash = 2166136261;
  const key = `${side}:${seed}`;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

export function visibleRoute({ pts, totalM }, { hideEndsM = 200, hideAll = false, seed } = {}) {
  const maxRadius = Math.PI * EARTH_M;
  const requested = Math.min(maxRadius, Math.max(0, hideEndsM) || 0);
  const result = { pts: [], segments: [], startHidden: hideAll || requested > 0,
    endHidden: hideAll || requested > 0, hideAll, totalM, adjusted: false, hiddenM: 0,
    startFadeM: 0, endFadeM: 0 };
  if (hideAll || (requested && !totalM)) {
    return { ...result, hiddenM: totalM, allHidden: true };
  }
  if (!pts.length) return result;

  const start = pts[0];
  const end = pts.at(-1);
  const startRadius = Math.min(maxRadius, requested * (1 + 0.5 * endpointJitter(seed, 'start')));
  const endRadius = Math.min(maxRadius, requested * (1 + 0.5 * endpointJitter(seed, 'end')));
  const sameCenter = start.lat === end.lat && start.lon === end.lon;
  const largestRadius = Math.max(startRadius, endRadius);
  const circlesAt = scale => {
    if (!requested || !scale) return [];
    if (sameCenter) return [privacyCircle(start, largestRadius * scale)];
    return [privacyCircle(start, startRadius * scale), privacyCircle(end, endRadius * scale)];
  };
  const limit = totalM * 0.4;
  const shortRouteRadius = totalM * 0.2;
  const fullyClipped = clipped => !clipped.segments.length || (requested && clipped.hiddenM >= totalM - KM_EPSILON);
  let scale = 1;
  let clipped = clipRoute(pts, circlesAt(scale), true);
  // Preserve the short-run reduction when the original radius covers the entire route.
  if (fullyClipped(clipped) && largestRadius > shortRouteRadius) {
    scale = shortRouteRadius / largestRadius;
    clipped = clipRoute(pts, circlesAt(scale), true);
  }
  if (fullyClipped(clipped)) {
    return { ...result, hiddenM: totalM, adjusted: scale < 1, allHidden: true };
  }
  if (clipped.hiddenM > limit + KM_EPSILON) {
    let low = 0;
    let high = scale;
    const tolerance = Math.min(0.001 / largestRadius, scale / 1024);
    while (high - low > tolerance) {
      const mid = (low + high) / 2;
      if (clipRoute(pts, circlesAt(mid)).hiddenM > limit) high = mid;
      else low = mid;
    }
    if (!low) return { ...result, hiddenM: totalM, allHidden: true };
    scale = low;
    clipped = clipRoute(pts, circlesAt(scale), true);
  }
  const { segments } = clipped;
  const startHidden = segments[0][0] !== start;
  const endHidden = segments.at(-1).at(-1) !== end;
  const originalEnds = new Set([end]);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].segBreak) originalEnds.add(pts[i - 1]);
  }
  const segmentFades = segments.map((segment, i) => {
    const first = segment[0];
    const last = segment.at(-1);
    const fadeM = Math.min(120, (last.d - first.d) * 0.25);
    const fadedStart = i === 0 ? startHidden : !first.segBreak;
    const fadedEnd = i === segments.length - 1 ? endHidden : !originalEnds.has(last);
    return { startFadeM: fadedStart ? fadeM : 0, endFadeM: fadedEnd ? fadeM : 0 };
  });
  return { ...result, pts: segments.flat(), ...clipped, adjusted: scale < 1, startHidden, endHidden, radiusM: largestRadius * scale,
    startFadeM: segmentFades[0].startFadeM, endFadeM: segmentFades.at(-1).endFadeM, segmentFades };
}

export function routeSegments(route) {
  if (!route || route.hideAll || route.allHidden) return [];
  return route.segments ?? (route.pts?.length ? [route.pts] : []);
}

function firstEndingAfter(ends, distance, endOf) {
  let lo = 0;
  let hi = ends.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (endOf(ends[mid]) <= distance) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function segmentAt(route, distanceM) {
  const segments = routeSegments(route);
  return segments[firstEndingAfter(segments, distanceM, segment => segment.at(-1).d)];
}

const playbackDistances = new WeakMap();

export function playbackDistance(route, progress) {
  const segments = routeSegments(route);
  if (!segments.length) return 0;
  const first = segments[0][0].d;
  const last = segments.at(-1).at(-1).d;
  if (progress <= 0) return first;
  if (progress >= 1) return last;
  if (segments.length === 1) return first + (last - first) * progress;

  let ends = playbackDistances.get(segments);
  if (!ends) {
    let length = 0;
    ends = segments.map(segment => (length += segment.at(-1).d - segment[0].d));
    playbackDistances.set(segments, ends);
  }
  const distance = ends.at(-1) * progress;
  const index = firstEndingAfter(ends, distance, d => d);
  return segments[index][0].d + (distance - (ends[index - 1] ?? 0));
}

// 경로 지문: 점들의 좌표(소수 6자리, 약 10cm)로 만든 짧은 값. 시각과 상관없이 같은 길이면 같다(남은 문제 ③, 인증 품질 2차).
export function routeFingerprint(route) {
  if (!route?.length) return '';
  const data = route.map(({ lat, lon }) => lat.toFixed(6) + ',' + lon.toFixed(6)).join(';');
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < data.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(data.charCodeAt(i))) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0').slice(0, 10);
}

export function makeRunId(source, key) {
  if (source === 'sample' || typeof key === 'string') return `${source}-${key}`;
  const { startedAt, distanceM, pointCount = key.points?.length ?? key.route?.length ?? 0 } = key;
  const minute = String(startedAt).slice(0, 16).replace(/\D/g, '');
  // 같은 분·같은 거리·같은 점 수라도 길이 다르면 다른 기록이 되도록 경로 지문을 붙인다
  const fp = routeFingerprint(key.route ?? key.points);
  return `${source}-${minute}-${Math.round(distanceM)}-${pointCount}${fp ? '-' + fp : ''}`;
}

export function localIsoTime(time) {
  const date = new Date(time);
  const offset = -date.getTimezoneOffset();
  const local = new Date(+date + offset * 60_000).toISOString().slice(0, -1);
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  return `${local}${offset < 0 ? '-' : '+'}${hours}:${minutes}`;
}

function untimedRouteKey(route, distance) {
  const data = JSON.stringify([route.length, Math.round(distance), route.map(({ lat, lon, segBreak }) =>
    [lat.toFixed(7), lon.toFixed(7), Boolean(segBreak)])]);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < data.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(data.charCodeAt(i))) * 0x100000001b3n);
  }
  return `route-${hash.toString(16)}`;
}

// 이전 판에서 만든 파일 id도 같은 파일로 볼 수 있게 좌표 없이 비교할 키.
export function fileRunKeys(run, fingerprint) {
  if (run.source !== 'gpx') return [];
  const fp = fingerprint ?? routeFingerprint(run.route);
  if (!fp) return [];
  const keys = ['file-' + String(run.startedAt).slice(0, 16) + '-' + fp];
  if (run.route.every(point => point.t == null)) keys.push(makeRunId('gpx', untimedRouteKey(run.route, run.distanceM)));
  return keys;
}

function offsetOfIso(value) {
  const match = /[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?([+-])(\d{2}):?(\d{2})$/.exec(String(value ?? ''));
  if (!match) return undefined;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === '-' ? -minutes : minutes;
}

export function buildRun({ source, title, place, startedAt, points, durationSec, elapsedSec, autoPauses, autoPauseRule,
  distanceM, key, activity, recordingMethod, runCadenceShare, utcOffsetMinutes, fastLimit, fastScan, filterFast = true }) {
  const gps = source === 'gps' && recordingMethod === 'active';
  const stops = gps ? autoPauses ?? [] : [];
  const prepared = points?.length ? prepareRoute(points, { stops }) : null;
  if (prepared && !prepared.ok) throw new Error(prepared.message);
  const gpsOffset = source === 'gps' && Number.isFinite(points?.[0]?.t) ? points[0].t : 0;
  const recordedDuration = source === 'gps' || source === 'health' ? durationSec : undefined;
  const duration = recordedDuration ?? prepared?.durationSec ?? durationSec ?? null;
  const stopEnd = stops.at(-1)?.to ?? 0;
  const elapsed = elapsedSec ?? (gps && Number.isFinite(duration) ? duration + stopEnd - movingSeconds(stopEnd, stops) : duration);
  const timedImport = (source === 'gpx' || source === 'health') && prepared?.durationSec > 0 &&
    points.filter(point => Number.isFinite(point.t)).length >= 2;
  const offset = timedImport ? points.find(point => Number.isFinite(point.t)).t : 0;
  const timedPoints = offset ? points.map(point => point.t == null ? point : { ...point, t: point.t - offset }) : points;
  const scan = filterFast && (gps || timedImport) ? fastScan ?? scanFastSegments(timedPoints ?? [], fastLimit) : null;
  // 외부 앱의 운동 시간이 경로 시간보다 짧을 수 있다. 경계는 경로의 초로 남기고, 차감 시간은 기록의 시간에 맞춘다.
  const routeSpan = gps ? elapsed : prepared?.durationSec;
  const fastSegments = scan ? joinStops(scan.segments, routeSpan ?? Infinity) : [];
  const exclusions = joinStops([...stops, ...fastSegments], routeSpan ?? Infinity);
  const measured = fastSegments.length && prepared ? prepareRoute(timedPoints, { stops: exclusions }) : prepared;
  const distance = distanceM ?? prepared?.totalM ?? 0;
  const fastDistanceM = fastSegments.length ? (source === 'gpx' ? Math.max(0, distance - measured.totalM)
    : Math.min(distanceM ?? Infinity, scan.distanceM)) : 0;
  const fastRouteSec = fastSegments.reduce((sum, { from, to }) => sum + to - from, 0);
  const fastSec = !fastRouteSec || gps ? fastRouteSec : fastRouteSec * Math.min(1, duration / routeSpan);
  const keptM = fastSegments.length ? (gps ? measured?.totalM ?? 0 : Math.max(0, distance - fastDistanceM)) : distance;
  const route = measured?.pts.map(({ lat, lon, t, d, ele, segBreak, est, pauseBreak, pauseAt }) =>
    ({ lat, lon, t: t === null ? null : t + gpsOffset, ...(Number.isFinite(ele) && { ele }), ...(segBreak && { segBreak: true }), ...(est && { est: true }), ...(source === 'gps' && pauseBreak && { pauseBreak: true, pauseAt }), ...(exclusions.length && { movingM: d }) })) ?? null;
  const sampleSlug = title?.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const untimedFile = source === 'gpx' && route?.length && !points.some(point => Number.isFinite(point.t));
  const idKey = key ?? (source === 'sample' ? sampleSlug :
    (untimedFile ? untimedRouteKey(route, distance) : {
      startedAt, distanceM: distance, route: route?.map(({ ele, ...point }) => point) ?? null,
    }));
  const keptSec = fastSegments.length ? (gps ? movingSeconds(elapsed, exclusions) : Math.max(0, duration - fastSec)) : duration;
  const cadenceShare = source === 'gpx' && fastSegments.length
    ? cadenceFromPoints(timedPoints, keptM / keptSec, fastSegments) : runCadenceShare;
  // GPS 지도에서 이미 끊긴 탈것 선분은 원본 거리 합계에만 되살린다.
  const fastMap = fastSegments.length && prepared ? prepareRoute(timedPoints, { stops: fastSegments, omitStoppedElevation: true }) : prepared;
  const discardedMapM = fastSegments.length ? fastMap?.stoppedM ?? 0 : 0;
  const rawDistanceM = gps ? keptM + (measured?.stoppedM ?? 0) - discardedMapM + fastDistanceM : distance;
  // 아는 값만 싣는다. 시간대는 시작 시각에 적힌 것(앱이 지역 시각으로 만든 기록)을 쓴다.
  const zone = utcOffsetMinutes ?? offsetOfIso(startedAt);
  return {
    id: makeRunId(source, idKey),
    startedAt, durationSec: keptSec, distanceM: keptM,
    ...(gps && Number.isFinite(elapsed) && Array.isArray(autoPauses) && { elapsedSec: elapsed, autoPauses, autoPauseRule }),
    ...(scan && { fastRule: FAST_RULE, fastSegments, fastDistanceM, fastSec,
      ...(fastSegments.length && { elapsedSec: elapsed }), rawDistanceM }),
    source, route, zones: null, ...(activity != null && { activity }), applied: false, title,
    ...(place != null && { place }),
    ...(recordingMethod && { recordingMethod }),
    ...(Number.isFinite(cadenceShare) && { runCadenceShare: cadenceShare }),
    ...(Number.isFinite(zone) && { utcOffsetMinutes: zone }),
    ...(fastMap?.elevGainM != null && { climbM: fastMap.elevGainM, elevGainM: fastMap.elevGainM }),
  };
}

export function routeForStorage(run) {
  if (!(run.route?.length > SLIM_FROM_POINTS)) return run.route;
  const preserveTimes = [...(run.autoPauses ?? []), ...(run.fastSegments ?? [])].flatMap(({ from, to }) => [from, to]);
  // 멈춤·빠른 이동이 없는 경로에는 movingM이 없다. 이때도 끊김과 추정 구간을 반영해 km 경계를 찾는다.
  let distances;
  if (run.route[0].movingM === 0 && run.route.at(-1).movingM > 0) {
    distances = run.route.map(point => point.movingM);
  } else if (Number.isFinite(run.route[0].t)) {
    const prepared = prepareRoute(run.route);
    if (prepared.totalM >= 1000 && prepared.pts.length === run.route.length) distances = prepared.pts.map(point => point.d);
  }
  if (distances) {
    const scale = run.distanceM > 0 ? run.distanceM / distances.at(-1) : 1;
    for (let km = 1000, i = 1; i < distances.length; i++) {
      const distance = distances[i] * scale;
      if (distance < km) continue;
      preserveTimes.push(run.route[i - 1].t, run.route[i].t);
      km = (Math.floor(distance / 1000) + 1) * 1000;
    }
  }
  preserveTimes.sort((a, b) => a - b);
  return slimRoute(run.route, { preserveTimes, roundTime: !preserveTimes.length && !Array.isArray(run.autoPauses) });
}

export function addRunOnce(store, run) {
  const runs = store.get('runs') || [];
  const fp = run.route?.length ? routeFingerprint(run.route) : '';
  const minute = value => String(value).slice(0, 16);
  if (deletedRunMatcher(store)(run, fileRunKeys(run, fp))) return { added: false, deleted: true };
  const existing = runs.find(record => record.id === run.id || (
    // 예전 id(지문 없음)로 저장된 같은 기록: 같은 출발 분 + 같은 경로 지문이면 같은 기록
    fp && record.source === run.source && record.route?.length && minute(record.startedAt) === minute(run.startedAt) &&
    routeFingerprint(record.route) === fp) || (
    run.id.startsWith('gpx-route-') && record.source === 'gpx' && record.route?.length &&
    record.route.every(point => point.t == null) &&
    makeRunId('gpx', untimedRouteKey(record.route, record.distanceM)) === run.id));
  if (existing) return { added: false, run: existing };
  try {
    const stored = run.route?.length > SLIM_FROM_POINTS ? { ...run, route: routeForStorage(run) } : run;
    const { merged } = transact(store, draft => {
      draft.set('runs', [...runs, stored]);
      const result = consolidateInto(draft);
      markPastRuns(draft);
      return result;
    });
    const now = store.get('runs') ?? [];
    const saved = now.find(({ id }) => id === run.id);
    if (saved) return { added: true, run: saved, ...(merged.length && { merged: merged.length }) };
    const into = merged.find(({ id }) => id === run.id)?.into; // 이 기록이 더 믿을 만한 같은 달리기에 합쳐졌다
    const keeper = into && now.find(({ id }) => id === into);
    if (keeper) return { added: false, merged: true, run: keeper };
  } catch {
    // Some stores throw on quota failure, while others leave the old value in place.
  }
  return { added: false, error: '저장 공간이 부족해서 저장하지 못했어요. 공간을 비운 뒤 다시 저장해 주세요.' };
}

export function estimateZones({ pts, durationSec, totalM }) {
  if (!durationSec || !totalM) return null;
  const zones = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
  for (let i = 1; i < pts.length; i++) {
    const sec = pts[i].t - pts[i - 1].t;
    const distance = pts[i].d - pts[i - 1].d;
    const pace = distance ? sec * 1000 / distance : Infinity;
    const zone = pace >= 510 ? 'z1' : pace >= 420 ? 'z2' : pace >= 360 ? 'z3' : pace >= 300 ? 'z4' : 'z5';
    zones[zone] += sec / 60;
  }
  return zones;
}
