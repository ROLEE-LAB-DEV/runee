import { voice } from '../copy/voice.js';
import { assetUrl } from '../character/asset-url.js';
import { badge, button, card, h, icon, loadCss, note, section, sheet, soon } from '../core/ui.js';
import { STATS, timeRewardLine } from '../core/labels.js';
import { gainsLine } from '../core/growth-batch.js';
import { collectionLine } from '../core/medals.js';
import { addRunOnce, buildRun, computeStats, formatDuration, formatKm, formatPace, localIsoTime, playbackDistance, prepareRoute, timeAt, visibleRoute } from './lib/geo.js';
import { parseRouteFile, readRouteFile } from './lib/gpx.js';
import { createRecorder } from './lib/recorder.js';
import { createLiveRun, mountLiveScreen } from './lib/live-screen.js';
import { AUTO_PAUSE_RULE, movingPoints, runDisplayDistanceM, runDistanceRoute, runTiming } from './lib/auto-pause.js';
import { displayRunTiming, fastSpeedLimit } from '../core/fast-baseline.js';
import * as lite from './lib/engine-lite.js';
import { createMapStore } from './lib/mapstore.js';
import { canFetchByButton, mapPolicy, mapRequestPlan, setMapPolicy, shouldAutoFetch } from './lib/map-consent.js';
import { checkHere, kickAutoUpdate, regionOfferCard, regionOfferPlan } from './lib/region-prompt.js';
import { creditOf, drawScene, fitView, panView, pointAt, zoomView } from './lib/mapdraw.js';
import { loadSprite, prepareFrames, prepareSprite } from './lib/sprite.js';
import { DEFAULT_NUMBERS, shareRoute } from './lib/card.js';
import { cardCopy as CARD } from '../copy/card.js';
import { SHARE } from '../copy/share.js';
import { release as RELEASE_COPY } from '../copy/release.js';
import { cardSize } from './lib/card-layout.js';
import { enterImmersive, growthBatteryLine, noticeText, showGrowthMoment } from './lib/growth-moment.js';
import { recentLevelThree, checkRunQuietly, growthFeedback } from './lib/notices.js';
import { canShareFiles, describeSupport, downloadFiles, exportGif, exportPng, exportSticker, exportVideo, shareFiles, suggestFileName } from './lib/export.js';
import { exportReady, previewPixels, privacySummary, roundedRadius, shareCopy, stepForProgress, weekNth } from './lib/share-details.js';
import { lookAfterPromotion, monthForRun, seenShareSuggestions, shareSuggestions, snapshotLook, stackForRun, weekForRun } from './lib/share-history.js';
import { buildShareData, createShareFrameRenderer, loadShareFonts, pickTemplate, renderShareSticker, renderShareStill, shareDesign, sharePreviewArea, SHARE_SECONDS } from './lib/share-card.js';
import { runnerBox, runnerPlacement, usableImage } from './lib/share-design.js';
import { canvasPoint, editFor, hitBox, limitRunnerHeight, lockupMove, passingTap, reduceShareEdit, rememberShareStyle, runnerSizePatch, snapRunner } from './lib/share-edit.js';
import { automaticTitle, PHOTO_PLACES, safeArea, titleOf, titleSuggestionKey } from './lib/share-templates.js';
import { panelForBoard, routePanelAvailable, runOrdinal, SAFE, SHARE_PANELS, sharePanels, stickerTone } from './lib/share-rules.js';
import { transact } from '../core/run-merge.js';
import { pickScene, sceneLines } from './lib/scenes.js';
import { describeDistance, runExclusionLine } from './lib/run-descriptions.js';
import { CERT_EXPORT } from '../copy/run-8.js';
import { shareDays, sync as syncBadges } from '../core/badges.js';
import * as tester from '../core/tester.js';
import * as events from '../core/events.js';
import { TESTER as TESTER_COPY } from '../copy/tester.js';
import { kstDay, recordDateText, recordDay } from '../core/kst.js';
import { growthCategory, isPastRun, isSampleRun, isTooShortRun, isVisibleRun, isWaitingRun } from '../core/run-eligibility.js';
import { confirmRunDeletion } from '../core/run-delete.js';
import { RUN_DELETE } from '../copy/run-delete.js';
import { noteExport } from '../core/trial-stats.js';
import { GIFT, GROWTH, LIMITS } from '../copy/ko.js';
import { josa } from '../copy/josa.js';
import { reasonText } from '../copy/engine-text.js';
import { ensure as ensurePermission, recorded as permissionRecorded } from '../core/permissions.js';
import * as native from '../core/native.js';
import { nativeGeo, recoverUnstoredTrack } from '../core/native-track.js';
import { gate as ageGate } from '../core/friends.js';
import { friends as AGE_TEXT } from '../copy/friends.js';
import { fastRemovalText, recordDuration, track as TRACK } from '../copy/track.js';
import { processTrack } from './lib/track.js';
import { healthImportBody, HEALTH_COPY } from '../core/health-ui.js';
import { FRAMES, MAP_THEMES, ownedSkinIds, resolveSkins, themeName, visibleSkins, preloadFrameSkin, watchMapTheme } from './lib/skins.js';
import { fixFutureSampleRun, isSampleRouteCandidate, loadSampleRoute, sampleStartMs } from './lib/sample-route.js';

const samplesUrl = new URL('samples/', import.meta.url);
const presetUrl = { href: assetUrl('whole/w-L1-run.webp') };   // 캐릭터 그림을 못 받을 때 대신 쓰는 전신 그림(2026-11-23: 옛 preset/p01 대체)
const maps = createMapStore({ baseUrl: new URL('mapdata/', import.meta.url).href });
// 지도 출처는 지도마다 다르다(2026-11-29): 화면에 보이는 지도에 적힌 출처를 쓴다(mapdraw.js creditOf).
// replaceChildren/append는 null·false를 글자로 찍어 버린다. 비어 있는 자리는 걸러서 넘긴다.
const cleanKids = (...items) => items.flat().filter(item => item !== null && item !== undefined && item !== false && item !== '');
const noRoute = TRACK.noRoute;
const sampleRouteNotice = '견본 길이에요.';
const restArt = new URL('../assets/ui/empty-rest-day.png', import.meta.url);
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mapConsent = RELEASE_COPY.mapConsent;
const sharePrivacyNotice = '여기서는 전체 길이 보여요. 공유할 때만 출발·도착이 가려져요.';
const mapLabels = { bundled: '앱에 넣어 둔 지도', cache: '저장해 둔 지도', network: '새로 받은 지도', none: '지도 없음' };
const mapDetailLabels = RELEASE_COPY.mapDetail;   // 지도 있음의 두 단계(자리만, 2026-11-29)
const sourceLabels = { sample: '견본 기록', gpx: '파일로 가져온 기록', gps: '위치 기록', health: '헬스 커넥트 기록' };
const walkingMessage = '걷기 기록이에요. 성장에는 달리기만 반영돼요.';

function growthCapMessage(capped = {}) {
  if (capped.manual) return LIMITS.manual;
  if (capped.week) return LIMITS.week;
  if (capped.dayCap ?? (capped.day || capped.daily)) return LIMITS.day;
  return '';
}

export function paceBars(splits) {
  const times = splits.map(split => split.paceSecPerKm).filter(pace => Number.isFinite(pace) && pace > 0);
  const fastest = times.reduce((best, pace) => Math.min(best, pace), Infinity);
  return splits.map(split => {
    const pace = split.paceSecPerKm;
    const timed = Number.isFinite(pace) && pace > 0;
    return {
      label: split.partial ? `남은 ${formatKm(split.distM)}km` : `${split.km}km`,
      pace: formatPace(timed ? pace : null),
      ratio: timed ? Math.max(0.14, fastest / pace) : 0,
      best: timed && pace === fastest,
    };
  });
}

export function growthSummary(result, {
  stats = STATS, bodyChangeVisible = true, preview, settings, run, recordSaved, useRunExclusion = true, joinedAt,
} = {}) {
  if (isPastRun(run) || result.capped?.past) return { baselineOnly: true };
  const gains = Object.entries(result.gains ?? {})
    .filter(([stat, gain]) => stats[stat] && Number.isFinite(gain) && gain > 0)
    .map(([stat, gain]) => ({ stat, label: stats[stat].name, value: `+${gain.toFixed(1)}` }));
  const feedback = growthFeedback(result, preview, settings, joinedAt);   // joinedAt: 첫 2주에는 평소보다 많이·주간 한도 알림을 조용한 한 줄로(2026-12-11)
  const exclusionLine = useRunExclusion && runExclusionLine(run, result, preview, recordSaved);
  const reasons = (result.reasons ?? [])
    .filter(reason => !feedback.hasCap || reason?.code !== 'day-cap')
    .filter(reason => !exclusionLine || reason?.code !== 'check-record')
    .map(reason => typeof reason === 'string' ? reason : reasonText(reason)).filter(Boolean);
  const stage = bodyChangeVisible && result.stageUp?.to
    ? (result.stageUp.back ? GROWTH.stageBackCheer(result.stageUp.to) : GROWTH.stageUpCheer(result.stageUp.to)) : '';
  return { gains, reasons, ...feedback,
    notices: exclusionLine ? feedback.notices.filter(notice => notice.code !== 'check-record') : feedback.notices,
    capMessage: feedback.hasCap ? '' : growthCapMessage(result.capped ?? {}),
    distanceLine: run ? runDistanceLine(run) : null, exclusionLine: exclusionLine || null,
    collectionLine: result.collection?.length ? collectionLine(result.collection) : null,
    bondLine: result.bondUp ? `${josa(result.bondUp.name, '과/와')} 친해졌어요 · ${result.bondUp.to.label}` : null,
    timeLine: run && Number.isFinite(run.durationSec) ? timeRewardLine({ durationSec: run.durationSec, sweat: result.sweat, gains: Object.fromEntries(Object.entries(result.gains ?? {}).filter(([stat]) => stats[stat])) }) : null,
    stage, sweat: result.sweat ?? 0 };
}

export function latestRuns(store) {
  const now = Date.now();
  const original = store.get('runs') ?? [];
  const fixed = original.map(record => fixFutureSampleRun(record, now) ?? record);
  if (fixed.some((record, index) => record !== original[index])) store.set('runs', fixed);
  return fixed.filter(isVisibleRun).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

function dateText(run) {
  return recordDateText(run, '날짜 없음');
}

function recordingNoticeStrip(signal) {
  const messages = h('div', { class: 'j4-notice-stack', role: 'status', 'aria-live': 'polite' });
  let timer;
  function dismiss() {
    clearTimeout(timer);
    messages.replaceChildren();
    close.hidden = true;
  }
  const close = button('닫기', dismiss, 'sm');
  close.hidden = true;
  const element = h('div', { class: 'j4-record-notices' }, messages, close);
  signal.addEventListener('abort', dismiss, { once: true });
  return {
    element,
    show(notices) {
      dismiss();
      if (!notices?.length || signal.aborted) return;
      messages.replaceChildren(...notices.map(noticeText));
      close.hidden = false;
      timer = setTimeout(dismiss, 15_000);
    },
  };
}

// 인증에 그릴 내 러너: "내 모습 고정"(ctx.shownCharacter), 장착한 펫의 모습 단계·꾸미기까지 (인증 품질 2차)
function runnerLook(ctx) {
  const character = ctx.store.get('character');
  if (!character) return null;
  const hiddenBody = ctx.store.get('settings')?.bodyChangeVisible === false;
  let look = ctx.shownCharacter ? ctx.shownCharacter(character) : { ...character };
  if (hiddenBody && !ctx.store.get('appearance')?.lockStage) look = { ...look, bodyChangeVisible: false };
  else if (!ctx.shownCharacter) look = { ...look, bodyChangeVisible: !hiddenBody };
  let pet = {};
  try { pet = ctx.petLook?.() ?? {}; } catch { /* 다 큰 모습·하네스만 */ }
  return { look, petStage: pet.petStage, petWear: pet.petWear ?? null };
}

export function saveWithLook(run, ctx) {
  try {
    return transact(ctx.store, draft => {
      const result = addRunOnce(draft, run);
      if (result.error) throw new Error(result.error);
      if (result.added) {
        const who = runnerLook(ctx);
        if (who) draft.set('runLooks', { ...draft.get('runLooks'), [result.run.id]: snapshotLook(draft, who) });
      }
      return result;
    });
  } catch {
    return { added: false, error: '저장 공간이 부족해서 저장하지 못했어요. 공간을 비운 뒤 다시 저장해 주세요.' };
  }
}

function updateSavedLook(store, run, saved = store.get('runLooks')?.[run.id]) {
  const after = lookAfterPromotion(store, run, saved);
  if (after === saved) return saved;
  try {
    return transact(store, draft => {
      const looks = draft.get('runLooks');
      const current = looks?.[run.id];
      const updated = lookAfterPromotion(draft, run, current);
      if (updated !== current) draft.set('runLooks', { ...looks, [run.id]: updated });
      return updated;
    });
  } catch {
    // 성장 이력은 이미 남아 있어 다음에 다시 인증을 열 때 살린다.
    return after;
  }
}

// 달리기 움직임 컷 8장(캐릭터 방 runFrames, 펫과 함께) → 같은 틀로 다듬은 그림. 첫 컷에 .frames가 붙는다.
// 컷을 못 받으면 예전처럼 달리기 그림 한 장(그리는 쪽이 위아래로 튕긴다).
export function runnerSprite(ctx, { forShare = false, withPet = true, who = runnerLook(ctx) } = {}) {
  return Promise.resolve().then(async () => {
    if (!who) return forShare ? null : loadSprite(presetUrl.href);
    // 컷 받기가 한 번 실패해도(일시적 오류) 한 번 더 해 본다
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const frames = await ctx.character?.runFrames?.(who.look, {
          size: forShare ? 400 : 240, count: 12, outline: false, withPet, petStage: who.petStage, petWear: who.petWear,
        });
        const sprite = frames?.length > 1 && prepareFrames(frames, forShare ? { maxH: 416, outlinePx: 0 } : undefined);
        if (sprite) return sprite;
      } catch { /* 다시 또는 한 장 그림으로 */ }
    }
    for (const pose of forShare ? ['run'] : ['run', 'stand']) {
      try {
        const image = await ctx.character?.image?.(who.look, pose);
        if ((image?.naturalWidth ?? image?.width) > 0) return forShare ? image : prepareSprite(image);
      } catch { /* 다음 */ }
    }
    // 내 캐릭터를 끝내 못 그리면 남의 얼굴(견본 캐릭터)이 아니라 위치 표시만 둔다(2026-11-19: 견본 그림으로 물러서 다른 사람처럼 보이던 문제)
    return forShare ? null : loadSprite(null);
  }).catch(() => forShare ? null : loadSprite(null));
}

