// 저장 형식 옮기기(개발 5차 가, 2026-11-20). store 'app'.storeVersion 이 저장 형식의 버전이다.
//   1(또는 없음): 엔진 1.x의 몸(mastery·training·condition)을 저장하던 판
//   2: 엔진 2.x — 몸은 기록으로 다시 만들고(runee-body/2), 컨디션 없음, profile.growth.start·profile.joinedAt, store 'gifts' 원장
//   3: 외형 9단계(엔진 3.0, 2026-12-09) — character.stage·stageFloor, appearance.lockStage, friends.list[].stage, history[].stageUp 을 1~9로 옮긴다
//   4: 경제 정리 1차(2026-12-12) — 겹친 선물 장비를 한 번 정리한다(칸·등급·능력치마다 가장 좋은 하나, 나머지 땀방울 5).
//      정리한 것이 있으면 app.bagTidy = { count, sweat }를 남겨 다음에 홈을 열 때 한 번 알려 준다(app.bagTidySeen).
// 옮기기는 진짜 계산 모듈(engine/)이 있을 때만 한다. 임시 계산만 있으면 옛 자료를 그대로 두고 다음에 연다.
import { withGrowthStart, rebuildFromRuns, runHistoryForGrowth, stageWithUpdateFloor } from './growth-profile.js';
import * as appearance from './appearance.js';
import * as pet from './pet.js';
import * as gifts from './gifts.js';
import { markPastRuns } from './past-runs.js';
import { lookFromOld, stageFromOld } from './stage9.js';
import { tidyGiftGear } from './gift-grant.js';
import { storedTime } from './kst.js';

export const STORE_VERSION = 4;

export const versionOf = store => Number(store.get('app')?.storeVersion) || 1;

const OLD_IDS = {'shoes-basic': 'shoes-1', 'shoes-dawn-2': 'shoes-2', 'shoes-dusk-3': 'shoes-3', 'shoes-water-4': 'shoes-4', 'top-basic': 'top-1', 'top-sky-2': 'top-2', 'top-mint-3': 'top-3', 'acc-band': 'acc-headband', 'acc-glasses': 'acc-sunglasses', 'medal-5km': 'medal-5k', 'medal-10km': 'medal-10k', 'charm-cherry': 'acc-belt', 'medal-steady-1': 'badge-steady-1', 'medal-steady-2': 'badge-steady-2', 'medal-100days': 'badge-steady-3', 'tattoo-wave': 'badge-volume-1', 'tattoo-wing': 'badge-volume-2', 'tattoo-mountain': 'badge-volume-3'};

/** 앱 시작과 백업 복원에서 같은 순서로 옛 장비 번호·모습 고정·펫을 옮긴다. */
export function migrateRunner(store) {
  const fix = id => Object.hasOwn(OLD_IDS, id) ? OLD_IDS[id] : id;
  const inv = store.get('inventory');
  if (Array.isArray(inv) && inv.some(i => fix(i.id) !== i.id)) {
    store.set('inventory', inv.map(i => ({ ...i, id: fix(i.id) })));
  }
  const ch = store.get('character');
  if (ch?.equipped && Object.values(ch.equipped).some(id => fix(id) !== id)) {
    const equipped = Object.fromEntries(Object.entries(ch.equipped).map(([slot, id]) => [slot, fix(id)]));
    store.set('character', { ...ch, equipped });
  }
  appearance.migrate(store);
  pet.persist(store);
}

/** 기존 이용자의 가입일: 처음 지급 → 설문을 마친 때 → 지금 순서로 찾는다. */
export function guessJoinedAt(profile, now = new Date()) {
  const times = [profile?.starterGrant?.at, profile?.onboarding?.completedAt];
  return times.find(at => Number.isFinite(storedTime(at))) ?? now.toISOString();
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
  const from = Number(app.storeVersion) || 1;
  let profile = draft.get('profile');
  if (from < 2 && (profile || app.onboarded)) {
    profile = withGrowthStart(profile || {});
    if (!profile.joinedAt) profile = { ...profile, joinedAt: guessJoinedAt(profile, now) };
    draft.set('profile', profile);
  }
  if (from < 2) gifts.ensureSince(draft, now); // 선물은 이 앱에서 원장을 처음 만든 날부터
  markPastRuns(draft); // 어느 판에서 옮기든 가입한 한국 날짜의 자정으로 다시 나눈다.
  // 저장된 옛 몸은 버리고, 반영한 기록으로 처음부터 다시 만든다.
  const runs = runHistoryForGrowth(draft);
  const body = rebuildFromRuns(engine, runs, profile, now);
  draft.set('body', body);
  const ch = draft.get('character');
  if (ch && engine.stageOf) {
    // 저장된 단계·바닥이 옛 5단계 값이면(3판 전) 같은 문턱의 9단계 값으로 옮긴다(4 → 3단계, 10 → 5단계, 20 → 7단계, 30 → 9단계).
    // 계산이 따라잡아도 이미 있던 바닥은 구간 없는 옛 백업에 필요하다.
    const scale = from < 3 ? stageFromOld : (n => n);
    const old = Number.isInteger(ch.stage) ? scale(ch.stage) : 1;
    const floor = Math.max(old > engine.stageOf(body) ? old : 1, Number.isInteger(ch.stageFloor) ? scale(ch.stageFloor) : 1);
    const { stageFloor: _old, ...rest } = ch;
    const next = { ...rest, stage: old, stageEngine: engine.VERSION, ...(floor > 1 && { stageFloor: floor }) };
    const shown = stageWithUpdateFloor(engine, body, next, { runs, profile, now });
    draft.set('character', { ...shown.character, stage: shown.stage });
  }
  if (from < 3) migrateStages9(draft);
  const tidy = from < 4 ? tidyGiftGear(draft) : { count: 0 };
  draft.set('app', { ...app, ...(tidy.count ? { bagTidy: { count: tidy.count, sweat: tidy.sweat } } : {}), storeVersion: STORE_VERSION });
  return true;
}

/**
 * 3판(외형 9단계): 옛 1~5 값을 9단계 값으로 옮긴다. character.stage·stageFloor 는 migrateDraft 가 한다.
 *   appearance.lockStage(내 모습 고정): 옛 그림과 가장 닮은 새 그림(1→1, 2→2, 3→4, 4→6, 5→9).
 *   friends.list[].stage(받은 친구 코드의 겉모습): 같은 규칙. 친구 코드는 그림 칸(g)을 옛 값으로 주고받는다(runner-code.js).
 *   history[].stageUp: 단계 오름 기록은 같은 문턱의 새 단계로(2→3, 3→5, 4→7, 5→9). 오른 순서는 그대로다.
 */
export function migrateStages9(draft) {
  const look = draft.get('appearance');
  if (look && Number.isInteger(look.lockStage)) draft.set('appearance', { ...look, lockStage: lookFromOld(look.lockStage) });
  const friends = draft.get('friends');
  if (friends && Array.isArray(friends.list)) {
    draft.set('friends', { ...friends, list: friends.list.map(item => item && Number.isInteger(item.stage) ? { ...item, stage: lookFromOld(item.stage) } : item) });
  }
  const history = draft.get('history');
  if (Array.isArray(history) && history.some(entry => entry?.stageUp)) {
    draft.set('history', history.map(entry => entry?.stageUp && Number.isInteger(entry.stageUp.from) && Number.isInteger(entry.stageUp.to)
      ? { ...entry, stageUp: { ...entry.stageUp, from: stageFromOld(entry.stageUp.from), to: stageFromOld(entry.stageUp.to) } } : entry));
  }
}
