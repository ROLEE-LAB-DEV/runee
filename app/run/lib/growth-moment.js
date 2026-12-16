import { displayStats as fallbackStats } from '../../core/engine-lite.js';
import { badge, button, card, h, icon, loadCss, note } from '../../core/ui.js';
import { assetUrl } from '../../character/asset-url.js';
import { STATS, STAT_BAR_MAX } from '../../core/labels.js';
import { GROWTH, GIFT } from '../../copy/ko.js';
import { stageBg } from '../../core/stage-bg.js';
import { formatKm } from './geo.js';
import { firstLookLine, lookCompare } from './look-compare.js';
import { bodyNotice } from './body-notice.js';
import { EVENTS } from '../../copy/inbox.js';
import { runHistoryForGrowth } from '../../core/run-growth-replay.js';
import { met as goalMet, weekStats, TARGET_CHOICES } from '../../core/goals.js';

/** 이 달리기(들)로 이번 주 목표를 채웠으면 한 줄(2026-12-12). 이미 채운 주이거나 목표가 없으면 null */
export function goalMetLine(ctx, runIds = []) {
  try {
    const runs = ctx.store.get('runs') ?? [];
    const status = ctx.goals?.status?.(runs);
    if (!status?.target || !status.met || status.goals?.completedBeforeDelete?.includes(status.weekStart)) return null;
    const ids = new Set(runIds.filter(Boolean));
    if (!ids.size) return null;
    const others = runHistoryForGrowth(ctx.store, runs).filter(run => !ids.has(run?.id));
    if (goalMet(status.target, weekStats(others, status.weekStart, ctx.store.get('settings')))) return null;   // 이 달리기 전부터 채운 주
    const { type, n } = status.target;
    const label = TARGET_CHOICES.find(choice => choice.type === type && choice.n === n)?.label ?? `주 ${n}${type === 'days' ? '회' : '분'}`;
    return GROWTH.goalMet(label);
  } catch { return null; }
}

/** 이 달리기로 채운 기록 행사 한 줄 + 선물함 단추(결과 화면 공통, 2026-12-11). 채운 것이 없으면 null */
export function eventDoneNote(result, openInbox) {
  const done = (result?.eventsDone ?? []).filter(entry => entry?.note);
  if (!done.length) return null;
  return h('div', { class: 'j4-stack', 'data-event-done': 'true' },
    done.map(entry => h('p', { class: 'j4-caption' }, EVENTS.doneInResult(entry.note))),
    openInbox ? button(EVENTS.toInbox, openInbox, 'sm') : null);
}

/** 이번 달리기로 새로 생겨 아직 안 연 완주 선물(오늘의·주간) 줄들(2026-12-12). 없으면 []. 결과 장면에서 바로 건넨다 */
export function newGiftEntries(ctx, result) {
  try {
    const fresh = new Set((result?.gifts ?? []).filter(entry => entry?.kind === 'daily' || entry?.kind === 'weekly').map(entry => entry.kind + ':' + entry.key));
    if (!fresh.size) return [];
    return (ctx.giftsUnseen?.() ?? []).filter(entry => fresh.has(entry.kind + ':' + entry.key));
  } catch { return []; }
}

const standUrl = { href: assetUrl('whole/w-L1-stand.webp') };   // 캐릭터 그림 주소를 못 받을 때 대신 쓰는 전신 그림(옛 preset/p01 대체)

export function biggestGain(gains, stats = STATS) {
  let biggest = null;
  for (const [stat, value] of Object.entries(gains ?? {})) {
    if (stats[stat] && Number.isFinite(value) && value >= 0.05 && value > (biggest?.value ?? 0)) {   // 0.0으로 보일 만큼 작으면 "가장 많이 올랐어요" 줄을 두지 않는다
      biggest = { stat, label: stats[stat].name, value };
    }
  }
  return biggest;
}

