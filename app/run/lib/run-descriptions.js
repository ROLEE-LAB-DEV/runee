import { haversineM } from './geo.js';

export function describeDistance(distanceM) {
  if (!Number.isFinite(distanceM) || distanceM < 400 || distanceM > 42_000) return null;
  if (distanceM >= 10_000) return `풀코스 마라톤의 약 ${Math.round(distanceM / 42_195 * 100)}%`;
  if (distanceM >= 3_000) {
    const stops = Math.round(distanceM / 1_200);
    if (stops >= 2 && stops <= 12) return `서울 지하철 약 ${stops}정거장`;
  }
  return `운동장 약 ${Math.round(distanceM / 400)}바퀴`;
}

export function describeExcluded(distanceM, { hasRemainder = true, recordSaved = false } = {}) {
  if (!Number.isFinite(distanceM) || distanceM < 100) return null;
  const distance = (Math.round(distanceM / 100) / 10).toFixed(1);
  return [
    `이동 속도가 달리기보다 빨랐던 ${distance}km 구간은 성장에서 뺐어요.`,
    hasRemainder && '나머지는 반영했어요.',
    recordSaved && '기록은 그대로 저장돼요.',
  ].filter(Boolean).join(' ');
}

function hasTimedRoute(route, durationSec) {
  return Array.isArray(route) && route.length > 1 && route.every((point, index) =>
    Number.isFinite(point?.lat) && Math.abs(point.lat) <= 90 &&
    Number.isFinite(point.lon) && Math.abs(point.lon) <= 180 &&
    Number.isFinite(point.t) && point.t >= 0 && point.t <= durationSec &&
    (index === 0 || point.t >= route[index - 1].t)) && route.at(-1).t > route[0].t;
}

function isZeroGrowth(graph, fromSec, toSec) {
  const start = Math.floor(fromSec / 60);
  const end = Math.ceil(toSec / 60);
  return end > start && end <= (graph?.length ?? 0) &&
    graph.slice(start, end).every(weight => weight === 0);
}

function excludedRouteDistance(route, graph) {
  let excluded = 0;
  let sustained = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const seconds = b.t - a.t;
    const distance = haversineM(a, b);
    // The engine drops these edges before splitting the route into kilometres.
    // At lower speeds, corroborate the route with minutes that earned no growth.
    if (!b.segBreak && distance > 10 * seconds) {
      excluded += distance;
    } else if (!b.segBreak && distance > 6 * seconds && isZeroGrowth(graph, a.t, b.t)) {
      sustained += distance;
      continue;
    }
    if (sustained >= 100) excluded += sustained;
    sustained = 0;
  }
  return excluded + (sustained >= 100 ? sustained : 0);
}

export function runExclusionLine(run, result, preview, recordSaved) {
  if (!run || run.source === 'manual' || result.capped?.manual || result.capped?.duplicate) return null;
  // capped.distance reports a longer-than-usual day. check-record excludes the whole run.
  const notices = result.notices?.length ? result.notices : preview?.notices;
  const checked = item => item?.code === 'check-record' || item?.key === 'check-record';
  if (result.reasons?.some(checked) || notices?.some(checked)) {
    return describeExcluded(run.distanceM, { hasRemainder: false, recordSaved });
  }
  if (!hasTimedRoute(run.route, run.durationSec)) return null;
  const graph = result.curve?.perMinute ?? preview?.curve?.perMinute;
  const distance = excludedRouteDistance(run.route, graph);
  const hasRemainder = graph?.length ? graph.some(weight => weight > 0) : distance < run.distanceM;
  return describeExcluded(distance, { hasRemainder, recordSaved });
}
