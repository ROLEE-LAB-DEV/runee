export { VERSION, STAT_KEYS, STAT_LABELS, STRATEGIES, COURSES, GEAR_CAP, GEAR_ORDER, STAGE_THRESHOLDS } from './lib/constants.js';
export { newBody, stageOf, stageProgress, displayStats } from './lib/body.js';
export { applyRun, checkRun, rebuildBody, growthBattery, weeklyStreak } from './lib/growth.js';
export { gearBonus } from './lib/gear.js';
export { battle, expectedTime, gearTimeDelta } from './lib/race.js';
export { makeOpponents } from './lib/match.js';
export { battleReward, describeStrategy, nextTip } from './lib/describe.js';
