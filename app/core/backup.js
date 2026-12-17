import { STORE_VERSION, migrateDraft, migrateRunner, versionOf } from './migrate.js';
import { summaryValues } from '../../engine/lib/runs.js';
import { growthReplayOf, hasFirstTotals, isReplayPace, storedSummaries } from './run-growth-replay.js';
import { rebuildStoredBody } from './growth-profile.js';
import { fillWeeklyRunIds } from './gift-grant.js';
import { mergedParts, runAliases } from './run-eligibility.js';
import { storedTime } from './kst.js';

export const APP_VERSION = 'v0';
const FORMAT = 'runee-backup';
const LIST_KEYS = ['runs', 'deletedRuns', 'inventory', 'battles', 'certs', 'cards', 'history', 'entries', 'contestLog'];
const OBJECT_KEYS = ['character', 'body', 'profile', 'wallet', 'goals', 'pets', 'settings', 'appearance',
  'onboardingDraft', 'badges', 'ladder', 'dev', 'scenes', 'skins', 'trialStats', 'face', 'tester', 'inbox'];   // face: 닮은 러너의 내 그림 코드·받은 판(그림 바이트는 넣지 않는다, 2026-12-16 A18)
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isDate = value => Number.isFinite(storedTime(value));
const isList = value => Array.isArray(value) && value.every(isObject);
export class BackupError extends Error {}
/** 선물함(core/inbox.js) 모양: entries는 목록(줄마다 id·items), rules는 객체, seenNotices는 글자 목록(2026-12-08 A16 2-4) */
function isInbox(box) {
  if (box == null) return true;
  if (!isObject(box)) return false;
  if (box.entries != null && !(isList(box.entries) && box.entries.every(e => typeof e.id === 'string' && Array.isArray(e.items)))) return false;
  if (box.rules != null && !isObject(box.rules)) return false;
  if (box.seenNotices != null && !(Array.isArray(box.seenNotices) && box.seenNotices.every(id => typeof id === 'string'))) return false;
  return box.highWater == null || isDate(box.highWater);
}
const laterOf = (a, b) => (!isDate(a) ? (isDate(b) ? b : null) : !isDate(b) ? a : Date.parse(a) >= Date.parse(b) ? a : b);
const invalid = () => new BackupError('이 백업 파일은 읽지 못했어요');

function validSummary(run) {
  if (run.growthRoute == null) return true;
  try {
    const summary = run.growthRoute;
    return !Array.isArray(summary) && (summaryValues(summary) !== null ||
      (summary.v === 1 ? summary.td === null : summary.d === null));
  } catch { return false; }
}

function isRun(run) {
  if (!validSummary(run)) return false;
  if (run.growthBeforeRoute !== undefined && !hasFirstTotals(run)) return false;
  const validDuration = Number.isFinite(run.durationSec) || (run.durationSec === null && !run.applied);
  return typeof run.id === 'string' && !!run.id && isDate(run.startedAt) &&
    (run.pace === undefined || isReplayPace(run.pace, run.durationSec)) &&
    validDuration && Number.isFinite(run.distanceM) && run.distanceM >= 0 &&
    (run.route == null || (isList(run.route) &&
      run.route.every(point => Number.isFinite(point.lat) && Number.isFinite(point.lon))));
}

function isDeletedRunEntry(run) {
  if (run.deleted !== true || typeof run.id !== 'string' || !run.id || !isDate(run.deletedAt) || run.route != null) return false;
  if (!run.applied && run.past !== true) return validSummary(run) &&
    (run.pace === undefined || isReplayPace(run.pace, run.durationSec));
  return isRun(run) && Number.isFinite(run.durationSec);
}

export function makeBackup(store, { includeRoute = false, now = new Date() } = {}) {
  const data = Object.fromEntries(store.keys().map(key => [key, store.get(key)]));
  delete data.dev;
  delete data.faceMeta;   // 닮은 러너 묶음의 머리색 기준값·안경 자리(묶음을 다시 받으면 다시 생긴다. 그림 바이트처럼 백업에 넣지 않는다, 2026-12-18)
  for (const key of ['runs', 'deletedRuns']) {
    if (Array.isArray(data[key])) data[key] = data[key].map(storedSummaries);
  }
  if (!includeRoute && Array.isArray(data.runs)) {
    data.runs = data.runs.map(run => {
      // 시각 없는 파일은 아직 성장에 쓸 수 없다. 이미 복원한 기록은 구간을 그대로 둔다.
      if (!run.route?.length || !Number.isFinite(run.durationSec)) return { ...run, route: null };
      const { pace } = growthReplayOf(run);
      const { pace: _old, growthRoute: _summary, ...rest } = run;
      return { ...rest, route: null, ...(pace && { pace }) };
    });
  }
  return { format: FORMAT, storeVersion: versionOf(store), createdAt: now.toISOString(), appVersion: APP_VERSION, data };
}