function preloadImage(src) {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export async function catEndImages(ctx, id = ctx.pet?.active(ctx.store)?.id, who = ctx.petLook?.()) {
  if (!id || (ctx.character?.petPoses ? !ctx.character.petPoses(id).includes('greet-2') : id !== 'pet-cat')) return null;
  const [sit, rise, greet] = await Promise.all(['sit', 'greet-1', 'greet-2'].map(pose => petEndImage(ctx, id, pose, who)));
  return sit && greet ? { sit, rise, greet } : null;
}

function petEndImage(ctx, id, pose, { petStage, petWear } = {}) {
  return preloadImage(ctx.character?.petImageSrc?.(id, { stage: petStage, wear: petWear, pose }));
}

async function petFinale(ctx, who) {
  const id = who?.look.equipped?.pet;
  if (!id) return null;
  const cat = await catEndImages(ctx, id, who);
  if (cat) return cat;
  const runs = ctx.character?.petRuns?.(id);
  const [stand, run] = await Promise.all([
    petEndImage(ctx, id, 'stand', who),
    runs !== false && petEndImage(ctx, id, 'run', who),
  ]);
  const stage = who.petStage || 3;
  return stand || run ? { stand, run, scale: runs ? [0.34, 0.41, 0.48][stage - 1] : 0.52 } : null;
}

async function waitingRunner(ctx) {
  const character = ctx.store.get('character');
  if (!character) return null;
  // "내 모습 고정"(2~9단계)이 대기 그림에도 반영되게 shownCharacter를 거친다(2026-11-23). 고정이 없고 몸 변화 표현을 끈 경우만 1단계 그림.
  const hiddenBody = ctx.store.get('settings')?.bodyChangeVisible === false && !ctx.store.get('appearance')?.lockStage;
  const shown = ctx.shownCharacter ? ctx.shownCharacter(character) : character;
  const runner = { ...shown, bodyChangeVisible: !hiddenBody };
  try {
    const frames = await ctx.character?.runFrames?.(runner, { size: 56, scale: ctx.character?.pixelScale?.() ?? 1, count: 1 });
    if (frames?.[0]) return frames[0];
  } catch { /* Try the still image. */ }
  try {
    return await ctx.character?.image?.(runner, 'run', { size: 56, scale: ctx.character?.pixelScale?.() ?? 1 });
  } catch {
    return null;
  }
}

function actionIcon(name, label, callback) {
  const control = button(icon(name), callback, 'icon circle');
  control.setAttribute('aria-label', label);
  return control;
}

function heading(title, back) {
  return h('header', { class: 'j4-heading' }, back, h('h1', {}, title));
}

function createPlayback({ seconds = 8, clock, speeds = [1], draw, onPlay, sceneAt, onScene, signal }) {
  let t = 1;
  let speed = 1;
  let frame = null;
  let previous = null;
  let seen = false;
  let holdUntil = null;
  const slider = h('input', {
    type: 'range', min: 0, max: 1000, value: Math.round(t * 1000), 'aria-label': '재생 위치',
    oninput: () => {
      const value = Number(slider.value) / 1000;
      holdUntil = previous = null;
      seen = value >= sceneAt;
      onScene?.(value === 1 ? 'end' : null);
      seek(value);
    },
  });
  const play = button(icon('play'), toggle, 'icon circle');
  play.setAttribute('aria-label', '다시 보기 재생');
  const time = h('span', { class: 'j4-caption rn-num' });
  const speedButtons = speeds.map(value => {
    const control = button(`${value}×`, () => {
      speed = value;
      for (const [i, other] of speedButtons.entries()) other.setAttribute('aria-pressed', String(speeds[i] === value));
    }, 'sm');
    control.setAttribute('aria-pressed', String(value === speed));
    return control;
  });

  const speedGroup = h('div', { class: 'j4-speeds', role: 'group', 'aria-label': '재생 속도', hidden: true }, speedButtons);
  function seek(value) {
    t = value;
    slider.value = Math.round(t * 1000);
    slider.setAttribute('aria-valuetext', `${Math.round(t * 100)}%`);
    time.textContent = `${formatDuration(clock ? clock.elapsed(t) : t * seconds)} / ${formatDuration(clock?.duration ?? seconds)}`;
    draw(t, frame !== null, holdUntil !== null);
  }

  function updateButton(playing) {
    play.replaceChildren(icon(playing ? 'pause' : 'play'));
    speedGroup.hidden = !playing;
    play.setAttribute('aria-label', playing ? '다시 보기 일시 정지' : '다시 보기 재생');
  }

  function pause() {
    if (frame === null) return;
    cancelAnimationFrame(frame);
    frame = previous = null;
    if (holdUntil !== null) {
      holdUntil = null;
      onScene?.(null);
    }
    updateButton(false);
    seek(t);
  }

  function tick(now) {
    if (holdUntil !== null) {
      if (now < holdUntil) {
        frame = requestAnimationFrame(tick);
        return;
      }
      holdUntil = null;
      previous = now;
      onScene?.(null);
    }
    const next = Math.min(1, t + (previous === null ? 0 : (now - previous) / (seconds * 1000) * speed));
    previous = now;
    if (!seen && t <= sceneAt && next >= sceneAt) {
      seen = true;
      holdUntil = now + 1500;
      frame = requestAnimationFrame(tick);
      seek(sceneAt);
      onScene?.('line');
      return;
    }
    if (next >= 1) {
      frame = previous = null;
      updateButton(false);
      onScene?.('end');
    } else frame = requestAnimationFrame(tick);
    seek(next);
  }

  function toggle() {
    if (frame !== null) return pause();
    if (document.hidden || signal.aborted) return;
    onPlay?.();
    if (t >= 1) {
      seen = false;
      onScene?.(null);
    }
    frame = requestAnimationFrame(tick);
    updateButton(true);
    seek(t >= 1 ? 0 : t);
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, { signal });
  signal.addEventListener('abort', pause, { once: true });
  seek(t);
  return {
    play, speedGroup, slider, time, pause, seek, redraw: () => seek(t),
  };
}

// 위치 기록기는 화면을 옮겨도 이어지게 한 번만 만든다(폰 앱은 화면이 꺼져도 서비스가 기록한다). 기록 중이 아니면 화면을 떠날 때 멈춘다.
let sharedRecorder = null;
let sharedGeo;
let liveRun;
function trackRecorder(ctx) {
  if (sharedGeo === undefined) sharedGeo = nativeGeo() ?? null;
  if (sharedGeo) sharedGeo.provider = ctx.store.get('settings')?.locationMode === 'gps' ? 'gps' : 'auto';   // 시험 스위치(설정). 폰 서비스가 다음 달리기부터 읽는다
  sharedRecorder ??= createRecorder({ ctx, geo: sharedGeo ?? undefined });
  liveRun ??= createLiveRun(sharedRecorder, ctx, { native: Boolean(sharedGeo), peekMap: maps.peekLocalMap });
  return sharedRecorder;
}

const pendingShortRecordings = new WeakMap();

// 권역 지도(2026-12-07): 달리기 탭에 들어올 때 지금 위치(폰 안에서만 씀)에 지도가 없으면 한 번 묻는다. 시작은 막지 않는다.
// 이번 실행에서 물은 권역·달린 뒤 권한 기록은 화면을 옮겨도 다시 묻지 않게 모듈에 둔다.
const askedRegions = new Set();
const offeredRegionRuns = new Set();
const regionUnder = ctx => ageGate(ctx.store.get('profile')) === 'under';

function currentSpot(signal) {
  const geo = globalThis.navigator?.geolocation;
  if (!geo?.getCurrentPosition) return Promise.resolve(null);
  return new Promise(resolve => {
    const done = value => { signal?.removeEventListener('abort', cancel); resolve(value); };
    const cancel = () => done(null);
    signal?.addEventListener('abort', cancel, { once: true });
    // 대략 위치면 된다(권역 판정용, 약 4km 칸). 최근 10분 안의 값이면 그대로 쓴다.
    geo.getCurrentPosition(p => done({ lat: p.coords.latitude, lon: p.coords.longitude }), () => done(null),
      { enableHighAccuracy: false, maximumAge: 600000, timeout: 10000 });
  });
}

async function askRegionHere(ctx, signal, slot) {
  const regions = maps.regions;
  if (!regions?.enabled?.() || regionUnder(ctx)) return;
  void kickAutoUpdate({ regions, settings: ctx.store.get('settings') });
  // 위치를 이미 허용한 사람만(이것 때문에 위치 권한을 새로 묻지 않는다)
  if (permissionRecorded(ctx, 'route') !== 'granted') return;
  const here = await currentSpot(signal);
  if (!here || signal.aborted || liveRun?.active) return;
  const card = await checkHere({ maps, here, settings: ctx.store.get('settings'), underFourteen: false, asked: askedRegions, signal,
    onSkip: () => slot.replaceChildren() });
  if (card && !signal.aborted) slot.replaceChildren(card);
}

/** 달린 뒤(결과·인증 화면): 지도가 없고 받을 수 있는 권역이면 기록 하나에 한 번 권한다. 받으면 redraw() */
function regionOffer(ctx, run, result, slot, redraw) {
  if (!slot || run?.source === 'sample') return;
  const plan = regionOfferPlan({ result, settings: ctx.store.get('settings'), underFourteen: regionUnder(ctx), offered: offeredRegionRuns.has(run?.id) });
  if (plan === 'none') return;
  offeredRegionRuns.add(run?.id);
  if (plan === 'auto') { maps.regions.install(result.region.id).then(r => { if (r.ok) redraw(); }); return; }
  slot.replaceChildren(regionOfferCard({ regions: maps.regions, region: result.region, onDone: () => redraw(),
    onLater: () => slot.replaceChildren() }));
}

function importPanel(ctx, signal, openRun, compact) {
  const status = h('div', { role: 'status', 'aria-live': 'polite' });
  const announce = (message, action) => status.replaceChildren(message ? card(note(message), action) : '');
  const samples = h('div', { class: 'j4-actions' }, h('p', { class: 'j4-caption' }, '견본 기록을 불러오는 중이에요.'));
  let busy = false;
  let askingLocation = false;
  let unsavedGps;
  let displayedNotices;
  const recorder = trackRecorder(ctx);   // 폰 앱이면 화면이 꺼져도 기록하는 앞 단계 서비스, 아니면 브라우저 위치 읽기
  const geo = sharedGeo;
  const noticeStrip = recordingNoticeStrip(signal);
  const noticeHome = h('div', { style: { display: 'contents' } }, noticeStrip.element);
  const beforeRun = h('div', { class: 'j4-notice-stack' });
  function showBeforeRun() {
    const current = recentLevelThree(ctx.store.get('app'));
    beforeRun.replaceChildren(...(current ? [noticeText(current.item)] : []));
  }
  showBeforeRun();
  // 남은 기록을 확인하는 동안과 복구 선택이 열려 있는 동안은 새 기록을 시작하지 못한다(복구할 기록을 덮어쓰지 않게, 2026-11-25 코드 검수 2)
  let recoveryHold = Boolean(geo);
  const recorderMessage = h('p', { class: 'j4-caption', role: 'status' });
  const begin = button('달리기 시작', async () => {
    if (askingLocation || signal.aborted) return;
    askingLocation = true;
    updateButtons();
    announce('');
    showBeforeRun();
    // 위치는 처음 쓰는 순간 안내 → 브라우저 허락 순서로 묻는다. 안 해도 견본·파일 가져오기는 쓸 수 있다.
    try {
      const allowed = await ensurePermission(ctx, 'route', { signal });
      if (signal.aborted) return;
      if (allowed) {
        if (geo && !await checkRecovery({ clearStored: true })) return;
        if (signal.aborted) return;
        recorder.start(); beforeRun.replaceChildren(); void batteryOnce();
      } else announce('위치 없이도 견본 기록·파일 가져오기를 쓸 수 있어요.');
    } catch {
      if (!signal.aborted) announce('위치 기록을 시작하지 못했어요. 다시 시도해 주세요.');
    } finally {
      askingLocation = false;
      if (!signal.aborted) updateButtons();
    }
  }, 'primary lg block');
  async function stop() {
    await recorder.flush();   // 서비스에 남은 마지막 위치점까지 가져온 뒤 끝낸다
    if (signal.aborted) return;
    const { notices, ...recording } = recorder.stop();
    const { startedAt, id: trackId } = recorder.state;
    try {
      const run = buildRun({ ...recording, points: recording.points.length > 1 ? recording.points : null,
        autoPauses: recording.autoPauses ?? [], autoPauseRule: AUTO_PAUSE_RULE,
        source: 'gps', startedAt, key: startedAt, title: '지금 달린 길', recordingMethod: 'active' });
      if (isTooShortRun(run, ctx.store.get('settings'))) {
        pendingShortRecordings.set(ctx.store, { run, notices, trackId });
        showShortRecording();
      } else save(run, notices, { fromTrack: trackId });
    } catch (error) {
      noticeStrip.show(notices);
      announce(error.message);
      if (geo) announce(error.message, button(TRACK.discardYes, () => void discardTrack().then(() => announce(''))));
    }
  }
  mountLiveScreen(ctx, signal, liveRun, {
    pause: async () => { await recorder.flush(); recorder.pause(); },
    resume: () => recorder.resume(),
    stop,
    dismissLongStopPrompt: () => recorder.dismissLongStopPrompt(),
    dismissFastPrompt: () => recorder.dismissFastPrompt(),
    notices: { home: noticeHome, element: noticeStrip.element },
  });
  const recovery = h('div', { class: 'j4-stack' });
  const file = h('input', { type: 'file', accept: '.gpx,.csv', 'aria-label': 'GPX 또는 CSV 파일', onchange: () => {
    const selected = file.files[0];
    file.value = '';
    if (selected) void readFile(selected);
  } });

  function updateButtons() {
    const recording = recorder.state.status === 'recording';
    const paused = recorder.state.status === 'paused';
    const hasRunToSave = recorder.state.status === 'error' && recorder.hasPoints;
    begin.disabled = busy || askingLocation || recoveryHold || pendingShortRecordings.has(ctx.store) || Boolean(unsavedGps) || recording || paused || hasRunToSave;
    const recovering = recoveryHold && recovery.hasChildNodes();
    begin.hidden = recovering || recording || paused || hasRunToSave;
    for (const control of [file, ...samples.querySelectorAll('button')]) control.disabled = begin.disabled;
  }

  const render = state => {
    if (state.notices !== displayedNotices) {
      displayedNotices = state.notices;
      noticeStrip.show(displayedNotices);
    }
    updateButtons();
    ctx.ui?.soundHold?.(state.status === 'recording' || state.status === 'paused');   // 기록 중에는 효과음과 배경음악을 쉰다
    const message = liveRun.active ? '' : state.error || '';
    if (recorderMessage.textContent !== message) recorderMessage.textContent = message;
  };
  const unsubscribe = recorder.onUpdate(render);
  signal.addEventListener('abort', () => {
    unsubscribe();
    // 기록 중이거나 일시 정지 중이면 화면을 옮겨도 이어진다(기록기는 하나뿐이다). 아니면 멈춘다.
    // 이어서 기록에 실패해 저장할 점이 남은 오류 상태도 그대로 둔다(돌아와서 종료로 저장한다, 2026-11-30 달리기 안정화).
    const savable = recorder.state.status === 'error' && recorder.hasPoints;
    if (!['recording', 'paused'].includes(recorder.state.status) && !savable) { recorder.stop({ check: false }); ctx.ui?.soundHold?.(false); }
  }, { once: true });
  updateButtons();
  if (recorder.state.status !== 'idle') render(recorder.state);   // 화면을 옮겼다 돌아와도 기록 중인 달리기가 그대로 보인다

  async function discardTrack(id) { return geo ? geo.discard(id) : true; }

  function showShortRecording(error) {
    const { run, notices, trackId } = pendingShortRecordings.get(ctx.store);
    // 2026-12-07 점검 문제 7: 기록을 버리는 쪽이 주황(주된 단추)이라 눈에 띄었다. 저장이 주된 단추, 버리기는 테두리 단추.
    const keep = button(TRACK.shortSave, () => save(run, notices, { fromTrack: trackId }), 'primary');
    const discard = button(TRACK.shortDiscard, async () => {
      discard.disabled = keep.disabled = true;
      if (await discardTrack(trackId)) {
        pendingShortRecordings.delete(ctx.store);
        unsavedGps = undefined;
        if (!signal.aborted) { announce(''); updateButtons(); begin.focus(); }
      } else if (!signal.aborted) showShortRecording(TRACK.discardFailed);
    });
    announce(TRACK.shortAsk(run.distanceM, run.durationSec),
      h('div', { class: 'j4-actions' }, discard, keep, error && h('p', {}, error)));
    updateButtons();
    if (keep.isConnected) keep.focus();
  }

  // 앱이 죽었다 다시 열려도 남아 있는 달리기: 이어 달리기 / 저장 / 버리기
  async function checkRecovery({ clearStored = false } = {}) {
    if (!geo || liveRun.active) { recoveryHold = false; updateButtons(); return !geo; }
    if (ageGate(ctx.store.get('profile')) === 'under') {   // 만 14세 미만: 남은 위치 원본은 복구하지 않고 지운다
      await geo.discard();
      recoveryHold = false;
      updateButtons();
      return true;
    }
    recoveryHold = true;
    const found = await recoverUnstoredTrack(ctx.store, geo, { clearStored });
    if (signal.aborted || liveRun.active) { recoveryHold = false; updateButtons(); return; }
    if (found?.failed) {   // 읽지 못했다: 남은 기록이 없는 것으로 보지 않고 다시 시도하게 한다
      const message = found.cleanupFailed ? TRACK.discardFailed : TRACK.recoverReadFail;
      recovery.replaceChildren(card(h('p', {}, message), h('div', { class: 'j4-actions' },
        button(TRACK.recoverRetry, () => { recovery.replaceChildren(); void checkRecovery({ clearStored }); }))));
      updateButtons();
      return;
    }
    if (!found) { recoveryHold = false; updateButtons(); return true; }
    const args = { id: found.id, startedAt: found.startedAt, startTs: found.startTs, pointsRaw: found.points ?? [], events: found.events ?? [] };
    if (found.serviceRunning && found.state !== 'ended') {   // 서비스가 아직 기록 중이다: 복구 대신 기록 중 화면으로 다시 붙는다
      recoveryHold = false;
      liveRun.setRecovery(false);
      recorder.attach(args);
      updateButtons();
      return;
    }
    liveRun.setRecovery(true);
    recorder.restore(args);   // 일시 정지 상태로 불러와 시간·거리를 읽고, 이어 달리기는 resume()
    const summary = TRACK.recoverBody(formatDuration(recorder.state.durationSec), formatKm(recorder.state.distanceM));
    const done = () => { recovery.replaceChildren(); recoveryHold = false; liveRun.setRecovery(false); updateButtons(); };
    const askDiscard = () => recovery.replaceChildren(card(h('p', {}, TRACK.discardAsk), h('div', { class: 'j4-actions' },
      button(TRACK.discardYes, async () => { recorder.stop({ check: false }); await discardTrack(found.id); done(); announce(''); }), button(TRACK.discardNo, show))));
    const saveIt = () => {
      const recording = recorder.stop({ check: false });
      const { points } = recording;
      try {
        const route = prepareRoute(points, { stops: recording.autoPauses });
        const endedWithTime = found.state === 'ended' && recording.elapsedSec > 0;
        if ((!route.ok || route.totalM <= 0) && !endedWithTime) throw new Error(TRACK.recoverShort);
        save(buildRun({ ...recording, points: points.length > 1 ? points : null,
          autoPauses: recording.autoPauses ?? [], autoPauseRule: AUTO_PAUSE_RULE, source: 'gps', startedAt: found.startedAt,
          key: found.startedAt, title: '지금 달린 길', recordingMethod: 'active' }), [], { fromTrack: found.id });
        done();
      } catch (error) { show(); announce(error.message); }
    };
    function show() {
      recovery.replaceChildren(card(h('h3', { class: 'rn-item__title' }, TRACK.recoverTitle), h('p', { class: 'rn-item__sub rn-num' }, summary),
        h('div', { class: 'j4-actions' }, button(TRACK.recoverContinue, () => { done(); recorder.resume(); }, 'primary'), button(TRACK.recoverSave, saveIt), button(TRACK.recoverDiscard, askDiscard))));
    }
    show();
    updateButtons();
  }
  if (pendingShortRecordings.has(ctx.store)) {
    recoveryHold = false;
    showShortRecording();
  } else void checkRecovery().catch(() => { recoveryHold = false; updateButtons(); });

  // 배터리 안내: 처음 기록할 때 한 번, 배터리 최적화 예외가 아닐 때만(강제로 요청하지 않는다)
  async function batteryOnce() {
    if (!geo || ctx.store.get('settings')?.batteryAsked) return;
    const status = await geo.battery();
    if (!status || status.ignoring) return;
    ctx.store.set('settings', { ...(ctx.store.get('settings') ?? {}), batteryAsked: true });
    sheet({ title: TRACK.batteryTitle, body: [h('p', {}, TRACK.batteryBody), h('p', { class: 'rn-sub' }, TRACK.batteryHow(String(status.manufacturer ?? '')))],
      actions: [{ label: TRACK.batteryOpen, cls: 'primary', onclick: () => { void geo.openBatterySettings(); } }, { label: TRACK.batteryLater }] });
  }

  function save(run, notices = [], opts = {}) {
    if (signal.aborted) return;
    const result = saveWithLook(run, ctx);
    if (result.error) {
      noticeStrip.show(notices);
      if (run.source === 'gps') {
        unsavedGps = run;
        updateButtons();
        if (pendingShortRecordings.has(ctx.store)) showShortRecording(result.error);
        else announce(result.error, button('다시 저장', () => save(unsavedGps, [], opts)));
      } else announce(result.error);
      return;
    }
    unsavedGps = undefined;
    pendingShortRecordings.delete(ctx.store);
    // localStorage가 디스크에 쓰이기 전에 종료될 수 있어 저장 직후에는 서비스 파일을 남긴다.
    if (result.deleted) {
      if (opts.fromTrack) void discardTrack(opts.fromTrack);
      announce(RUN_DELETE.alreadyDeleted);
      return;
    }
    openRun(result.run, result.added ? '' : '이미 가져온 기록이에요', notices);
  }

  async function importing(work) {
    if (busy || signal.aborted) return;
    busy = true;
    updateButtons();
    announce('');
    try {
      const input = await work();
      save(buildRun({ ...input, ...(input.source === 'gpx' && { fastLimit: fastSpeedLimit(ctx.store, input.startedAt) }) }));
    } catch (error) {
      if (!signal.aborted) announce(error.message);
    } finally {
      if (!signal.aborted) {
        busy = false;
        updateButtons();
      }
    }
  }

  function parsed(name, text) {
    const result = parseRouteFile(name, text);
    if (!result.ok) throw new Error(result.message);
    return result;
  }

  function readFile(selected) {
    return importing(async () => {
      const result = await readRouteFile(selected);
      if (!result.ok) throw new Error(result.message);
      const { points, title, activity, runCadenceShare, utcOffsetMinutes } = result;
      const timestamp = points.find(point => Number.isFinite(point.t))?.t;
      const absoluteTime = Number.isFinite(timestamp) && (/\.gpx$/i.test(selected.name) || Math.abs(timestamp) >= 1e8);
      const startMs = absoluteTime ? timestamp * 1000 : (selected.lastModified || Date.now());
      return { source: 'gpx', startedAt: absoluteTime ? new Date(startMs).toISOString() : localIsoTime(startMs), title, points, activity, runCadenceShare, utcOffsetMinutes };
    });
  }

  function readSample(sample) {
    return importing(async () => {
      let text;
      try {
        const response = await fetch(new URL(sample.file, samplesUrl), { signal });
        if (!response.ok) throw new Error();
        text = await response.text();
      } catch {
        throw new Error('견본 기록을 열지 못했어요. 다시 시도해 주세요.');
      }
      const { points, activity, runCadenceShare } = parsed(sample.file, text);
      // 견본은 방금 끝난 달리기로: 시작 시각 = 지금 − 달린 시간(끝나는 시각이 미래가 되지 않게)
      const sampleDuration = prepareRoute(points).durationSec;
      const startedAt = localIsoTime(sampleStartMs(Date.now(), sampleDuration));
      return {
        source: 'sample', key: sample.id, title: sample.title, place: sample.place, startedAt,
        points, activity, runCadenceShare,
      };
    });
  }

  fetch(new URL('index.json', samplesUrl), { signal }).then(response => {
    if (!response.ok) throw new Error();
    return response.json();
  }).then(index => {
    if (signal.aborted) return;
    const unique = new Map();
    for (const sample of index) if (!unique.has(sample.id)) unique.set(sample.id, sample);
    samples.replaceChildren(...Array.from(unique.values(), sample => button(sample.title, () => readSample(sample))));
    updateButtons();
  }).catch(() => {
    if (!signal.aborted) samples.replaceChildren(h('p', { class: 'j4-caption' }, '견본 목록을 열지 못했어요.'));
  });

  const hint = h('p', { class: 'rn-item__sub' }, native.isNative() ? TRACK.phoneHint : TRACK.phoneHintWeb);
  const samplePicker = card(h('h3', {}, '견본 기록 고르기'), samples);
  // 워치 기록 가져오기(2026-12-11 첫 주 점검): 예전에는 가져오자마자 조용히 반영해서 결과 장면(처음↔지금·펫 만남·인증)이 안 떴다.
  // 이제 반영하지 않고 받아서, 새 기록이 하나면 그 기록 화면(맨 위 "성장에 반영하기" → 결과 장면)으로, 여럿이면 홈의 한 장 요약으로 보낸다.
  const watchControls = healthImportBody(ctx, { signal, actionLabel: TRACK.watchTitle, actionClass: compact ? 'sm' : 'block',
    apply: false, onImported: result => {
      if (signal.aborted || !ctx.store.get('app')?.onboarded || !result.ids?.length) return;
      if (result.ids.length > 1) { ctx.navigate('home'); return; }
      const record = (ctx.store.get('runs') ?? []).find(item => item.id === result.ids[0]);
      if (record) openRun(record, '');
    } });
  const watchButton = watchControls.find(control => control.tagName === 'BUTTON');
  const watchStatus = watchButton ? watchControls.at(-1) : null;
  const watchHelp = watchControls.filter(control => control !== watchButton && control !== watchStatus);
  const galaxyHint = !native.healthReadsHidden() && ageGate(ctx.store.get('profile')) !== 'under'
    ? h('p', { class: 'rn-item__sub', hidden: Boolean(watchButton) }, HEALTH_COPY.galaxyWatch) : null;
  if (watchButton && galaxyHint) {
    watchButton.addEventListener('click', () => { galaxyHint.hidden = false; }, { once: true });
  }
  const more = h('details', { class: compact ? 'j4-more' : 'rn-card j4-more' },
    h('summary', { class: compact ? 'rn-btn rn-btn--sm' : 'rn-item__title' }, TRACK.moreTitle,
      compact ? icon('chevron-down') : [' ', h('span', { class: 'rn-cap' }, TRACK.moreHint)]),
    h('div', { class: 'j4-stack j4-more-body' }, compact ? hint : null,
      compact && watchButton ? watchHelp : null, samplePicker,
      h('div', { class: 'rn-item__body j4-stack' }, h('h3', { class: 'rn-item__title' }, TRACK.fileTitle),
        h('p', { class: 'rn-item__sub' }, 'GPX와 CSV 파일을 읽을 수 있어요.'), file)));
  const regionSlot = h('div', { class: 'j4-region-slot' });
  void askRegionHere(ctx, signal, regionSlot);
  const startControls = [regionSlot, begin, recovery, beforeRun, noticeHome, recorderMessage];
  if (compact) {
    const watch = watchButton ?? button(TRACK.watchTitle, () => {
      ctx.ui.sheet({ title: TRACK.watchTitle, body: [...watchHelp, galaxyHint].filter(Boolean) });
    }, 'sm');
    if (!watchButton) watch.setAttribute('aria-haspopup', 'dialog');
    watch.classList.add('j4-watch-action');
    return h('div', { class: 'j4-stack j4-run-start j4-run-compact' }, startControls,
      h('div', { class: 'j4-run-secondary' }, watch, more), watchButton && galaxyHint, watchStatus, status);
  }
  const watch = card(watchButton ?? h('h2', { class: 'rn-item__title' }, TRACK.watchTitle),
    watchControls.filter(control => control !== watchButton), galaxyHint);
  return h('div', { class: 'j4-stack j4-run-start' },
    card(...startControls, hint), status, watch, more);
}

function routePrivacyMessage(route) {
  if (route?.allHidden && !route.hideAll) return '출발·도착을 가리고 나니 보이는 길이 없어요.';
  if (route?.adjusted) return `길이 짧아 가릴 범위를 줄였어요. 총 ${Math.round(route.hiddenM)}m를 가렸어요.`;
  return '';
}

export function runMapRoutes(run, prepared, hideEnds) {
  const route = visibleRoute(prepared, { hideEndsM: 0 });
  const shared = hideEnds ? shareRoute(run, prepared) : route;
  // 서버에 보낼 범위는 공유 설정과 상관없이 늘 길 전체를 약 1km 격자로 뭉갠 사각형이다(2026-11-29 2차, map-consent.js).
  return { route, shared, ...mapRequestPlan(route.pts) };
}

// 지도 받기 정책(설정 > 인증·달린 길 "지도 자료 받기"). 견본 기록은 내 위치가 아니라 받지 않는다.
function runMapPolicy(ctx, run) {
  if (run.source === 'sample') return 'off';
  return mapPolicy(ctx.store.get('settings'), { underFourteen: ageGate(ctx.store.get('profile')) === 'under' });
}

function todayMap({ route, requestPoints, coarsePoints }, ctx, signal, readPolicy, hideEnds, scene, sampleRoute, timedRoute, run) {
  const regionSlot = h('div', { class: 'j4-region-slot' });
  const canvas = h('canvas', { 'aria-label': sampleRoute ? '견본 길 지도' : '오늘 달린 길 지도', role: 'img' });
  const sceneBubble = h('div', { class: 'j4-scene-bubble', role: 'status' });
  const context = canvas.getContext('2d');
  const source = badge('지도 자료 확인 중');
  const message = h('p', { class: 'j4-caption', role: 'status' });
  const credit = h('small', { class: 'j4-caption', hidden: true }, creditOf(null));
  const mapButton = button('이 근처 지도 받기', toggleMapRequest, 'sm');
  const consentHint = h('p', { class: 'j4-caption' }, mapConsent);
  const consent = h('div', { class: 'j4-map-consent', hidden: true }, mapButton, consentHint);
  // 처음 한 번 묻는 칸(2026-11-29). 받기 → 다음부터 자동, 나중에 → 단추만 남기고 다시 묻지 않는다.
  const ask = h('div', { class: 'j4-map-ask', hidden: true, role: 'group', 'aria-label': RELEASE_COPY.mapAskTitle },
    h('h3', { class: 'rn-item__title' }, RELEASE_COPY.mapAskTitle),
    ...RELEASE_COPY.mapAskLines.map(line => h('p', { class: 'j4-caption' }, line)),
    h('div', { class: 'j4-actions' },
      button(RELEASE_COPY.mapAskYes, () => answerAsk('auto'), 'sm primary'),
      button(RELEASE_COPY.mapAskLater, () => answerAsk('manual'), 'sm')));
  // 정책은 쓸 때마다 저장값에서 다시 읽는다(다른 화면·창에서 끄면 바로 따른다, Codex 검토 11-29).
  let policy = readPolicy();
  let lastResult = null;
  const unwatchPolicy = ctx.store.subscribe?.('settings', () => {
    policy = readPolicy();
    if (!canFetchByButton(policy) && download) {
      download.abort();
      download = null;
      source.textContent = mapLabels.none;
      message.textContent = localMessage;
    }
    if (lastResult) showControls(lastResult);
  });
  signal.addEventListener('abort', () => unwatchPolicy?.(), { once: true });
  const pointers = new Map();
  let w = 0;
  let height = 0;
  let dpr = 1;
  let view;
  let map;
  let sprite;
  let bg;   // 미리 그린 지도 배경 { key, canvas }
  let download;
  let localMessage = '';
  let animationFrame;
  let mapStartedAt;
  let introStartedAt;
  let introProgress = 1;
  let mapOpacity = 1;
  let leaveMap;

  // 상점에서 산 지도 모습을 골랐으면 오늘의 훈련 지도에도 같이 쓴다. 안 골랐으면 지금 모습 그대로.
  const chosenTheme = watchMapTheme(ctx.store, signal, () => playback.redraw());

  function draw(t, playing, holding) {
    if (!context || !view || signal.aborted) return;
    try {
      const reveal = introProgress < 1;
      const distance = playbackDistance(route, reveal ? introProgress : t);
      const { bearingDeg } = pointAt(route, distance);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 배경(땅·지도·지명)은 화면·지도·모습이 바뀔 때만 다시 그리고, 재생 중에는 길·러너만 새로 그린다(남은 문제 ④)
      const theme = chosenTheme() ?? (canvas.closest('[data-theme="night"]') ? 'game' : document.documentElement.dataset.style === 'sport' ? 'sport' : 'light');
      const bgKey = [view, map, theme, mapOpacity, w, height, dpr];
      if (!bg || bg.key.some((value, i) => value !== bgKey[i])) {
        const layer = bg?.canvas ?? document.createElement('canvas');
        layer.width = Math.max(1, Math.round(w * dpr)); layer.height = Math.max(1, Math.round(height * dpr));
        const lc = layer.getContext('2d');
        lc.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawScene(lc, { w, h: height, view, map, theme, route: null,
          options: { frame: false, compass: false, scaleBar: false, credit: false, km: false, mapOpacity } });
        bg = { key: bgKey, canvas: layer };
      }
      context.drawImage(bg.canvas, 0, 0, w, height);
      drawScene(context, {
        w, h: height, view, map, theme, route, progressM: distance,
        character: { img: sprite, heightPx: 72, flip: Math.sin(bearingDeg * Math.PI / 180) < 0,
          bob: playing && !holding && !reducedMotion() ? (t * 32) % 1 : 0,
          phase: playing && !holding && !reducedMotion() ? (t * 12.8) % 1 : 0 },
        options: { frame: false, showKmNumbers: playing, reveal, mapOpacity, background: 'skip' },
      });
    } catch (error) {
      closeMap();
      throw error;
    }
  }

  const finishIntro = () => {
    introStartedAt = undefined;
    introProgress = 1;
  };
  const playback = createPlayback({
    draw, speeds: [1, 2, 4], onPlay: finishIntro, signal,
    // 시간 표시는 견본 길뿐 아니라 시간이 든 모든 길(GPX·위치 기록·견본 기록)에서 달린 시간으로 보인다(없으면 재생 길이 8초가 보였다).
    clock: (sampleRoute ?? timedRoute) && {
      duration: (sampleRoute ?? timedRoute).durationSec,
      elapsed: progress => timeAt((sampleRoute ?? timedRoute).pts, playbackDistance(route, progress)),
    },
    sceneAt: scene ? scene.distanceM / route.totalM : undefined,
    onScene(state) {
      sceneBubble.classList.toggle('is-label', state === 'end');
      sceneBubble.textContent = state === 'line' ? sceneLines[scene.label] : state === 'end' ? scene?.label ?? '' : '';
    },
  });
  function animateMap(now) {
    animationFrame = undefined;
    if (signal.aborted) return;
    if (introStartedAt !== undefined) {
      introProgress = reducedMotion() ? 1 : Math.min(1, (now - introStartedAt) / 1000);
      if (introProgress === 1) finishIntro();
    }
    if (mapStartedAt !== undefined) {
      mapOpacity = reducedMotion() ? 1 : Math.min(1, (now - mapStartedAt) / 300);
      if (mapOpacity === 1) mapStartedAt = undefined;
    }
    playback.redraw();
    scheduleMapFrame();
  }
  function scheduleMapFrame() {
    if (animationFrame === undefined && (introStartedAt !== undefined || mapStartedAt !== undefined)) {
      animationFrame = requestAnimationFrame(animateMap);
    }
  }
  function fit() {
    if (!w || !height) return;
    view = fitView(route.pts, w, height, Math.min(84, w * 0.23, height * 0.24));
    playback.redraw();
  }

  function size() {
    const newW = canvas.clientWidth;
    const newH = canvas.clientHeight;
    if (!newW || !newH) return;
    if (w === newW && height === newH && dpr === Math.min(window.devicePixelRatio || 1, 2)) return;
    if (!w && !reducedMotion()) {
      introStartedAt = performance.now();
      introProgress = 0;
      scheduleMapFrame();
    }
    w = newW;
    height = newH;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(height * dpr);
    fit();
  }

  function pointer(event) {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * w / box.width, y: (event.clientY - box.top) * height / box.height };
  }

  canvas.addEventListener('pointerdown', event => {
    if (!view || event.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, pointer(event));
  }, { signal });
  canvas.addEventListener('pointermove', event => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = pointer(event);
    const other = Array.from(pointers.entries()).find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, after);
    if (other) {
      const previousGap = Math.hypot(before.x - other.x, before.y - other.y);
      const gap = Math.hypot(after.x - other.x, after.y - other.y);
      if (previousGap > 0 && gap > 0) view = zoomView(view, gap / previousGap, (before.x + other.x) / 2, (before.y + other.y) / 2, w, height);
    }
    const weight = other ? 0.5 : 1;
    view = panView(view, (after.x - before.x) * weight, (after.y - before.y) * weight);
    playback.redraw();
  }, { signal });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, ({ pointerId }) => pointers.delete(pointerId), { signal });
  }
  function zoom(factor, x = w / 2, y = height / 2) {
    if (!view) return;
    view = zoomView(view, factor, x, y, w, height);
    playback.redraw();
  }

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    const { x, y } = pointer(event);
    zoom(Math.exp(-Math.max(-400, Math.min(400, delta)) * 0.002), x, y);
  }, { signal, passive: false });
  function zoomButton(label, symbol, factor) {
    const control = button(symbol, () => zoom(factor), 'icon circle');
    control.setAttribute('aria-label', label);
    return control;
  }

  const expandMap = button('크게 보기', openMap, 'sm');
  expandMap.classList.add('j4-map-expand');
  expandMap.setAttribute('aria-haspopup', 'dialog');
  const exitMap = actionIcon('close', '큰 지도 닫기', closeMap);
  exitMap.classList.add('j4-map-exit');
  const mapArea = h('div', { class: 'j4-map' }, canvas, expandMap, exitMap, sceneBubble,
    h('div', { class: 'j4-map-controls' },
      h('div', { class: 'j4-actions' }, zoomButton('지도 확대', '+', 1.35), zoomButton('지도 축소', '−', 1 / 1.35)),
      button('길 전체 보기', fit, 'sm')),
    h('div', { class: 'j4-map-play' }, playback.speedGroup, playback.play));
  const mapDialog = h('dialog', { class: 'j4-map-fullscreen', 'aria-label': '오늘 달린 길 크게 보기' });
  const mapSlot = h('div', { class: 'j4-map-slot' }, mapArea, mapDialog);
  mapDialog.addEventListener('close', () => {
    if (!mapDialog.open) closeMap();
  });

  function openMap() {
    if (signal.aborted || mapDialog.open) return;
    try {
      leaveMap = enterImmersive(ctx, signal, () => {
        mapDialog.append(mapArea);
        mapDialog.showModal();
        exitMap.focus();
      });
      size();
    } catch {
      closeMap();
      message.textContent = '지도를 크게 열지 못했어요. 다시 시도해 주세요.';
    }
  }

  function closeMap() {
    const leave = leaveMap;
    leaveMap = undefined;
    try {
      if (mapDialog.open) mapDialog.close();
      if (mapArea.parentNode === mapDialog) mapSlot.prepend(mapArea);
    } finally {
      leave?.();
    }
    if (leave && !signal.aborted) expandMap.focus({ preventScroll: true });
  }

  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  signal.addEventListener('abort', () => {
    closeMap();
    resize.disconnect();
    if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
    download?.abort();
    for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
  }, { once: true });
  runnerSprite(ctx).then(image => {
    if (signal.aborted) return;
    sprite = image;
    playback.redraw();
  });
  function showMap({ map: data, source: mapSource, message: text }) {
    if (data && data !== map && !reducedMotion()) {
      mapStartedAt = performance.now();
      mapOpacity = 0;
      scheduleMapFrame();
    }
    map = data;
    source.textContent = mapLabels[mapSource];
    source.dataset.detail = map?.detail ?? '';
    if (map?.detail && mapDetailLabels[map.detail]) source.title = `${mapLabels[mapSource]} · ${mapDetailLabels[map.detail]}`;
    credit.textContent = creditOf(map);
    credit.hidden = !map;
    message.textContent = text;
    playback.redraw();
  }

  function answerAsk(choice) {
    if (signal.aborted) return;
    setMapPolicy(ctx.store, choice);
    policy = readPolicy();
    ask.hidden = true;
    if (choice === 'auto') startMapRequest();
    else showControls(lastResult);
  }

  // 단추·안내를 정책과 마지막 결과에 맞춘다. 지도가 있거나 받을 범위가 없으면(no-route·too-wide) 아무것도 띄우지 않는다.
  function showControls(result) {
    const missing = !result?.map && (result?.reason === 'needs-consent' || result?.reason === 'failed');
    ask.hidden = !(missing && policy === 'ask' && result.reason === 'needs-consent');
    consent.hidden = !missing || policy === 'off' || !ask.hidden;
    consentHint.textContent = policy === 'auto' ? RELEASE_COPY.mapAutoHint : mapConsent;
    mapButton.textContent = result?.reason === 'failed' ? RELEASE_COPY.mapRetry : '이 근처 지도 받기';
  }

  function startMapRequest() {
    policy = readPolicy();
    if (!download && policy === 'auto') toggleMapRequest();
  }

  async function toggleMapRequest() {
    // 'ask'에서는 받기 단추가 숨어 있다. 묻는 칸에서 "지도 받기"를 고르기 전에는 요청을 보내지 않는다.
    policy = readPolicy();
    if (signal.aborted || !canFetchByButton(policy)) return;
    if (download) {
      download.abort();
      download = null;
      mapButton.textContent = '이 근처 지도 받기';
      source.textContent = mapLabels.none;
      message.textContent = `지도 받기를 취소했어요. ${localMessage}`;
      return;
    }
    const request = new AbortController();
    download = request;
    source.textContent = '지도 자료 받는 중';
    message.textContent = '지도 자료를 받고 있어요.';
    mapButton.textContent = '지도 받기 취소';
    consent.hidden = false;
    ask.hidden = true;
    const result = await maps.getMapFor(requestPoints, { allowNetwork: true, coarsePoints, signal: request.signal });
    if (download !== request || request.signal.aborted || signal.aborted) return;
    download = null;
    lastResult = result;
    showControls(result);
    showMap(result);
  }

  maps.getMapFor(requestPoints, { coarsePoints, signal }).then(result => {
    if (signal.aborted) return;
    localMessage = result.message;
    lastResult = result;
    showControls(result);
    showMap(result);
    // 받기를 고른 사람은 지도가 없을 때 알아서 받는다
    if (shouldAutoFetch(policy, result)) startMapRequest();
    // 권역 지도(2026-12-07): 지도가 없고 이 길의 권역을 받을 수 있으면 한 번 권하고, 받으면 다시 그린다
    if (!sampleRoute) regionOffer(ctx, run, result, regionSlot, () => maps.getMapFor(requestPoints, { coarsePoints, signal }).then(next => {
      if (signal.aborted) return;
      lastResult = next;
      showControls(next);
      showMap(next);
    }));
  });

  return {
    mapSlot,
    tools: h('div', { class: 'j4-stack' },
      h('div', { class: 'j4-playback j4-map-slider' }, playback.slider, playback.time),
      card(h('div', { class: 'j4-map-meta' }, source, credit),
        hideEnds && h('p', { class: 'j4-caption' }, sharePrivacyNotice), message, regionSlot, ask, consent)),
    pause: playback.pause,
  };
}

