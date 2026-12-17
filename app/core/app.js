// 앱의 뼈대: 화면 이동(navigate), 화면 끼우기(mount), 아래 탭, ctx 만들기.
import * as native from './native.js';
import { recoverUnstoredTrack } from './native-track.js';
import { gate as ageGate } from './friends.js';
import { installNavigation } from './navigation.js';
import { store } from './store.js';
import { EMPTY_STATE } from './sample.js';
import { ROUTES } from './labels.js';
import { withNoticeText, withReasonText } from '../copy/engine-text.js';
import { firstRecordNotices, markRepeatSpikes } from '../run/lib/notices.js';
import { h, placeholder, toast, header, card, button } from './ui.js';
import * as modules from './modules.js';
import { ITEMS } from './catalog.js';
import * as catalog from './catalog.js';
import * as labels from './labels.js';
import * as ui from './ui.js';
import * as lite from './engine-lite.js';
import * as walletLib from './wallet.js';
import * as goalsLib from './goals.js';
import * as milestones from './milestones.js';
import * as badges from './badges.js';
import * as tester from './tester.js';
import * as events from './events.js';
import * as eventFeed from './event-feed.js';
import * as inboxLib from './inbox.js';
import * as faceLib from './face.js';   // 나를 닮은 러너(2026-12-16, design/A18)
import * as contestLog from './contest-log.js';
import * as appearance from './appearance.js';
import * as petLib from './pet.js';
import * as features from './features.js';
import * as onboardingLib from './onboarding-data.js';
import { installUnlock as installSoundUnlock, installTapSounds } from './sfx.js';
import * as music from './music.js';
import { watchStyle } from './ui-style.js';
import * as medalsLib from './medals.js';
import { medalImg } from '../screens/medal-moment.js';
import { openMedalMoment } from '../game/lib/medal-moment.js';
import { openPetMeet as openPetMeetUi, petMeetCard } from '../screens/pet-meet.js';
import { runnerType as runnerTypeOf, TYPES as RUNNER_TYPES } from './runner-type.js';
import * as linesLib from './lines.js';
import * as giftsLib from './gifts.js';
import { grantGifts, weekFullFor, resolveOwned, tidyGiftGear } from './gift-grant.js';
import * as giftCopy from './gift-copy.js';
import * as ladderSeen from './ladder-seen.js';
import { openGifts as openGiftSheetUi, giftCard } from '../screens/gift-sheet.js';
import * as growthProfile from './growth-profile.js';
import { growthRun } from './run-growth-replay.js';
import { streakLinks, withoutPastOverlaps } from './run-days.js';
import { weekCopy as copyWeekStamps, weekStamps } from './record-summary.js';
import { engineRuns, isAppliedRun, isSampleRun, isWaitingRun, mergedParts } from './run-eligibility.js';
import { kstDay, storedTime } from './kst.js';
import { engineOptions, growthInputs, cleanBody, isBodyV2, rebuildStoredBody, runHistoryForGrowth, builtStageWithFloor, lookNext, bodyInputKey } from './growth-profile.js';
import { markPastRuns, startedBeforeJoin } from './past-runs.js';
import { migrate as migrateStore, migrateRunner } from './migrate.js';
import { restoreBackup } from './backup.js';
import { installErrorLog, logError } from './error-log.js';
import { consolidateStore } from './run-merge.js';
import { catchUpHealthRuns } from './health-import.js';
import { voice } from '../copy/voice.js';
import { askOnce as askBirthOnce } from './birth-picker.js';

// 앱 안에서 만든 화면(app/screens/*.js). 각 파일은 mount(container, ctx)를 내보낸다.
const SCREENS = {
  onboarding: 'onboarding', home: 'home', growth: 'growth', wardrobe: 'wardrobe', shop: 'shop',
  contests: 'contests', event: 'contests', friends: 'friends', records: 'records', settings: 'settings', goals: 'goals',
  inbox: 'inbox',   // 선물함(2026-12-08, design/A16)
  face: 'face',     // 나를 닮은 러너(2026-12-16, design/A18). 스위치가 꺼져 있으면 화면이 홈으로 돌린다
};
// 다른 방이 만드는 화면. 파일이 없으면 "준비 중" 화면을 보여 준다.
const SLOTS = { run: '오늘의 훈련', share: '인증', battle: '캐릭터 대결' };

// 아래 탭(5칸). routes에 든 화면에 있으면 그 탭이 켜진다.
export const TABS = [
  { id: 'home', label: '홈', to: 'home', routes: ['home', 'inbox'], icon: 'home' },
  { id: 'character', label: '캐릭터', to: 'growth', routes: ['growth', 'wardrobe', 'goals', 'shop', 'face'], icon: 'user' },
  { id: 'run', label: '달리기', to: 'run', routes: ['run', 'share'], icon: 'run', center: true },
  { id: 'contests', label: '대회', to: 'contests', routes: ['contests', 'event', 'battle', 'friends'], icon: 'trophy' },
  { id: 'records', label: '내 기록', to: 'records', routes: ['records'], icon: 'records' },
];
// 캐릭터 탭 안의 윗줄
const CHAR_SUBNAV = [['growth', '성장'], ['wardrobe', '꾸미기'], ['goals', '목표'], ['shop', '상점']];

let shared = null;       // { character, engine, status }
let current = null;      // { unmount }
let renderToken = 0;
// 화면 자리 기억(사용자 편의 묶음, 2026-11-24): 뒤로 가기·같은 화면 다시 그리기 때 스크롤 위치를 돌려주고, 고른 탭·필터는 memo에 기억한다(앱을 닫으면 사라진다).
const scrollMemo = new Map();
const uiMemo = new Map();
let lastKey = null;
let navigation;
function restoreScroll(el, y, token) {
  if (!(y > 0)) return;
  const apply = () => { if (token === renderToken) el.scrollTop = y; };
  apply();
  requestAnimationFrame(() => { apply(); requestAnimationFrame(apply); });   // 그림·목록이 늦게 채워져도 같은 자리로
  setTimeout(apply, 250);
}
let ctx = null;
let restoringBackup = false;

// ───── 첫 실행: 저장소가 비었으면 빈 상태로 시작 ─────
/** 높은 깃 러닝 재킷은 첫날 무료 선물이다(2026-11-24). 이미 쓰던 이용자도 다음 실행 때 한 번 받는다. 이미 있으면 아무것도 안 한다. */
function migrateJacketGift(target = store, now = new Date()) {
  const inv = target.get('inventory');
  if (!Array.isArray(inv) || !target.get('character') || inv.some(i => i?.id === 'outfit-jacket')) return;
  target.set('inventory', [...inv, { id: 'outfit-jacket', got: now.toISOString(), paid: false }]);
}

function ensureInitialState() {
  try { features.applyUrlFlags(store); features.applyFriendsFlag(store); features.applyLadderFlag(store); faceLib.applyUrlFlag(store); } catch (e) { console.warn('[features]', e); }   // ?phase=2 로 2차 펫 스위치(개발 확인용)
  try { store.transaction(migrateRunner); } catch (e) { console.warn('[migrate]', e); }
  try { migrateJacketGift(); } catch (e) { console.warn('[migrate]', e); }
  if (store.has('app')) return;
  for (const [k, v] of Object.entries(EMPTY_STATE)) store.set(k, v);
}

