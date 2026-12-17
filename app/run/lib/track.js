// 달린 길 점 처리 (2026-11-24, 기록 방 필수 2): 위치 원본 점 → 화면 거리·저장 거리·인증 지도가 모두 같이 쓰는 한 가지 규칙.
// 입력 raw: [{ lat, lon, acc, ts(ms, 시계), ele? , gapBreak?(일시 정지 뒤 첫 점) }], pauses: [{ from, to }](ms, 정지 구간)
// 출력: { points: [{ lat, lon, t(활동 초), ele?, segBreak?, est? }], rejected, estimatedM }
//   - 정확도 50m 넘는 점, 0.5초 안 점은 버린다.
//   - 순간 이동: 직전 점과 초당 8m를 넘게 튄 점은 버린다(연속 4개까지. 5번째도 같으면 새 출발로 보고 길을 끊는다).
//   - 30초 넘는 끊김: 그 사이 속도가 달리기 범위(0.8~6.5 m/s)면 직선 추정 구간(est)으로 잇고, 아니면 길을 끊는다(실선 없음).
//   - 3m 안 움직임은 제자리로, 둘레 점과 가볍게 섞어 지그재그를 줄인다(길이 짧아지는 쪽으로만 보정).
import { haversineM } from './geo.js';

export const MAX_ACCURACY_M = 50;
export const MIN_GAP_MS = 500;
export const MAX_SPEED_MS = 8;
export const MAX_REJECT_RUN = 4;
export const GAP_MS = 30_000;
export const EST_SPEED = [0.8, 6.5];
export const HOLD_M = 3;
export const STOP_SPEED_MS = 0.5;
export const MIN_STOP_SEC = 10;

const activeSec = (ts, start, pauses) => {
  let paused = 0;
  for (const { from, to } of pauses) {
    if (ts <= from) break;
    paused += Math.min(ts, to ?? ts) - from;
  }
  return Math.max(0, (ts - start - paused) / 1000);
};

export function fastTrackPoints(raw, startTs = null, pauses = []) {
  const points = [];
  let lastTs = -Infinity;
  for (const { lat, lon, acc, ts, gapBreak, segBreak, est } of raw) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 ||
        !Number.isFinite(acc) || acc < 0 || acc > MAX_ACCURACY_M || !Number.isFinite(ts) || ts - lastTs < MIN_GAP_MS) continue;
    startTs ??= ts;
    points.push({ lat, lon, t: activeSec(ts, startTs, pauses), ...(gapBreak && { pauseBreak: true }),
      ...(segBreak && { segBreak: true }), ...(est && { est: true }) });
    lastTs = ts;
  }
  return points;
}

export function processTrack(raw, { pauses = [], startTs: fixedStart = null, keepPauseBreak = false } = {}) {
  const kept = [];            // 규칙을 통과한 점(매끄럽게 하기 전)
  let rejected = 0;
  let rejectRun = 0;
  let estimatedM = 0;
  let startTs = fixedStart;
  let last = null;            // 마지막으로 받아들인 점
  for (const p of raw) {
    const { lat, lon, acc, ts } = p;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (!Number.isFinite(acc) || acc < 0 || acc > MAX_ACCURACY_M) continue;
    if (!Number.isFinite(ts)) continue;
    if (startTs === null) startTs = ts;
    const point = { lat, lon, ts, t: activeSec(ts, startTs, pauses), ...(Number.isFinite(p.ele) && { ele: p.ele }) };
    if (!last) { kept.push(point); last = point; continue; }
    const gap = ts - last.ts;
    if (gap < MIN_GAP_MS) continue;
    const fresh = p.gapBreak;   // 일시 정지 뒤 첫 점: 이전과 잇지 않는다
    if (fresh) {
      const pause = keepPauseBreak && pauses.find(({ from }) => from >= last.ts && from < ts);
      const boundary = keepPauseBreak && { pauseBreak: true, pauseAt: pause ? activeSec(pause.from, startTs, pauses) : last.t };
      kept.push({ ...point, segBreak: true, ...boundary });
      last = point;
      rejectRun = 0;
      continue;
    }
    const move = haversineM(last, point);
    const speed = move / (gap / 1000);
    if (gap > GAP_MS) {
      // 50km 넘는 한 걸음은 거리에 넣지 않으므로(⑫, geo.js·엔진과 같음) 추정 이동으로도 보지 않는다
      const ok = move <= 50_000 && speed >= EST_SPEED[0] && speed <= EST_SPEED[1];
      if (ok) { kept.push({ ...point, est: true }); estimatedM += move; }
      else kept.push({ ...point, segBreak: true });
      last = point; rejectRun = 0; continue;
    }
    if (speed > MAX_SPEED_MS) {
      rejected++;
      rejectRun++;
      if (rejectRun > MAX_REJECT_RUN) { kept.push({ ...point, segBreak: true }); last = point; rejectRun = 0; }
      continue;
    }
    rejectRun = 0;
    kept.push(point);
    last = point;
  }
  // 자동 멈춤에는 정확도·순간 이동·손 정지를 처리한 뒤 이웃과 섞기 전의 위치를 쓴다.
  return { points: smooth(kept), rejected, estimatedM, ...(keepPauseBreak && { pausePoints: kept }) };
}

/** 같은 구간(끊기거나 추정으로 이어지지 않은 곳) 안에서 이웃 점과 섞고, 3m 안 움직임은 제자리로 둔다 */
function smooth(kept) {
  const out = kept.map(({ lat, lon, t, ele, segBreak, est, pauseBreak, pauseAt }) => ({ lat, lon, t, ...(ele !== undefined && { ele }), ...(segBreak && { segBreak: true }), ...(est && { est: true }), ...(pauseBreak && { pauseBreak: true, pauseAt }) }));
  const edge = i => out[i].segBreak || out[i].est;   // i번째 점이 앞과 이어지지 않으면 true
  // 제자리에 연속으로 찍힌 점을 앞뒤 이동 쪽으로 당기면 멈춤을 뺄 때 달린 거리까지 빠진다.
  const stationary = (a, b) => b.t - a.t >= MIN_STOP_SEC && haversineM(a, b) <= STOP_SPEED_MS * (b.t - a.t);
  const mixed = out.map(p => ({ ...p }));
  for (let i = 1; i < out.length - 1; i++) {
    if (edge(i) || edge(i + 1) || stationary(out[i - 1], out[i]) || stationary(out[i], out[i + 1])) continue;
    mixed[i].lat = 0.25 * out[i - 1].lat + 0.5 * out[i].lat + 0.25 * out[i + 1].lat;
    mixed[i].lon = 0.25 * out[i - 1].lon + 0.5 * out[i].lon + 0.25 * out[i + 1].lon;
  }
  for (let i = 1; i < mixed.length; i++) {
    if (edge(i)) continue;
    if (haversineM(mixed[i - 1], mixed[i]) < HOLD_M) { mixed[i].lat = mixed[i - 1].lat; mixed[i].lon = mixed[i - 1].lon; }
  }
  return mixed;
}