function metric(label, value, unit, hero = false) {
  return h('div', { class: `rn-metric${hero ? ' rn-metric--hero' : ''}` },
    h('span', { class: 'rn-metric__label' }, label),
    h('span', { class: 'rn-metric__value' }, value, unit && h('span', { class: 'rn-metric__unit' }, unit)));
}

function movingRoute(run, prepared, timing) {
  if (!(prepared.durationSec > 0) || !(timing.stops.length || timing.fastSegments?.length)) return prepared;
  return { ...prepared, durationSec: timing.movingSec, pts: movingPoints(run, prepared, timing) };
}

function runStats(prepared, timing, displayRoute, totalM) {
  const distanceScale = prepared.totalM > 0 ? totalM / prepared.totalM : 0;
  const timesKnown = prepared.durationSec > 0;
  const duration = timesKnown ? (timing.movingSec ?? prepared.durationSec) : null;
  return computeStats({
    pts: displayRoute.pts.map(point => ({
      ...point, d: point.d * distanceScale,
      t: displayRoute !== prepared ? point.t : timesKnown ? point.t * duration / prepared.durationSec : null,
    })),
    totalM, durationSec: duration,
  });
}

// Keep the prior label for each record so reopening it or changing share settings doesn't reshuffle it.
const sceneMemory = new WeakMap();
function savedScene(run, prepared, stats, store, visible) {
  const state = store.get('scenes') ?? sceneMemory.get(store) ?? {};
  const byRun = state.byRun ?? {};
  const known = Object.hasOwn(byRun, run.id);
  const lastLabel = known ? byRun[run.id] : state.lastLabel ?? null;
  const options = { lastLabel, hasElevation: prepared.elevGainM != null };
  const scene = pickScene(stats, prepared, { ...options, visible });
  if (!known && scene) {
    const next = { lastLabel: scene.label, byRun: { ...byRun, [run.id]: lastLabel } };
    sceneMemory.set(store, next);
    store.set?.('scenes', next);
  }
  return { scene, options };
}