// ───── 화면 이동 ─────
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [route, query = ''] = raw.split('?');
  const params = {};
  for (const [k, v] of new URLSearchParams(query)) params[k] = v;
  return { route: route || 'home', params };
}
function navigate(route, params = {}, opts = {}) {
  const q = new URLSearchParams(params).toString();
  const next = `#/${route}${q ? '?' + q : ''}`;
  if (route === 'settings' && ctx?.route !== 'settings') {
    const parentTab = TABS.find(tab => tab.routes.includes(ctx?.route))?.id ?? null;
    return navigation.navigate(next, { ...opts, parentTab });
  }
  return navigation.navigate(next, opts);
}

function back() {
  navigation.back();
}

async function nativeBack() {
  if (native.platform() !== 'android' || globalThis.Capacitor?.isPluginAvailable?.('App') === false) return;
  try {
    const { api } = await native.getPlugin('App');
    await api?.addListener?.('backButton', () => navigation.back({ native: true }));
  } catch { /* 현재 안드로이드의 MainActivity에서 WebView 뒤로 가기를 처리한다. */ }
}

// ───── ctx 만들기 ─────
function buildCtx(route, params) {
  return {
    store, navigate, back, route, params,
    onBirthSaved: () => pullHealth({ afterBirth: true }),
    ...(route === 'share' ? { previousHash: navigation.previousHash() } : {}),
    /** 고른 탭·필터를 이 화면에 기억한다: memo.get('tab', 기본값), memo.set('tab', 값) */
    memo: { get: (name, fallback) => uiMemo.get(route + ':' + name) ?? fallback, set: (name, value) => uiMemo.set(route + ':' + name, value) },
    character: shared.character,
    engine: shared.engine,
    // 앱이 더해 주는 것(약속 밖의 편의 기능)
    catalog: {
      ...catalog,
      visibleItem: (item, phase2, owned) => catalog.visibleItem(item, phase2 || (owned && isCollectionSkin(item.id)), owned),
    }, labels, ui, modules,
    toast,
    /** 몰입 화면(관전·성장 순간·인증 만들기)에서 아래 탭을 숨기거나 되돌린다. 화면을 옮기면 저절로 꺼진다. */
    setImmersive: on => { if (on) document.body.dataset.immersive = '1'; else delete document.body.dataset.immersive; drawTabs(route, !!(store.get('app')?.onboarded && store.get('character'))); },
    moduleStatus: modules.status,
    refreshModuleStatus: modules.refreshStatus,
    applyRun, ownedItems, stageNow, retryPending, pendingRuns,
    /** 잡은 오류를 기기 안 오류 모음에 남긴다(설정 > 문제 보내기) */
    reportError: (error, where) => logError(error, 'caught', { where }),
    wallet: walletLib.make(store), goals: goalsLib.make(store, walletLib.make(store), { onLadderGear: s => tidyGiftGear(s) }), goalsLib,
    saveGoalTarget: choice => saveGoalTarget(store, shared.engine, choice),
    growthBattery: runs => growthBatteryFor(store, shared.status.engine === 'real' ? shared.engine : null, new Date(), runs),
    weeklyStreak: runs => weeklyStreakFor(store, shared.status.engine === 'real' ? shared.engine : null, new Date(), runs), milestones,
    /** B3: 배지·숨은 배지, 내 대회 기록장, 겉모습 두 겹·내 모습 고정, 펫, 처음 설정 설문 값 */
    badges, contestLog, appearance, pet: petLib, onboardingLib,
    /** 6차: 메달(공식 경기에서 딴 것, 메달 칸)과 배지 수집 보상. syncAll()은 메달 칸 맞추기 + 수집 단계 주기 */
    medals: {
      lib: medalsLib,
      earned: () => medalsLib.earned(store, shared.engine),
      sync: () => medalsLib.sync(store, shared.engine),
      syncAll: () => { const m = medalsLib.sync(store, shared.engine); const c = medalsLib.grantCollection(store, shared.engine); return { ...m, collection: c }; },
      markSeen: ids => medalsLib.markSeen(store, ids), resetPick: () => medalsLib.resetPick(store),
      courseWins: () => medalsLib.courseWins(store),
      collection: () => medalsLib.collectionStatus(store, shared.engine),
      takeNew: () => { const { newMedals } = medalsLib.sync(store, shared.engine); if (newMedals.length) medalsLib.markSeen(store, newMedals.map(m => m.id)); return newMedals; },
    },
    /** 기능 스위치(core/features.js). ctx.petsPhase2() = 2차 펫이 켜졌나 */
    features, petsPhase2: () => features.petsPhase2(store),
    /** 캐릭터를 그릴 때 쓰는 자료: 고정한 단계가 있으면 그 단계 모습(성장·단계 이름은 그대로) */
    shownCharacter: character => {
      const shown = appearance.shownCharacter(store, character);
      const skin = appearance.skinOf(store, 'accessory');
      return shown && isCollectionSkin(skin?.id) ? { ...shown, accessoryLook: skin.look } : shown;
    },
    /** 펫 그림 옵션: 모습 단계(아기·어린·다 큰)와 꾸미기(반다나). character.render(el, data, { ...ctx.petLook() })처럼 넘긴다. */
    petLook: () => { const a = petLib.active(store); return { petStage: petLib.formOf(a?.sweat, petTierOf(a?.id)).n, petWear: appearance.petWearOf(store) }; },
    /** 러너 유형 칭호: ctx.runnerType() = 내 몸 기준, ctx.runnerType(능력치 객체 또는 body) = 그 값 기준 → { id, name, top, balanced } */
    runnerType: x => runnerTypeOf(!x ? shared.engine.displayStats(store.get('body')) : (x.mastery ? shared.engine.displayStats(x) : x)),
    runnerTypes: RUNNER_TYPES,
    /** 캐릭터 혼잣말 한 줄(같은 날 반복 없음) */
    line: pickLine, weekCopy,
    /** 개발 5차 가: 완주 선물 원장(core/gifts.js)과, 엔진에 넘길 옵션 { now?, profile? }(시작 몫이 있을 때만 profile) */
    gifts: giftsLib, giftCopy,
    /** 완주 선물(개발 5차 라): 아직 건네받지 않은 선물 목록, 건네받는 창 열기(entries 없으면 아직 안 본 것 모두) */
    giftsUnseen: () => giftsLib.unseen(store),
    openGifts: (entries, options) => openGiftSheet(entries, options),
    /** 7차: 펫 — 만날 차례 맞추기·대기열, 만나는 장면, 결과·홈에 끼우는 카드, 그림이 열린 펫인지, 등급 */
    pets: {
      sync: () => syncPets(store, shared.engine),
      queue: () => petLib.read(store).queue,
      openMeet: (entry, opts) => openPetMeetUi(ctx, entry ?? petLib.read(store).queue[0], opts),
      card: opts => petMeetCard(ctx, opts),
      isOpen: id => Boolean(shared?.character?.hasPetFrames?.(id)),
      tierOf: petTierOf,
    },
    /** 6차: 메달 획득 연출(list = 새로 딴 메달), 메달 그림 */
    openMedalMoment: (list, look, raceId) => openMedalMoment(ctx, list, look, raceId), medalImg: (item, opts) => medalImg(ctx, item, opts),
    /** 결과·홈에 끼우는 선물 카드(건네받을 선물이 없고 weekFull도 아니면 null) */
    giftCard: opts => giftCard(ctx, opts),
    /** 아직 보여 주지 않은 승급(core/ladder-seen.js): pending() → { from, to, league, leagueUp, steps } | null, acknowledge()는 축하를 보여 준 뒤 */
    promotion: {
      pending: () => ladderSeen.pending(store, shared.engine),
      acknowledge: () => ladderSeen.acknowledge(store, shared.engine),
    },
    engineOptions: now => engineOptions(store.get('profile'), now),
    growthProfile,
    /** 몸을 기록·시작 몫으로 다시 계산해 저장한다(처음 설정을 마쳤을 때, 기록을 지웠을 때) */
    refreshBody: () => refreshBody(store, shared.engine, shared.status.engine === 'real'),
    restoreBackup: backup => {
      restoringBackup = true;
      try {
        restoreBackup(store, shared.status.engine === 'real' ? shared.engine : null, backup, { migrateJacketGift });
      } finally {
        restoringBackup = false;
      }
      setTimeout(packNotice, 600);   // 다른 폰의 백업이면 입은 옷 그림이 이 폰에 없을 수 있다
      startFace({ force: true });   // 닮은 러너: 백업에는 그림이 없으니 코드로 다시 묻는다
    },
    reload: () => render(),
  };
}

