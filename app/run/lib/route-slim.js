// 저장할 달린 길을 줄인다(2026-11-21 저장 한도 점검).
// 1시간 GPS 기록(1초 간격) 한 개는 점 3,600개라서 그대로 두면 기록 몇십 개로 브라우저 저장 한도(약 5MB)에 닿는다.
// 그래서 저장 직전에 ① 좌표를 소수 6자리(약 10cm, 경로 지문과 같은 자리)로 줄이고 ② 모양이 거의 안 바뀌는 점(오차 2m 이내)을 뺀다.
// 시작·끝 점, 끊긴 구간(segBreak)과 추정 구간(est)의 양 끝 점을 남긴다. 남긴 점에는 시각(t)과 구간 표시를 함께 저장한다.
export const SLIM_TOLERANCE_M = 2;
const M_PER_DEG = 111_320;
const round = (value, digits) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : value);

function distanceToSegment(p, a, b, kx) {
  const ax = a.lon * kx, ay = a.lat, bx = b.lon * kx, by = b.lat, px = p.lon * kx, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const u = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + u * dx), py - (ay + u * dy)) * M_PER_DEG;
}

/** route: [{ lat, lon, t?, ele?, segBreak?, est? }] → 줄인 새 배열(원본은 그대로) */
export function slimRoute(route, { toleranceM = SLIM_TOLERANCE_M, preserveTimes = [], roundTime = true } = {}) {
  if (!Array.isArray(route) || route.length < 3) return route;
  const pts = route.map(({ lat, lon, t, ele, segBreak, est, pauseBreak, pauseAt, movingM }) => ({
    lat: round(lat, 6), lon: round(lon, 6),
    ...(t !== undefined && { t: roundTime && t !== null ? round(t, 1) : t }),
    ...(Number.isFinite(ele) && { ele: round(ele, 1) }),
    ...(segBreak && { segBreak: true }),
    ...(est && { est: true }),
    ...(pauseBreak && { pauseBreak: true, pauseAt }),
    ...(Number.isFinite(movingM) && { movingM }),
  }));
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  pts.forEach((p, i) => { if (p.segBreak || p.est) { keep[i] = 1; if (i) keep[i - 1] = 1; } });
  // 멈춤의 양쪽 점을 남겨 km 경계 시간을 보간할 때 멈춤을 구간 전체에 퍼뜨리지 않는다.
  let edge = 0;
  for (const time of preserveTimes) {
    while (edge < route.length - 1 && route[edge].t < time) edge++;
    for (let i = Math.max(0, edge - 1); i <= Math.min(edge + 1, route.length - 1); i++) keep[i] = 1;
  }
  const kx = Math.cos((pts[Math.floor(pts.length / 2)].lat * Math.PI) / 180);
  // 반드시 남기는 점 사이를 나눠 Douglas–Peucker(반복형)
  const stack = [];
  let last = 0;
  for (let i = 1; i < pts.length; i++) if (keep[i]) { if (i - last > 1) stack.push([last, i]); last = i; }
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let far = -1, farD = toleranceM;
    for (let i = lo + 1; i < hi; i++) {
      const d = distanceToSegment(pts[i], pts[lo], pts[hi], kx);
      if (d > farD) { far = i; farD = d; }
    }
    if (far < 0) continue;
    keep[far] = 1;
    if (far - lo > 1) stack.push([lo, far]);
    if (hi - far > 1) stack.push([far, hi]);
  }
  return pts.filter((_, i) => keep[i]);
}