function runRecord(run, stats, timing, distanceM, short) {
  const avg = distanceM > 0 && Number.isFinite(timing.movingSec) ? timing.movingSec * 1000 / distanceM : null;
  const splits = stats && !short ? paceBars(stats.splits) : [];
  const distanceLine = runDistanceLine(run, distanceM);
  const inMeters = short && distanceM < 1000;
  const metrics = h('article', { class: 'j4-record' },
      h('div', { class: 'j4-actions' }, badge(sourceLabels[run.source] || '달리기 기록', 'accent'),
        run.place && badge(run.place)),
      h('h2', { class: 'rn-h2' }, run.title || '달리기 기록'),
      h('div', {}, metric('거리', inMeters ? Math.round(distanceM) : formatKm(distanceM), inMeters ? 'm' : 'km', true),
        distanceLine && h('p', { class: 'j4-caption' }, distanceLine)),
      h('div', { class: 'rn-metrics j4-metrics' }, metric('시간', recordDuration(timing.movingSec)),
        metric('평균 페이스', short ? '—' : formatPace(avg), !short && avg !== null && '/km'), metric('날짜', dateText(run))),
      timing.stoppedSec > 0 && h('p', { class: 'j4-caption' }, TRACK.stoppedTime(recordDuration(timing.elapsedSec), recordDuration(timing.stoppedSec))),
      timing.fastSec > 0 && h('p', { class: 'j4-caption' }, fastRemovalText(timing)),
      timing.stoppedSec > 0 && timing.recomputed && h('p', { class: 'j4-caption' }, TRACK.recalculatedTime),
      run.activity === 'walk' && h('p', { class: 'j4-caption' }, walkingMessage),
      !stats && note(noRoute));
  const pace = splits.length > 0 && card(h('h2', { class: 'rn-h3' }, 'km별 페이스'),
      h('ul', { class: 'j4-splits' }, splits.map(({ label, pace, ratio, best }) =>
        h('li', { class: 'j4-split' }, h('span', {}, label),
          h('span', { class: 'j4-split-track', 'aria-hidden': 'true' },
            h('i', { class: best ? 'is-best' : '', style: { width: `${ratio * 100}%` } })),
          h('span', { class: 'rn-num', 'aria-label': best ? `${pace}, 가장 빠른 구간` : null }, pace)))));
  return { metrics, pace };
}

function runDistanceLine(run, distanceM = run.distanceM) {
  const comparison = describeDistance(distanceM);
  const day = recordDay(run);
  const today = !day || day === kstDay(new Date()) ? '오늘 ' : '';   // 지난 날 기록에 "오늘"을 쓰지 않는다(2026-12-11)
  return comparison && `${today}${formatKm(distanceM).replace(/\.?0+$/, '')}km는 ${josa(comparison, '이에요/예요')}`;
}

function applyLocalRun(ctx, runId) {
  const runs = ctx.store.get('runs') ?? [];
  const run = runs.find(entry => entry.id === runId);
  if (!isWaitingRun(run, ctx.store.get('settings'))) return null;
  const body = ctx.store.get('body') || undefined;
  const result = lite.applyRun(body, run, runs);
  const character = ctx.store.get('character');
  const from = character?.stage ?? lite.stageOf(body ?? {});
  const to = lite.stageOf(result.body);
  const stageUp = to > from ? { from, to } : null;
  const sweat = Math.max(5, Math.round((run.durationSec || 0) / 60 * 0.8));
  const wallet = ctx.store.get('wallet') ?? { sweat: 0, materials: {} };
  ctx.store.set('body', result.body);
  if (character) ctx.store.set('character', { ...character, stage: to });
  const appliedAt = events.appliedStamp(ctx.store);   // 행사 판정의 반영 시각(A16 2-4)
  ctx.store.set('runs', runs.map(entry => entry.id === runId ? { ...entry, applied: true, appliedAt: entry.appliedAt ?? appliedAt } : entry));
  ctx.store.set('wallet', { ...wallet, sweat: (wallet.sweat ?? 0) + sweat });
  ctx.store.set('history', [...(ctx.store.get('history') ?? []), {
    at: run.startedAt, runId, gains: result.gains, stageUp, km: (run.distanceM || 0) / 1000,
  }]);
  let eventsDone = [];
  try { eventsDone = (events.sync(ctx.store).added ?? []).filter(entry => entry.from === 'event'); } catch (error) { console.warn('[events]', error); }   // 반영 뒤 행사 판정 → 선물함
  return { ...result, stageUp, sweat, eventsDone };
}

function growthCard(run, ctx, signal, share, pauseMap) {
  const content = h('div', { class: 'j4-stack', 'aria-live': 'polite', tabindex: '-1' });
  const grow = button('성장 화면으로', () => ctx.navigate('growth'), 'block');
  const certify = button([icon('camera'), TRACK.shareRun], share, 'primary lg block');
  function gift(options) {
    const box = ctx.giftCard?.(options);
    const receive = box?.querySelector('button');
    if (receive?.textContent === GIFT.receive) receive.classList.remove('rn-btn--primary');
    return box;
  }
  const title = h('h2', { class: 'rn-h3' }, '오늘의 성장');
  function showBaseline() {
    title.textContent = GROWTH.pastTitle;
    content.replaceChildren(h('p', {}, GROWTH.pastBaseline));
  }
  function alreadyApplied() {
    // 얼마나 올랐는지 한 줄로: 반영할 때 기록해 둔 값을 그대로 보여 준다(새 계산 없음, 2026-12-07 점검 N2)
    const ids = [run.id, ...(run.mergedFrom ?? []).map(record => record.id)];
    const entry = (ctx.store.get('history') ?? []).find(item => ids.includes(item?.runId));
    const gained = gainsLine(entry?.gains, ctx.labels?.STATS ?? STATS);
    content.replaceChildren(...cleanKids(h('p', {}, '이미 반영했어요'),
      gained && h('p', { class: 'j4-caption', 'data-gain-line': 'true' }, `오른 능력치 · ${gained}`), gift(), certify, grow));
  }
  const apply = button('성장에 반영하기', async () => {
    apply.disabled = true;
    error.textContent = '';
    try {
      const recent = (ctx.store.get('runs') ?? []).filter(record => (record.applied || record.past === true) && record.id !== run.id);
      const preview = checkRunQuietly(ctx, run, recent);
      const firstGoalBefore = ctx.store.get('goals')?.firstMetWeek;
      const result = ctx.applyRun ? await ctx.applyRun(run.id) : applyLocalRun(ctx, run.id);
      if (result?.stageUp) updateSavedLook(ctx.store, run);
      if (signal.aborted) return;
      if (!result) return alreadyApplied();
      if (result.pending) throw new Error('Growth is pending');
      const settings = ctx.store.get('settings');
      const summary = growthSummary(result, {
        stats: ctx.labels?.STATS ?? STATS,
        bodyChangeVisible: settings?.bodyChangeVisible !== false && !ctx.store.get('appearance')?.lockStage,
        preview, settings, run, useRunExclusion: Boolean(ctx.applyRun),
        recordSaved: ctx.store.get('runs')?.some(record => record.id === run.id),
        joinedAt: ctx.store.get('profile')?.joinedAt,
      });
      if (summary.baselineOnly) {
        showBaseline();
        pauseMap?.();
        showGrowthMoment({ ctx, result, summary, runId: run.id, signal, returnFocus: content });
        return;
      }
      const gains = summary.gains.map(({ stat, label, value }) => h('li', { class: 'j4-gain', 'data-stat': stat },
        h('span', { class: 'rn-stat__icon' }, icon('stat-' + stat)), h('b', {}, label), h('strong', { class: 'rn-gain' }, value)));
      summary.activityLine = run.activity === 'walk' ? walkingMessage : '';
      const prominent = summary.notices.filter(({ level }) => level >= 2);
      const meeting = !firstGoalBefore && ctx.store.get('goals')?.firstMetWeek && result.petQueue?.find(entry => entry.kind === 'basic');
      content.replaceChildren(...cleanKids(
        ...prominent.map(noticeText), growthBatteryLine(summary),
        summary.timeLine && h('p', { class: 'j4-caption', 'data-time-reward': 'true' }, summary.timeLine),
        summary.collectionLine && note(summary.collectionLine),
        summary.bondLine && note('♥ ' + summary.bondLine),
        summary.capSaved && h('p', { class: 'j4-caption' }, summary.capSaved),
        gains.length ? h('ul', {}, gains) : h('p', {}, '이번 기록에서 오른 능력치가 없어요.'),
        ...summary.reasons.map(text => h('p', { class: 'j4-caption' }, text)),
        summary.capMessage && h('p', { class: 'j4-caption' }, summary.capMessage),
        summary.exclusionLine && h('p', { class: 'j4-caption' }, summary.exclusionLine),
        summary.stage ? note(summary.stage) : h('span', { hidden: true }),
        badge([icon('sweat'), `땀방울 +${summary.sweat}`], 'accent'),
        gift({ weekFull: Boolean(result.giftWeekFull) }),
        meeting ? null : ctx.pets?.card?.() ?? null,   // 첫 주 만남: 돌아오는 길에 친구가 기다려요(7차). 결과를 닫자마자 만남 창이 열리면 두 번 보이지 않게 뺀다(2026-12-11)
        certify, grow,
        ...summary.notices.filter(({ level }) => level === 1).map(noticeText)));
      pauseMap?.();
      showGrowthMoment({ ctx, result, summary, runId: run.id, distanceM: run.distanceM, signal, returnFocus: certify, petCard: !meeting, onClose: () => {
        if (meeting && ctx.pets?.queue().some(entry => entry.key === meeting.key)) ctx.pets.openMeet(meeting);
      } });
    } catch {
      if (!signal.aborted) {
        if (apply.isConnected) {
          error.textContent = '성장에 반영하지 못했어요. 기록은 그대로 있어요. 다시 시도해 주세요.';
          apply.disabled = false;
        } else {
          error.textContent = '성장 결과 화면을 열지 못했어요. 다시 시도해 주세요.';
          content.append(error);
        }
      }
    }
  }, 'primary lg block');
  const error = h('p', { class: 'j4-caption', role: 'status' });
  if (isSampleRun(run)) content.append(badge('견본'), h('p', { class: 'j4-caption' }, '성장에는 반영하지 않아요. 내 달리기로 해 보세요.'));
  else if (growthCategory(run, ctx.store.get('settings')) === 'short') {
    content.append(h('p', { class: 'j4-caption' }, TRACK.shortNoGrowth));
  } else if (isPastRun(run)) showBaseline();
  else if (run.applied) alreadyApplied();
  else {
    const day = recordDay(run);
    const [, month, date] = day?.split('-') ?? [];
    const when = day === kstDay(new Date()) ? TRACK.today : day ? TRACK.runDate(Number(month), Number(date)) : dateText(run);
    const log = TRACK.growthRun(when, formatKm(run.distanceM), recordDuration(runTiming(run, ctx.store.get('settings')).movingSec));
    content.append(h('p', {}, log), h('p', { class: 'j4-caption' }, TRACK.growthReady), apply, error);
  }
  return card(title, content);
}

