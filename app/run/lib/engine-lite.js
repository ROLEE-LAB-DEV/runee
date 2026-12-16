import { displayStats as bodyStats } from '../../core/engine-lite.js';
import { kstDay } from '../../core/kst.js';
import { countedDayFor } from '../../core/run-days.js';
import { stageAtAverage } from '../../core/stage9.js';
﻿// 임시 계산, 게임 방 engine으로 교체
const STATS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const DAY_LIMIT_SEC = 3600;
const manual = run => run.source === 'manual' || run.recordingMethod === 'manual';
const day = run => kstDay(run.startedAt);
const round = (value) => Math.round(value * 10) / 10;
const duration = (run) => Number.isFinite(run.durationSec) ? Math.max(0, run.durationSec) : 0;

function intensity(run) {
  const pace = run.distanceM > 0 ? duration(run) * 1000 / run.distanceM : Infinity;
  if (pace <= 300) return {
    label: '힘듦', effort: 1.35, weights: [0.22, 0.24, 0.14, 0.23, 0.17],
    reason: '빠르게 달려서 지속력과 스퍼트가 올랐어요.',
  };
  if (pace <= 420 || run.distanceM >= 10000) return {
    label: '보통', effort: 1, weights: [0.24, 0.23, 0.24, 0.10, 0.19],
    reason: '꾸준히 달려서 심폐력과 지속력이 올랐어요.',
  };
  return {
    label: '쉬움', effort: 0.7, weights: [0.25, 0.13, 0.32, 0.08, 0.22],
    reason: '편안한 페이스로 달려서 지구력과 각력이 올랐어요.',
  };
}

export function applyRun(body = { condition: 50 }, run, recentRuns = []) {
  const duplicate = Boolean(run.applied || recentRuns.some((record) => record.applied && record.id === run.id));
  const counted = new Set();
  let used = 0;
  // 이번 기록만 반영한 것으로 가정한다. 손 입력과 한도를 비교할 때는 원래 한국 날짜를 쓴다.
  const current = { ...run, applied: true };
  const dayOf = manual(run) ? day : countedDayFor([...recentRuns.filter(r => r.id !== run.id), current], undefined, day);
  const startDay = dayOf(current);
  const originalDay = day(run);
  for (const record of recentRuns) {
    if (!record.applied || record.deleted || record.id === run.id || !startDay || counted.has(record.id)) continue;
    if (manual(record) ? day(record) !== originalDay : dayOf(record) !== startDay) continue;
    counted.add(record.id);
    used += duration(record);
  }
  const seconds = duration(run);
  const accepted = duplicate ? 0 : Math.min(seconds, Math.max(0, DAY_LIMIT_SEC - used));
  const capped = { day: !duplicate && accepted < seconds, week: false, distance: false, duplicate, manual: false };
  const effort = intensity(run);
  const gains = Object.fromEntries(STATS.map((stat, i) =>
    [stat, round(accepted / 60 * 0.09 * effort.effort * effort.weights[i])]));
  const mastery = { ...body.mastery };
  const training = { ...body.training };
  for (const stat of STATS) {
    if (!gains[stat]) continue;
    const permanent = round(gains[stat] * 0.4);
    mastery[stat] = (mastery[stat] ?? 0) + permanent;
    training[stat] = (training[stat] ?? 0) + round(gains[stat] - permanent);
  }
  const reasons = [];
  if (duplicate) reasons.push('이미 성장에 반영한 달리기예요.');
  else {
    if (Object.values(gains).some(Boolean)) {
      reasons.push(`달리기 강도는 "${effort.label}"으로 봤어요.`);
      const text = run.distanceM >= 8000 && effort.label !== '힘듦'
        ? '오래 달려서 지구력이 올랐어요.' : effort.reason;
      reasons.push(text);
    }
    if (capped.day) reasons.push('하루에 달린 시간은 60분까지 성장에 반영해요.');
  }
  return { body: { ...body, mastery, training }, gains, reasons, capped };
}

export function displayStats(body) {
  const values = bodyStats(body);
  const stats = Object.fromEntries(STATS.map((stat) => [stat, round(values[stat])]));
  const average = STATS.reduce((sum, stat) => sum + stats[stat], 0) / STATS.length;
  return { ...stats, average: round(average) };
}

export function stageOf(body) {
  const average = STATS.reduce((sum, stat) => sum + (body.mastery?.[stat] ?? 0), 0) / STATS.length;
  const stage = stageAtAverage(average);   // 외형 9단계 문턱(core/stage9.js, 엔진 3.x와 같은 값)
  return body?.stamped === false ? Math.min(stage, 1) : stage;   // 2단계부터는 10분 이상 달린 날이 있어야 한다(엔진 3.1)
}