/** 가진 아이템(견본 목록과 합친 것) */
function ownedItems() {
  // 완주 선물 장비는 바탕 장비(from)의 그림·칸을 빌리고 이름·품질·수치는 자기 것(core/gift-grant.js resolveOwned)
  const medalOwned = shared?.status?.engine === 'real' ? medalsLib.earned(store, shared.engine) : [];
  const medalIds = new Set(medalOwned.map(m => m.id));
  // 펫은 보관함이 아니라 만난 펫 목록(pets.owned)에서 온다. 능력치는 엔진 petItem(등급·친해지는 단계·역할)이 정한 값을 그대로 쓴다(7차).
  const petOwned = petItems();
  const petIds = new Set(petOwned.map(i => i.id));
  return [...resolveOwned(store.get('inventory', []) || []).filter(i => !medalIds.has(i.id) && i.slot !== 'pet'), ...medalOwned, ...petOwned.filter(i => petIds.has(i.id))];
}

/** 만난 펫의 아이템(카탈로그의 이름·그림 + 엔진이 계산한 능력치) */
function petItems() {
  const p = petLib.read(store);
  return Object.entries(p.owned).map(([id, entry]) => {
    const base = catalog.itemById(id) ?? { id, slot: 'pet', name: entry.name, grade: 1, bonus: {}, how: '' };
    let bonus = base.bonus;
    try { if (shared?.engine?.petItem) bonus = shared.engine.petItem({ petId: id, sweat: entry.sweat || 0, role: entry.role }).bonus; } catch { /* 몰라도 화면은 열린다 */ }
    return { ...base, slot: 'pet', bonus, petName: entry.name, metAt: entry.metAt };
  });
}

/** 지금 몸 자료에서 외형 단계 */
function stageNow() { return growthProfile.stageWithLookFloor(shared.engine, store.get('body'), store.get('character'), runHistoryForGrowth(store), store.get('profile')); }

/** 반영을 기다리는 기록(계산이 실패한 것) */
function pendingRuns(runs = store.get('runs', []) || []) { return runs.filter(r => r.pending && isWaitingRun(r, store.get('settings'))); }

function isCollectionSkin(id) {
  return id === medalsLib.COLLECTION_SKIN.id && Boolean(store.get('medals')?.collection?.['10']);
}

/**
 * 달린 기록 하나를 성장에 반영한다(runs의 applied가 false인 것).
 * 진짜 계산이 실패하거나 아직 없으면 임시 계산으로 몸·지갑을 바꾸지 않고 그 기록을 "반영 대기"(pending)로 둔다.
 * 돌려주는 값: { gains, reasons, capped, notices, curve, stageUp, ladder, sweat } — 이미 반영했으면 null, 대기면 { pending: true }.
 */
function applyRun(runId) {
  return applyRunToStore(store, shared.status.engine === 'real' ? shared.engine : null, runId);
}

// now: 선물 기간(달린 날이 끝나고 28일) 판정 시각. 시험이 고정 날짜로 부를 때만 넘긴다
export function applyRunToStore(store, engine, runId, { now } = {}) {
  return store.transaction(draft => applyRunDraft(draft, engine, runId, now));
}

