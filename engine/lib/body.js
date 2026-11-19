import { STAGE_THRESHOLDS, statObject, statValues, sum, zeros } from './constants.js';

/** @typedef {import('./constants.js').Stats} Stats */
/** @typedef {{mastery: Stats, training: Stats}} BodyStats */
/** @typedef {BodyStats & {condition: number, stage: number, asOf: string | null, version: string}} Body */

/** @returns {Body} */
export function newBody() {
  return { mastery: statObject(zeros()), training: statObject(zeros()), condition: 50, stage: 1, asOf: null, version: 'runee-body/1' };
}

/** @param {number} average */
function stageAt(average) {
  return 1 + STAGE_THRESHOLDS.filter((threshold) => average >= threshold).length;
}

/** @param {BodyStats} body */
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

/** @param {BodyStats} body */
export function displayStats(body) {
  const mastery = statValues(body?.mastery);
  const training = statValues(body?.training);
  const values = mastery.map((value, i) => roundTenth(Math.min(100, 10 + value + training[i])));
  return { ...statObject(values), average: roundTenth(sum(values) / 5) };
}