function otherRuns(runs, run, ctx) {
  if (!runs.length) return null;
  const settings = ctx.store.get('settings');
  return section('다른 기록', card(h('ul', { class: 'j4-other' }, runs.slice(0, 5).map(record => {
    const distanceM = runDisplayDistanceM(record, displayRunTiming(record, ctx.store));
    const distance = distanceM < 1000 && isTooShortRun(record, settings) ? `${Math.round(distanceM)} m` : `${formatKm(distanceM)} km`;
    const item = button([
      h('span', {}, h('b', {}, record.title || '달리기 기록'), h('small', {}, dateText(record)), isSampleRun(record) ? badge('견본') : null),
      h('span', { class: 'rn-num' }, distance),
    ], () => ctx.navigate('run', { runId: record.id }), 'block');
    if (run.id === record.id) item.setAttribute('aria-current', 'true');
    return h('li', {}, item);
  }))));
}

const importNotices = new WeakMap();

function runHeading(ctx) {
  return heading('달리기', actionIcon('back', '뒤로 가기', () => ctx.back ? ctx.back() : ctx.navigate('home')));
}

function runScreen(ctx, signal, runs, run, prepared, isSampleRoute) {
  function openRun(record, message, notices) {
    if (message || notices?.length) importNotices.set(ctx.store, { id: record.id, message, notices });
    ctx.navigate('run', { runId: record.id });
  }

  const top = runHeading(ctx);
  const start = importPanel(ctx, signal, openRun, Boolean(run));
  if (!run) return h('div', { class: 'j4-page j4-stack' }, top, start);

  const hasRoute = prepared.ok && prepared.totalM > 0;
  const settings = ctx.store.get('settings');
  const hideEnds = settings?.hideRouteEnds !== false;
  const timing = displayRunTiming(run, ctx.store);
  const displayRoute = timing.fastSegments?.length ? prepared : movingRoute(run, prepared, timing);
  const distanceRoute = runDistanceRoute(run, timing, prepared);
  const distanceM = runDisplayDistanceM(run, timing, distanceRoute);
  const splitRoute = distanceRoute === prepared && !timing.fastSegments?.length ? displayRoute : movingRoute(run, distanceRoute, timing);
  const stats = isSampleRoute ? computeStats(prepared) : hasRoute ? runStats(distanceRoute, timing, splitRoute, distanceM) : null;
  const share = () => ctx.navigate('share', { runId: run.id });
  const waiting = isWaitingRun(run, settings);
  const shareButton = button([icon('camera'), TRACK.shareRun], share, 'lg block');
  const mapRoutes = hasRoute ? runMapRoutes(run, prepared, hideEnds) : null;
  const moment = stats ? savedScene(run, prepared, stats, ctx.store, mapRoutes.shared).scene : null;
  const mapSlot = mapRoutes && h('div', { style: { display: 'contents' } });
  const mapTools = mapRoutes && h('div', { style: { display: 'contents' } });
  let scene, sceneLifetime;
  const syncScene = () => {
    if (!mapRoutes || signal.aborted) return;
    if (liveRun.active) {
      if (!scene) return;
      sceneLifetime?.abort();
      sceneLifetime = scene = null;
      mapSlot.replaceChildren();
      mapTools.replaceChildren();
    } else if (!scene) {
      sceneLifetime = new AbortController();
      scene = todayMap(mapRoutes, ctx, sceneLifetime.signal, () => runMapPolicy(ctx, run), hideEnds, moment,
        isSampleRoute ? prepared : null, !isSampleRoute && prepared.durationSec > 0 ? displayRoute : null, run);
      mapSlot.replaceChildren(scene.mapSlot);
      mapTools.replaceChildren(scene.tools);
    }
  };
  const unwatchScene = trackRecorder(ctx).onUpdate(syncScene);
  signal.addEventListener('abort', () => { unwatchScene(); sceneLifetime?.abort(); }, { once: true });
  syncScene();
  const notice = importNotices.get(ctx.store);
  importNotices.delete(ctx.store);
  const finishedNotices = notice?.id === run.id && notice.notices?.length ? recordingNoticeStrip(signal) : null;
  finishedNotices?.show(notice.notices);

  const deleteButton = button(RUN_DELETE.open, () => {
    const close = confirmRunDeletion(ctx, run.id, () => ctx.navigate('run', {}, { replace: true }));
    signal.addEventListener('abort', close, { once: true });
  }, 'sm');
  deleteButton.setAttribute('aria-haspopup', 'dialog');
  const record = runRecord(run, stats, timing, distanceM, isTooShortRun(run, settings));
  const growth = growthCard(run, ctx, signal, share, () => scene?.pause());
  // 지난 날 기록을 열었는데 "오늘의 훈련"이라고 쓰면 오늘 기록처럼 보인다: 오늘이 아니면 그 날짜를 제목에 쓴다(2026-12-07 점검 문제 6).
  const trainingDay = recordDay(run);
  const [, trainingMonth, trainingDate] = trainingDay?.split('-') ?? [];
  const trainingTitle = !trainingDay || trainingDay === kstDay(new Date()) ? TRACK.trainingToday
    : TRACK.trainingOn(Number(trainingMonth), Number(trainingDate));
  const training = h('div', { class: 'j4-page' },
    waiting ? h('div', { class: 'j4-run-body j4-growth-ready' }, growth) : null,
    h('h2', { class: 'rn-h3 j4-training-title' }, trainingTitle),
    mapSlot,
    h('div', { class: `j4-run-body j4-stack${mapRoutes ? ' has-map' : ''}` },
      isSampleRoute && h('p', { class: 'j4-actions j4-caption' }, badge('견본 길'), sampleRouteNotice),
      finishedNotices?.element, record.metrics,
      notice?.id === run.id && notice.message && h('div', { role: 'status' }, note(notice.message)),
      mapTools,
      record.pace,
      waiting ? null : growth,
      shareButton,
      otherRuns(runs, run, ctx),
      deleteButton));
  return h('div', { class: 'j4-page j4-stack' }, top, waiting && ctx.params?.runId ? [training, start] : [start, training]);
}

function switchRow(text, checked, change) {
  const input = h('input', { class: 'rn-switch', type: 'checkbox', role: 'switch', checked, onchange: change });
  const label = h('span', {}, text);
  return { input, label, row: h('label', { class: 'j4-option' }, label, input) };
}

const formats = {
  png: { kind: '이미지', encode: exportPng },
  video: { kind: '영상', encode: exportVideo },
  gif: { kind: 'GIF', encode: exportGif },
  sticker: { kind: CARD.stickerKind, encode: exportSticker },
};

function fileSize(bytes) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function logCard(store, run, kind, now = new Date()) {
  const record = { id: `card-${crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')}`,
    runId: run.id, at: now.toISOString(), utcOffsetMinutes: -now.getTimezoneOffset(), kind };
  const day = value => recordDay({ startedAt: value.at, utcOffsetMinutes: value.utcOffsetMinutes });
  const save = draft => {
    const certs = draft.get('certs') ?? [];
    if (certs.some(cert => cert.runId === run.id && cert.kind === kind && day(cert) === day(record))) return;
    draft.set('cards', [...(draft.get('cards') ?? []), record]);
    draft.set('certs', [...certs, record]);
  };
  if (store.transaction) store.transaction(save);
  else save(store);
}

const destinations = { story: '스토리 9:16', feed: '피드 4:5', square: '정사각 1:1' };