export function growthMoment(result, { stats = STATS, stages, bodyChangeVisible = true, distanceM, firstRecord = false } = {}) {
  if (result.capped?.past) return { stage: null, biggest: null, title: GROWTH.pastTitle };
  const biggest = biggestGain(result.gains, stats);
  const stage = bodyChangeVisible ? result.stageUp?.to : null;
  const stageName = stages?.find(entry => entry.n === stage)?.name;
  if (stage) return {
    stage, biggest, title: result.stageUp?.back ? GROWTH.stageBack(stage) : GROWTH.stageUp(stage, stageName),
  };
  return {
    stage: null, biggest, title: Number.isFinite(distanceM) ? GROWTH.runTitle(formatKm(distanceM), firstRecord) : GROWTH.applied,
  };
}

export function enterImmersive(ctx, signal, open) {
  if (signal.aborted) return () => {};
  const set = ctx.setImmersive
    ? on => ctx.setImmersive?.(on)
    : on => {
      if (on) document.body.dataset.immersive = '1';
      else delete document.body.dataset.immersive;
    };
  let active = true;
  const leave = () => {
    if (!active) return;
    active = false;
    signal.removeEventListener('abort', leave);
    set(false);
  };
  signal.addEventListener('abort', leave, { once: true });
  try {
    set(true);
    open?.();
    return leave;
  } catch (error) {
    leave();
    throw error;
  }
}

export function noticeText({ level, text, quietEarly }) {
  return h('p', { class: 'j4-notice', 'data-level': level, 'data-early-quiet': quietEarly ? 'true' : null }, text);
}

export function growthBatteryLine(summary, visibleNotices = summary.notices) {
  return summary.batteryLine && !visibleNotices.some(({ text }) => text === summary.batteryLine) &&
    h('p', { class: 'j4-caption' }, summary.batteryLine);
}

export function createGrowthSequence(notices) {
  const prominent = notices.filter(({ level }) => level >= 2);
  const quiet = notices.filter(({ level }) => level === 1);
  let phase = prominent.length ? 'notice' : 'celebration';
  return {
    prominent, quiet,
    get phase() { return phase; },
    confirm() { if (phase === 'notice') phase = 'celebration'; },
    finish() { if (phase === 'celebration') phase = 'finished'; },
  };
}

// 내 캐릭터의 지금 전신 그림(작은 것). 못 구하면 null → 기본 그림
function ownFigure(ctx) {
  try { return ctx.character?.figureSrc?.(ctx.shownCharacter ? ctx.shownCharacter(ctx.store.get('character')) : ctx.store.get('character'), 'stand', true) || null; } catch { return null; }
}

export function growthMomentValues(engine, body, gains) {
  const stats = engine?.displayStats ? engine.displayStats(body) : fallbackStats(body);
  return Object.fromEntries(Object.keys(STATS).map(stat => [stat, {
    total: stats[stat], before: stats[stat] - (gains?.[stat] ?? 0),
  }]));
}

