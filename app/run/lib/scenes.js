import { haversineM, routeSegments } from './geo.js';

const labels = ['한결같은 걸음', '오르막 친구', '반환점', '마지막 한 바퀴', '오늘의 길'];
export const sceneLines = {
  '한결같은 걸음': '한결같은 걸음이었어요',
  '오르막 친구': '여기서 오르막을 함께 올랐어요',
  '반환점': '여기가 반환점이에요',
  '마지막 한 바퀴': '마지막 한 바퀴예요',
  '오늘의 길': '오늘의 길이에요',
};

function visibleMidpoint(split, segments) {
  let bestLength = 0;
  let at = null;
  for (const segment of segments) {
    const from = Math.max(split.from, segment[0].d);
    const to = Math.min(split.to, segment.at(-1).d);
    if (to - from > bestLength) {
      bestLength = to - from;
      at = (from + to) / 2;
    }
  }
  return at;
}

function strongestClimb(points, splits) {
  let first = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    while (first < splits.length && splits[first].to <= a.d) first++;
    if (b.segBreak || !Number.isFinite(a.ele) || !Number.isFinite(b.ele) || b.ele <= a.ele || b.d <= a.d) continue;
    for (let j = first; j < splits.length && splits[j].from < b.d; j++) {
      const split = splits[j];
      const from = Math.max(a.d, split.from);
      const to = Math.min(b.d, split.to);
      const gain = (b.ele - a.ele) * (to - from) / (b.d - a.d);
      split.gain += gain;
      if (gain > split.bestRise) {
        split.bestRise = gain;
        split.riseAt = (from + to) / 2;
      }
    }
  }
  return splits.reduce((best, split) => split.gain > (best?.gain ?? 0) ? split : best, null);
}

export function sceneIsVisible(scene, route) {
  return scene != null && routeSegments(route).some(segment =>
    scene.distanceM > segment[0].d && scene.distanceM < segment.at(-1).d);
}

export function pickScene(stats, route, { lastLabel, hasElevation, visible = route } = {}) {
  const segments = routeSegments(visible);
  if (!stats?.splits.length || !stats.distanceM || !route?.totalM || !segments.length) return null;
  const scale = route.totalM / stats.distanceM;
  const splits = stats.splits.map(split => ({
    ...split, from: (split.km - 1) * 1000 * scale,
    to: Math.min(split.km * 1000 * scale, route.totalM), gain: 0, bestRise: 0,
  }));
  const candidates = new Map();
  function add(label, split, distanceM = split && visibleMidpoint(split, segments)) {
    if (!split || distanceM == null) return;
    const scene = { label, km: split.km, distanceM };
    if (sceneIsVisible(scene, visible)) candidates.set(label, scene);
  }

  const timed = splits.filter(split => !split.partial);
  if (timed.length >= 2 && timed.every(split => split.paceSecPerKm > 0)) {
    const paces = timed.map(split => split.paceSecPerKm);
    if (Math.max(...paces) - Math.min(...paces) <= 30) {
      const steady = timed.filter(split => visibleMidpoint(split, segments) != null);
      add(labels[0], steady[Math.floor(steady.length / 2)]);
    }
  }

  if (hasElevation) {
    const climb = strongestClimb(route.pts, splits);
    if (climb) add(labels[1], climb, climb.riseAt);
  }

  const start = route.pts[0];
  const end = route.pts.at(-1);
  let turnaround;
  let farthest = haversineM(start, end);
  for (const point of route.pts.slice(1, -1)) {
    const distance = haversineM(start, point);
    if (distance > farthest) {
      turnaround = point;
      farthest = distance;
    }
  }
  if (turnaround) {
    const split = splits.find(({ from, to }) => from <= turnaround.d && turnaround.d < to);
    add(labels[2], split, turnaround.d);
  }
  add(labels[3], splits.at(-1));
  add(labels[4], splits.find(split => visibleMidpoint(split, segments) != null));

  const after = labels.indexOf(lastLabel) + 1;
  const order = [...labels.slice(after), ...labels.slice(0, after)];
  return candidates.get(order.find(label => candidates.has(label))) ?? null;
}