// 선택 시각이 깨져도 원본은 그대로 두고 시각만 없는 기록으로 읽는다.
function cleanTimes(record, fields) {
  const bad = fields.filter(key => record[key] !== undefined && !isDate(record[key]));
  if (!bad.length) return record;
  const copy = { ...record };
  for (const key of bad) delete copy[key];
  return copy;
}

function validate(backup) {
  if (!isObject(backup) || backup.format !== FORMAT ||
      !Number.isInteger(backup.storeVersion) || backup.storeVersion < 1) throw invalid();
  if (backup.storeVersion > STORE_VERSION) throw new BackupError('더 새로운 버전의 앱에서 만든 백업이에요. 앱을 새로 고친 뒤 다시 불러와 주세요.');

  const { data, createdAt, appVersion, storeVersion } = backup;
  if (!isDate(createdAt) || typeof appVersion !== 'string' || !appVersion ||
      !isObject(data) || !isObject(data.app) || typeof data.app.onboarded !== 'boolean' ||
      (data.app.storeVersion ?? 1) !== storeVersion || Object.hasOwn(data, '__transaction')) throw invalid();
  if (data.app.onboarded && (!isObject(data.character) || typeof data.character.name !== 'string' || !data.character.name.trim())) throw invalid();
  if (!isList(data.runs) || !data.runs.every(isRun) ||
      LIST_KEYS.some(key => Object.hasOwn(data, key) && !isList(data[key])) ||
      (data.deletedRuns && !data.deletedRuns.every(isDeletedRunEntry)) ||
      OBJECT_KEYS.some(key => data[key] != null && !isObject(data[key])) || !isInbox(data.inbox)) throw invalid();
  if (data.gifts != null && !(storeVersion === 1 && isList(data.gifts)) &&
      (!isObject(data.gifts) || !isDate(data.gifts.since) || !isList(data.gifts.entries))) throw invalid();
  // 원본은 건드리지 않는다. 복원 뒤 삭제·다시 가져오기도 같은 번호를 보게 한다.
  const clean = raw => {
    const run = storedSummaries(cleanTimes(raw, ['appliedAt', 'deletedAt']));
    if (run.mergedFrom === undefined && run.aliases === undefined) return run;
    const copy = { ...run };
    if (run.mergedFrom !== undefined) copy.mergedFrom = mergedParts(run);
    if (run.aliases !== undefined) copy.aliases = runAliases(run);
    return copy;
  };
  const cleanGift = entry => cleanTimes(entry, ['openedAt', 'at']);
  const gifts = data.gifts;
  return { ...backup, data: { ...data, runs: data.runs.map(clean),
    ...(data.profile && { profile: cleanTimes(data.profile, ['joinedAt']) }),
    ...(gifts && { gifts: Array.isArray(gifts) ? gifts.map(cleanGift) : { ...gifts, entries: gifts.entries.map(cleanGift) } }),
    ...(data.deletedRuns && { deletedRuns: data.deletedRuns.map(clean) }) } };
}

export function readBackup(json) {
  let backup;
  try { backup = JSON.parse(json); } catch { throw invalid(); }
  return validate(backup);
}

/** 백업에 없는 현재 키는 지우고, 옮기기와 몸 계산까지 한 번에 저장한다. */
export function restoreBackup(store, engine, backup, { now = new Date(), migrateJacketGift } = {}) {
  const { data: saved, storeVersion } = validate(backup);
  // 개발용 스위치와 기기별 권한 기록은 옮기지 않는다. 옛 백업 원본도 그대로 둔다.
  const { dev, ...data } = saved;
  if (data.settings) {
    const { batteryAsked, ...settings } = data.settings;
    if (Object.hasOwn(settings, 'permissionsAsked')) settings.permissionsAsked = {};
    data.settings = settings;
  }
  const needsMigration = storeVersion < STORE_VERSION;
  if ((needsMigration || data.app.onboarded) && (!engine?.rebuildBody || !engine?.stageOf)) {
    throw new BackupError('아직 불러오는 중이에요. 잠시 뒤 다시 시도해 주세요.');
  }
  const previousKeys = store.keys();
  // 선물함의 highWater(앱이 본 가장 늦은 서버 시각)는 지금 값과 백업 값 가운데 늦은 쪽을 남긴다(옛 백업으로 시계 기준을 되돌리지 못하게)
  const highWater = laterOf(store.get('inbox')?.highWater, data.inbox?.highWater);
  store.transaction(draft => {
    for (const key of previousKeys) {
      if (!Object.hasOwn(data, key)) draft.set(key, undefined);
    }
    for (const [key, value] of Object.entries(data)) draft.set(key, value);
    if (highWater) draft.set('inbox', { ...(isObject(data.inbox) ? data.inbox : {}), highWater });
    migrateRunner(draft);
    migrateJacketGift?.(draft, now);
    if (needsMigration) migrateDraft(draft, engine, now);
    else rebuildStoredBody(draft, engine, now);
    // 복원 뒤 워치 기록이 합쳐지기 전에 원래 달리기 번호를 확보한다.
    fillWeeklyRunIds(draft);
  });
}