// petCard: false면 결과 안의 "친구가 기다려요" 카드를 빼요(닫자마자 만남 창이 바로 열릴 때 두 번 보이지 않게, 2026-12-11)
// 2026-12-12 결과 화면 하나로: 홈의 "성장에 반영하기"도 이 장면을 쓴다.
//   runIds: 이번에 반영한 기록들(이번 주 목표 한 줄 판정), restText: 쉬고 돌아온 한 줄(홈이 반영 전에 잰 값),
//   batch: 기록 여럿을 한꺼번에 반영한 홈의 한 장 요약 { count, lines, highlight } — 같은 틀에 "달린 기록 N개" 제목과 요약 줄.
//          highlight: 제목 아래 큰 줄(리그 승급 "리그 4 → 리그 5 승급", 예전 한 장 요약처럼).
// 줄 순서(본기지 12-12): 축하(거리·모습 변화·능력치) → 이번 주 목표·행사 같은 한 줄 소식 → 펫 만남 → 첫 2주 알림 같은 조용한 줄 → 단추
export function showGrowthMoment({ ctx, result, summary, runId, runIds, distanceM, signal, returnFocus, onClose, petCard = true, restText = null, batch = null }) {
  try { loadCss(import.meta.url, '../run.css'); } catch { /* 스타일을 못 붙여도 장면은 연다 */ }   // 홈에서 열 때도 같은 모양(2026-12-12)
  const stats = ctx.labels?.STATS ?? STATS;
  const max = ctx.labels?.STAT_BAR_MAX ?? STAT_BAR_MAX;
  const bodyChangeVisible = ctx.store.get('settings')?.bodyChangeVisible !== false;
  const lookChanges = bodyChangeVisible && !ctx.store.get('appearance')?.lockStage;
  const baselineOnly = summary.baselineOnly || result.capped?.past;
  // 같은 뜻 한 번만(2026-12-12 후속): 쉬고 돌아온 한 줄(되찾은 기본기)이 있으면 "오랜만의 달리기를 성장에 반영했어요" 알림은 뺀다
  const notices = (summary.notices ?? []).filter(notice => !(restText && notice?.code === 'welcome-back'));
  const moment = growthMoment(result, {
    stats, stages: ctx.labels?.STAGES, bodyChangeVisible: lookChanges, distanceM,
    firstRecord: !baselineOnly && notices.some(({ code }) => code === 'first-record'),
  });
  const { stage, biggest } = moment;
  const title = batch && !stage ? GROWTH.batchTitle(batch.count) : moment.title;
  // 한 줄 소식(이번 주 목표·행사·수집·친해짐·기록 기념·쉬고 돌아온 몫·선물 다 받은 주)
  const goalLine = baselineOnly ? null : goalMetLine(ctx, runIds ?? [runId]);
  // 단계로 받은 것(7 레이스 킷 · 8 금빛 레이스 킷 GROWTH.raceGold · 9 레이스 패치)은 단계 차례로 한 줄씩. 나머지 기록 기념은 이름을 모아 한 줄
  // 7·9단계에 처음 올라 받은 것(레이스 킷·레이스 패치)은 "7단계 기념으로 …" 한 줄씩(2026-12-14). 나머지만 "기록 기념으로 …"
  const stageItems = (result.newItems ?? []).map(id => ctx.catalog?.itemById?.(id)).filter(item => item?.unlock?.stage).sort((a, b) => a.unlock.stage - b.unlock.stage);   // 7 → 8(금빛 레이스 킷, raceGold 줄) → 9 차례로
  const otherItems = (result.newItems ?? []).filter(id => !stageItems.some(item => item.id === id));
  const itemNames = otherItems.map(id => ctx.catalog?.itemById?.(id)?.name).filter(Boolean);
  // 리그 승급(2026-12-12 2~4주차): 기록 하나를 반영해도 그 자리에서 "산책로 리그 3 → 산책로 리그 2 승급"을 알린다.
  //   예전에는 한꺼번에 반영한 묶음에서만 보였고, 하나씩 반영하면 다음에 대결 화면을 열 때에야 늦게 알았다.
  //   보여 준 뒤 확인 처리한다(core/ladder-seen.js) — 대결 화면이 같은 승급을 또 꺼내지 않게.
  //   첫 기록(첫 2단계) 장면에는 넣지 않는다: 그 장면은 몸이 처음 변한 것 하나만 크게 보여 준다(첫 주 방 결정). 다음 승급 때 함께 알린다.
  const firstMoment = Boolean(result.stageUp?.first) || notices.some(({ code }) => code === 'first-record');
  // 완주 선물 건네기(2026-12-12): 첫 기록 장면에는 넣지 않는다(몸 변화 하나만 크게). 그 선물은 홈 카드로 받는다.
  const giftEntries = baselineOnly || firstMoment ? [] : newGiftEntries(ctx, result);
  let promotionLine = baselineOnly ? null : batch?.highlight ?? null;
  if (!baselineOnly && !promotionLine && !firstMoment) {
    try {
      const promotion = ctx.promotion?.pending?.();
      const label = ctx.labels?.leagueLabel;
      if (promotion && label) promotionLine = GROWTH.leagueUp(label(promotion.from), label(promotion.to));
    } catch { /* 승급 줄 없이 연다 */ }
  }
  if (promotionLine) { try { ctx.promotion?.acknowledge?.(); } catch { /* 다음 대결 화면이 알린다 */ } }
  // 승급 까닭 한 줄("달려서 능력치가 오르면 리그가 올라요…")은 처음 세 번만(2026-12-12 3달째 이후: 180일 동안 승급마다 열다섯 번 넘게 같은 줄)
  const leagueWhy = promotionLine ? leagueWhyOnce(ctx.store) : false;
  if (!baselineOnly) ctx.ui?.sound?.(result.ladder?.leagueUp || promotionLine ? 'promotion' : stage ? 'stage' : 'growth', ctx.store.get('settings'));
  const values = baselineOnly ? null : growthMomentValues(ctx.engine, ctx.store.get('body'), result.gains);
  // 몸 모습 비교(2026-12-09): 보이는 단계가 오르면 "처음 ↔ 지금"(첫 2단계는 크게, 그 뒤는 짧게). 고정·끄기를 쓰면 없다.
  const compare = !baselineOnly && stage && result.stageUp?.from ? lookCompare(ctx, {
    character: ctx.shownCharacter?.(ctx.store.get('character')) ?? ctx.store.get('character'),
    from: result.stageUp.from, to: result.stageUp.to, first: !!result.stageUp.first,
    next: result.look?.next ? { stage: result.look.next, runs: result.look.runs } : null, signal,
  }) : null;
  // 10분이 안 된 첫 달리기(아직 1단계): "10분 이상 달린 날, 처음으로 모습이 바뀌어요" 한 줄(2026-12-09)
  const laterLine = !baselineOnly && !stage ? firstLookLine(ctx) : null;
  const newLookLine = baselineOnly ? null : bodyNotice(ctx);   // 새 모습 그림(몸 꾸러미)을 아직 못 받았을 때만(2026-12-10)
  // 2026-12-06: 색칠·소품 전의 원본(또는 다른 사람의 대신 그림)이 먼저 보였다가 완성 그림으로 바뀌어 "캐릭터가 변한다"고 보였다.
  //   완성 그림이 올 때까지 원본은 숨기고, 못 오면(1.5초) 그때 원본을 보인다. 대신 그림(standUrl)은 원본 주소조차 없을 때만.
  const waitingFigure = h('img', { src: ownFigure(ctx) || standUrl.href, alt: '내 캐릭터', style: { visibility: 'hidden' } });
  const showWaiting = () => { waitingFigure.style.visibility = ''; };
  const stand = h('div', { class: 'j4-moment-character rn-anim-pop' }, waitingFigure);
  const bars = baselineOnly ? [] : summary.gains.map(({ stat, label, value }, index) => {
    const gain = result.gains[stat];
    const { total, before: previous } = values[stat];
    const before = Math.min(1, Math.max(0, previous / max));
    return h('div', { class: 'rn-stat', 'data-stat': stat,
      style: { '--val': before, '--gain': Math.min(1 - before, gain / max), '--delay': `${700 + index * 60}ms` } },
      h('span', { class: 'rn-stat__icon' }, icon('stat-' + stat)), h('span', { class: 'rn-stat__name' }, label),
      h('span', { class: 'rn-stat__bar' }), h('span', { class: 'rn-stat__val' }, total.toFixed(1), h('small', {}, value)));
  });
  const reward = badge([icon('sweat'), `땀방울 +${summary.sweat}`], 'accent');
  // 오른 것이 없으면(주간 한도 등으로 +0.0) "지구력이 올랐어요" 같은 까닭 줄을 빼고 한도 문구만 남긴다(2026-12-12 2~4주차)
  const gainedTotal = Object.values(result.gains ?? {}).reduce((sum, value) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
  const reasons = baselineOnly || gainedTotal >= 0.05
    ? (summary.reasons ?? []).map(reason => /[.!?…]$/.test(reason) ? reason : reason + '.').join(' ') : '';
  const sequence = createGrowthSequence(baselineOnly ? [] : notices);
  let leave;
  const cleanup = () => {
    dialog.remove();
    signal.removeEventListener('abort', cleanup);
    leave?.();
  };
  function close() {
    cleanup();
    if (!signal.aborted) { returnFocus?.focus?.(); onClose?.(); }
  }
  function go(route, params) {
    cleanup();
    ctx.navigate(route, params);
    onClose?.();
  }
  const dialog = h('dialog', { class: 'j4-moment', 'aria-labelledby': 'j4-moment-title', onclick: finish, style: stageBg('growth') ? { '--rn-moment-bg': `url('${stageBg('growth')}')` } : null, 'data-bg': stageBg('growth') ? '1' : null });
  const quiet = h('div', { class: 'j4-notice-stack', hidden: true }, sequence.quiet.map(noticeText));
  function finish() {
    if (sequence.phase !== 'celebration') return;
    sequence.finish();
    dialog.classList.add('is-finished');
    quiet.hidden = !sequence.quiet.length;
  }

  // 줄 하나 + 단추 하나(2시간 안내·상점·결제 안내 없음). 2개 이상이면 "모두 열기 (N개)"로 한 번에
  function giftLine(entries) {
    const many = entries.length > 1;
    const text = many ? GIFT.arrivedMany(entries.length) : entries[0].kind === 'weekly' ? GIFT.arrivedWeekly : GIFT.arrivedDaily;
    return h('div', { class: 'j4-stack', 'data-gift-line': 'true' },
      h('p', { class: 'j4-caption' }, text),
      button(many ? GIFT.openAll(entries.length) : GIFT.openOne, event => {
        event?.stopPropagation?.();
        ctx.openGifts?.(entries, many ? { all: true } : undefined);
      }, 'sm'));
  }

  function celebrate() {
    if (baselineOnly) {
      dialog.replaceChildren(h('div', { class: 'j4-moment-inner' },
        h('h1', { class: 'rn-h2', id: 'j4-moment-title', tabindex: '-1' }, GROWTH.pastTitle),
        h('p', { class: 'j4-caption' }, GROWTH.pastBaseline),
        button('닫기', close, 'primary lg block')));
      dialog.querySelector('h1').focus();
      return;
    }
    const news = [
      goalLine && h('p', { class: 'j4-caption', 'data-goal-met': 'true' }, goalLine),
      eventDoneNote(result, () => go('inbox')),
      summary.collectionLine && h('p', { class: 'j4-caption', 'data-collection': 'true' }, summary.collectionLine),
      summary.bondLine && h('p', { class: 'j4-caption', 'data-bond': 'true' }, '♥ ' + summary.bondLine),
      ...stageItems.map(item => item.id === 'tint-race-gold'
        ? h('p', { class: 'j4-caption', 'data-race-gold': 'true', 'data-stage-item': item.id }, GROWTH.raceGold)
        : h('p', { class: 'j4-caption', 'data-stage-item': item.id },
          GROWTH.stageItem(item.unlock.stage, item.name, GROWTH.stageItemWear?.[item.patch ? 'patch' : item.slot === 'outfit' ? 'outfit' : '']))),
      otherItems.length && h('p', { class: 'j4-caption', 'data-new-items': 'true' }, GROWTH.newItems(itemNames)),
      restText && h('p', { class: 'j4-caption', 'data-rest': 'true' }, restText),
      // 땀방울이 가득 찼다는 줄("쓰면 다시 모여요")은 상점으로 이끄는 말이라, 하루·주간·능력치 한도 문구가 나오는 날에는 뺀다(원칙 9-1, 2026-12-12 2달째: 주간 한도 날에 함께 나왔다)
      result.sweatFull && !summary.hasCap && !summary.capMessage && !Object.values(result.capped ?? {}).some(Boolean) && h('p', { class: 'j4-caption' }, GROWTH.sweatFull),
      result.giftWeekFull && ctx.giftCopy?.TEXT?.weekFull && h('p', { class: 'j4-caption' }, ctx.giftCopy.TEXT.weekFull),
      giftEntries.length && giftLine(giftEntries),
    ].filter(Boolean);
    dialog.replaceChildren(h('div', { class: 'j4-moment-inner' },
      h('h1', { class: 'rn-h1', id: 'j4-moment-title', tabindex: '-1' }, title),
      promotionLine && h('p', { class: 'rn-h3', 'data-league-up': 'true', style: { textAlign: 'center', margin: 0 } }, promotionLine),
      leagueWhy && h('p', { class: 'j4-caption', 'data-league-why': 'true', style: { textAlign: 'center' } }, GROWTH.leagueWhy),
      ...(batch?.lines ?? []).filter(Boolean).map(line => h('p', { class: 'j4-caption', 'data-batch': 'true' }, line)),
      biggest && h('p', { class: 'j4-caption' }, GROWTH.biggestGain(biggest.label, biggest.value)),
      summary.distanceLine && h('p', { class: 'j4-caption' }, summary.distanceLine),
      summary.timeLine && h('p', { class: 'j4-caption', 'data-time-reward': 'true' }, summary.timeLine),
      summary.activityLine && h('p', { class: 'j4-caption' }, summary.activityLine),
      laterLine,
      newLookLine,
      compare || h('div', { class: 'j4-moment-stage' },
        stage && h('div', { class: 'j4-moment-rays', 'aria-hidden': 'true' }),
        h('div', { class: 'rn-stage__floor', 'aria-hidden': 'true' }), stand),
      card(bars, reasons && h('p', { class: 'j4-caption' }, reasons),
        summary.capMessage && note(summary.capMessage),
        summary.exclusionLine && h('p', { class: 'j4-caption' }, summary.exclusionLine),
        h('div', { class: 'j4-moment-reward rn-anim-pop' }, reward),
        growthBatteryLine(summary, sequence.quiet),
        !sequence.prominent.length && summary.capSaved && h('p', { class: 'j4-caption' }, summary.capSaved)),
      news.length ? h('div', { class: 'j4-stack', 'data-news': 'true' }, news) : null,
      petCard ? ctx.pets?.card?.({ compact: true }) : null,
      quiet,
      h('div', { class: 'j4-moment-actions' },
        runId ? button([icon('camera'), '인증으로 남기기'], () => go('share', { runId }), 'primary lg block') : null,
        button('성장 화면으로', () => go('growth')),
        button('닫기', close))));
    dialog.querySelector('h1').focus();
    const animations = (dialog.getAnimations?.({ subtree: true }) ?? [])
      .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime));
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (dialog.open && !signal.aborted) finish();
    });
  }

  function showNotice() {
    dialog.replaceChildren(h('div', { class: 'j4-moment-inner j4-moment-notice' },
      h('h1', { class: 'rn-h2', id: 'j4-moment-title' }, '이번 달리기 알림'),
      h('div', { class: 'j4-notice-stack', role: 'status', 'aria-live': 'polite' }, sequence.prominent.map(noticeText)),
      growthBatteryLine(summary),
      summary.capSaved && h('p', { class: 'j4-caption' }, summary.capSaved),
      button('확인', event => {
        event.stopPropagation();
        sequence.confirm();
        celebrate();
      }, 'primary lg block')));
    dialog.querySelector('button').focus();
  }
  const character = ctx.store.get('character');
  dialog.addEventListener('close', close);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  try {
    signal.addEventListener('abort', cleanup, { once: true });
    leave = enterImmersive(ctx, signal, () => {
      document.body.append(dialog);
      dialog.showModal();
      if (sequence.phase === 'notice') showNotice();
      else celebrate();
    });
  } catch (error) {
    cleanup();
    throw error;
  }

  if (!baselineOnly && character && ctx.character?.image) {
    const look = ctx.shownCharacter?.(character) ?? { ...character, ...(stage && { stage }), bodyChangeVisible };
    const fallbackTimer = setTimeout(showWaiting, 1500);
    Promise.resolve().then(() => ctx.character.image(look, 'stand', { scale: ctx.character.pixelScale?.() ?? 1 })).then(image => {
      clearTimeout(fallbackTimer);
      if (!image?.nodeType) { showWaiting(); return; }
      if (!dialog.open || !dialog.isConnected) return;
      image.setAttribute('role', 'img');
      image.setAttribute('aria-label', '내 캐릭터');
      stand.replaceChildren(image);
    }).catch(() => { clearTimeout(fallbackTimer); showWaiting(); });
  } else showWaiting();
}

/** 승급 까닭 줄을 이번에 보일까: 지금까지 보인 횟수가 LEAGUE_WHY_TIMES보다 적으면 세고 true. 저장소가 없으면 늘 보인다. */
export const LEAGUE_WHY_TIMES = 3;
export function leagueWhyOnce(store) {
  try {
    const app = store?.get?.('app') ?? {};
    const shown = Number(app.leagueWhyShown) || 0;
    if (shown >= LEAGUE_WHY_TIMES) return false;
    store.set('app', { ...app, leagueWhyShown: shown + 1 });
    return true;
  } catch { return true; }
}
