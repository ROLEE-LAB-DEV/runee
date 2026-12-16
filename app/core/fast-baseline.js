import { median, minuteProfile, readRun, sessionsThrough } from '../../engine/lib/runs.js';
import { runTiming } from '../run/lib/auto-pause.js';
import { FAST_BASELINE_FACTOR, FAST_BASELINE_MIN_RUNS, FAST_MIN_SPEED_MS, FAST_RULE, FAST_SPEED_MS } from '../run/lib/fast-segments.js';
import { engineRuns, growthCategory, isSampleRun } from './run-eligibility.js';
import { replayGrowthRun, runHistoryForGrowth } from './run-growth-replay.js';

const DAY_MS = 86_400_000;

// 성장 엔진 dailyCredits의 기준. 기준용 기록도 같은 minuteProfile에서 속도 표본을 얻는다.
function paceBasis(samples, start) {
  while (samples.length && samples[0].start < start - 90 * DAY_MS) samples.shift();
  const recent = samples.filter(entry => entry.start >= start - 30 * DAY_MS).slice(-10);
  const paceKnown = recent.length >= 3;
  const short = paceKnown ? median(recent.map(entry => entry.speed)) : 2.5;
  const long = samples.length ? median(samples.map(entry => entry.speed)) * 0.9 : 0;
  return { speed: Math.max(short, long), enough: (long > short ? samples : recent).length >= FAST_BASELINE_MIN_RUNS,
    paceKnown: paceKnown || long > short };
}

export function fastSpeedLimit(store, startedAt, additional = []) {
  const start = Date.parse(startedAt);
  if (!store || !Number.isFinite(start)) return FAST_SPEED_MS;
  const settings = store.get('settings');
  const stored = store.get('runs');
  const records = runHistoryForGrowth(store, Array.isArray(stored) ? stored : []);
  const parts = [...engineRuns(records, settings), ...additional].flatMap(run => {
    if (!run || isSampleRun(run) || Date.parse(run.startedAt) >= start || growthCategory(run, settings) === 'short') return [];
    try { return [readRun(replayGrowthRun(run))]; } catch { return []; }
  });
  const samples = [];
  for (const session of sessionsThrough(parts, start)) {
    const basis = paceBasis(samples, session.start);
    samples.push(...minuteProfile(session, basis.speed, basis.enough, basis.paceKnown).paceSamples);
  }
  const basis = paceBasis(samples, start);
  // 평소가 빨라 상한에 닿은 러너를 "평소를 모르는 사람"(정확히 FAST_SPEED_MS)과 가르려고 아주 조금 낮춘다:
  // 띄엄띄엄 구간 상한(sparseLongLimit)이 이 둘을 같은 값으로 보면 빠른 러너의 기록이 통째로 빠졌다(2026-12-17 버그 사냥 2-10)
  return basis.enough ? Math.min(FAST_SPEED_MS - 0.001, Math.max(FAST_MIN_SPEED_MS, basis.speed * FAST_BASELINE_FACTOR)) : FAST_SPEED_MS;
}

export function displayRunTiming(run, store) {
  const legacyImport = run.fastRule !== FAST_RULE && ['health', 'gpx'].includes(run.source) && run.route?.length > 1;
  return runTiming(run, store.get('settings'), legacyImport ? fastSpeedLimit(store, run.startedAt) : undefined);
}
