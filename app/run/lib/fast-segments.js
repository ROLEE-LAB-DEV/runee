import { haversineM } from './geo.js';

export const FAST_RULE = 'fs1';
export const FAST_SPEED_MS = 6.5; // 약 23 km/h(2:34/km). 빠른 아마추어 10km 페이스 5.6 m/s에도 여유를 둔다.
export const FAST_BASELINE_MIN_RUNS = 5; // 엔진처럼 평소 속도의 근거가 충분할 때만 개인 상한을 쓴다.
export const FAST_BASELINE_FACTOR = 1.5; // 평소보다 얼마나 빠른지를 보는 엔진과 같은 배율이다.
export const FAST_MIN_SPEED_MS = 5; // 느린 러너의 내리막 질주에 여유를 둔다.
export const FAST_MIN_SEC = 60; // 1분 질주는 남기고 그보다 길게 이어진 이동을 뺀다.
export const FAST_PROMPT_SEC = 90; // 구간이 충분히 이어졌을 때만 기록을 끝낼지 물어본다.
const FAST_WINDOW_SEC = 30; // 두 끝점의 순 이동으로 제자리 흔들림과 순간 튐을 가린다.
const FAST_EXIT_RATIO = 0.8; // 잠깐 상한 밑으로 내려가도 같은 이동으로 본다.
const MAX_FIX_GAP_SEC = 10; // 성긴 점 사이의 속도를 실제로 관측한 속도처럼 쓰지 않는다.
const MAX_STATION_STOP_SEC = 60; // 양쪽이 빠른 이동이면 짧은 정류장 정차를 같은 구간에 넣는다.
const STATION_DRIFT_M = 42; // 자동 멈춤과 같은 범위 안에 머무른 경우만 정차로 본다.

function positionAt(a, b, t) {
  const fraction = (t - a.t) / (b.t - a.t);
  const lonDelta = ((b.lon - a.lon + 540) % 360) - 180;
  return { lat: a.lat + (b.lat - a.lat) * fraction, lon: a.lon + lonDelta * fraction };
}

/** 촘촘하게 관측된 연속 위치만 본다. t는 수동 일시 정지가 빠진 활동 초다. */
export function scanFastSegments(points, limit = FAST_SPEED_MS) {
  const segments = [];
  let open = null, pending = false, distanceM = 0;
  let first = 0, right = 0, candidate = null, previous = null;

  function finish(throughLastFix = false) {
    if (candidate) {
      candidate.evidence &&= candidate.strongTo - candidate.from >= FAST_WINDOW_SEC;
      candidate.to = candidate.strongTo;
      candidate.end = candidate.strongEnd;
      candidate.metres = candidate.strongMetres;
    }
    if (candidate?.evidence && previous && candidate.from - previous.to <= MAX_STATION_STOP_SEC &&
        previous.stationary && haversineM(points[previous.end], points[candidate.start]) <= STATION_DRIFT_M) {
      candidate.from = previous.from;
      candidate.aboveSec += previous.aboveSec;
      candidate.metres += previous.metres + previous.stationMetres;
      previous = null;
    }
    if (previous?.aboveSec > FAST_MIN_SEC) {
      segments.push({ from: previous.from, to: previous.to });
      distanceM += previous.metres;
    }
    previous = candidate?.evidence ? { ...candidate, stationary: true, stationMetres: 0 } : null;
    if (throughLastFix && candidate) {
      pending = true;
      if (candidate.evidence && candidate.aboveSec > FAST_MIN_SEC) open = candidate.from;
    }
    candidate = null;
  }

  while (first < points.length - 1) {
    let last = first;
    while (last + 1 < points.length) {
      const point = points[last + 1], gap = point.t - points[last].t;
      if (!Number.isFinite(point.t) || !Number.isFinite(points[last].t) || !(gap > 0 && gap <= MAX_FIX_GAP_SEC) ||
          point.est || point.segBreak || point.pauseBreak) break;
      last++;
    }
    right = first;
    for (let i = first + 1; i <= last; i++) {
      const a = points[i - 1], b = points[i];
      const metres = haversineM(a, b);
      const seconds = b.t - a.t;
      const speed = metres / seconds;
      // 이력 구간도 상한 아래인 채 30초가 지나면 닫는다. 1분 질주 뒤 느려진 시간이 판정을 채우지 않는다.
      if (candidate && (speed < limit * FAST_EXIT_RATIO || a.t - candidate.strongTo >= FAST_WINDOW_SEC)) finish();
      if (!candidate && speed > limit) {
        candidate = { from: a.t, start: i - 1, metres: 0, aboveSec: 0, evidence: false };
      }
      if (candidate) {
        candidate.metres += metres;
        if (speed > limit) {
          candidate.aboveSec += seconds;
          candidate.strongTo = b.t;
          candidate.strongEnd = i;
          candidate.strongMetres = candidate.metres;
        }
        // 진입은 30초 창의 순 이동으로 확인한다. 경계는 실제 빠른 선분에 맞춘다.
        const end = a.t + FAST_WINDOW_SEC;
        if (!candidate.evidence && end <= points[last].t) {
          while (right < last && points[right + 1].t < end) right++;
          const target = positionAt(points[right], points[right + 1], end);
          candidate.evidence = haversineM(a, target) / FAST_WINDOW_SEC > limit;
        }
      } else if (previous) {
        previous.stationary &&= haversineM(points[previous.end], b) <= STATION_DRIFT_M;
        previous.stationMetres += metres;
      }
    }
    finish(last === points.length - 1);
    finish();
    first = last + 1;
  }
  return { segments, open, pending, distanceM };
}