function applyRunDraft(store, engine, runId, now = new Date()) {
  const runs = store.get('runs', []);
  const run = runs.find(r => r.id === runId);
  const profile = store.get('profile');
  if (!isWaitingRun(run, store.get('settings')) || startedBeforeJoin(run, profile?.joinedAt)) return null;
  const saved = store.get('body');
  const body = isBodyV2(saved) ? saved : null; // 옛 모양의 몸은 비교 기준으로 쓰지 않는다
  const recent = engineRuns(runHistoryForGrowth(store, runs), store.get('settings')).filter(r => r.id !== runId); // 이번 기록은 빼고 넘긴다(이번 몫의 변화를 알려고)
  let result = null;
  if (engine) {
    try {
      // 더 늦게 달린 기록이 이미 반영돼 있으면 이 기록 날짜가 아니라 지금을 기준으로 계산한다.
      // 기록 날짜로 계산하면 그 뒤 기록이 빠져 모습이 한 단계 내려갔다가 다시 열면 돌아왔다(2026-12-17 버그 사냥 1-2)
      const runStart = Date.parse(run.startedAt);
      const laterApplied = recent.some(r => r.applied && Date.parse(r.startedAt) > runStart);
      const input = growthInputs(recent, engineOptions(profile, laterApplied ? now : undefined), run);
      result = engine.applyRun(body, growthRun(run), input.runs, input.options);
    }
    catch (e) { console.warn('[engine] 계산 실패, 반영을 미뤄요', e); result = null; }
  }
  if (!result || !result.body) {
    store.set('runs', runs.map(r => (r.id === runId ? { ...r, pending: true } : r)));
    return { pending: true };
  }
  // 아직 보여 주지 않은 승급: 처음 한 번만 반영 전 칸으로 적고, 그 뒤로는 화면이 확인할 때까지 그대로 둔다
  if (engine.cellOf) ladderSeen.ensureSeen(store, engine, isBodyV2(saved) ? saved : engine.newBody?.());
  store.set('body', cleanBody(ladderSeen.keepAcrossRules(store, engine, result.body, { moveSeen: false })));
  const before = store.get('character')?.stage || 1;
  const floored = growthProfile.stageWithUpdateFloor(engine, result.body, store.get('character'),
    { runs: runHistoryForGrowth(store).map(r => (r.id === runId ? { ...r, applied: true, pending: false } : r)), profile, before: saved, now });   // 엔진 판이 바뀌어 낮아진 단계는 업데이트 전 단계를 바닥으로(2026-12-17)
  const ch = floored.character;
  const after = floored.stage;                                         // 보이는 단계(그림·이름)
  const built = builtStageWithFloor(engine, result.body, ch);         // 쌓은 단계(기념품 기준, 쉬어도 그대로)
  if (ch) { ch.stage = after; store.set('character', ch); }
  // 한 번 반영할 때는 기록과 선물 원장에 같은 시각을 쓴다. 서버에서 본 시각보다 이르지 않게 한다.
  const appliedAt = events.appliedStamp(store, now);
  // 그날 낀 장비(신발·의류·액세서리)를 기록에 적어 둔다(2026-12-12 경제 정리 1차, 나중의 "함께 달린 신발" 바탕. 화면은 아직 없다)
  const equipped = ch?.equipped ?? {};
  const gearWorn = Object.fromEntries(['shoes', 'top', 'accessory'].map(slot => [slot, equipped[slot] ?? null]));
  const walk = result.reasons?.some(reason => reason.code === 'cadence-walk');
  // dayCap에는 능력치 하나의 한도도 섞인다. 하루 전체 한도는 엔진 알림으로 구분한다.
  const dayCap = result.notices?.some(n => n.code === 'day-cap' || n.key === 'day-cap') ?? false;
  // week는 반영 비율이 줄기만 해도 켜진다. 표시값이 모두 0이어도 반올림 전 인정량이 남을 수 있다.
  const gains = Object.values(result.gains ?? {});
  const weekStopped = Boolean(result.capped?.week && result.recognized?.load === 0 && !dayCap && gains.length &&
    gains.every(n => n === 0) && result.rewards?.sweat === 0);
  store.set('runs', runs.map(r => {
    if (r.id !== runId) return r;
    const { pending, growthExclusion, dayCap: previousCap, ...rest } = r;
    return { ...rest, applied: true, appliedAt: Number.isFinite(storedTime(rest.appliedAt)) ? rest.appliedAt : appliedAt, gearWorn: rest.gearWorn ?? gearWorn,
      ...(walk && { growthExclusion: 'cadence-walk' }), ...(dayCap && { dayCap: true }) };
  }));
  const hist = store.get('history', []);
  const wallet = walletLib.make(store);
  const runIds = [runId, ...mergedParts(run).map(record => record.id)];
  const inHistory = hist.some(entry => runIds.includes(entry.runId));
  const alreadyRewarded = wallet.hasRunReward(runIds);
  if (inHistory && !alreadyRewarded) wallet.rememberRunRewards([runId]);
  const sweat = run.source === 'manual' || inHistory || alreadyRewarded ? 0 : (Number.isFinite(result.rewards?.sweat) ? result.rewards.sweat : 0);
  const gained = sweat ? wallet.earnRun(sweat, runId) : 0; // 보유 상한 없음(2026-12-12). 안전선 SWEAT_SAFETY에서만 줄어든다
  const bondBefore = petBondOf(store, engine);
  petLib.addTogether(store, run, sweat, engine);
  const bondUp = bondChange(bondBefore, petBondOf(store, engine));
  let notices = withNoticeText(firstRecordNotices(result.notices ?? [], hist, recent, run, result.recognized?.load,
    store.get('wallet')?.runRewardIds));
  const history = hist.filter(entry => !runIds.includes(entry.runId));
  // 단계 오름: 보이는 단계가 올랐으면. back = 쉬어서 내려갔던 모습이 돌아온 것(엔진 stageBack), first = 첫 2단계(첫 달리기 비교 연출)
  const back = result.stageBack || before < Math.max(ch?.stageFloor ?? 1, ch?.lookFloor?.stage ?? 1);
  const stageUp = after > before ? { from: before, to: after, ...(back ? { back: true } : {}), ...(before === 1 && after >= 2 && !back ? { first: true } : {}) } : null;
  history.push({ at: run.startedAt, runId, gains: result.gains || {}, stageUp, km: (run.distanceM || 0) / 1000 });
  store.set('history', history);
  const reasons = withReasonText(result.reasons || []);
  // 평소보다 많이 알림은 같은 주 첫 번만 크게(2026-12-12): 그 주 둘째부터는 표시(quietRepeat)를 달아 조용한 한 줄로 보인다
  if (notices.length) {
    const a = store.get('app', {}) || {};
    const week = markRepeatSpikes(notices, a, profile?.joinedAt);
    notices = week.notices;
    store.set('app', { ...a, ...(week.spikeBigWeek && { spikeBigWeek: week.spikeBigWeek }), lastNotice: { at: new Date().toISOString(), runId, items: notices } });
  }
  const lastRun = { at: new Date().toISOString(), runId, runAt: run.startedAt,
    weekCap: Boolean(result.capped?.week), weekStopped, curve: result.curve || null, reasons };
  store.set('app', { ...store.get('app'), lastRun });
  const newItems = milestones.grant(store, { stage: built });
  badges.sync(store);
  // 행사 판정: 반영이 끝난 뒤(같은 저장 묶음). 채운 행사는 선물함으로(A16 2-3).
  // 이 반영으로 새로 채운 기록 행사는 결과 화면에 조용한 한 줄로 알린다(eventsDone, 2026-12-11). 선물함은 같은 줄을 두 번 넣지 않으니 채운 그 달리기에만 온다
  let eventsDone = [];
  try { eventsDone = (events.sync(store).added ?? []).filter(entry => entry.from === 'event'); } catch (e) { console.warn('[events]', e); }
  // 배지 수집(3·6·10개): 새 단계의 칭호·테두리·수집 선물을 한 번씩
  let collection = [];
  try { collection = medalsLib.grantCollection(store, engine); } catch (e) { console.warn('[collection]', e); }
  // 펫: 새로 만날 차례(첫 주 만남 등)를 대기열에 맞춘다. 친해지는 단계가 오르면 bondUp에 담는다.
  let petQueue = [];
  try { petQueue = syncPets(store, engine).added; } catch (e) { console.warn('[pets]', e); }
  // 완주 선물: 성장 반영과 같은 저장 묶음에서 굴려 원장에 잠그고 받은 것을 넣는다(실패하면 다음에 앱을 열 때 다시)
  let gifts = [], giftWeekFull = false;
  try { gifts = grantGifts(store, engine, { now, openedAt: appliedAt }); giftWeekFull = !gifts.some(g => g.kind === 'daily') && weekFullFor(store, engine, run, now); }
  catch (e) { console.warn('[gifts] 선물을 정하지 못했어요', e); gifts = []; }
  const capped = { ...result.capped, week: weekStopped, dayCap };
  return { eventsDone, gifts, giftWeekFull, collection, petQueue, bondUp, newItems, notices, curve: result.curve || null, gains: result.gains || {}, reasons, capped, stageUp, look: lookInfo(engine, body, result.body, ch), ladder: result.ladder ?? null, sweat: gained, sweatFull: sweat > gained };
}