async function readSharePhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = 2160 / Math.max(bitmap.width, bitmap.height);
  if (k >= 1) return bitmap;
  try {
    const canvas = h('canvas', {
      width: Math.max(1, Math.round(bitmap.width * k)), height: Math.max(1, Math.round(bitmap.height * k)),
    });
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

// 앱을 열어 둔 동안 기록마다 제목과 사진을 기억한다.
const shareDrafts = new Map();

function shareBack(ctx, run) {
  const previous = ctx.previousHash?.split('?')[0].replace(/^#\/?/, '');
  const canGoBack = ctx.back && previous && previous !== 'share';
  const from = canGoBack ? previous : ctx.params?.from === 'records' ? 'records' : 'run';
  const label = from === 'records' ? SHARE.closeRecords : from === 'run' ? SHARE.closeRun : SHARE.closePrevious;
  return actionIcon('back', label, () => {
    if (canGoBack) ctx.back();
    else ctx.navigate(from, from === 'run' ? { runId: run.id } : {}, { replace: true });
  });
}

function shareScreen(run, ctx, signal, leaveImmersive, prepared, isSampleRoute) {
  const draft = shareDrafts.get(run.id);
  const back = shareBack(ctx, run);
  const hasRoute = prepared.ok && prepared.totalM > 0;
  const defaultHideEnds = ctx.store.get('settings')?.hideRouteEnds !== false;
  const mapPlan = hasRoute ? runMapRoutes(run, prepared, defaultHideEnds) : null;
  let autoFetch = null;
  const autoFetchOnce = () => autoFetch ??= maps.getMapFor(mapPlan.requestPoints,
    { allowNetwork: true, coarsePoints: mapPlan.coarsePoints, signal });
  const canvas = h('canvas', { width: 1, height: 1, role: 'img', 'aria-label': SHARE.preview });
  const dragSurface = h('div', { class: 'j4-preview-drag', hidden: true, 'aria-hidden': 'true' });
  const canvasWrap = h('div', { class: 'j4-preview-canvas' }, canvas, dragSurface);
  const context = canvas.getContext('2d');
  const frames = createShareFrameRenderer();
  const runnerNotice = h('p', { class: 'j4-caption', role: 'status', hidden: true }, SHARE.runnerLoading);
  const stickerOptions = Object.entries(SHARE.stickers).map(([tone, label]) => {
    const sample = h('span', {});
    const control = h('button', { type: 'button', class: 'j4-sticker', 'data-tone': tone,
      onclick: () => chooseStickerTone(tone) }, sample, h('span', {}, label));
    return { tone, control, sample };
  });
  const stickerPreviews = h('div', { class: 'j4-stickers', role: 'group', 'aria-label': SHARE.lettering, hidden: true },
    stickerOptions.map(({ control }) => control));
  const title = h('input', {
    id: 'j4-share-title', type: 'text', class: 'j4-input', maxlength: 24,
    value: draft?.title ?? '', autocomplete: 'off', oninput: changed,
  });
  const titleRemaining = h('span', { class: 'j4-caption', id: 'j4-title-remaining' });
  title.setAttribute('aria-describedby', titleRemaining.id);
  const hideTitle = switchRow(SHARE.hideTitle, draft?.hideTitle ?? false, changed);
  const photoInput = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: choosePhoto });
  const photoMessage = h('p', { class: 'j4-caption', role: 'status' });
  const photoButton = h('button', { type: 'button', class: 'rn-chip', onclick: togglePhoto }, SHARE.addPhoto);
  const ends = switchRow('출발·도착 가리기', defaultHideEnds, routeChanged);
  // 만 14세 미만은 내 달린 길을 공유하지 않는다(길 전체 가리기를 켜 두고 끌 수 없다). 견본 길은 내 위치가 아니라 그대로 쓴다.
  const underage = ageGate(ctx.store.get('profile')) === 'under';
  const forceHide = !isSampleRoute && underage;
  let hideEntireRoute = forceHide;
  const hideAll = switchRow('길 전체 가리기', forceHide, () => {
    hideEntireRoute = hideAll.input.checked;
    routeChanged();
  });
  const hideNames = switchRow('장소 이름 가리기', true, routeChanged);
  // 장착한 메달은 인증에서 표시를 켤 수 있다.
  const equippedMedal = ctx.medals?.earned?.().find(medal => medal.id === ctx.store.get('character')?.equipped?.charm) ?? null;
  const medalMark = equippedMedal ? switchRow('메달 표지 넣기', ctx.store.get('settings')?.showMedalMark === true, changed) : null;
  const meters = h('select', { class: 'j4-input', onchange: routeChanged },
    [[100, '좁게'], [200, '보통'], [500, '넓게']].map(([value, label]) => h('option', { value, selected: value === 200 }, label)));
  const confirmed = h('input', { type: 'checkbox' });
  const privacyLink = h('button', { type: 'button', class: 'j4-privacy-link',
    'aria-haspopup': 'dialog', onclick: () => sheet.showModal() });
  const privacyMessage = h('p', { class: 'j4-caption', role: 'status' });
  const hiddenRouteNotice = h('button', { type: 'button', class: 'j4-privacy-link j4-sticker-route', hidden: true,
    'aria-haspopup': 'dialog', onclick: () => sheet.showModal() },
    forceHide ? SHARE.hiddenStickerRouteLocked : SHARE.hiddenStickerRoute);
  const previewMapMessage = h('p', { class: 'j4-caption', role: 'status' });
  const previewRegionSlot = h('div', { class: 'j4-region-slot' });
  const support = h('p', { class: 'j4-caption', hidden: true }, describeSupport());
  const progress = h('progress', { max: 1, value: 0, 'aria-label': '인증 만드는 중' });
  const percent = h('span', { class: 'rn-num' });
  const cancel = button('취소', () => stopExport('만들기를 취소했어요.'));
  const workingSprite = h('div', { class: 'j4-working-sprite', 'aria-hidden': 'true' });
  const working = h('div', { class: 'j4-row j4-working', hidden: true }, workingSprite, progress, percent, cancel);
  const message = h('p', { role: 'status' });
  let savedForShare = null;
  const shareSaved = button('공유하기', () => {
    if (savedForShare) useFile('share', savedForShare);
  }, 'sm');
  shareSaved.hidden = true;
  const messageRow = h('div', { class: 'j4-share-message' }, message, shareSaved);
  const result = h('div', { class: 'j4-result' });
  const saveLabel = h('span', {}, '저장');
  const save = button([icon('download'), saveLabel], () => useFile('save'), 'lg');
  const share = button([icon('share'), '공유하기'], () => useFile('share'), 'primary lg');

  const runs = ctx.store.get('runs');
  const thisWeekNth = weekNth(runs, run);
  const runNth = runOrdinal(runs, run.id, ctx.store.get('profile')?.joinedAt);
  const who = updateSavedLook(ctx.store, run) ?? runnerLook(ctx);
  const originalStyle = ctx.store.get('settings')?.shareStyle ?? {};
  const autoTitle = automaticTitle(run);
  const titleKey = titleSuggestionKey(run);
  const stack = stackForRun(ctx.store, run);
  const stackWho = stack?.current?.look && stack.current.look !== who?.look ? stack.current : null;
  const stackPrefix = SHARE.templates.find(item => item.id === 'then-now').filePrefix;
  const monthPrefix = SHARE.templates.find(item => item.id === 'month').filePrefix;
  const ownMonth = monthForRun(ctx.store, run);
  const openedAt = new Date();
  const ownWeek = weekForRun(ctx.store, run, openedAt);
  const suggestions = shareSuggestions(ctx.store, run, stack, openedAt);
  const dismissedSuggestions = new Set();
  let shareStyle = originalStyle;
  // 보이는 숫자(기본 거리·시간, 페이스는 끔). 한 번 켜면 설정을 기억한다.
  let numbers = { ...DEFAULT_NUMBERS, ...(ctx.store.get('settings')?.cardNumbers ?? {}) };
  numbers.pace = shareStyle.pace ?? numbers.pace;
  const saved = new Map();
  const mapState = { map: null, sprite: null, stickerRunner: null, stackRunner: null, petEnd: null, medal: null };
  let mapRequest;
  let route;
  let job;
  let frozen;
  let spriteReady = false;
  let sampleMapPending = false;
  let fileAction;
  let destination = 'story';
  let proofDestination = 'feed';
  let proofReturnFormat = null;
  let panelChoice = null;
  let boardRequest = ctx.params?.board;
  let weekRun = run;
  let weekPrepared;
  let weekRoute;
  let weekSummary = ownWeek;
  let monthRun = run;
  let monthSummary = ownMonth;
  let checkedRoute;
  let format = 'png';
  let photo = draft?.photo ?? null;
  let photoRequest = 0;
  let edits = {};
  let gesture;
  let swipe;
  let previewDesign;
  let runnerTimer;
  // 상점에서 산 인증 틀·미니맵 테마. 가진 것만 고를 수 있고, 안 고르면 지금 모습 그대로다(store 'skins').
  const inventory = ctx.store.get('inventory');
  const owned = ownedSkinIds(inventory);
  let skins = resolveSkins(ctx.store.get('skins'), inventory);

  const activeDestination = () => proofReturnFormat !== null ? proofDestination : destination;
  const availablePanels = () => sharePanels({ route, photo, weekSummary: ownWeek, monthSummary: ownMonth, stack });
  const previousWeek = () => editPanel() === 'week' && weekRun.id !== run.id;
  const proofPace = () => shareStyle.proofPace ?? true;
  const stackRunner = () => stackWho ? mapState.stackRunner : mapState.sprite;

  function makeSpec() {
    const sprite = format === 'sticker' ? mapState.stickerRunner
      : editPanel() === 'then-now' ? stackRunner() : mapState.sprite;
    const template = selectedTemplate();
    const edit = gesture?.draft ?? currentEdit().value;
    return {
      run: template === 'month' ? monthRun : run,
      route: previousWeek() ? weekRoute : route, map: mapState.map, theme: skins.theme === 'default' ? 'default' : themeName(skins.theme),
      frame: skins.frame, numbers: template === 'proof' ? { pace: proofPace() } : numbers,
      runNth, weekNth: thisWeekNth, medalMark: medalMark?.input.checked ? mapState.medal : null,
      isSampleRoute: isSampleRoute || isSampleRun(run),
      size: cardSize(activeDestination()),
      character: { img: sprite, solo: sprite, petEnd: mapState.petEnd },
      options: { showPlace: !hideNames.input.checked },
      reducedMotion: reducedMotion(),
      title: title.value, hideTitle: hideTitle.input.checked, photo, template,
      edit, weekRun, weekSummary: template === 'week' ? weekSummary : null,
      monthSummary: template === 'month' ? monthSummary : null,
      stack: template === 'then-now' ? stack : null,
      stickerTone: stickerTone(shareStyle.stickerTone),
    };
  }

  function selectedTemplate() {
    if (proofReturnFormat !== null) return 'proof';
    if (availablePanels().includes(panelChoice)) return panelChoice;
    return pickTemplate({ photo: panelChoice || boardRequest !== undefined ? null : photo, route,
      remembered: boardRequest === undefined ? shareStyle.template : null,
      weekSummary: ownWeek, monthSummary: ownMonth, stack });
  }

  function editPanel() {
    const template = selectedTemplate();
    return format === 'sticker' && template !== 'month' ? 'sticker' : template;
  }

  function currentEdit() {
    return editFor(edits, editPanel(), shareStyle);
  }

  function remember(patch, panel) {
    shareStyle = rememberShareStyle(shareStyle, patch, panel);
    ctx.store.set('settings', { ...(ctx.store.get('settings') ?? {}), shareStyle });
  }

  function chooseStickerTone(tone) {
    if (tone === stickerTone(shareStyle.stickerTone)) return;
    remember({ stickerTone: tone });
    const previous = saved.get('sticker');
    if (previous) {
      URL.revokeObjectURL(previous.url);
      saved.delete('sticker');
    }
    result.replaceChildren();
    stopExport();
    paintStickerTone(tone);
  }

  function editShare(action) {
    endGesture();
    const template = editPanel();
    const previous = currentEdit().value;
    const next = reduceShareEdit(edits, template, action, action.type === 'reset' ? originalStyle : shareStyle);
    if (next === edits) {
      playback.redraw();
      return;
    }
    edits = next;
    const { value } = currentEdit();
    const preferences = {};
    for (const key of ['lettering', 'petHidden', 'silhouette']) {
      if (previous[key] !== value[key]) preferences[key] = value[key];
    }
    if (previous.runnerSize !== value.runnerSize || previous.runnerHidden !== value.runnerHidden) {
      preferences.runnerSize = value.runnerHidden ? 'none' : value.runnerSize;
    }
    if (Object.keys(preferences).length) remember(preferences, template);
    if (format !== 'png' && format !== 'sticker') {
      playback.pause();
      playback.seek(1);
    }
    changed();
  }

  async function choosePhoto() {
    const file = photoInput.files?.[0];
    if (!file) return;
    photoInput.value = '';
    const request = ++photoRequest;
    photoMessage.textContent = '';
    let image;
    try {
      image = await readSharePhoto(file);
    } catch {
      if (request === photoRequest && !signal.aborted) photoMessage.textContent = SHARE.photoError;
      return;
    }
    if (request !== photoRequest || signal.aborted) {
      image.close?.();
      return;
    }
    photo?.close?.();
    photo = image;
    panelChoice = null;
    boardRequest = undefined;
    proofReturnFormat = null;
    changed();
  }

  function togglePhoto() {
    if (!photo) {
      photoInput.click();
      return;
    }
    photoRequest++;
    photo.close?.();
    photo = null;
    if (panelChoice === 'photo') panelChoice = null;
    photoMessage.textContent = '';
    changed();
  }

  const editChip = (label, onclick) => h('button', { type: 'button', class: 'rn-chip', onclick }, label);
  const patchEdit = patch => editShare({ type: 'change', patch });
  const proofButton = editChip(SHARE.chips.proof, toggleProof);
  const routeNotice = h('p', { id: 'j4-route-notice', class: 'j4-caption', role: 'status', hidden: true }, SHARE.routeUnavailable);
  const stackNotice = h('p', { id: 'j4-stack-notice', class: 'j4-caption', hidden: Boolean(stack) },
    SHARE.stackUnavailable);
  const monthNotice = h('p', { id: 'j4-month-notice', class: 'j4-caption', hidden: Boolean(ownMonth?.count) },
    SHARE.monthUnavailable);

  function selectPanel(template, record = run) {
    if (!availablePanels().includes(template)) return;
    const source = template === 'month' ? monthRun : template === 'week' ? weekRun : run;
    if (selectedTemplate() === template && source === record) return;
    panelChoice = template;
    boardRequest = undefined;
    proofReturnFormat = null;
    if (template === 'week') {
      weekRun = record;
      weekPrepared = record.id === run.id ? null : prepareRoute(record.route);
      updateWeekRoute();
      weekSummary = record === run ? ownWeek : weekForRun(ctx.store, record, openedAt);
    }
    if (template === 'month') {
      monthRun = record;
      monthSummary = record === run ? ownMonth : monthForRun(ctx.store, record);
    }
    if (template !== 'photo') remember({ template });
    playback.pause();
    changed();
    playback.seek(1);
  }

  const panelNames = Object.fromEntries(SHARE.templates.map(({ id, name }) => [id, name]));
  const panelChips = ['photo', ...SHARE_PANELS, 'proof'].map(key => {
    const control = editChip(panelNames[key], () => selectPanel(key));
    control.dataset.board = key;
    return { key, control };
  });
  const panelRail = h('div', { class: 'j4-panel-rail', role: 'group', 'aria-label': SHARE.boardLabel },
    panelChips.map(({ control }) => control));
  const templateChips = SHARE_PANELS.map(key => {
    const label = panelNames[key];
    const chip = editChip(label, () => {
      if (key === 'route' && !routePanelAvailable(route)) {
        routeNotice.hidden = false;
        return;
      }
      selectPanel(key);
    });
    chip.dataset.template = key;
    if (key === 'route') chip.setAttribute('aria-describedby', routeNotice.id);
    if (key === 'month' && !ownMonth?.count) {
      chip.setAttribute('aria-disabled', 'true');
      chip.setAttribute('aria-describedby', monthNotice.id);
    }
    if (key === 'then-now' && !stack) {
      chip.setAttribute('aria-disabled', 'true');
      chip.setAttribute('aria-describedby', stackNotice.id);
    }
    return chip;
  });
  const templateTools = h('div', { class: 'j4-stack' }, h('h3', { class: 'rn-h3' }, SHARE.templateLabel),
    h('div', { class: 'rn-chips', role: 'group', 'aria-label': SHARE.templateLabel }, templateChips), routeNotice, monthNotice, stackNotice);
  const suggestionButtons = suggestions.map(({ template, key, run }) =>
    h('button', { type: 'button', class: 'j4-suggest', onclick: () => {
      dismissedSuggestions.add(template);
      if (format === 'sticker') chooseFormat('png');
      selectPanel(template, run);
    } },
      template === 'month' ? SHARE.monthSuggestion(Number(key.slice(5)))
        : template === 'week' ? SHARE.weekSuggestion : SHARE.stackSuggestion));
  const suggestOff = switchRow(SHARE.suggestOff, ctx.store.get('settings')?.shareSuggest === false, () => {
    ctx.store.set('settings', { ...(ctx.store.get('settings') ?? {}), shareSuggest: !suggestOff.input.checked });
    refreshStillControls();
  });
  const photoPicker = h('div', { class: 'j4-stack' },
    h('div', { class: 'rn-chips j4-photo-picker' }, photoButton, proofButton), photoInput, photoMessage);
  const preferredTitle = ctx.store.get('settings')?.shareTitleChoices?.[titleKey];
  const titleSuggestions = SHARE.suggestions.includes(preferredTitle)
    ? [preferredTitle, ...SHARE.suggestions.filter(text => text !== preferredTitle)] : SHARE.suggestions;
  const titleChips = titleSuggestions.map(text => editChip(text, () => {
    title.value = text;
    if (titleKey) {
      const settings = ctx.store.get('settings') ?? {};
      ctx.store.set('settings', { ...settings, shareTitleChoices: { ...settings.shareTitleChoices, [titleKey]: text } });
    }
    changed();
  }));
  const titleChoices = h('div', { class: 'rn-chips', role: 'group', 'aria-label': SHARE.suggestionsLabel }, titleChips);
  const titleTools = h('div', { class: 'j4-stack' },
    h('div', { class: 'j4-title-input' },
      h('div', { class: 'j4-title-label' }, h('label', { for: title.id }, SHARE.title), titleRemaining), title),
    titleChoices, hideTitle.row);

  const undo = editChip(SHARE.undo, () => editShare({ type: 'undo' }));
  undo.classList.add('j4-undo');
  const reset = editChip(SHARE.reset, () => editShare({ type: 'reset' }));
  const petToggle = editChip(SHARE.removePet, () => patchEdit({ petHidden: !currentEdit().value.petHidden }));
  const flip = editChip(SHARE.flipRunner, () => patchEdit({ flip: !currentEdit().value.flip }));
  const home = editChip(SHARE.homeRunner, () => editShare({ type: 'home' }));
  const arrangement = editGroup(SHARE.arrangement, SHARE.arrangements, 'layout');
  const lettering = editGroup(SHARE.lettering, SHARE.letters, 'lettering');
  const sizes = editGroup(SHARE.runnerSize, SHARE.runnerSizes, 'runnerSize',
    key => patchEdit(runnerSizePatch(key)));
  const silhouette = switchRow(SHARE.silhouette, false, () => patchEdit({ silhouette: silhouette.input.checked }));
  const runnerTools = h('div', { class: 'j4-stack j4-edit-tools' }, h('h3', { class: 'rn-h3' }, SHARE.runner), sizes.row,
    h('div', { class: 'rn-chips', role: 'group', 'aria-label': SHARE.runner }, flip, petToggle, home), silhouette.row);
  const nextPlace = editChip(SHARE.nextPlace, () => {
    const { photoPlace } = currentEdit().value;
    patchEdit({ photoPlace: (photoPlace + 1) % PHOTO_PLACES.length, lockupX: null, lockupY: null });
  });
  const photoTools = h('div', { class: 'j4-stack j4-lockup-tools' }, lettering.row, nextPlace);

  function editGroup(label, choices, field, pick = key => patchEdit({ [field]: key })) {
    const buttons = Object.entries(choices).map(([key, text]) => {
      const control = editChip(text, () => pick(key));
      return { key, control };
    });
    return {
      row: h('div', { class: 'j4-stack' }, h('h3', { class: 'rn-h3' }, label),
        h('div', { class: 'rn-chips', role: 'group', 'aria-label': label }, buttons.map(({ control }) => control))),
      paint(edit, allowed) {
        for (const { key, control } of buttons) {
          control.hidden = Boolean(allowed && !allowed.includes(key));
          control.setAttribute('aria-pressed', String(edit[field] === key));
        }
      },
    };
  }

  function refreshEditTools() {
    const { value, past } = currentEdit();
    const panel = editPanel();
    const sticker = format === 'sticker';
    const weekly = panel === 'week';
    const stacked = panel === 'then-now';
    const anchored = panel === 'route' || panel === 'proof' || panel === 'month' || weekly || stacked;
    const compact = sticker || panel === 'photo' || panel === 'proof';
    const defaults = editFor({}, panel, originalStyle).value;
    const runner = sticker ? mapState.stickerRunner : stacked ? stackRunner() : mapState.sprite;
    const shown = usableImage(runner) && !value.runnerHidden;
    undo.disabled = !past.length;
    undo.hidden = !past.length;
    reset.disabled = Object.keys(defaults).every(key => value[key] === defaults[key]);
    runnerTools.hidden = weekly && !mapState.petEnd;
    sizes.row.hidden = weekly;
    petToggle.hidden = !shown || !mapState.petEnd || value.silhouette || panel === 'proof';
    petToggle.textContent = value.petHidden ? SHARE.addPet : SHARE.removePet;
    silhouette.row.hidden = panel === 'sticker' || panel === 'proof' || weekly;
    silhouette.input.checked = value.silhouette;
    flip.hidden = anchored || !shown || (panel === 'passing' && previewDesign?.layers.some(layer => layer.id === 'route'));
    flip.setAttribute('aria-pressed', String(value.flip));
    home.hidden = anchored || sticker || panel === 'passing';
    home.disabled = ![value.runnerX, value.runnerY, value.runnerHeight, value.photoPlace, value.lockupX, value.lockupY].some(Boolean);
    arrangement.paint(value);
    lettering.paint(value);
    paintRunnerSizes(value, panel);
    photoTools.hidden = panel !== 'photo';
    arrangement.row.hidden = compact || anchored;
  }

  function paintRunnerSizes(value, panel) {
    const largeOnly = panel === 'passing' && previewDesign?.largeRunnerOnly;
    const compact = ['sticker', 'photo', 'proof'].includes(panel);
    const size = value.runnerHidden ? 'none' : largeOnly ? 'large' : value.runnerSize ?? (compact ? 'small' : 'medium');
    sizes.paint({ runnerSize: size }, compact ? ['none', 'small'] : panel === 'route' ? ['none', 'small', 'medium']
      : largeOnly ? ['none', 'large'] : null);
  }

  const runnerLayer = design => design?.layers.find(layer => layer.id === 'runner' && layer.kind === 'character');
  const centerOf = box => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

  function editedRunner(base, design, delta, factor, anchor) {
    const layer = runnerLayer(design);
    const box = runnerBox(layer);
    const spec = makeSpec();
    const area = safeArea(spec.size);
    const center = centerOf(box);
    const patch = {};
    let nextBox = box;
    let offset = design.runnerOffset;
    if (factor !== 1) {
      const height = runnerPlacement(layer).height;
      const nextHeight = limitRunnerHeight(height * factor, layer.defaultHeight ?? layer.height);
      if (nextHeight !== height) {
        patch.runnerHeight = nextHeight;
        const resized = shareDesign(buildShareData({ ...spec, edit: { ...base, ...patch } }), spec.size);
        nextBox = runnerBox(runnerLayer(resized));
        offset = resized.runnerOffset;
        const nextCenter = centerOf(nextBox);
        const scale = nextHeight / height - 1;
        delta = { x: delta.x + center.x - nextCenter.x + (center.x - anchor.x) * scale,
          y: delta.y + center.y - nextCenter.y + (center.y - anchor.y) * scale };
      }
    }
    const moved = snapRunner(nextBox, delta, area);
    return { patch: { ...patch, runnerX: offset.x + moved.x, runnerY: offset.y + moved.y }, guide: moved.guide };
  }

  function pointerPoint(event) {
    return canvasPoint(event, canvas.getBoundingClientRect(), sharePreviewArea(makeSpec()));
  }

  function touchPair(points) {
    const [a, b = a] = points.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function rebaseGesture() {
    gesture.start = touchPair(gesture.points);
    gesture.base = gesture.draft;
    gesture.design = previewDesign;
  }

  function endGesture() {
    swipe = null;
    if (!gesture) return;
    const { points } = gesture;
    gesture = null;
    for (const id of points.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    refreshActions();
  }

  function startDrag(event) {
    if (event.button !== 0 || job || fileAction || !previewDesign) return;
    const point = pointerPoint(event);
    if (!gesture) {
      if (swipe) {
        swipe = null;
        return;
      }
      const { kind, box } = editHitArea();
      if (!hitBox(box, point)) {
        const panel = selectedTemplate();
        if (!availablePanels().includes(panel) || previewDesign.layers.some(layer =>
          layer.kind === 'character' && hitBox(runnerBox(layer), point))) return;
        swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, panel };
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      playback.pause();
      gesture = { kind, points: new Map(), draft: currentEdit().value, dragged: false, guide: null, started: event.timeStamp };
      refreshActions();
    } else {
      gesture.multiple = true;
      if (gesture.points.size >= 2 || (gesture.kind !== 'passing' && !runnerLayer(previewDesign))) return;
    }
    gesture.points.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
    rebaseGesture();
  }

  function editHitArea() {
    const panel = editPanel();
    if (['route', 'proof', 'week', 'month'].includes(panel)) return {};
    if (panel === 'passing' || panel === 'then-now') return { kind: 'passing', box: spriteReady && previewDesign.tapBox };
    if (previewDesign.lockupBox) return { kind: 'lockup', box: previewDesign.lockupBox };
    return { kind: 'runner', box: spriteReady && runnerBox(runnerLayer(previewDesign)) };
  }

  function placeDragSurface(spec) {
    const { box } = editHitArea();
    dragSurface.hidden = !box;
    if (!box) return;
    const { x, y, width, height, scale } = sharePreviewArea(spec);
    dragSurface.style.left = (x + box.left * scale) / width * 100 + '%';
    dragSurface.style.top = (y + box.top * scale) / height * 100 + '%';
    dragSurface.style.width = (box.right - box.left) * scale / width * 100 + '%';
    dragSurface.style.height = (box.bottom - box.top) * scale / height * 100 + '%';
  }

  function moveDrag(event) {
    if (!gesture?.points.has(event.pointerId)) return;
    gesture.points.set(event.pointerId, pointerPoint(event));
    const point = touchPair(gesture.points);
    const { start, base, design, kind } = gesture;
    const delta = { x: point.x - start.x, y: point.y - start.y };
    const threshold = 4 * 1080 / canvas.getBoundingClientRect().width;
    if (!gesture.dragged && Math.max(Math.hypot(delta.x, delta.y), Math.abs(point.span - start.span)) < threshold) return;
    if (kind === 'passing') {
      gesture.dragged = true;
      return;
    }
    if (!gesture.dragged) {
      clearResults();
      frozen = null;
    }
    gesture.dragged = true;
    const area = safeArea(cardSize(destination));
    let patch;
    if (kind === 'runner') {
      const result = editedRunner(base, design, delta, start.span > 0 ? point.span / start.span : 1, start);
      patch = result.patch;
      gesture.guide = result.guide;
    } else if (start.span > 0) {
      const layer = runnerLayer(design);
      patch = layer ? { runnerHeight: limitRunnerHeight(layer.height * point.span / start.span, layer.defaultHeight) } : {};
    } else {
      const moved = snapRunner(design.lockupBox, delta, area);
      patch = lockupMove(design.photoChoice, moved, area.h);
      gesture.guide = moved.guide;
    }
    gesture.draft = { ...base, ...patch };
    playback.redraw();
  }

  function finishDrag(event) {
    if (swipe?.id === event.pointerId) {
      const start = swipe;
      swipe = null;
      if (event.type !== 'pointerup' || selectedTemplate() !== start.panel) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      const threshold = Math.max(36, canvas.getBoundingClientRect().width * .18);
      if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const panels = availablePanels();
      const next = panels[panels.indexOf(start.panel) - Math.sign(dx)];
      if (next) selectPanel(next);
      return;
    }
    if (!gesture?.points.has(event.pointerId)) return;
    if (event.type !== 'pointerup') {
      endGesture();
      playback.redraw();
      return;
    }
    moveDrag(event);
    gesture.points.delete(event.pointerId);
    if (gesture.points.size) {
      rebaseGesture();
      return;
    }
    const { draft, dragged, kind, started, multiple, design } = gesture;
    endGesture();
    if (kind === 'passing') {
      const next = passingTap(draft, { elapsed: event.timeStamp - started, moved: dragged, multiple,
        largeOnly: design.largeRunnerOnly });
      if (next) patchEdit(next);
      else playback.redraw();
    } else if (dragged) patchEdit(draft);
    else playback.redraw();
  }
  for (const [type, handle] of Object.entries({ pointerdown: startDrag, pointermove: moveDrag,
    pointerup: finishDrag, pointercancel: finishDrag, lostpointercapture: finishDrag })) {
    canvas.addEventListener(type, handle, { signal });
  }
  dragSurface.addEventListener('pointerdown', startDrag, { signal });

  function drawEditGuides(spec) {
    if (!gesture?.dragged) return;
    const area = sharePreviewArea(spec);
    context.save();
    if (destination === 'story') {
      context.fillStyle = 'rgba(31, 36, 46, .21)';
      context.fillRect(0, 0, canvas.width, canvas.height * SAFE.top);
      context.fillRect(0, canvas.height * SAFE.bottom, canvas.width, canvas.height * (1 - SAFE.bottom));
    }
    if (gesture.guide != null) {
      const x = area.x + gesture.guide * area.scale;
      context.strokeStyle = '#72efff';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, canvas.height);
      context.stroke();
    }
    context.restore();
  }

  function refreshStillControls() {
    const template = selectedTemplate();
    const sticker = format === 'sticker';
    const proof = template === 'proof';
    const monthly = template === 'month';
    const history = template === 'week' || monthly || template === 'then-now';
    const canUseRoute = routePanelAvailable(route);
    canvas.hidden = canvasWrap.hidden = sticker;
    stickerPreviews.hidden = !sticker;
    const available = availablePanels();
    panelRail.hidden = available.length + Number(proof) < 2;
    for (const { key, control } of panelChips) {
      const active = key === template;
      const pressed = String(active);
      control.hidden = key === 'proof' ? !proof : !available.includes(key);
      if (control.getAttribute('aria-pressed') === pressed) continue;
      control.setAttribute('aria-pressed', pressed);
      if (active && !panelRail.hidden) queueMicrotask(() => {
        if (signal.aborted || selectedTemplate() !== key) return;
        const rail = panelRail.getBoundingClientRect();
        const chip = control.getBoundingClientRect();
        if (chip.right > rail.right) panelRail.scrollLeft += chip.right - rail.right;
        else if (chip.left < rail.left) panelRail.scrollLeft -= rail.left - chip.left;
      });
    }
    ratioTools.hidden = sticker && !monthly;
    photoButton.hidden = sticker;
    templateTools.hidden = sticker;
    numberControls.row.hidden = history;
    mapThemeTools.hidden = sticker || !['route', 'proof'].includes(template);
    if (medalMark) medalMark.row.hidden = monthly;
    for (const [i, control] of suggestionButtons.entries()) {
      const { template: offered, run: source } = suggestions[i];
      const activeRun = offered === 'month' ? monthRun : offered === 'week' ? weekRun : run;
      const alreadyOpen = offered === template && source.id === activeRun.id;
      control.hidden = suggestOff.input.checked || alreadyOpen || dismissedSuggestions.has(offered);
    }
    replay.hidden = format === 'png' || sticker || reducedMotion();
    title.placeholder = autoTitle;
    titleRemaining.textContent = SHARE.titleRemaining(title.maxLength - title.value.length);
    photoButton.textContent = photo ? SHARE.removePhoto : SHARE.addPhoto;
    proofButton.setAttribute('aria-pressed', String(proof));
    for (const chip of templateChips) {
      const key = chip.dataset.template;
      chip.hidden = key !== 'route' && !available.includes(key);
      chip.setAttribute('aria-pressed', String(key === template));
      if (key === 'route') chip.setAttribute('aria-disabled', String(!canUseRoute));
    }
    if (canUseRoute) routeNotice.hidden = true;
    previewMapMessage.hidden = sticker || !['route', 'proof'].includes(template);
    const active = activeDestination();
    for (const tab of tabs) {
      const selected = tab.dataset.ratio === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    const [w, height] = cardSize(active);
    canvas.style.setProperty('--j4-ratio', w / height);
    canvasWrap.style.setProperty('--j4-ratio', w / height);
    privacyLink.hidden = monthly;
    hiddenRouteNotice.hidden = !sticker || monthly || !(route?.allHidden || route?.hideAll);
    const earlierWeek = previousWeek();
    paintPrivacy(earlierWeek ? weekRoute : route, earlierWeek);
    refreshEditTools();
    numberControls.paint();
  }

  function resizePreview() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return false;
    const [w, h] = previewPixels(width, height, globalThis.devicePixelRatio, gesture?.dragged);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return true;
  }

  const playback = createPlayback({ signal, seconds: SHARE_SECONDS, onPlay: endGesture, draw(t) {
    if (!context || signal.aborted) return;
    try {
      const spec = format === 'sticker' ? makeSpec() : frozen ?? makeSpec();
      previewDesign = null;
      if (format === 'sticker') {
        drawStickerPreview(spec);
      } else if (resizePreview()) {
        const frame = { ...spec, size: [canvas.width, canvas.height], reducedMotion: reducedMotion() };
        if (format === 'png' || gesture || t === 1 || frame.reducedMotion) {
          previewDesign = renderShareStill(context, frame);
          if (frame.template === 'passing') {
            flip.hidden = !runnerLayer(previewDesign) || previewDesign.layers.some(layer => layer.id === 'route');
          }
        } else previewDesign = frames.forSpec(frame).draw(context, t);
        if (frame.template === 'passing') paintRunnerSizes(frame.edit, 'passing');
        placeDragSurface(frame);
        drawEditGuides(frame);
      }
    } catch (error) {
      leaveImmersive();
      throw error;
    }
  } });
  const replay = h('div', { class: 'j4-playback' }, playback.play, playback.slider, playback.time);

  function privacyOptions(locked) {
    return { hideEndsM: ends.input.checked ? Number(meters.value) : 0, hideAll: locked || hideEntireRoute };
  }

  function updateWeekRoute() {
    weekRoute = weekPrepared?.ok && weekPrepared.totalM > 0
      ? shareRoute(weekRun, weekPrepared, privacyOptions(underage)) : null;
  }

  function paintPrivacy(route, earlier) {
    const available = earlier ? Boolean(route) : hasRoute;
    const locked = earlier ? underage : forceHide;
    hideAll.input.checked = locked || hideEntireRoute;
    ends.input.disabled = !available || hideAll.input.checked;
    hideAll.input.disabled = !available || locked;
    confirmationRow.hidden = !available;
    if (checkedRoute !== route) confirmed.checked = false;
    checkedRoute = route;
    meters.disabled = ends.input.disabled || !ends.input.checked;
    const radius = route ? roundedRadius(route.radiusM) : null;
    privacyLink.textContent = privacySummary(route, { hideEnds: ends.input.checked, hideNames: hideNames.input.checked })
      || SHARE.privacy + ' ›';
    privacyMessage.textContent = !available ? noRoute
      : route.allHidden ? '길 전체를 가렸어요'
        : radius > 0 ? '출발·도착 근처 ' + radius + 'm를 가렸어요' : '출발·도착이 보여요';
  }

  function routeChanged({ opening = false } = {}) {
    mapRequest?.abort();
    confirmed.checked = false;
    route = hasRoute ? shareRoute(run, prepared, privacyOptions(forceHide)) : null;
    if (opening) panelChoice = panelForBoard(boardRequest, availablePanels());
    updateWeekRoute();
    previewMapMessage.textContent = '';
    const canPlay = Boolean(route?.pts.length);
    // 견본 길뿐 아니라 저장된 지도도 받을 때까지 저장·공유를 기다린다(지도 없이 길만 남은 그림 방지)
    sampleMapPending = canPlay;

    mapState.map = null;
    changed();
    if (!canPlay) return;
    mapRequest = new AbortController();
    const requestSignal = mapRequest.signal;
    // 받기를 고른 사람(정책 'auto')은 받아 둔 지도가 없으면 여기서도 알아서 받는다. 서버에 보낼 범위는 오늘의 훈련과 같은
    // 규칙(늘 가린 길, 남는 길이 없으면 1km로 뭉갠 범위)으로 만든다. 여기서 고른 가리기 거리와는 상관없다.
    // 받은 지도가 지금 보이는 길을 다 덮지 못하면(여기서 가리기를 끈 때) 받을 때 쓴 범위의 지도라도 쓴다.
    // 자동 받기는 이 화면에서 한 번만 보낸다(장소 이름 가리기 등 표시를 바꿔도 다시 보내지 않음, Codex 검토 11-29).
    const lookup = () => maps.getMapFor(route.pts, { signal: requestSignal }).then(result => result.map || !mapPlan ? result
      : maps.getMapFor(mapPlan.requestPoints, { coarsePoints: mapPlan.coarsePoints, signal: requestSignal })
        .then(planned => planned.map ? planned : result));
    lookup().then(result => !mapPlan || !shouldAutoFetch(runMapPolicy(ctx, run), result) ? result
      : autoFetchOnce().then(fetched => fetched.map ? lookup() : fetched))
      .catch(() => ({ map: null, message: '' })).then(result => {
      const { map, message: text } = result;
      if (requestSignal.aborted) return;
      mapState.map = map;
      previewMapMessage.textContent = text;
      // 권역 지도(2026-12-07): 결과 화면에서 권하지 않았으면 여기서 한 번. 받으면 지도를 다시 찾는다
      if (!isSampleRoute) regionOffer(ctx, run, result, previewRegionSlot, () => { if (!signal.aborted) routeChanged(); });
      sampleMapPending = false;
      refreshActions();
      playback.redraw();
    });
  }

  function refreshActions() {
    const mapPending = ['route', 'proof'].includes(editPanel()) && sampleMapPending;
    const missingStackRunner = editPanel() === 'then-now' && !currentEdit().value.runnerHidden && !usableImage(stackRunner());
    const error = spriteReady && missingStackRunner ? SHARE.stackRunnerError : '';
    if (stackError.textContent !== error) stackError.textContent = error;
    stackError.hidden = !error;
    save.disabled = share.disabled = shareSaved.disabled = Boolean(gesture) || missingStackRunner
      || !exportReady({ spriteReady, mapPending, job, sharing: fileAction });
    const label = fileAction === 'save' ? SHARE.saving : '저장';
    if (saveLabel.textContent !== label) saveLabel.textContent = label;
    watchRunner();
  }

  function watchRunner() {
    if (signal.aborted || spriteReady) {
      clearTimeout(runnerTimer);
      runnerTimer = undefined;
      runnerNotice.hidden = true;
    } else if (runnerTimer === undefined && runnerNotice.hidden) {
      runnerTimer = setTimeout(() => {
        runnerTimer = undefined;
        runnerNotice.hidden = false;
      }, 8_000);
    }
  }

  function stopExport(text = '') {
    job?.abort();
    job = null;
    working.hidden = true;
    if (frozen && !saved.size) {
      frozen = null;
      playback.redraw();
    }
    refreshActions();
    showMessage(text);
  }

  function showMessage(text = '', ready = null) {
    savedForShare = ready;
    shareSaved.hidden = !ready;
    message.textContent = text || (format === 'sticker' ? SHARE.stickerShareHint : '');
  }

  function changed() {
    endGesture();
    if (title.value || hideTitle.input.checked || photo) {
      shareDrafts.set(run.id, { title: title.value, hideTitle: hideTitle.input.checked, photo });
    } else {
      shareDrafts.delete(run.id);
    }
    frames.clear();
    clearResults();
    stopExport();
    refreshStillControls();
    playback.redraw();
  }

  function clearResults() {
    result.replaceChildren();
    for (const { url } of saved.values()) URL.revokeObjectURL(url);
    saved.clear();
  }

  function show({ url, kind, data, key }) {
    const media = key === 'video'
      ? h('video', { src: url, controls: true, playsinline: true, preload: 'metadata', 'aria-label': '만든 영상' })
      : h('img', { src: url, alt: SHARE.stickers[kind] ?? (key === 'gif' ? '만든 GIF' : '만든 인증 이미지') });
    const diagnostics = ctx.shareDiagnostics
      ? h('p', { class: 'j4-caption' }, (data.ms / 1000).toFixed(1) + '초 걸렸어요 · ' + fileSize(data.bytes))
      : null;
    result.replaceChildren(card(h('h3', { class: 'rn-h3' }, SHARE.made[key]), diagnostics, media));
  }

  async function create(key) {
    playback.pause();
    if (key === 'png' || key === 'sticker') playback.seek(1);
    if (saved.has(key)) return saved.get(key);
    const controller = new AbortController();
    job = controller;
    const encode = formats[key].encode;
    const report = (value, stage) => {
      if (job !== controller) return;
      if (key === 'png' || key === 'sticker') {
        if (stage === 'finish') progress.value = value;
        else progress.removeAttribute('value');
        percent.textContent = '';
      } else {
        progress.value = value;
        percent.textContent = `${Math.round(value * 100)}%`;
      }
      const step = stepForProgress(key === 'sticker' ? 'png' : key, { value, stage });
      if (message.textContent !== step) showMessage(step);
    };
    refreshActions();
    playback.redraw();
    working.hidden = false;
    report(0);
    try {
      // 틀의 안쪽 창과 글꼴이 준비된 다음 저장한다.
      await Promise.all([key !== 'sticker' && preloadFrameSkin(skins.frame).catch(() => null), loadShareFonts()]);
      if (job !== controller || signal.aborted) return null;
      const spec = { ...(key === 'sticker' ? makeSpec() : (frozen ??= makeSpec())), reducedMotion: reducedMotion() };
      playback.redraw();
      const data = await encode(spec, { signal: controller.signal, onProgress: report });
      if (job !== controller || signal.aborted) return null;
      const ext = data.ext ?? key;
      const { kind, blob } = data;
      const source = spec.template === 'week' ? spec.weekRun : spec.run;
      const prefix = spec.template === 'then-now' && key !== 'sticker' ? stackPrefix + '-' : '';
      let name = prefix + suggestFileName(source, ext, kind);
      let caption = titleOf(spec);
      if (spec.template === 'month') {
        const { month, currentDay, meters } = spec.monthSummary;
        name = name.replace(/(?=-스티커-|\.[^.]+$)/, `-${monthPrefix}-${currentDay.slice(0, 7)}`);
        caption = spec.hideTitle ? '' : spec.title.trim() || SHARE.monthDistance(month, (meters / 1000).toFixed(1));
      }
      const file = new File([blob], name, { type: blob.type });
      const copy = shareCopy(run.distanceM, caption);
      const ready = { data, ext, key, kind, file, copy, url: URL.createObjectURL(file) };
      saved.set(key, ready);
      show(ready);
      stopExport(SHARE.made[key]);
      return ready;
    } catch (error) {
      if (job === controller) {
        const aborted = error.name === 'AbortError';
        stopExport(aborted ? '만들기를 취소했어요.' : error.message === SHARE.fontError ? SHARE.fontError : key === 'video' ? CERT_EXPORT.videoFailed
          : key === 'gif' && /GIF/.test(error.message ?? '') ? 'GIF를 만들지 못했어요. 그림이나 영상으로 저장해 주세요.' : error.message);
        if (!aborted && key === 'video') {
          result.replaceChildren(button(CERT_EXPORT.gif, () => gifChip.click(), 'block'));
        }
      }
      return null;
    }
  }

  function recordExport(key, action = 'share') {
    try {
      noteExport(ctx.store, action, runnerLook(ctx)?.look);   // 비공개 시험 숫자: 저장·공유할 때 입은 옷
      const daysBefore = shareDays(ctx.store.get('certs'));
      logCard(ctx.store, run, formats[key].kind);
      syncBadges(ctx.store);
      if (tester.sync(ctx.store).frame && !signal.aborted) ctx.toast?.(TESTER_COPY.frameGot);   // 서로 다른 날 인증 2번 → 첫 시험 틀 + 도심 흑백 배색 러닝복(선물함으로)
      try { events.sync(ctx.store); } catch (error) { console.warn('[events]', error); }   // 인증 저장 뒤 행사 판정(인증 저장 N일 조건)
      const threshold = ctx.engine?.BASIC_MEETS?.find(rule => rule.stat === 'certDays')?.need;
      const entries = ctx.pets?.sync()?.added ?? [];
      if (daysBefore < threshold && shareDays(ctx.store.get('certs')) >= threshold && !signal.aborted) {
        const meeting = entries.find(entry => entry.kind === 'basic');
        if (meeting) ctx.pets.openMeet(meeting);
      }
    } catch (error) {
      console.warn('[certs]', error);
    }
  }

  async function useFile(action, previousFile) {
    if (save.disabled || signal.aborted) return;
    const key = format;
    let ready = previousFile ?? saved.get(key);
    const current = () => !signal.aborted && format === key && saved.get(key) === ready;
    fileAction = action;
    refreshActions();
    try {
      // 이미 만든 파일은 누른 동작 안에서 바로 공유할 수 있다.
      ready ??= await create(key);
      if (!ready || !current()) return;
      const { file, copy } = ready;
      const onPhone = native.isNative();
      if (action === 'save') {
        // 갤러리, 공유 창, 웹 내려받기는 따로 권한을 묻지 않는다.
        const outcome = onPhone ? await native.saveFile(file, copy)
          : { method: 'download', ok: downloadFiles([file]), hint: SHARE.savedToDevice };
        if (outcome?.ok && outcome.method !== 'share') {
          recordExport(key, 'save');
          if (current()) showMessage(outcome.hint, ready);
        } else if (current()) {
          showMessage(outcome?.ok ? outcome.hint : outcome?.method === 'share'
            ? '저장하지 않았어요. 저장하려면 다시 눌러 주세요.' : '파일을 저장하지 못했어요.');
        }
        return;
      }
      const shared = [file];
      if (!onPhone && canShareFiles(navigator, shared) && navigator.userActivation?.isActive === false) {
        showMessage(SHARE.made[key] + '. 공유하기를 한 번 더 눌러 주세요.');
        return;
      }
      const outcome = await shareFiles(shared, copy);
      if (outcome.ok) recordExport(key, 'share');
      if (!current()) return;
      if (outcome.ok) showMessage(outcome.method === 'share' ? voice('shareDone') : CERT_EXPORT.downloadInstead);
      else showMessage(outcome.method === 'share' ? '공유를 취소했어요.' : '파일을 공유하지 못했어요.');
    } catch {
      if (current()) showMessage(action === 'save' ? '파일을 저장하지 못했어요.' : '파일을 공유하지 못했어요.');
    } finally {
      fileAction = undefined;
      refreshActions();
    }
  }

  const tabs = Object.entries(destinations).map(([key, label]) => h('button', {
    type: 'button', class: 'rn-seg__item', role: 'tab', 'data-ratio': key, onclick: () => {
      if (activeDestination() === key) return;
      if (proofReturnFormat !== null) proofDestination = key;
      else {
        destination = key;
        const { photo: photoPanel, sticker, proof } = edits;
        edits = { ...(sticker && { sticker }), ...(proof && { proof }) };
        if (photoPanel) edits.photo = { value: { ...photoPanel.value, runnerHeight: null }, past: [] };
      }
      changed();
    },
  }, label));
  const tabList = h('div', { class: 'rn-seg', role: 'tablist', 'aria-label': '화면 비율', onkeydown: event => {
    const index = tabs.indexOf(event.target);
    const offsets = { ArrowLeft: -1, ArrowRight: 1 };
    let next = tabs[(index + (offsets[event.key] ?? 0) + tabs.length) % tabs.length];
    if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs.at(-1);
    else if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    next.click();
    next.focus();
  } }, tabs);
  const ratioTools = h('div', { class: 'j4-stack' }, h('h3', { class: 'rn-h3' }, '화면 비율'), tabList);
  const formatChip = (key, label = formats[key].kind) => h('button', {
    type: 'button', class: 'rn-chip', 'data-format': key, 'aria-pressed': String(key === format),
    onclick: () => chooseFormat(key),
  }, label);
  const mainFormats = ['png', 'sticker', 'video'];
  const chips = mainFormats.map(key => formatChip(key));
  const gifChip = formatChip('gif', SHARE.gifFormat);
  const formatTools = h('div', { class: 'rn-chips j4-formats', role: 'group', 'aria-label': '형식' }, chips);

  function toggleProof() {
    if (proofReturnFormat === null) {
      proofDestination = 'feed';
      proofReturnFormat = format;
      chooseFormat('png');
    } else {
      const previous = proofReturnFormat;
      proofReturnFormat = null;
      chooseFormat(previous);
    }
    changed();
  }

  function chooseFormat(key) {
    if (format === key) return;
    endGesture();
    format = key;
    if (key === 'png' || key === 'sticker') playback.pause();
    const mainFormat = key === 'gif' ? 'video' : key;
    chips.forEach((chip, i) => chip.setAttribute('aria-pressed', String(mainFormats[i] === mainFormat)));
    gifChip.setAttribute('aria-pressed', String(key === 'gif'));
    support.hidden = key !== 'video';
    stopExport();
    refreshStillControls();
    playback.redraw();
    if (saved.has(key)) {
      show(saved.get(key));
      showMessage(SHARE.made[key]);
    } else {
      result.replaceChildren();
    }
  }

  function numbersGroup() {
    const keys = ['distance', 'time', 'pace', 'week'];
    const visibleKeys = () => editPanel() === 'proof' ? ['pace']
      : ['photo', 'sticker', 'route'].includes(editPanel()) ? keys.slice(0, -1) : keys;
    const none = () => visibleKeys().every(key => !numbers[key]);
    const paceHint = h('p', { class: 'j4-caption' }, CARD.numbersHint);
    const buttons = [...keys.map(key => h('button', { type: 'button', class: 'rn-chip', 'data-number': key, onclick: () => pick(key) }, key === 'week' ? SHARE.week : CARD.numbers[key])),
      h('button', { type: 'button', class: 'rn-chip', 'data-number': 'none', onclick: () => pick('none') }, CARD.numbers.none)];
    function paint() {
      const proof = editPanel() === 'proof';
      paceHint.hidden = proof || Boolean(numbers.pace);
      for (const b of buttons) {
        const key = b.dataset.number;
        b.hidden = key === 'none' ? proof : !visibleKeys().includes(key);
        b.setAttribute('aria-pressed', String(key === 'none' ? none() : proof ? proofPace() : Boolean(numbers[key])));
      }
    }
    function pick(key) {
      if (editPanel() === 'proof') {
        if (key === 'pace') {
          remember({ proofPace: !proofPace() });
          changed();
        }
        return;
      }
      numbers = key === 'none' ? { distance: false, time: false, pace: false, week: false } : { ...numbers, [key]: !numbers[key] };
      shareStyle = rememberShareStyle(shareStyle, { pace: numbers.pace });
      ctx.store.set('settings', { ...(ctx.store.get('settings') ?? {}), cardNumbers: numbers, shareStyle });
      paint();
      changed();
    }
    paint();
    return { paint, row: h('div', { class: 'j4-stack' }, h('h3', { class: 'rn-h3' }, CARD.numbersTitle),
      h('div', { class: 'rn-chips', role: 'group', 'aria-label': CARD.numbersTitle }, buttons),
      paceHint) };
  }
  function paintStickerTone(selected) {
    for (const { tone, control } of stickerOptions) control.setAttribute('aria-pressed', String(tone === selected));
  }

  function drawStickerPreview(spec) {
    paintStickerTone(spec.stickerTone);
    for (const { tone, sample } of stickerOptions) {
      let image;
      try {
        const { width, height } = sample.getBoundingClientRect();
        if (!width || !height) continue;
        const longEdge = Math.max(...previewPixels(width, height, globalThis.devicePixelRatio));
        image = renderShareSticker(spec, tone, { longEdge,
          createCanvas: (width, height) => h('canvas', { width, height }) });
        image.setAttribute('aria-hidden', 'true');
      } catch (error) {
        if (error.message !== SHARE.emptySticker) throw error;
        image = h('span', {}, SHARE.emptySticker);
      }
      sample.replaceChildren(image);
    }
  }
  function skinGroup(label, list, key) {
    list = visibleSkins(list, owned);
    const buttons = list.map(item => {
      const has = item.owned || owned.has(item.id);
      return h('button', {
        type: 'button', class: 'rn-chip', 'aria-pressed': String(skins[key] === item.id), disabled: has ? null : true,
        'aria-label': has ? `${label} ${item.name}` : `${label} ${item.name}, 상점에서 살 수 있어요`,
        onclick: () => {
          if (skins[key] === item.id) return;
          skins = { ...skins, [key]: item.id };
          ctx.store.set('skins', skins);
          list.forEach((entry, i) => buttons[i].setAttribute('aria-pressed', String(skins[key] === entry.id)));
          preloadFrameSkin(item.id).then(img => {
            if (img && !signal.aborted) {
              frames.clear();
              playback.redraw();
            }
          });
          changed();
        },
      }, item.name, has ? null : ' · 상점');
    });
    return h('div', { class: 'j4-stack' }, h('h3', { class: 'rn-h3' }, label), h('div', { class: 'rn-chips', role: 'group', 'aria-label': label }, buttons));
  }
  const hasLockedSkin = [...FRAMES, ...MAP_THEMES].some(item => !item.owned && !item.reward && !owned.has(item.id));
  const numberControls = numbersGroup();
  const stackError = h('p', { class: 'j4-caption', role: 'status', hidden: true });
  const mapThemeTools = skinGroup('지도 테마', MAP_THEMES, 'theme');
  const controls = h('details', { class: 'j4-share-more' },
    h('summary', {}, SHARE.more),
    h('div', { class: 'j4-stack j4-share-controls' },
      titleTools, templateTools, runnerTools, numberControls.row, arrangement.row, photoTools,
      ratioTools, gifChip, support,
      skinGroup('인증 틀', FRAMES, 'frame'), mapThemeTools, medalMark?.row,
      hasLockedSkin ? button('상점에서 더 보기', () => ctx.navigate('shop'), 'sm') : null, reset, suggestOff.row));
  const confirmationRow = h('label', { class: 'j4-option j4-confirm' }, confirmed, SHARE.privacyConfirmed);
  const sheet = h('dialog', { class: 'rn-sheet j4-share-sheet', 'aria-labelledby': 'j4-options-title' },
    h('div', { class: 'j4-row' }, h('h2', { class: 'rn-h2', id: 'j4-options-title' }, SHARE.privacy),
      actionIcon('close', '닫기', () => sheet.close())),
    ends.row, h('label', { class: 'j4-option' }, '가릴 범위', meters), privacyMessage,
    hideAll.row, forceHide ? h('p', { class: 'rn-sub' }, AGE_TEXT.underShare) : null, hideNames.row,
    confirmationRow);
  sheet.addEventListener('click', event => {
    if (event.target !== sheet) return;
    const box = sheet.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) sheet.close();
  });

  signal.addEventListener('abort', () => {
    endGesture();
    clearTimeout(runnerTimer);
    photo = frozen = null;
    mapRequest?.abort();
    frames.clear();
    if (sheet.open) sheet.close();
    stopExport();
    clearResults();
  }, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && job) stopExport('화면을 벗어나 만들기를 멈췄어요.');
  }, { signal });
  routeChanged({ opening: true });
  loadShareFonts().then(() => {
    if (!signal.aborted) playback.redraw();
  }).catch(() => { /* 글꼴을 받기 전 미리보기에는 기기 글꼴을 쓴다. */ });
  // 기다리는 동안 작은 러너가 제자리에서 달린다(움직임 컷, 움직임 줄이기면 멈춤). render가 없으면 예전 그림 한 장
  if (who && ctx.character?.render) {
    try {
      const view = ctx.character.render(workingSprite, who.look, { pose: 'run', size: 56, petStage: who.petStage, petWear: who.petWear });
      signal.addEventListener('abort', () => view.destroy?.(), { once: true });
    } catch { /* 그림 없이 */ }
  } else {
    waitingRunner(ctx).then(image => {
      if (!signal.aborted && image instanceof Element) workingSprite.replaceChildren(image);
    });
  }
  const medalSrc = equippedMedal?.art && new URL(equippedMedal.art, new URL('../assets/', import.meta.url)).href;
  preloadFrameSkin(skins.frame).then(img => {
    if (img && !signal.aborted && !frozen) {
      frames.clear();
      playback.redraw();
    }
  });
  const stickerRunner = Promise.resolve().then(() => who && ctx.character?.image?.(who.look, 'run',
    { size: 400, outline: false, shadow: false }));
  Promise.allSettled([runnerSprite(ctx, { forShare: true, withPet: false, who }), petFinale(ctx, who),
    preloadImage(medalSrc), stickerRunner, stackWho && runnerSprite(ctx, { forShare: true, withPet: false, who: stackWho })]).then(parts => {
    if (signal.aborted) return;
    [mapState.sprite, mapState.petEnd, mapState.medal, mapState.stickerRunner, mapState.stackRunner] = parts.map(part => part.value ?? null);
    spriteReady = true;
    refreshActions();
    refreshEditTools();
    if (!frozen) playback.redraw();
  });

  const actions = h('div', { class: 'j4-share-footer' }, working, messageRow,
    h('div', { class: 'rn-cta rn-cta--row' }, save, share));
  const preview = h('section', { class: 'j4-preview', 'aria-label': SHARE.preview },
    privacyLink, suggestionButtons,
    h('div', { class: 'j4-preview-stage' }, canvasWrap, stickerPreviews),
    // 2026-12-06: 되돌리기는 카드 위에 떠서 "기록 크게" 카드와 겹쳤다. 판 고르기 줄 끝으로 옮기고, 되돌릴 것이 있을 때만 보인다
    h('div', { class: 'j4-rail-row' }, panelRail, undo), hiddenRouteNotice, replay,
    isSampleRoute && h('p', { class: 'j4-caption' }, sampleRouteNotice), runnerNotice, stackError);
  const view = h('div', { class: 'j4-page j4-share j4-stack' },
    heading('인증 만들기', back), preview, formatTools, photoPicker, controls, previewMapMessage, previewRegionSlot, result, sheet);
  const observer = new ResizeObserver(() => playback.redraw());
  observer.observe(canvas);
  observer.observe(stickerPreviews);
  globalThis.addEventListener('resize', playback.redraw, { signal });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  if (suggestions.length) {
    try {
      ctx.store.set('settings', seenShareSuggestions(ctx.store.get('settings') ?? {}, suggestions, openedAt));
    } catch { /* 설정을 쓰지 못해도 인증 화면은 열린다. */ }
  }
  return { view, actions };
}

