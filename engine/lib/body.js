import { STAGE_THRESHOLDS, STAT_KEYS, statObject, statValues, sum, zeros } from './constants.js';

/** @typedef {import('./constants.js').Stats} Stats */
/** @typedef {{mastery: Stats, training: Stats, base?: Stats, start?: Stats}} BodyStats */
/** @typedef {BodyStats & {condition: number, stage: number, power: number, peakPower: number, cell: number, asOf: string | null, version: string}} Body */

// design/A4-성장모델.md 2장. 폼의 식은 design/A5-다섯쟁점.md 1장(2026-11-20)에서 넓혔다.
// mastery = 쌓은 기본기(평생 달린 양, 줄지 않음), base = 지금 기본기(오래 쉬면 줄고 다시 달리면 되찾음), training = 폼.
/** 폼의 뚜껑. 10 + 시작 몫 3 + 기본기 75 + 폼 12 = 100. */
export const FORM_MAX = 12;
/** 폼 = min(12, 14 × (w/100)^0.75). w = 능력치 하나의 주간 경험치(하루 경험치의 42일 평균 × 7). */
export const FORM = Object.freeze({ scale: 14, full: 100, power: 0.75 });
/** 기본기 곡선의 끝: 35점까지는 그대로, 그 위는 75점에 서서히 닿는다. */
export const SOFT = Object.freeze({ from: 35, span: 40 });
/** 쉼 규칙 "나": 달린 날 없이 28일이 지나면 줄기 시작, 줄 수 있는 몫의 절반이 56일에, 바닥은 쌓은 기본기의 80%, 되찾는 동안 얻는 경험치 3배. */
export const DECAY = Object.freeze({ graceDays: 28, halfLifeDays: 56, floor: 0.8, regain: 3 });
/** 처음 설정의 시작 몫: 다섯 능력치에 나눠 주는 합계. */
export const START_TOTAL = 5;

/** 경험치 → 기본기 점수(곡선 끝을 눕히기 전) */
export const rawBase = (xp) => 13 * ((1 + xp / 100) ** 0.4 - 1);
/** 기본기 점수(눕히기 전) → 경험치 */
export const rawXp = (points) => 100 * ((1 + points / 13) ** 2.5 - 1);
/** 곡선 끝 눕히기 */
export const bend = (points) => points > SOFT.from ? SOFT.from + SOFT.span * (1 - Math.exp(-(points - SOFT.from) / SOFT.span)) : points;
export const unbend = (points) => points > SOFT.from ? SOFT.from - SOFT.span * Math.log(1 - (points - SOFT.from) / SOFT.span) : points;
/** 경험치 → 화면의 기본기 점수 */
export const baseOf = (xp) => bend(rawBase(xp));
/** 하루 경험치의 42일 평균 → 폼 점수 */
export const formOf = (average) => Math.min(FORM_MAX, FORM.scale * Math.min(1, Math.max(0, average) * 7 / FORM.full) ** FORM.power);

/** @returns {Body} */
export function newBody() {
  return { mastery: statObject(zeros()), base: statObject(zeros()), training: statObject(zeros()), start: statObject(zeros()),
    condition: 50, stage: 1, power: 10, peakPower: 10, cell: 0, asOf: null, version: 'runee-body/2' };
}

/** @param {number} average */
function stageAt(average) {
  return 1 + STAGE_THRESHOLDS.filter((threshold) => average >= threshold).length;
}

/** 외형 단계는 쌓은 기본기로 정한다. 쉬어도 내려가지 않는다. @param {BodyStats} body */
export function stageOf(body) {
  return stageAt(sum(statValues(body?.mastery)) / 5);
}

/** @param {number} value */
export const roundTenth = (value) => Math.round(value * 10) / 10;

/** @param {BodyStats} body */
export function stageProgress(body) {
  const average = sum(statValues(body?.mastery)) / 5;
  const stage = stageAt(average);
  const next = STAGE_THRESHOLDS[stage - 1] ?? null;
  return { stage, average: roundTenth(average), next, toNext: next === null ? 0 : roundTenth(next - average) };
}

/** 화면 능력치 = 10 + 시작 몫 + 지금 기본기 + 폼(반올림 전). 예전에 저장된 몸(base 없음)은 mastery를 쓴다. @param {BodyStats} body */
export function rawStats(body) {
  const base = statValues(body?.base ?? body?.mastery);
  const training = statValues(body?.training);
  const start = body?.start ? statValues(body.start) : zeros();
  return base.map((value, i) => Math.min(100, 10 + start[i] + value + training[i]));
}

/** @param {BodyStats} body */
export function displayStats(body) {
  const values = rawStats(body).map(roundTenth);
  return { ...statObject(values), average: roundTenth(sum(values) / 5) };
}

/** 능력치 막대를 나눠 그릴 때 쓰는 값: 기본 10, 시작 몫, 지금 기본기, 되찾을 몫(쌓은 것 − 지금 것), 폼. @param {BodyStats} body */
export function statParts(body) {
  const mastery = statValues(body?.mastery);
  const base = statValues(body?.base ?? body?.mastery);
  const training = statValues(body?.training);
  const start = body?.start ? statValues(body.start) : zeros();
  return Object.fromEntries(STAT_KEYS.map((key, i) => [key, { floor: 10, start: roundTenth(start[i]), base: roundTenth(base[i]),
    toRegain: roundTenth(Math.max(0, mastery[i] - base[i])), form: roundTenth(training[i]) }]));
}