/** 다음 모습까지(결과 화면·첫 달리기 비교 연출). 계산이 안 되면 null */
function lookInfo(engine, before, after, character) {
  try { return engine ? lookNext(engine, before, after, character) : null; } catch { return null; }
}

/** 이 펫의 등급(기본·특별·희귀). 엔진 표에 없으면 기본 */
function petTierOf(id) { return shared?.engine?.PETS?.find(entry => entry.id === id)?.tier ?? 'basic'; }

/** 함께 달리는 펫의 친해지는 단계(엔진 petBond) */
function petBondOf(s, engine) {
  try { const a = petLib.active(s); return a ? { id: a.id, name: a.name, bond: engine.petBond(a.sweat || 0) } : null; } catch { return null; }
}
function bondChange(before, after) {
  return before && after && before.id === after.id && after.bond.index > before.bond.index ? { id: after.id, name: after.name, from: before.bond, to: after.bond } : null;
}

/** 만날 차례를 대기열에 맞춘다(그림이 없는 펫은 열지 않는다). s는 store 또는 transaction의 draft */
function syncPets(s, engine) {
  try { petLib.persist(s); } catch { /* 옛 자료를 못 옮겨도 읽을 때 바꿔 보인다 */ }
  if (!engine?.petMeets) return { queue: [], added: [] };
  const deps = { stampDates: badges.stampDates, longestWeekStreak: badges.longestWeekStreak, shareDays: badges.shareDays, earnedMedals: medalsLib.earned, badgeCount: medalsLib.badgeCount };
  return petLib.sync(s, engine, deps, { isOpen: id => Boolean(shared?.character?.hasPetFrames?.(id)) });
}

/** 반영 대기 기록을 다시 계산해 본다. 반영된 개수를 돌려준다 */
function retryPending() {
  let n = 0;
  for (const r of pendingRuns()) {
    try { const res = applyRun(r.id); if (res && !res.pending) n++; }
    catch (e) { console.warn('[run] 성장 반영을 저장하지 못했어요', e); }
  }
  return n;
}

/** 오늘의 혼잣말 한 줄. 같은 날 이미 보인 줄은 다시 쓰지 않는다(sessionStorage). */
function pickLine() {
  const now = new Date(), key = 'rn.lines.' + now.toDateString();
  let used = []; try { used = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) { used = []; }
  const ch = store.get('character');
  const s = linesLib.pickLine({ now, equipped: ch?.equipped || {}, pet: ch?.equipped?.pet || null, petName: petLib.active(store)?.name || '', type: runnerTypeOf(shared.engine.displayStats(store.get('body'))).id, used });
  used.push(s); try { sessionStorage.setItem(key, JSON.stringify(used)); } catch (e) { /* 무시 */ }
  return s;
}

/** 이번 주 7칸을 글자로: 달린 날은 🟧, 안 달린 날은 ⬜(빨강·엑스 없음). 날짜·장소·거리는 넣지 않는다. */
function weekCopy() {
  return copyWeekStamps(weekStamps(runHistoryForGrowth(store), new Date(), store.get('settings')));
}

/** 성장 반영과 똑같이 반영한 기록과 가입 전 기준 자료만 쓴다. */
export function growthBatteryFor(store, engine, now = new Date(), live) {
  try {
    if (!engine?.growthBattery) return null;
    const runs = engineRuns(runHistoryForGrowth(store, live), store.get('settings'));
    const input = growthInputs(runs, engineOptions(store.get('profile'), now));
    const battery = engine.growthBattery(input.runs, input.options);
    if (!battery?.dayCapHit) return battery;
    // 엔진의 여유 비율은 성장 속도라서 하루 전체가 찬 뒤에도 10% 이상이다.
    const today = kstDay(now);
    const full = battery.percent === 0 || runs.some(r => r.applied && r.dayCap && kstDay(r.startedAt) === today);
    return full ? { ...battery, percent: 0, step: 0, fullMinutesLeft: 0 } : { ...battery, dayCapHit: false };
  }
  catch (e) { return null; }
}
/** 주 단위 이어 달리기: { current, best, totalWeeks, thisWeekRan } (엔진 우선, 없으면 간이 계산) */
export function weeklyStreakFor(store, engine, now = new Date(), records = store.get('runs', []) || []) {
  const live = records.filter(run => !isSampleRun(run));
  const history = withoutPastOverlaps(runHistoryForGrowth(store, live), store.get('settings'));
  const runs = history.filter(isAppliedRun);
  try {
    if (engine?.weeklyStreak) {
      const input = growthInputs(runs, engineOptions(store.get('profile'), now));
      return engine.weeklyStreak(input.runs, input.options, streakLinks(history));
    }
  } catch (e) { /* 아래 간이 계산 */ }
  const cur = labels.weeksStreak(runs, now, history); return { current: cur, best: cur, totalWeeks: cur, thisWeekRan: false };
}

// ───── 화면 그리기 ─────
const $screen = () => document.getElementById('screen');
const $tabs = () => document.getElementById('tabs');

async function render({ back: viaBack = false, resetScroll = false, quiet = true } = {}) {
  const token = ++renderToken;
  const { route: asked, params } = parseHash();
  let route = ROUTES[asked] ? asked : 'home';
  if (route === 'friends' && !features.friendsCode(store)) route = 'contests';   // 친구 러너 친선전은 기능 스위치가 꺼져 있으면 열리지 않는다
  const onboarded = store.get('app')?.onboarded && store.get('character');
  if (!onboarded && route !== 'onboarding' && route !== 'settings') route = 'onboarding';
  if (onboarded && route === 'onboarding' && params.redo !== '1') route = 'home';

  ui.closeSheets();
  if (current?.unmount) { try { current.unmount(); } catch (e) { console.error(e); } }
  current = null;
  const el = $screen();
  const key = location.hash || '#/home';
  if (lastKey) scrollMemo.set(lastKey, el.scrollTop);
  const wantScroll = !resetScroll && (key === lastKey || viaBack) ? scrollMemo.get(key) : 0;
  lastKey = key;
  el.innerHTML = '';
  el.scrollTop = 0;
  ctx = buildCtx(route, params);
  document.body.dataset.route = route;
  delete document.body.dataset.immersive; // 화면 모듈이 ctx.setImmersive(true)로 다시 켠다
  if (route === 'share') document.body.dataset.immersive = '1';
  el.focus({ preventScroll: true }); // 화면을 옮기면 화면 읽기 프로그램이 새 화면부터 읽게 한다
  drawTabs(route, !!onboarded);

  const holder = h('div', { class: 'rn-mount' });
  // 캐릭터 탭의 윗줄(성장·꾸미기·상점)
  if (CHAR_SUBNAV.some(([r]) => r === route)) {
    el.append(h('nav', { class: 'rn-seg rn-subnav', 'aria-label': '캐릭터 메뉴' },
      CHAR_SUBNAV.map(([r, label]) => h('button', { type: 'button', class: 'rn-seg__item', 'aria-selected': r === route ? 'true' : 'false', 'aria-current': r === route ? 'page' : null, onclick: () => navigate(r) }, label))));
  }
  if (!quiet && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) holder.classList.add('rn-enter');
  el.append(holder);

  try {
    if (SLOTS[route]) {
      const mod = await modules.slotModule(route);
      if (token !== renderToken) return;
      if (mod?.mount) current = mod.mount(holder, ctx) || null;
      else holder.append(placeholder(SLOTS[route], '이 화면은 준비 중이에요.', ctx));
    } else {
      const file = SCREENS[route];
      const mod = await import(`../screens/${file}.js`);
      if (token !== renderToken) return;
      current = mod.mount(holder, ctx) || null;
    }
    afterMount(holder, route);
    restoreScroll(el, wantScroll, token);
    // 기존 이용자: 나이(생년월일)를 다음 실행 때 한 번만 묻는다. 답하기 전까지는 러너 코드·친선전만 닫힌다.
    if (route === 'home') { try { askBirthOnce(ctx); } catch (e) { console.warn('[나이 확인]', e); } }
  } catch (e) {
    console.error('[화면 오류]', route, e);
    holder.innerHTML = '';
    holder.append(h('div', { class: 'rn-screen' }, header('화면을 열지 못했어요'), card(h('p', {}, '화면을 열지 못했어요. 기록은 그대로 있어요. 다시 시도해 주세요.'), h('pre', { class: 'rn-err' }, String(e?.message || e)), button('다시 시도', () => render(), 'primary'), button('홈으로', () => navigate('home')))));
  }
}

