// 저장 형식 옮기기(개발 5차 가, 2026-11-20). store 'app'.storeVersion 이 저장 형식의 버전이다.
//   1(또는 없음): 엔진 1.x의 몸(mastery·training·condition)을 저장하던 판
//   2: 엔진 2.x — 몸은 기록으로 다시 만들고(runee-body/2), 컨디션 없음, profile.growth.start·profile.joinedAt, store 'gifts' 원장
// 옮기기는 진짜 계산 모듈(engine/)이 있을 때만 한다. 임시 계산만 있으면 옛 자료를 그대로 두고 다음에 연다.
import { withGrowthStart, rebuildFromRuns, runHistoryForGrowth, stageWithFloor } from './growth-profile.js';
import * as gifts from './gifts.js';
import { markPastRuns } from './past-runs.js';

export const STORE_VERSION = 2;

export const versionOf = store => Number(store.get('app')?.storeVersion) || 1;

/** 기존 이용자의 가입일: 처음 지급 → 설문을 마친 때 → 지금 순서로 찾는다. */
export function guessJoinedAt(profile, now = new Date()) {
  const at = profile?.starterGrant?.at || profile?.onboarding?.completedAt;
  return at && Number.isFinite(Date.parse(at)) ? at : now.toISOString();
}

/**
 * 옛 저장 자료를 2판으로 옮긴다. 옮겼으면 true. 몸·캐릭터 단계·프로필·원장·버전을 한 번에 저장한다.
 * @param store store 또는 같은 모양(get·set·transaction)
 * @param engine 진짜 계산 모듈(rebuildBody·stageOf)
 */
export function migrate(store, engine, { now = new Date() } = {}) {
  if (!store.get('app') || versionOf(store) >= STORE_VERSION || !engine?.rebuildBody) return false;
  return store.transaction(draft => migrateDraft(draft, engine, now));
}

/** 이미 시작한 transaction 안에서 옛 자료를 옮긴다. */
export function migrateDraft(draft, engine, now) {
  const app = draft.get('app');
  let profile = draft.get('profile');
  if (profile || app.onboarded) {
    profile = withGrowthStart(profile || {});
    if (!profile.joinedAt) profile = { ...profile, joinedAt: guessJoinedAt(profile, now) };
    draft.set('profile', profile);
  }
  gifts.ensureSince(draft, now); // 선물은 이 앱에서 원장을 처음 만든 날부터
  markPastRuns(draft); // 가입 전 기록은 기준으로만(2026-11-22)
  // 저장된 옛 몸은 버리고, 반영한 기록으로 처음부터 다시 만든다.
  const body = rebuildFromRuns(engine, runHistoryForGrowth(draft), profile, now);
  draft.set('body', body);
  const ch = draft.get('character');
  if (ch && engine.stageOf) {
    // 옛 단계가 새로 센 단계보다 높으면 바닥으로 지킨다(외형은 내려가지 않는다)
    const old = Number.isInteger(ch.stage) ? Math.min(5, Math.max(1, ch.stage)) : 1;
    const next = { ...ch, ...(old > engine.stageOf(body) ? { stageFloor: Math.max(old, ch.stageFloor || 1) } : {}) };
    draft.set('character', { ...next, stage: stageWithFloor(engine, body, next) });
  }
  draft.set('app', { ...app, storeVersion: STORE_VERSION });
  return true;
}
