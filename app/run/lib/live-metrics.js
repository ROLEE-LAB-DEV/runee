import { haversineM } from './geo.js';

// 점의 t와 nowT는 기록기의 활동 초다. 정지 경계·추정으로 이은 구간은 넘지 않는다.
export function livePace(points, nowT) {
  const last = points.at(-1);
  if (!last || !Number.isFinite(nowT) || nowT - last.t > 10) return null;
  nowT = Math.max(last.t, nowT);
  let seconds = 0;
  let meters = 0;
  let weightedTime = 0;
  let weightedDistance = 0;
  for (let i = points.length - 1; i > 0; i--) {
    const end = points[i], start = points[i - 1];
    if (end.segBreak || end.est || nowT - end.t >= 30) break;
    const duration = end.t - start.t;
    if (!(duration > 0)) continue;
    const distance = haversineM(start, end);
    const span = Math.min(duration, 30 - (nowT - end.t), distance > 0 ? duration * (200 - meters) / distance : Infinity);
    if (span <= 0) break;
    const traveled = distance * span / duration;
    const age = Math.max(0, nowT - end.t);
    // 최근 점에 더 비중을 두고, 같은 구간을 잘게 기록해도 비중 합은 같게 둔다.
    const weight = (Math.exp(-age / 12) - Math.exp(-(age + span) / 12)) / span;
    seconds += span;
    meters += traveled;
    weightedTime += span * weight;
    weightedDistance += traveled * weight;
    if (meters >= 200) break;
  }
  return seconds >= 5 && meters >= 12 ? 1000 * weightedTime / weightedDistance : null;
}

// 여러 경계를 한 번에 넘긴 묶음도 한 번만 알린다.
export function kmCrossed(prevM, nextM) {
  return Number.isFinite(prevM) && Number.isFinite(nextM) &&
    prevM >= 0 && Math.floor(nextM / 1000) > Math.floor(prevM / 1000);
}

export const kmVibrationEnabled = settings => settings?.vibration !== false && settings?.kmVibrate !== false;