/** 접근성 마무리: 화면에 제목(h1)이 없으면 읽어 주기용 제목을 붙이고, 이름 없는 그림(canvas)은 장식으로 숨기고, 창 제목을 바꾼다. */
function afterMount(holder, route) {
  try {
    document.title = (ROUTES[route] ? ROUTES[route] + ' · ' : '') + '러니';
    if (!holder.querySelector('h1') && ROUTES[route]) holder.prepend(h('h1', { class: 'rn-sr' }, ROUTES[route]));
    const mark = () => holder.querySelectorAll('canvas:not([role]):not([aria-hidden])').forEach(c => c.setAttribute('aria-hidden', 'true'));
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(holder, { childList: true, subtree: true });
    setTimeout(() => observer.disconnect(), 8000);
  } catch (e) { /* 접근성 보조일 뿐이라 실패해도 화면은 그대로 */ }
}

function drawTabs(route, onboarded) {
  const bar = $tabs();
  bar.hidden = !onboarded || route === 'onboarding';
  bar.innerHTML = '';
  for (const t of TABS) {
    const on = route === 'settings' ? t.id === navigation.tab() : t.routes.includes(route);
    const ico = h('i', { class: `rn-icon rn-i-${t.icon}`, 'aria-hidden': 'true' });
    bar.append(h('button', { type: 'button', class: 'rn-tab' + (t.center ? ' rn-tab--center' : ''), 'aria-current': on ? 'page' : null, onclick: () => navigate(t.to, {}, { tab: t.id }) },
      t.center ? h('span', { class: 'rn-tab__bubble' }, ico) : ico,
      h('span', {}, t.label)));
  }
}

/** 설정 "글자 크게": 화면 글자를 한 단추로 키운다 */
function applyLargeText() { document.body.dataset.large = store.get('settings')?.largeText ? '1' : ''; }

/** 목표를 고르기 전에 달린 기록도 즉시 확인한다. 달성 횟수와 장비 고르기는 기존 정산 때만 준다. */
export function saveGoalTarget(store, engine, choice, now = new Date()) {
  store.transaction(draft => {
    goalsLib.make(draft).setTarget(choice, now);
    badges.sync(draft, now);
    grantGifts(draft, engine, { now, currentWeekOnly: true });
  });
}

export function settleOnStart(store, now = new Date(), engine = null) {
  let stage = 0; try { stage = engine ? builtStageWithFloor(engine, store.get('body'), store.get('character')) : 0; } catch { /* 단계를 몰라도 */ }
  milestones.grant(store, { stage });
  goalsLib.make(store, walletLib.make(store)).settle(store.get('runs', []) || [], now);
  badges.sync(store, now);
  try { tester.sync(store, { now }); } catch (e) { console.warn('[tester]', e); }   // 시험용 판이면 테스터 기념품(core/tester.js) → 선물함
  try { events.sync(store, { now }); } catch (e) { console.warn('[events]', e); }   // 행사 판정(core/events.js) → 선물함(core/inbox.js)
  contestLog.sync(store);
  if (engine) { try { store.transaction(draft => { medalsLib.sync(draft, engine); medalsLib.grantCollection(draft, engine, { now }); syncPets(draft, engine); }); } catch (e) { console.warn('[medals]', e); } }
  // 늦게 들어온 기록·주간 목표로 생긴 완주 선물(한 묶음으로 저장)
  if (engine) { try { store.transaction(draft => grantGifts(draft, engine, { now })); } catch (e) { console.warn('[gifts] 선물을 정하지 못했어요', e); } }
}

/** 완주 선물 건네받는 창(screens/gift-sheet.js) */
function openGiftSheet(entries, options) {
  const list = entries?.length ? entries : giftsLib.unseen(store);
  if (!list.length) return null;
  return openGiftSheetUi(ctx, list, options);
}