export function mount(container, ctx) {
  const lifecycle = new AbortController();
  let view;
  let actions;
  function unmount() {
    lifecycle.abort();
    actions?.remove();
    view?.remove();
  }
  try {
    const { signal } = lifecycle;
    const leave = ctx.route === 'share' ? enterImmersive(ctx, signal) : null;
    loadCss(import.meta.url, 'run.css');
    // 예전에 저장된 견본 기록 중 끝나는 시각이 미래인 것은 방금 끝난 것으로 바로잡는다(실제 기록은 그대로).
    const runs = latestRuns(ctx.store);
    const run = runs.find(record => record.id === ctx.params?.runId) ?? runs[0];
    function show(sampleRoute) {
      if (signal.aborted) return;
      const prepared = sampleRoute ?? prepareRoute(run?.route);
      const isSampleRoute = Boolean(sampleRoute);
      if (leave && run) ({ view, actions } = shareScreen(run, ctx, signal, leave, prepared, isSampleRoute));
      else view = runScreen(ctx, signal, runs, run, prepared, isSampleRoute);
      container.replaceChildren(view);
      if (actions) (container.closest('.rn-device') ?? view).append(actions);
    }

    if (isSampleRouteCandidate(run) && !liveRun?.active) {
      const top = leave ? heading('인증 만들기', shareBack(ctx, run))
        : runHeading(ctx);
      view = h('div', { class: 'j4-page j4-stack' }, top,
        h('p', { class: 'j4-caption', role: 'status' }, '견본 길을 불러오는 중이에요.'));
      container.replaceChildren(view);
      maps.getBundledBboxes({ signal }).then(bboxes => {
        if (!signal.aborted) return loadSampleRoute(run, { bboxes, signal });
      }).then(show).catch(error => {
        unmount();
        console.error(error);
      });
    } else show();
    return { unmount };
  } catch (error) {
    unmount();
    throw error;
  }
}
