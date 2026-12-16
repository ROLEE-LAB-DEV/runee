// 임시 계산 모듈. 게임 방의 engine/index.js가 생기면 그쪽이 우선이고, 없을 때만 이걸 쓴다.
// 성장 계산은 단순판이지만, 저장된 몸의 화면 값은 엔진과 같은 항목을 더한다.
import { STAT_KEYS, STAGE_THRESHOLDS } from './labels.js';
export { runDays } from '../../engine/lib/runs.js';

export function masteryAvg(body) {
  const m = body?.mastery || {};
  return STAT_KEYS.reduce((s, k) => s + (m[k] || 0), 0) / STAT_KEYS.length;
}
export function stageOf(body) {
  const a = masteryAvg(body);
  const stage = 1 + STAGE_THRESHOLDS.filter(t => a >= t).length;
  return body?.stamped === false ? Math.min(stage, 1) : stage;   // 2단계부터는 10분 이상 달린 날이 있어야 한다(엔진 3.1)
}
export function nextThreshold(body) {
  const a = masteryAvg(body);
  const t = STAGE_THRESHOLDS.find(x => a < x);
  return t === undefined ? null : t;
}
export function displayStats(body) {
  const out = {};
  for (const k of STAT_KEYS) {
    out[k] = Math.min(100, 10 + (body?.start?.[k] ?? 0)
      + ((body?.base ?? body?.mastery)?.[k] ?? 0) + (body?.training?.[k] ?? 0));
  }
  return out;
}
export function applyRun(body, run) {
  if (run.source === 'manual') return { body, gains: { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 }, reasons: [{ code: 'manual', text: '직접 입력한 기록은 성장에 쓰지 않아요' }], capped: { manual: true }, source: 'lite' };
  const min = (run.durationSec || 0) / 60;
  const paceSec = run.distanceM ? run.durationSec / (run.distanceM / 1000) : 420;
  const gains = { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 };
  const reasons = [];
  gains.tempo = Math.min(min * 0.025, 1.0);
  reasons.push({ stat: 'tempo', text: '일정하게 달린 시간만큼 올랐어요' });
  if (paceSec < 380) { gains.cardio = Math.min(min * 0.015, 0.6); reasons.push({ stat: 'cardio', text: '조금 빠르게 달린 구간이 있었어요' }); }
  if (min >= 30) { gains.endurance = Math.min((min - 20) * 0.02, 0.6); reasons.push({ stat: 'endurance', text: '오래 이어서 달렸어요' }); }
  const cap = 1.6; // 하루 한도
  const total = Object.values(gains).reduce((a, b) => a + b, 0);
  const capped = total > cap;
  const f = capped ? cap / total : 1;
  const next = JSON.parse(JSON.stringify(body));
  for (const k of STAT_KEYS) {
    gains[k] = Math.round(gains[k] * f * 100) / 100;
    next.mastery[k] = Math.round((next.mastery[k] + gains[k] * 0.6) * 100) / 100;
    next.training[k] = Math.round((next.training[k] + gains[k] * 0.4) * 100) / 100;
  }
  return { body: next, gains, reasons, capped: capped ? { daily: true } : {}, source: 'lite' };
}
// 장비 보정(임시판): 총 +2, 능력치 하나당 +1, 신발 → 의류 → 액세서리 → 훈장 → 문신 → 장신구 → 펫 순서로 더한다.
export function gearBonus(items = []) {
  const order = ['shoes', 'top', 'accessory', 'medal', 'tattoo', 'charm', 'pet'];
  const total = { cardio: 0, tempo: 0, endurance: 0, sprint: 0, legs: 0 }, cut = {};
  let remaining = 2;
  for (const slot of order) for (const it of (items || []).filter(x => x && x.slot === slot && x.bonus)) {
    for (const k of STAT_KEYS) {
      const want = Math.max(0, it.bonus[k] || 0), got = Math.min(want, Math.max(0, 1 - total[k]), remaining);
      total[k] += got; remaining -= got;
      if (want - got > 1e-9) cut[k] = (cut[k] || 0) + want - got;
    }
  }
  return { total, bySlot: {}, cut, sum: Math.round((2 - remaining) * 100) / 100, cap: { total: 2, perStat: 1 } };
}
export function stageProgress(body) {
  const stage = stageOf(body), average = Math.round(masteryAvg(body) * 10) / 10, next = nextThreshold(body);
  return { stage, average, next, toNext: next === null ? 0 : Math.round((next - average) * 10) / 10 };
}