// ───── 시작 ─────
export async function start() {
  installErrorLog(); // 전역 오류·약속 거부를 기기 안에 최근 200개까지 모은다
  // 저장 한도에 닿아 저장하지 못했을 때(store.js가 알림): 이미 저장된 기록은 그대로다
  window.addEventListener('runee:storage-full', () => toast('저장 공간이 가득 차서 저장하지 못했어요. 저장된 기록은 그대로 있어요. 설정에서 백업한 뒤 다시 시도해 주세요.'));
  ensureInitialState();
  shared = await modules.loadShared();
  // 내 인물 꾸러미(2026-11-28): 받아 둔 옷 그림 목록을 기기에서 읽는다(통신 없음). 저장소 주소가 비어 있으면 아무것도 안 한다
  try { shared.character.packs?.setBodyAutoSource?.(() => store.get('settings')?.bodyPackAuto !== false); } catch (e) { console.warn('[packs] auto source failed', e); }   // 새 모습 그림 자동 받기(설정, 기본 켜짐): 첫 화면을 그리기 전에 건다
  try { await shared.character.packs?.init?.(); } catch (e) { console.warn('[packs] init failed', e); }
  if (shared.status.engine === 'real') {
    try { migrateStore(store, shared.engine); } catch (e) { console.warn('[migrate] 저장 형식을 옮기지 못했어요', e); }
  }
  // 시간이 겹쳐 같은 달리기로 보이는 기록은 하나로 합친다(앱 GPS ↔ 헬스 커넥트). 몸은 바로 아래 refreshBody가 다시 센다.
  try { consolidateStore(store); } catch (e) { logError(e, 'consolidate'); console.warn('[merge] 기록을 합치지 못했어요', e); }
  try { giftsLib.ensureSince(store); } catch (e) { console.warn('[gifts] 원장 시작일을 저장하지 못했어요', e); }
  applyLargeText();
  store.subscribe('settings', applyLargeText);
  watchStyle(store); // 화면 스타일(베이직·포근)
  store.subscribe('battles', () => {
    // 복원할 때는 대결과 기록장을 백업 값 그대로 함께 적용한다.
    if (restoringBackup) return;
    try { contestLog.sync(store); } catch (e) { console.warn('[contestLog]', e); }
  });
  // 고양이 아이콘은 코리안 숏헤어(고등어) 그림
  ui.setItemResolver(id => shared.character.itemSrc?.(id === 'pet-cat' ? 'pet-cat-ks' : id));
  refreshBody(store, shared.engine, shared.status.engine === 'real');
  if (shared.status.engine === 'real') { try { ladderSeen.ensureSeen(store, shared.engine); } catch (e) { console.warn('[ladder]', e); } }
  try { walletLib.make(store).normalize(); retryPending(); settleOnStart(store, new Date(), shared.status.engine === 'real' ? shared.engine : null); } catch (e) { console.warn('[start] 정산 실패', e); }
  // 다른 방의 파일이 나중에 생겼는지도 슬롯 이동 때마다 다시 확인한다.
  // 달리기·대결 모듈은 그 화면을 열 때 불러온다(처음 열 때 받는 파일을 줄이려고 여기서 미리 받지 않는다). 설정의 연결 상태는 ctx.refreshModuleStatus가 그때 확인한다.
  const platform = native.platform();
  if (platform === 'android' && store.get('app')?.onboarded && store.get('character') && ageGate(store.get('profile')) !== 'under') {
    try {
      const pendingTrack = await recoverUnstoredTrack(store, undefined, { clearStored: true });
      if ((pendingTrack?.state === 'ended' || pendingTrack?.points?.length) && window.location.hash !== '#/run') {
        window.history.replaceState(null, '', '#/run');
      }
    } catch (e) { console.warn('[track] 남은 기록을 확인하지 못했어요', e); }
  }
  navigation = installNavigation({
    browser: window, web: platform === 'web', render, layer: ui.topLayer, closeLayer: ui.closeLayer,
    exit: () => native.getPlugin('App').then(({ api }) => api?.exitApp?.()).catch(() => {}),
  });
  const layerSelector = 'dialog[open], .rn-sheet[role="dialog"], .j4-more[open]';
  const layerIn = node => node.matches?.(layerSelector) || node.querySelector?.(layerSelector);
  const layers = new MutationObserver(records => {
    const changed = records.some(record => record.type === 'attributes' ? record.target.matches('dialog, .j4-more')
      : [...record.addedNodes, ...record.removedNodes].some(layerIn));
    if (changed) navigation.syncLayer();
  });
  layers.observe(document.getElementById('device'), { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  void nativeBack();
  music.install(store);
  installSoundUnlock(document, music.unlock); // 첫 입력에서 효과음과 웹 배경음악을 깨운다
  installTapSounds(document, () => store.get('settings')); // 버튼 소리(효과음 설정을 따른다)
  fitPhone();
  window.addEventListener('resize', fitPhone);
  window.runee = { store, navigate, get ctx() { return ctx; } }; // 점검용
  await render();
  setTimeout(packNotice, 1500);
  startBodyPacks();
  startEventFeed();
  startFace();
  startGoalCatchUp();
}

// ───── 늦게 들어온 기록과 주간 목표 (2026-12-14 사용자 결정, briefs/개발-늦은기록-주간목표.md) ─────
// 달린 시각이 그 주 안이면 늦게 가져와도 그 주 목표에 센다(core/goals.js settle의 missed, 받아 주는 기간 LATE_DAYS).
//   · 기록이 들어올 때마다(헬스 커넥트 가져오기·앱 GPS 기록·백업 되살리기 뒤) 주간 목표를 다시 본다.
//   · 늦게 채운 주가 생기면 한 줄로 알린다(벌처럼 보이는 말은 쓰지 않는다, 원칙 9-1).
//   · 앱을 열 때·앞으로 가져올 때 헬스 커넥트 허락이 이미 있으면 지난 5주를 조용히 읽어 온다(성장 반영은 홈에서 이용자가 누른다).
function lateGoalNotice() {
  try {
    const weeks = goalsLib.make(store).takeLateNotice();
    if (!weeks.length) return;
    const lastWeek = goalsLib.weekKey(new Date(Date.now() - 7 * 86400000));
    toast(voice('lateGoalToast', weeks.length, goalsLib.GOAL_SWEAT * weeks.length, weeks.length === 1 && weeks[0] === lastWeek));
  } catch (e) { console.warn('[goals] late', e); }
}
function settleGoalsNow() {
  if (restoringBackup || !store.get('app')?.onboarded) return;
  try { goalsLib.make(store, walletLib.make(store)).settle(store.get('runs', []) || []); } catch (e) { console.warn('[goals] settle', e); }
  lateGoalNotice();
}
let goalTimer = null;
const healthCooldown = { until: 0 };
async function pullHealth({ afterBirth = false } = {}) {
  if (document.hidden) return;
  try {
    const result = await catchUpHealthRuns(ctx, { cooldown: healthCooldown, afterBirth });
    if (result?.added > 0 && document.body.dataset.route === 'home' && !ui.topLayer?.()) render({ quiet: true });
  } catch (e) { console.warn('[health] catch-up', e); }
}
function startGoalCatchUp() {
  store.subscribe('runs', () => { clearTimeout(goalTimer); goalTimer = setTimeout(settleGoalsNow, 0); });
  setTimeout(lateGoalNotice, 1200);   // 앱을 열 때 정산(settleOnStart)에서 늦게 채운 주
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pullHealth(); });
  setTimeout(pullHealth, 800);
}

// ───── 행사·소식 목록 (2026-12-08, design/A16 3-2·4장, core/event-feed.js) ─────
// 켜져 있을 때만 받는다. 앱을 앞으로 가져올 때 6시간마다. 끄면 요청을 멈추고 원격 사본을 지운다.
// 받은 뒤 공지 시트를 하루 하나까지 띄운다(달리기·인증·대결·처음 설정 화면 위에는 안 띄움).
function startEventFeed() {
  const feed = eventFeed.installEventFeed(store);
  let was = eventFeed.isOn(store);
  const pull = (o) => feed.refresh(o).then(() => showNoticeOnce()).catch(e => console.warn('[event-feed]', e));
  store.subscribe('settings', () => {
    const on = eventFeed.isOn(store);
    if (on === was) return;
    was = on;
    if (on) pull({ force: true }); else feed.stop();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull({ reason: 'foreground' }); });
  setTimeout(() => pull({ reason: 'foreground' }), 2000);   // 첫 화면·나이 확인·옷 그림 안내가 먼저 뜨게
}

let noticeOpen = false;
async function showNoticeOnce(now = new Date()) {
  if (noticeOpen || !ctx || !store.get('app')?.onboarded || document.hidden) return;
  if (ui.topLayer?.()) return;   // 다른 창이 열려 있으면 다음 기회로
  const notice = eventFeed.noticeToShow(inboxLib.read(store), { now, route: document.body.dataset.route });
  if (!notice) return;
  noticeOpen = true;
  try {
    const { openNotice } = await import('../screens/inbox.js');
    if (eventFeed.NO_NOTICE_ROUTES.includes(document.body.dataset.route)) return;
    eventFeed.markShown(store, notice, now);
    openNotice(ctx, notice);
  } catch (e) { console.warn('[notice]', e); } finally { noticeOpen = false; }
}

