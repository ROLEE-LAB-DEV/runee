import { prepareRoute } from './geo.js';
import { parseRouteFile } from './gpx.js';

const samplesUrl = new URL('../samples/', import.meta.url);

export function pickSampleRoute(distanceM, samples) {
  let best = null;
  let bestGap = Infinity;
  for (const sample of samples) {
    const gap = Math.abs(distanceM - sample.distanceM);
    if (gap < bestGap) {
      best = sample;
      bestGap = gap;
    }
  }
  return best;
}

export function isSampleRouteCandidate(run) {
  return run?.source === 'sample' && !run.id?.startsWith('sample-');
}

export function needsSampleRoute(run, bboxes) {
  if (!isSampleRouteCandidate(run)) return false;
  if (!Array.isArray(run.route) || run.route.length < 2) return true;
  if (!bboxes) return false;
  return !bboxes.some(([south, west, north, east]) => run.route.every(point =>
    Number.isFinite(point?.lat) && Number.isFinite(point?.lon)
    && south <= point.lat && point.lat <= north && west <= point.lon && point.lon <= east));
}

export async function loadSampleRoute(run, { bboxes, signal, fetchFn = globalThis.fetch } = {}) {
  if (!needsSampleRoute(run, bboxes)
    || !Number.isFinite(run.distanceM) || run.distanceM <= 0
    || !Number.isFinite(run.durationSec) || run.durationSec < 0) return null;
  try {
    const index = await fetchFn(new URL('index.json', samplesUrl), { signal });
    if (!index.ok) return null;
    const sample = pickSampleRoute(run.distanceM, await index.json());
    if (!sample) return null;
    const response = await fetchFn(new URL(sample.file, samplesUrl), { signal });
    if (!response.ok) return null;
    const parsed = parseRouteFile(sample.file, await response.text());
    if (!parsed.ok) return null;

    const prepared = prepareRoute(parsed.points);
    const { distanceM, durationSec } = run;
    const pts = prepared.pts.map(point => {
      const distanceFraction = point.d / prepared.totalM;
      const timeFraction = prepared.durationSec > 0 ? point.t / prepared.durationSec : distanceFraction;
      return { ...point, d: distanceFraction * distanceM, t: timeFraction * durationSec };
    });
    return { ...prepared, pts, totalM: distanceM, durationSec };
  } catch {
    return null;
  }
}

/** 견본 기록의 시작 시각: "지금 − 달린 시간"(방금 끝난 달리기). 끝나는 시각이 지금보다 뒤가 되지 않는다. */
export function sampleStartMs(nowMs, durationSec) {
  const sec = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  return nowMs - sec * 1000;
}

/** 이미 저장된 견본 기록의 끝나는 시각이 미래이면 시작 시각을 앞으로 당긴 새 기록을 돌려준다(아니면 null). 실제 기록은 건드리지 않는다. */
export function fixFutureSampleRun(run, nowMs = Date.now()) {
  if (run?.source !== 'sample') return null;
  const start = Date.parse(run.startedAt);
  if (!Number.isFinite(start) || !(run.durationSec > 0)) return null;
  if (start + run.durationSec * 1000 <= nowMs) return null;
  return { ...run, startedAt: new Date(sampleStartMs(nowMs, run.durationSec)).toISOString() };
}
