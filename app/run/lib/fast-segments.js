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
// 띄엄띄엄 구간(점 간격 10초 넘음, 터널 추정 포함, 2026-12-16): 주머니 속 폰으로 탄 택시·버스를 거른다.
// 성긴 점 하나하나의 속도는 믿지 않고, 몇 분에 걸친 두 끝점의 직선 이동(실제 길보다 늘 짧다)만 본다.
export const SPARSE_LONG_SEC = 180; // 3분 넘게 이어진 이동만 본다. 터널·고가 밑 끊김(30초~1분)은 닿지 않는다.
export const SPARSE_LONG_SPEED_MS = 4.2; // 약 15km/h(3:58/km). 생활 러너 6~14km/h(3.9 m/s)보다 확실히 빠르고, 막히는 시내 택시·버스(15~22km/h)는 넘는다.
const SPARSE_PERSONAL_FACTOR = 0.8; // 개인 상한(평소 × 1.5)의 0.8 = 평소 × 1.2. 평소가 빠른 러너는 그만큼 올린다.
const SPARSE_JOIN_SEC = FAST_WINDOW_SEC; // 성긴 점 사이에 잠깐 촘촘히 잡힌 30초 미만은 같은 띄엄띄엄 구간으로 본다.

function positionAt(a, b, t) {
  const fraction = (t - a.t) / (b.t - a.t);
  const lonDelta = ((b.lon - a.lon + 540) % 360) - 180;
  return { lat: a.lat + (b.lat - a.lat) * fraction, lon: a.lon + lonDelta * fraction };
}

/** 3분 이상 이어 볼 때의 상한. 개인 상한이 기본값(6.5)이면 평소 속도를 모르므로 15km/h를 쓴다. */
export function sparseLongLimit(limit = FAST_SPEED_MS) {
  if (!(limit < FAST_SPEED_MS)) return SPARSE_LONG_SPEED_MS;
  return Math.min(limit, Math.max(SPARSE_LONG_SPEED_MS, limit * SPARSE_PERSONAL_FACTOR));
}

// 띄엄띄엄 구간 안에서 [최소 시간, 상한] 창을 밀며 두 끝점의 순 이동이 상한을 넘는 곳을 찾는다.
function sparseWindows(chain, minSec, limit, marks) {
  for (let i = 0, j = 0; i < chain.length - 1; i++) {
    j = Math.max(j, i + 1);
    while (j < chain.length && chain[j].t - chain[i].t < minSec) j++;
    if (j >= chain.length) break;
    // 끝점 하나가 튀어도 부풀지 않게, 양 끝을 이웃 점으로 옮겨 본 값 가운데 가장 느린 것을 쓴다.
    const net = (x, y) => haversineM(chain[x], chain[y]) / (chain[y].t - chain[x].t);
    let speed = net(i, j);
    if (j + 1 < chain.length) speed = Math.min(speed, net(i, j + 1));
    if (i > 0) speed = Math.min(speed, net(i - 1, j));
    if (speed <= limit) continue;
    // 창의 앞뒤 끝에서 느린 선분(차를 타기 전·내린 뒤 달리기)은 덜어 낸다. 창 안쪽의 신호 대기는 그대로 둔다.
    let a = i, b = j;
    while (a < b && net(a, a + 1) < limit * FAST_EXIT_RATIO) a++;
    while (b > a && net(b - 1, b) < limit * FAST_EXIT_RATIO) b--;
    for (let k = a; k < b; k++) marks[k] = true;
  }
}