/**
 * 몸 꾸러미(2026-12-10, briefs/개발-run2넣기-몸꾸러미.md): 내 러너의 기본 반팔 L4~L9 그림을 조용히 받아 둔다(묻는 창 없음, 약 2.5MB, 설정의 받은 그림 자료에서 보인다).
 * 설정 > 받은 그림 자료의 "새 모습 그림 자동으로 받기"(settings.bodyPackAuto, 기본 켜짐)를 끄면 자동으로는 받지 않는다. 이용자가 누른 "다시 받기"만 받는다(2026-12-10 사용자 결정 A안).
 * 받는 때: 앱을 열 때 · 인물이 바뀌었을 때(처음 설정을 마친 뒤 포함) · 단계가 오를 때 · 연결이 돌아왔을 때. 이미 L4 이상이면 바로, 아니면 모바일 데이터일 때 와이파이를 기다린다.
 * 받는 동안·못 받았을 때 그림은 가진 가장 가까운 아래 단계(L3)로 보인다(character/packs.js bodyArtStage). 몸 꾸러미를 안 쓰는 판(L4~L9가 앱 안)에서는 아무것도 안 한다.
 */
let bodyShown = null;
/** 닮은 러너(core/face.js): 넣어 둔 그림을 그리기 모듈에 건네고, 문지기가 있으면 "내 그림 나왔나" 묻는다. 꺼진 판에서는 아무것도 하지 않는다 */
function startFace({ force = false } = {}) {
  if (!faceLib.enabled(store)) return;
  const before = faceLib.status(store);
  const redraw = () => { if (['home', 'inbox', 'wardrobe', 'growth'].includes(document.body.dataset.route)) render(); };   // 닮은 러너 화면은 고르는 중일 수 있어 다시 그리지 않는다
  faceLib.init(store)
    .then(() => { if (faceLib.status(store) === 'wearing') redraw(); })   // 첫 화면은 그림을 건네기 전에 그려졌다
    .then(() => faceLib.onOpen(store, { force }))
    .then(() => { if (faceLib.status(store) !== before) redraw(); })
    .catch(e => console.warn('[face]', e));
}

function startBodyPacks() {
  const P = shared?.character?.packs;
  if (!P?.bodyPacked?.() || !P.ensureBody) return;
  const mine = () => {
    const ch = store.get('character');
    if (!ch || !store.get('app')?.onboarded) return null;
    return { person: shared.character.personOf?.(ch), stage: Number(ch.stage) || 1 };
  };
  const seek = () => {
    const me = mine();
    if (!me?.person) return;
    P.ensureBody(me.person, { needNow: me.stage >= 4 }).catch(e => console.warn('[body-pack]', e));
  };
  // 받기가 끝나 그림이 바뀌면 지금 화면을 한 번 다시 그린다(달리기·처음 설정 중이거나 창이 열려 있으면 다음 화면 전환 때 반영)
  bodyShown = mine()?.person && P.bodyReady(mine().person);
  P.onChange(() => {
    const me = mine();
    const now = !!me?.person && P.bodyReady(me.person);
    if (now && !bodyShown && !ui.topLayer?.() && !['run', 'onboarding'].includes(document.body.dataset.route)) render();
    bodyShown = now;
  });
  store.subscribe('character', seek);
  store.subscribe('app', seek);   // 처음 설정을 마치는 순간(onboarded)
  let auto = P.bodyAuto?.() !== false;
  store.subscribe('settings', () => {   // 자동 받기를 켜거나 끄면: 화면 안내를 고치고, 켠 순간 바로 받아 본다
    const now = P.bodyAuto?.() !== false;
    if (now === auto) return;
    auto = now;
    P.bodyAutoChanged?.();
    if (now) seek();
  });
  window.addEventListener('online', seek);
  seek();
}

/** 입은 옷·머리 소품의 그림이 이 폰에 없으면 받을지 한 번 묻는다(앱을 열 때·백업을 되살린 뒤). 받으면 화면을 다시 그린다 */
let packNoticeOpen = false;
async function packNotice() {
  if (packNoticeOpen || !shared?.character?.packs?.enabled?.() || !ctx || !store.get('character') || !store.get('app')?.onboarded || document.body.dataset.route === 'onboarding') return;
  packNoticeOpen = true;
  try {
    const { openRestoreNotice } = await import('../screens/pack-download.js');
    const result = await openRestoreNotice(ctx);
    if (result?.installed?.length) await render();
  } catch (e) { console.warn('[packs]', e); } finally { packNoticeOpen = false; }
}

/** 앱을 열 때 몸을 기록에서 다시 계산한다(쉰 날만큼 폼·기본기가 줄어든 값을 보여 주려고). 반영한 기록과 처음 설정의 시작 몫을 쓴다. */
// 같은 날 같은 기록·같은 몸이면 앱을 다시 열어도 몸을 또 세지 않는다(2026-12-12 3달째 이후: 기록 100개 넘으면 열 때마다 몇 초).
// 지문은 저장소 한 칸(__transaction)이 아니라 따로 둔다(백업·저장 횟수에 섞이지 않게). 못 읽으면 늘 다시 센다.
const BODY_KEY = 'runee.bodyKey';
const readBodyKey = () => { try { return globalThis.localStorage?.getItem(BODY_KEY) ?? null; } catch { return null; } };
const writeBodyKey = key => { try { globalThis.localStorage?.setItem(BODY_KEY, key); } catch { /* 못 남겨도 다음에 다시 센다 */ } };
export function refreshBody(store, en, real, now = new Date()) {
  if (!en?.rebuildBody || !real) return;
  try {
    // 옛 바닥이 있으면 이전 앱의 몸 지문만으로 건너뛰지 않는다. 다음부터는 같은 날 같은 모습도 기억한다.
    const refreshKey = () => {
      const body = bodyInputKey(store, en, now);
      const ch = store.get('character');
      if (!ch?.stageFloor && !ch?.lookFloor) return body;
      return body + '#' + JSON.stringify([ch.stageFloor, ch.stage, ch.stageEngine, ch.lookFloor, ch.floorAverage]);
    };
    let key = null;
    try { if (store.get('app')?.onboarded) { markPastRuns(store); key = refreshKey(); } } catch { key = null; }
    if (key && readBodyKey() === key) return;
    rebuildStoredBody(store, en, now);
    if (key) writeBodyKey(refreshKey());
  } catch (e) { console.warn('[engine] 몸을 다시 계산하지 못했어요', e); }
}

// 작은 창에서는 폰 틀을 줄여 맞춘다.
function fitPhone() {
  const frame = document.getElementById('frame');
  const narrow = window.innerWidth <= 430;
  const sc = narrow ? 1 : Math.min(1, (window.innerHeight - 28) / 864, (window.innerWidth - 8) / 410);
  frame.style.setProperty('--scale', String(Math.max(0.4, sc)));
}