// 찾은 차 구간 앞뒤로 정차(1분 이내)를 사이에 두고 붙은 조금 느린 이동(상한의 0.8)도 같은 탈것으로 본다.
function extendMarks(chain, marks, longLimit) {
  const loose = new Array(marks.length).fill(false);
  sparseWindows(chain, FAST_MIN_SEC + 1, longLimit * FAST_EXIT_RATIO, loose);
  for (let changed = true; changed;) {
    changed = false;
    for (let a = 0; a < loose.length;) {
      if (!loose[a] || marks[a]) { a++; continue; }
      let b = a;
      while (b < loose.length && loose[b] && !marks[b]) b++;
      // [a, b) 앞뒤로 1분 안쪽에 이미 찾은 구간이 있으면 사이까지 잇는다.
      let left = a - 1;
      while (left >= 0 && !marks[left] && chain[a].t - chain[left + 1].t <= MAX_STATION_STOP_SEC) left--;
      let right = b;
      while (right < marks.length && !marks[right] && chain[right].t - chain[b].t <= MAX_STATION_STOP_SEC) right++;
      const from = left >= 0 && marks[left] ? left + 1 : right < marks.length && marks[right] ? a : -1;
      const to = right < marks.length && marks[right] ? right : left >= 0 && marks[left] ? b : -1;
      if (from >= 0 && to >= 0) {
        for (let k = from; k < to; k++) marks[k] = true;
        changed = true;
      }
      a = b;
    }
  }
}

function scanSparseSegments(points, limit) {
  const segments = [];
  let distanceM = 0;
  const longLimit = sparseLongLimit(limit);
  const linked = k => Number.isFinite(points[k].t) && Number.isFinite(points[k - 1].t) && points[k].t > points[k - 1].t &&
    !points[k].segBreak && !points[k].pauseBreak &&
    haversineM(points[k - 1], points[k]) / (points[k].t - points[k - 1].t) <= SPARSE_JUMP_MS;
  let k = 1;
  while (k < points.length) {
    if (!linked(k) || points[k].t - points[k - 1].t <= MAX_FIX_GAP_SEC) { k++; continue; }
    // 성긴 선분에서 시작해, 30초 미만의 촘촘한 토막은 건너 이어 붙인다.
    const start = k - 1;
    let end = k, dense = 0;
    for (let n = k + 1; n < points.length && linked(n); n++) {
      const gap = points[n].t - points[n - 1].t;
      if (gap > MAX_FIX_GAP_SEC) { end = n; dense = 0; continue; }
      dense += gap;
      if (dense >= SPARSE_JOIN_SEC) break;
    }
    const chain = points.slice(start, end + 1);
    const marks = new Array(chain.length - 1).fill(false);
    sparseWindows(chain, FAST_MIN_SEC + 1, limit, marks);
    sparseWindows(chain, SPARSE_LONG_SEC, longLimit, marks);
    if (marks.includes(true)) extendMarks(chain, marks, longLimit);
    for (let a = 0; a < marks.length;) {
      if (!marks[a]) { a++; continue; }
      let b = a, metres = 0;
      for (; b < marks.length && marks[b]; b++) {
        metres += Math.min(haversineM(chain[b], chain[b + 1]), MAX_SPEED_FOR_DISTANCE * (chain[b + 1].t - chain[b].t));
      }
      if (chain[b].t - chain[a].t > FAST_MIN_SEC) {
        segments.push({ from: chain[a].t, to: chain[b].t });
        distanceM += metres;
      }
      a = b;
    }
    k = end + 1;
  }
  return { segments, distanceM };
}
const SPARSE_JUMP_MS = 30; // 시속 108km 넘게 건너뛴 선분은 탈것이 아니라 위치를 새로 잡은 것(길 점 규칙의 새 출발)으로 본다.
const MAX_SPEED_FOR_DISTANCE = 8; // 길 점 규칙(track.js)이 거리로 받아 주는 최고 속도. 튄 점으로 뺀 거리를 부풀리지 않는다.

/** 촘촘하게 관측된 연속 위치를 보고, sparse가 켜져 있으면 띄엄띄엄 구간도 본다. t는 수동 일시 정지가 빠진 활동 초다. */
export function scanFastSegments(points, limit = FAST_SPEED_MS, { sparse = true } = {}) {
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
  if (sparse) {
    const extra = scanSparseSegments(points, limit);
    if (extra.segments.length) {
      segments.push(...extra.segments);
      segments.sort((x, y) => x.from - y.from);
      distanceM += extra.distanceM;
    }
  }
  return { segments, open, pending, distanceM };
}
