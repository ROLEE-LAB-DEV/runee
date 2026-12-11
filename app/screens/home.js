import * as tester from '../core/tester.js';
import { hasPending as inboxHasPending } from '../core/inbox.js';
import { INBOX } from '../copy/inbox.js';
import { TESTER } from '../copy/tester.js';
import { GROWTH, HOME_GROWTH, LIMITS, LOOK, SAVED } from '../copy/ko.js';
import { firstLookLine, lookCompare } from '../run/lib/look-compare.js';
import { eventDoneNote } from '../run/lib/growth-moment.js';
import { bodyNotice } from '../run/lib/body-notice.js';
import { voice } from '../copy/voice.js';
import { stageBg } from '../core/stage-bg.js';
import { ratingText } from '../core/release.js';
import * as growthBatch from '../core/growth-batch.js';
import { josa } from '../copy/josa.js';
import { reasonText } from '../copy/engine-text.js';
import { recentLevelThree, selectNotices, softenEarlyNotices, inEarlyWeeks, isSpikeNotice } from '../run/lib/notices.js';
import { legacyRepickChoices, repickLegacy, resting } from '../core/pet.js';
import { hasDayStamp, weekOf } from '../core/record-summary.js';
import { kstDay, recordDateText, recordDay } from '../core/kst.js';
import { isAppliedRun, isRecordedRun, isSampleRun, isWaitingRun } from '../core/run-eligibility.js';
import { PET_REPICK } from '../copy/run-8.js';
import { competition as COMPETITION } from '../copy/competition.js';
import { HOME_SWEAT } from '../copy/rewards.js';
import { recordDuration, track as TRACK } from '../copy/track.js';
import { runTiming } from '../run/lib/auto-pause.js';

const AVATAR_SIZE = 260;
const DAY_MS = 24 * 60 * 60 * 1000;
const VISIT_KEY = 'runee.home.visits';
const CAP_COPY = LIMITS.day;
const DAILY_BATTLE = { contestId: 'daily', gear: '1' };

function hasCertification(certs, runId) {
  return certs.some(cert => cert?.runId === runId);
}

function calendarDay(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

function reopenedToday(now) {
  const date = new Date(calendarDay(now) * DAY_MS).toISOString().slice(0, 10);
  try {
    const saved = JSON.parse(sessionStorage.getItem(VISIT_KEY));
    if (saved?.date === date) return true;
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ date }));
  } catch { /* 저장소를 사용할 수 없어도 인사는 보여요. */ }
  return false;
}

function greeting(now, runs, settings) {
  const today = Date.parse(kstDay(now)) / DAY_MS;
  let latest = -Infinity;
  for (const run of runs) {
    if (!isRecordedRun(run, settings) || isSampleRun(run)) continue;
    const day = Date.parse(recordDay(run)) / DAY_MS;
    if (day <= today) latest = Math.max(latest, day);
  }
  if (latest === -Infinity) return voice('firstWait');
  const days = today - latest;
  if (days === 0) return voice('ranToday');
  if (days <= 2) return null;
  if (days <= 13) return voice('backSoon');
  return voice('backLong');
}

/** 마지막 달리기(직접 입력 제외) 뒤로 며칠이 지났는지. 기록이 없으면 null. */
function restDaysOf(now, runs, settings) {
  const today = Date.parse(kstDay(now)) / DAY_MS;
  let latest = -Infinity;
  for (const run of runs) {
    if (!isRecordedRun(run, settings) || isSampleRun(run)) continue;
    const day = Date.parse(recordDay(run)) / DAY_MS;
    if (day <= today) latest = Math.max(latest, day);
  }
  return latest === -Infinity ? null : today - latest;
}

const sumOf = obj => Object.values(obj ?? {}).reduce((a, b) => a + b, 0);

function loadNotice(h, notice, closeButton = null) {
  return h('div', { class: 'rn-note home-load-notice', 'data-level': notice.level },
    h('p', {}, notice.text), closeButton);
}

export function mount(container, ctx) {
  const { store, navigate, labels, ui } = ctx;
  const { h, button, icon } = ui;
  ui.loadCss(import.meta.url, 'home.css');

  let avatar;
  let closeSheet;
  let sheetObserver;
  let noticeTimer;
  let vibrationTimers = [];
  let mounted = true;
  let queued = false;
  const openedAt = new Date();
  let speechDay = calendarDay(openedAt);
  let reopened = reopenedToday(openedAt);
  let monologue;
  const app = store.get('app');
  if (!app?.onboardedAt && store.get('character')) {
    store.set('app', { ...app, onboardedAt: openedAt.toISOString() });
  }

  function apply(runId) {
    let result;
    const beforeParts = ctx.engine.statParts?.(store.get('body'));
    const regainBefore = beforeParts ? sumOf(Object.fromEntries(labels.STAT_KEYS.map(key => [key, beforeParts[key].toRegain]))) : 0;
    const gapBefore = restDaysOf(new Date(), (store.get('runs') ?? []).filter(run => run.id !== runId), store.get('settings'));
    const firstGoalBefore = store.get('goals')?.firstMetWeek;
    try { result = ctx.applyRun(runId); }
    catch { result = { pending: true }; }
    if (!result) {
      draw();
      return;
    }

    // 첫 2주: 평소보다 많이·주간 한도 알림은 위의 상자 대신 결과 아래 조용한 한 줄(2026-12-11)
    const shownNotices = softenEarlyNotices(selectNotices(result.notices, store.get('settings')), store.get('profile')?.joinedAt);
    const notice = shownNotices.find(item => !item.quietEarly);
    const quietEarly = shownNotices.filter(item => item.quietEarly);
    const meeting = !firstGoalBefore && store.get('goals')?.firstMetWeek && result.petQueue?.find(entry => entry.kind === 'basic');
    const content = result.pending
      ? ui.errorBox('성장을 반영하지 못했어요', button('다시 시도', () => {
        sheetObserver?.disconnect();
        sheetObserver = null;
        closeSheet?.();
        closeSheet = null;
        apply(runId);
      }))
      : growthResult(result, notice, restLine(regainBefore, gapBefore), runId, { petCard: !meeting });   // 창을 닫으면 만남이 바로 열리니 창 안의 "친구가 기다려요"는 두 번 보이지 않게(2026-12-11)
    // 이번 주 선물을 다 받은 날: 조용한 한 줄(상점 안내 없음). 받은 선물은 창을 닫으면 홈의 카드에서 건네받는다
    if (!result.pending && result.giftWeekFull) content.append(h('p', { class: 'rn-sub' }, ctx.giftCopy.TEXT.weekFull));
    if (!result.pending) quietEarly.forEach(item => content.append(h('p', { class: 'rn-sub', 'data-early-quiet': 'true' }, item.text)));
    // 제목은 방금 달린 것부터(2026-12-11 첫 주 점검): "5.1km, 잘 달렸어요". 거리를 모르면 예전 제목
    const appliedRun = (store.get('runs') ?? []).find(run => run.id === runId);
    const runTitle = Number.isFinite(appliedRun?.distanceM) && appliedRun.distanceM > 0
      ? GROWTH.runTitle(labels.km(appliedRun.distanceM).replace(/km$/, ''), false) : notice ? '' : GROWTH.applied;
    closeSheet = ui.sheet({
      title: result.pending ? '' : runTitle,
      body: content,
    });
    const dialog = content.closest('.rn-sheet');
    dialog.setAttribute('aria-label', result.pending ? '성장을 반영하지 못했어요' : '달리기를 성장에 반영했어요');
    // 공통 시트는 닫기 버튼과 바깥 영역 모두에서 요소를 제거한다.
    sheetObserver = new MutationObserver(() => {
      if (dialog.isConnected) return;
      sheetObserver.disconnect();
      sheetObserver = null;
      closeSheet = null;
      draw();
      if (meeting && ctx.pets.queue().some(entry => entry.key === meeting.key)) {
        ctx.pets.openMeet(meeting);
        return;
      }
      const next = container.querySelector('.home-next-step');
      (next?.querySelector('button') ?? next)?.focus({ preventScroll: true });
    });
    sheetObserver.observe(dialog.parentElement, { childList: true });
    if (!result.pending) {
      const settings = store.get('settings');
      ui.vibrate('growth', settings);
      ui.sound(result.ladder?.leagueUp ? 'promotion' : result.stageUp ? 'stage' : 'growth', settings);
      if (result.collection?.length) setTimeout(() => ui.sound('collection', settings), 700);
      // 진동 패턴이 서로 끊기지 않도록 이어서 울려요.
      vibrationTimers.forEach(clearTimeout);
      vibrationTimers = [];
      if (result.stageUp) vibrationTimers.push(setTimeout(() => ui.vibrate('stage', settings), 15));
      if (result.newItems?.length) {
        vibrationTimers.push(setTimeout(() => ui.vibrate('medal', settings), result.stageUp ? 115 : 15));
      }
    }
  }

  // 지난 기록 여러 개를 한꺼번에 반영: 창은 한 번, 효과음·진동도 한 번(한 장 요약). 기록 하나면 apply()의 창 그대로.
  function applyBatch(ids) {
    if (ids.length < 2) { if (ids.length) apply(ids[0]); return; }
    const runsBefore = store.get('runs') ?? [];
    const picked = ids.map(id => runsBefore.find(run => run.id === id)).filter(Boolean);
    const partsBefore = ctx.engine.statParts?.(store.get('body')) ?? null;
    const firstGoalBefore = store.get('goals')?.firstMetWeek;
    const results = [];
    const done = [];
    let stuck = 0;
    for (const run of picked) {
      let result;
      try { result = ctx.applyRun(run.id); } catch { result = { pending: true }; }
      if (!result) continue;
      if (result.pending) { stuck++; continue; }
      results.push(result);
      done.push(run);
    }
    if (!results.length) { draw(); if (stuck) ctx.toast?.('성장을 반영하지 못했어요. 기록은 그대로 있어요.'); return; }
    const partsAfter = ctx.engine.statParts?.(store.get('body')) ?? null;
    const sum = growthBatch.summarizeBatch(results, done, { parts: { before: partsBefore, after: partsAfter }, statKeys: labels.STAT_KEYS, checked: picked.length });
    const lookChanges = store.get('settings')?.bodyChangeVisible !== false && !store.get('appearance')?.lockStage;
    const stage = lookChanges ? sum.stageUp : null;
    const promotion = sum.leagueUp ? ctx.promotion?.pending?.() : null;
    const dateText = iso => labels.dateKo(new Date(iso));
    const bigStat = growthBatch.biggest(sum.gains);
    const big = stage ? { text: stage.back ? GROWTH.stageBack(stage.to) : GROWTH.stageUp(stage.to, labels.STAGES.find(item => item.n === stage.to)?.name) }
      : promotion ? { text: `${labels.leagueLabel(promotion.from)} → ${labels.leagueLabel(promotion.to)} 승급` }
        : bigStat ? { text: GROWTH.statUp(labels.STATS[bigStat.stat].name, bigStat.value) } : null;
    const copy = growthBatch.BATCH_COPY;
    const content = h('div', { class: 'rn-stack home-result' },
      h('div', { class: 'rn-stack home-result-summary' },
        sum.from ? h('p', { class: 'rn-sub' }, copy.period(dateText(sum.from), dateText(sum.to), sum.days)) : null,
        big ? h('p', { class: 'home-stage-up' }, big.text) : null,
        stage ? compareFor({ ...stage, first: stage.from === 1 && !stage.back }, null) : null,
        h('dl', { class: 'home-gains' }, labels.STAT_KEYS.map((key, index) => {
          const gain = sum.gains[key] ?? 0;
          const amount = h('span', { class: 'rn-num', 'aria-hidden': 'true' });
          ui.countUp(amount, 0, gain, { digits: 1, ms: 600, delay: index * 150 });
          return h('div', { class: 'rn-between' },
            h('dt', {}, labels.STATS[key].name),
            h('dd', { class: 'home-gain-value' }, h('span', { class: 'rn-cap' }, '오른 능력치'), amount, h('span', { class: 'rn-sr' }, gain.toFixed(1))));
        })),
        sum.form ? h('p', { class: 'rn-sub rn-num' }, copy.formLine(sum.form)) : null,
        h('p', { class: 'rn-row' }, icon('sweat'), h('strong', {}, `땀방울 +${sum.sweat}`))),
      sum.manual ? h('p', { class: 'rn-sub' }, copy.manual(sum.manual)) : null,
      sum.merged ? h('p', { class: 'rn-sub' }, copy.merged(sum.merged)) : null,
      sum.capLine ? ui.note(sum.capLine) : null,
      sum.collection.length ? ui.note(ctx.medals.lib.collectionLine(sum.collection)) : null,
      sum.newItems.length ? ui.note('기록 기념을 받았어요') : null,
      results.at(-1)?.giftWeekFull ? h('p', { class: 'rn-sub' }, ctx.giftCopy.TEXT.weekFull) : null,
      eventDoneNote({ eventsDone: results.flatMap(r => r.eventsDone ?? []) }, () => navigate('inbox')),   // 이 묶음으로 채운 행사(2026-12-11)
      stuck ? ui.errorBox(`${stuck}개는 성장을 반영하지 못했어요`, button('다시 시도', () => {
        sheetObserver?.disconnect(); sheetObserver = null; closeSheet?.(); closeSheet = null;
        applyBatch(ids.filter(id => (store.get('runs') ?? []).some(run => run.id === id && !run.applied && !run.past)));
      })) : null);
    closeSheet = ui.sheet({ title: copy.title(sum), body: content });   // "N개 확인 · 성장 대상 M개 · 제외 K개"
    const dialog = content.closest('.rn-sheet');
    dialog.setAttribute('aria-label', copy.title(sum));
    const meeting = !firstGoalBefore && store.get('goals')?.firstMetWeek && results.flatMap(r => r.petQueue ?? []).find(entry => entry.kind === 'basic');
    sheetObserver = new MutationObserver(() => {
      if (dialog.isConnected) return;
      sheetObserver.disconnect(); sheetObserver = null; closeSheet = null;
      draw();
      if (meeting && ctx.pets.queue().some(entry => entry.key === meeting.key)) { ctx.pets.openMeet(meeting); return; }
      const next = container.querySelector('.home-next-step');
      (next?.querySelector('button') ?? next)?.focus({ preventScroll: true });
    });
    sheetObserver.observe(dialog.parentElement, { childList: true });
    const settings = store.get('settings');
    ui.vibrate('growth', settings);
    ui.sound(sum.leagueUp ? 'promotion' : stage ? 'stage' : 'growth', settings);
    if (stage) vibrationTimers.push(setTimeout(() => ui.vibrate('stage', settings), 115));
    if (sum.newItems.length) vibrationTimers.push(setTimeout(() => ui.vibrate('medal', settings), stage ? 215 : 115));
  }

  function retryPending() {
    ctx.retryPending();
    scheduleDraw();
  }

  // 몸 모습 비교(2026-12-09): 보이는 단계가 오르면 "처음 ↔ 지금"(첫 2단계는 크게 + 다음 모습 미리보기). 고정·끄기를 쓰면 없다.
  function compareFor(stageUp, look) {
    if (!stageUp?.from || store.get('settings')?.bodyChangeVisible === false || store.get('appearance')?.lockStage) return null;
    return lookCompare(ctx, { character: ctx.shownCharacter(store.get('character')), from: stageUp.from, to: stageUp.to, first: !!stageUp.first,
      next: look?.next ? { stage: look.next, runs: look.runs } : null, size: 240 });
  }

  // 쉬고 돌아온 첫 달리기 뒤의 한 줄(A5 2-2). 줄어든 숫자를 따로 보이지 않고 되찾은 몫만 말한다.
  function restLine(regainBefore, gapBefore) {
    const parts = ctx.engine.statParts?.(store.get('body'));
    if (regainBefore > 0.05 && parts) {
      const left = labels.STAT_KEYS.reduce((sum, key) => sum + parts[key].toRegain, 0);
      const got = Math.max(0, regainBefore - left);
      return got >= 0.05 ? labels.REST_COPY.regained(regainBefore, got) : null;
    }
    return gapBefore != null && gapBefore >= 14 ? labels.REST_COPY.formBack : null;
  }

  function growthResult(result, notice, restText, runId, { petCard = true } = {}) {
    const { day, daily, week, distance, dayCap } = result.capped ?? {};
    const battery = result.curve?.battery;
    const cappedToday = dayCap || result.curve?.dayCapHit;
    const newItems = result.newItems ?? [];
    const itemNames = newItems.map(id => ctx.catalog.itemById(id)?.name).filter(Boolean);
    const compact = notice?.level >= 2;
    const appliedRun = (store.get('runs') ?? []).find(run => run.id === runId);
    const timing = appliedRun && runTiming(appliedRun, store.get('settings'));
    const timeLine = Number.isFinite(timing?.growthSec)
      ? labels.timeRewardLine({ durationSec: timing.growthSec, sweat: result.sweat, gains: result.gains }) : null;
    const showRecalculated = timing?.recomputed && timing.stoppedSec > 0;

    return h('div', { class: 'rn-stack home-result' },
      notice ? loadNotice(h, notice) : null,
      h('div', { class: compact ? 'rn-stack home-result-summary home-result-summary--quiet' : 'rn-stack home-result-summary' },
        result.stageUp ? h('p', { class: 'home-stage-up' }, result.stageUp.back ? GROWTH.stageBack(result.stageUp.to) : voice('stageUpLine', result.stageUp.to)) : null,
        compareFor(result.stageUp, result.look),
        result.stageUp ? null : firstLookLine(ctx),   // 10분이 안 된 첫 달리기(아직 1단계, 2026-12-09)
        bodyNotice(ctx),   // 새 모습 그림(몸 꾸러미)을 아직 못 받았을 때만(2026-12-10)
        h('dl', { class: 'home-gains' }, labels.STAT_KEYS.map((key, index) => {
          const gain = Math.max(0, result.gains?.[key] ?? 0);
          const amount = h('span', { class: 'rn-num', 'aria-hidden': 'true' });
          const delay = index * 150;
          ui.countUp(amount, 0, gain, { digits: 1, ms: 600, delay });
          return h('div', { class: 'rn-between' },
            h('dt', {}, labels.STATS[key].name),
            h('dd', { class: 'home-gain-value' },
              h('span', { class: 'rn-cap' }, '오른 능력치'),
              amount,
              h('span', { class: 'rn-sr' }, gain.toFixed(1)),
              gain > 0 ? h('span', {
                class: 'home-gain-float rn-num', 'aria-hidden': 'true',
                style: { animationDelay: `${delay}ms` },
              }, `+${gain.toFixed(1)}`) : null));
        })),
        h('p', { class: 'rn-row' }, icon('sweat'), h('strong', {}, `땀방울 +${result.sweat ?? 0}`)),
        showRecalculated ? h('p', { class: 'rn-sub' }, TRACK.movingTime(recordDuration(timing.movingSec))) : null,
        showRecalculated ? h('p', { class: 'rn-cap' }, TRACK.recalculatedTime) : null,
        timeLine ? h('p', { class: 'rn-sub', 'data-time-reward': 'true' }, timeLine) : null),
      (result.reasons ?? []).map(reason => h('p', { class: 'rn-sub', 'data-reason': 'true' }, reasonText(reason))),
      restText ? h('p', { class: 'rn-sub', 'data-rest': 'true' }, restText) : null,
      cappedToday ? h('div', { class: 'rn-between' },
        h('span', { class: 'rn-sub' }, HOME_GROWTH.room(0)), batteryCells(4, true))
        : battery ? h('p', { class: 'rn-sub rn-num' }, GROWTH.battery(Math.round(battery.before), Math.round(battery.after))) : null,
      result.sweatFull && !cappedToday ? ui.note('땀방울이 가득 찼어요. 쓰면 다시 모여요.') : null,
      result.collection?.length ? ui.note(ctx.medals.lib.collectionLine(result.collection)) : null,
      result.bondUp ? h('p', { class: 'rn-row home-bond-up' }, '♥ ', `${josa(result.bondUp.name, '과/와')} 친해졌어요 · ${result.bondUp.to.label}`) : null,
      eventDoneNote(result, () => navigate('inbox')),   // 이 달리기로 채운 행사(2026-12-11)
      petCard ? ctx.pets.card({ compact: true }) : null,
      newItems.length ? ui.note(['기록 기념을 받았어요', itemNames.length ? ` · ${itemNames.join(', ')}` : null]) : null,
      cappedToday ? ui.note(CAP_COPY)
        : week || distance
          ? ui.note(week ? LIMITS.week : `오늘 성장은 여기까지예요. ${SAVED}`) : null);
  }

  function noticeCard(now) {
    const app = store.get('app');
    const lastNotice = app?.lastNotice;
    // 첫 2주에는 결과 아래 한 줄로 이미 알린 평소보다 많이·주간 한도 알림을 홈 상자로 다시 띄우지 않는다(2026-12-11)
    const early = inEarlyWeeks(store.get('profile')?.joinedAt, now);
    const notice = selectNotices(lastNotice?.items).find(item => !early || !isSpikeNotice(item));
    if (notice?.level === 2 && labels.isToday(lastNotice.at)) {
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      noticeTimer = setTimeout(scheduleDraw, midnight - now);
      return loadNotice(h, notice);
    }
    const activeNotice = recentLevelThree(app, now);
    if (!activeNotice || (early && isSpikeNotice(activeNotice.item)) || Date.parse(app.noticeDismissed) >= activeNotice.at) return null;
    const { item, expires } = activeNotice;
    noticeTimer = setTimeout(scheduleDraw, expires - now);
    const dismiss = button('✕', () => {
      store.set('app', { ...store.get('app'), noticeDismissed: new Date().toISOString() });
    }, 'ghost icon');
    dismiss.setAttribute('aria-label', '홈 알림 닫기');
    return loadNotice(h, item, dismiss);
  }

  function batteryCells(step, flash = false) {
    return h('span', {
      class: flash ? 'home-battery-cells home-battery-cells--flash' : 'home-battery-cells',
      'data-step': step, 'aria-hidden': 'true',
    }, Array.from({ length: 4 }, (_, i) => h('i', { class: i < step ? 'is-filled' : null })));
  }

  function batteryCard(battery, appliedToday) {
    const { percent, step, dayCapHit } = battery;
    const hint = appliedToday && Math.round(percent) === 100 ? HOME_GROWTH.roomAfterRun : HOME_GROWTH.roomHint;
    return h('section', { class: 'rn-card rn-stack home-battery' },
      h('div', { class: 'rn-between' },
        ui.titleWithInfo(h('strong', {}, HOME_GROWTH.room(percent)), HOME_GROWTH.roomTitle, HOME_GROWTH.roomInfo),
        batteryCells(step)),
      dayCapHit ? h('p', { class: 'rn-sub' }, CAP_COPY)
        : h('p', { class: 'rn-sub' }, hint));
  }

  function goalRow(runs, showLink) {
    const { target, days, minutes } = ctx.goals.status(runs);
    const goalButton = showLink ? button(target ? '목표 보기 ›' : '주간 목표 정하기', () => navigate('goals'), 'ghost home-goal-link') : null;
    if (!target) return goalButton;

    const isDays = target.type === 'days';
    const unit = isDays ? '일' : '분';
    const value = isDays ? days : minutes;
    const label = ctx.goalsLib.TARGET_CHOICES.find(choice => choice.type === target.type && choice.n === target.n)?.label
      ?? `주 ${target.n}${isDays ? '회' : '분'}`;
    return h('div', { class: 'rn-row home-week-summary' },
      h('span', { class: 'rn-ring home-goal-ring', 'aria-hidden': 'true', style: { '--val': Math.min(1, value / target.n) } },
        `${value}${unit}`),
      h('div', {},
        h('strong', {}, `이번 주 목표 ${label} · ${days}일 / ${minutes}분`),
        goalButton));
  }

  function weekCard(days, runs, madeAt, showGoalLink) {
    const total = days.reduce((sum, day) => sum + day.meters, 0);
    const count = days.filter(hasDayStamp).length;
    const scale = Math.max(1, ...days.map(day => day.meters));
    const { current: streak } = ctx.weeklyStreak();
    const madeDay = kstDay(madeAt);
    const todayKey = kstDay(new Date());

    return h('section', { class: 'rn-card rn-stack' },
      h('div', { class: 'rn-between' }, h('h2', { class: 'rn-h2' }, '이번 주'), h('span', { class: 'rn-cap' }, 'km')),
      h('ul', { class: 'home-week', 'aria-label': '요일별 달리기' },
        days.map((day, index) => {
          const { date, count: runCount, meters } = day;
          const today = date === todayKey;
          const ran = runCount > 0;
          const stamped = hasDayStamp(day);
          const made = date === madeDay;
          return h('li', { class: 'home-week-day', 'aria-current': today ? 'date' : null },
            h('span', { class: 'rn-sr' }, `${recordDateText({ startedAt: date + 'T00:00:00Z', utcOffsetMinutes: 0 })}${ran ? `, 달리기 ${labels.km(meters)}` : ''}${made ? ', 캐릭터를 만든 날' : ''}`),
            h('span', { class: 'home-week-marks', 'aria-hidden': 'true' },
              h('span', { class: stamped ? 'home-week-stamp home-week-stamp--ran home-week-stamp--art' : 'home-week-stamp' },
                stamped ? h('img', { class: 'rn-stamp-art', src: 'assets/badges/stamp-ran-s.webp', alt: '', width: 24, height: 24, onerror: stampFallback }) : null),   // 달린 날에만 도장(원칙 9-1). 그림이 안 불러와지면 예전 체크 도형
              made ? h('img', { class: 'rn-stamp-art home-week-star', src: 'assets/badges/stamp-special-s.webp', alt: '', width: 20, height: 20, onerror: stampFallback }) : null),
            h('span', { class: 'home-week-track', 'aria-hidden': 'true' },
              ran ? h('i', { style: { height: `${meters / scale * 100}%` } }) : null),
            h('span', { class: 'rn-num', 'aria-hidden': 'true' }, ran ? labels.km(meters).slice(0, -2) : null),
            h('span', { class: 'home-week-label', 'aria-hidden': 'true' }, '월화수목금토일'[index]));
        })),
      days.some(({ date }) => date === madeDay)
        ? h('p', { class: 'rn-row rn-cap home-week-legend' }, icon('star'), '캐릭터를 만든 날') : null,
      h('p', { class: 'rn-sub rn-num' }, `이번 주 달린 날 ${count}일 · 합계 ${labels.km(total)}`),
      streak >= 2 ? h('p', { class: 'rn-cap' }, `${streak}주째 이어 달리는 중`) : null,
      goalRow(runs, showGoalLink));
  }

  // 도장 그림이 안 불러와지면 예전 도형(체크·별 아이콘)으로 돌아간다
  function stampFallback(event) {
    const img = event.target, mark = img.parentElement;
    const star = img.classList.contains('home-week-star');
    if (!star) mark?.classList.remove('home-week-stamp--art');
    img.replaceWith(icon(star ? 'star' : 'check', star ? 'home-week-star' : ''));
  }

  function nextStep(newRun, battleAvailable, nextStage, weeklyDays, todayRuns) {
    let step;
    let destination;
    const go = (route, label, params) => {
      destination = route;
      return button(label, () => navigate(route, params), 'primary lg block');
    };
    // 처음 설정의 "가장 해 보고 싶은 것" 답을 순서에 쓴다(새 기록 반영이 늘 먼저). 답이 없으면 아래 기본 순서.
    const aim = store.get('profile')?.onboarding?.answers?.aim;
    const runs = store.get('runs') ?? [];
    const datedRuns = runs.filter(run => run?.startedAt).sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    const lastRun = datedRuns.at(-1);
    const certs = store.get('certs') ?? [];
    const toShare = datedRuns.findLast(run => todayRuns.some(today => today.id === run.id) && isAppliedRun(run) && !hasCertification(certs, run.id));
    if (newRun) {
      const waiting = runs.filter(run => isWaitingRun(run, store.get('settings')) && !run.pending && run.startedAt)
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).map(run => run.id);
      step = waiting.length > 1
        ? button(growthBatch.BATCH_COPY.button(waiting.length), () => applyBatch(waiting), 'primary lg block')
        : button('성장에 반영하기', () => apply(newRun.id), 'primary lg block');
    } else if (!runs.some(run => isRecordedRun(run, store.get('settings')) && !isSampleRun(run))) {
      step = go('run', '달리기 시작');
    } else if (toShare) {
      step = go('share', HOME_GROWTH.shareToday, { runId: toShare.id });
    } else if (aim === 'share' && lastRun) {
      step = go('share', '인증 만들기', { runId: lastRun.id });
    } else if (aim === 'habit' && !ctx.goals.status(store.get('runs') ?? []).target) {
      step = go('goals', '주간 목표 정하기');
    } else if (aim === 'character' && nextStage) {
      step = go('growth', HOME_GROWTH.viewGrowth);
    } else if (!todayRuns.length) {
      step = go('run', '달리기 시작');
    } else if (battleAvailable) {
      step = go('battle', COMPETITION.viewBattle, DAILY_BATTLE);
    } else if (nextStage) {
      step = go('growth', HOME_GROWTH.viewGrowth);
    } else {
      step = h('p', { class: 'rn-h2 rn-num' }, `이번 주 달린 날 ${weeklyDays}일`);
    }
    return { destination, element: h('section', { class: 'rn-card rn-stack home-next-step', tabindex: '-1', 'aria-label': '추천' },
      h('h2', { class: 'rn-h3' }, '추천'), step) };
  }

  // 내 리그(가장 높이 오른 칸, 안 내려감)와 오늘의 상대 칸, 다음 칸까지. 쉬고 돌아온 화면은 리그를 크게 말한다(A4 6장).
  function leagueCard(body, restDays, toRegainTotal) {
    const e = ctx.engine;
    if (!e.ladderAt || !e.leagueOf || !e.cellOf || body?.peakPower == null) return null;
    const mine = e.ladderAt(body.peakPower);
    const today = e.leagueOf(body.cell ?? e.cellOf(body.power ?? body.peakPower));
    const myLabel = labels.leagueLabel(mine), todayLabel = labels.leagueLabel(today);
    const away = restDays != null && restDays >= 28;
    const sameCell = (body.cell ?? mine.cell) === mine.cell;
    const toNext = mine.summit ? null : mine.toNextSeconds > 0 ? HOME_GROWTH.promotion(mine.toNextSeconds) : HOME_GROWTH.promotionClose;
    const inCell = mine.summit ? 1 : Math.max(0, Math.min(1, 1 - mine.toNext / Math.max(0.1, mine.high - mine.low)));
    return h('section', { class: 'rn-card rn-stack home-league', 'aria-label': '내 리그' },
      h('div', { class: 'rn-between' },
        ui.titleWithInfo(h('h2', { class: 'rn-h3' }, '내 리그'), '내 리그와 오늘의 상대', ui.INFO.league),
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, ui.leagueEmblem(mine, 40), h('strong', { class: 'home-league-name' }, myLabel))),
      away ? h('p', { class: 'rn-body', 'data-rest': 'true' }, labels.REST_COPY.welcomeBack(myLabel)) : null,
      h('div', { class: 'rn-progress', role: 'progressbar', 'aria-label': '다음 승급까지', 'aria-valuenow': Math.round(inCell * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h('i', { style: { '--val': inCell } })),
      h('p', { class: 'rn-sub rn-num' }, mine.summit ? '가장 높은 리그에 올랐어요' : toNext),
      !away && !sameCell ? h('p', { class: 'rn-sub' }, `오늘은 ${todayLabel} 러너들과 달려요`) : null,
      away && !sameCell ? h('p', { class: 'rn-sub' }, `오늘의 상대 · ${todayLabel} 러너들`) : null,
      toRegainTotal > 0 ? h('p', { class: 'rn-sub', 'data-rest': 'true' }, labels.REST_COPY.toRegain(toRegainTotal))
        : restDays != null && restDays >= 21 && restDays < 28 ? h('p', { class: 'rn-sub', 'data-rest': 'true' }, labels.REST_COPY.week3) : null);
  }

  function draw() {
    clearTimeout(noticeTimer);
    avatar?.destroy();
    avatar = null;

    const now = new Date();
    const character = store.get('character');
    const petId = character?.equipped?.pet;
    const ranToday = (store.get('runs') ?? []).some(run => isRecordedRun(run, store.get('settings')) && !isSampleRun(run) && recordDay(run) === kstDay(now));
    const napPet = resting(store).find(pet => ctx.character.petNapSrc?.(pet.id));
    const characterData = ctx.shownCharacter(character);
    const repick = legacyRepickChoices(store, ctx.engine, ctx.pets.isOpen);
    const body = store.get('body') ?? ctx.engine.newBody?.();
    const runs = store.get('runs') ?? [];
    const day = kstDay(now);
    const todayRuns = runs.filter(run => isRecordedRun(run, store.get('settings')) && !isSampleRun(run) && kstDay(run.startedAt) === day);
    const battery = ctx.growthBattery?.();
    const week = weekOf(now, runs, store.get('settings'));
    const pendingCount = ctx.pendingRuns().length;
    const newRun = runs.filter(run => isWaitingRun(run, store.get('settings')) && !run.pending)
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
    // 다음 모습까지(2026-12-09): 엔진 3.0이면 보이는 단계 기준(lookProgress), 아니면 쌓은 단계 기준
    const sp = ctx.engine.stageProgress(body);
    const lp = ctx.engine.lookProgress?.(body) ?? null;
    const { average, next, toNext } = lp ?? sp;
    const stage = lp?.stage ?? sp.stage;
    const shown = Math.max(1, Math.min(9, Math.round(character?.stage ?? stage))); // 이름·단계는 보이는 단계(그림만 고정할 수 있다)
    const stageName = labels.STAGES.find(item => item.n === shown)?.name ?? labels.STAGES[0].name;
    const thresholds = ctx.engine.STAGE_THRESHOLDS ?? labels.STAGE_THRESHOLDS;
    const currentThreshold = thresholds?.[stage - 2] ?? 0;
    const progress = next == null ? 1 : lp ? lp.fraction : Math.max(0, Math.min(1, (average - currentThreshold) / (next - currentThreshold)));
    const restingLook = !!lp?.resting && !store.get('appearance')?.lockStage && store.get('settings')?.bodyChangeVisible !== false;
    // 아직 반영한 기록이 없으면(첫 달리기 전) "기본기 0.0점" 대신 첫 기록이 들어오면 바뀐다고 말한다(2026-12-11 첫 주 점검)
    const beforeFirst = !runs.some(run => isAppliedRun(run) || run.pending);
    const nextLabel = next == null ? HOME_GROWTH.topLook : restingLook ? LOOK.resting
      : beforeFirst && toNext < 0.05 ? HOME_GROWTH.firstLook : HOME_GROWTH.nextLook(toNext);
    const stats = ctx.engine.displayStats(body);
    const parts = ctx.engine.statParts?.(body) ?? null;
    const toRegainTotal = parts ? labels.STAT_KEYS.reduce((sum, key) => sum + parts[key].toRegain, 0) : 0;
    const restDays = restDaysOf(now, runs, store.get('settings'));
    const league = leagueCard(body, restDays, toRegainTotal);
    const todayBattles = (store.get('battles') ?? [])
      .filter(battle => battle.contestId === 'daily' && labels.isToday(battle.at))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const battleAvailable = todayBattles.length < 3;
    const openBattle = () => navigate('battle', DAILY_BATTLE);
    const nextStage = next != null && toNext <= 1 ? labels.STAGES.find(item => item.n === stage + 1) : null;
    const recommended = nextStep(newRun, battleAvailable, nextStage, week.filter(hasDayStamp).length, todayRuns);
    const today = calendarDay(now);
    if (today !== speechDay) {
      speechDay = today;
      reopened = reopenedToday(now);
      monologue = undefined;
    }
    const speech = (reopened ? null : greeting(now, runs, store.get('settings'))) ?? (monologue ??= ctx.line());

    const settings = button(icon('settings'), () => navigate('settings'), 'icon circle');
    settings.setAttribute('aria-label', '설정');
    // 선물함 단추(A16 1-1): 늘 있다. 받을 것이 있으면 작은 점만(빨강 아님, 숫자·알림 없음)
    const hasGift = inboxHasPending(store);
    const giftBtn = h('button', { type: 'button', class: 'rn-btn rn-btn--icon rn-btn--circle home-gift-btn', 'aria-label': hasGift ? INBOX.buttonNew : INBOX.button,
      'data-gift': hasGift ? 'new' : null, onclick: () => navigate('inbox') }, icon('gift'), h('i', { class: 'home-gift-dot', 'aria-hidden': 'true', hidden: !hasGift }));
    const sweat = store.get('wallet')?.sweat ?? 0;
    const balance = HOME_SWEAT.balance(sweat);
    const coin = h('button', {
      class: 'rn-coin home-sweat', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': balance, title: balance,
      onclick: () => ui.sheet({
        title: HOME_SWEAT.label,
        body: h('p', { class: 'rn-info__line' }, HOME_SWEAT.info),
      }),
    }, h('span', { class: 'rn-coin__dot', 'aria-hidden': 'true' }, icon('sweat')),
      h('span', { class: 'rn-cap' }, HOME_SWEAT.label), ' ', sweat);
    const figure = h('div', { class: 'rn-stage__char home-avatar', role: 'img', 'aria-label': '서 있는 내 캐릭터' });

    const ratingLine = ratingText();   // 게임 접속 화면의 등급 표시(값이 비어 있으면 숨김)
    container.replaceChildren(h('div', { class: 'rn-page home-page' },
      ui.header(character?.name ? `${character.name} 님, 안녕하세요` : '안녕하세요', labels.dateKo(now.toISOString()),
        h('div', { class: 'rn-row home-header-actions' }, coin, giftBtn, settings)),
      ratingLine ? h('p', { class: 'rn-cap home-rating' }, ratingLine) : null,
      recommended.element,
      h('section', { class: 'rn-stage rn-stage--float home-stage', style: stageBg('home') ? { '--rn-stage-bg': `url('${stageBg('home')}')` } : null },
        h('div', { class: 'rn-stage__floor', 'aria-hidden': 'true' }),
        figure,
        napPet ? h('img', { class: 'home-nap', src: ctx.character.petNapSrc(napPet.id), alt: `${josa(napPet.name, '이/가')} 낮잠을 자요`,
          onerror: event => event.currentTarget.remove() }) : null,
        h('p', { class: 'rn-bubble home-bubble' }, speech),
        h('div', { class: 'home-stage-info' },
          h('h2', { class: 'home-stage-name' }, character?.name || '내 캐릭터'),
          h('p', { class: 'home-stage-level' }, `${shown}단계 · ${stageName}`),
          h('div', {
            class: 'rn-progress', role: 'progressbar', 'aria-label': '다음 단계까지',
            'aria-valuenow': Math.round(progress * 100), 'aria-valuetext': nextLabel,
          }, h('i', { style: { '--val': progress } })),
          h('p', { class: 'home-stage-next rn-num' }, nextLabel))),
      ctx.giftCard?.() ?? null,   // 완주 선물: 건네받을 선물이 있을 때만
      repick.length ? button(PET_REPICK.title, () => ui.sheet({
        title: PET_REPICK.title,
        body: h('p', {}, PET_REPICK.explanation),
        actions: repick.map(({ id, name }) => ({
          label: name, onclick: () => { repickLegacy(store, id, ctx.engine, ctx.pets.isOpen); draw(); },
        })),
      }), 'block') : null,
      ctx.pets.card({ compact: true, home: true }),   // 친구가 기다려요(건너뛴 만남이 있을 때만)
      beforeFirst ? null : league,
      weekCard(week, runs, store.get('app')?.onboardedAt, recommended.destination !== 'goals'),
      noticeCard(now),
      pendingCount > 0 ? h('section', { class: 'rn-card rn-between home-pending' },
        h('strong', {}, `성장에 반영하지 못한 기록 ${pendingCount}개`),
        button('다시 시도', retryPending, 'ghost')) : null,
      battery && !beforeFirst ? batteryCard(battery, todayRuns.some(isAppliedRun)) : null,
      h('section', { class: 'rn-card rn-stack' },
        h('h2', { class: 'rn-h2' }, '능력치 요약'),
        h('div', {}, labels.STAT_KEYS.map(key => {
          const value = stats[key] ?? 10;
          return ui.statBar(key, value, 0, labels.STAT_BAR_MAX, parts?.[key] ?? null);
        })),
        beforeFirst ? h('p', { class: 'rn-sub', 'data-first': 'true' }, HOME_GROWTH.beforeFirst) : null,
        parts && !beforeFirst ? h('div', { class: 'home-parts rn-stack' },
          ui.titleWithInfo(h('strong', {}, '기본기와 폼'), '기본기와 폼', ui.INFO.mastery),
          h('p', { class: 'rn-cap rn-stat-legend' },
            h('span', {}, h('i', {}), '기본기 · 오래 남는 능력치'),
            h('span', {}, h('i', { class: 'is-form' }), '폼 · 최근 6주 달리기'),
            toRegainTotal > 0 ? h('span', {}, h('i', { class: 'is-regain' }), '되찾을 기본기') : null)) : null,
        recommended.destination !== 'growth' ? button(HOME_GROWTH.viewGrowth, () => navigate('growth'), 'block') : null),
      beforeFirst ? null : h('section', { class: 'rn-card rn-stack' },
        h('div', { class: 'rn-row' }, icon('swords'), ui.titleWithInfo(h('h2', { class: 'rn-h2' }, '오늘의 대결'), '비슷한 실력끼리 붙어요', ui.INFO.match)),
        h('p', { class: 'rn-sub' }, '능력치와 장비로 겨뤄요'),
        todayBattles.length ? h('p', { class: 'rn-body' }, `오늘의 결과 · ${todayBattles[0].place}위`) : null,
        recommended.destination === 'battle' ? null
          : !battleAvailable ? button('연습 대결 보기', openBattle, 'block')
            : button(COMPETITION.viewBattle, openBattle, 'block')),
      h('nav', { class: 'rn-grid-3 home-shortcuts', 'aria-label': '바로가기' },
        button([icon('shirt'), '꾸미기'], () => navigate('wardrobe'), 'sm'),
        battery?.dayCapHit ? null : button([icon('bag'), '상점'], () => navigate('shop'), 'sm'))));

    if (character) {
      // 고양이(2차)는 달리지 않는다: 달린 날 돌아온 캐릭터를 일어서서 마중하고, 그 밖에는 옆에 앉아 기다린다(character/index.js render가 앉기를 기본으로 쓴다)
      avatar = ctx.character.render(figure, characterData, { pose: 'stand', size: AVATAR_SIZE, ...ctx.petLook(), ...(ctx.character.petPoses?.(petId)?.includes('greet-2') && ranToday ? { petPose: 'greet-2' } : {}) });
    } else {
      figure.hidden = true;
    }
  }

  function scheduleDraw() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (mounted && !closeSheet) draw();
    });
  }

  draw();
  if (!ctx.badges.revealPending(ctx)) tester.revealGot(ctx, TESTER);   // 숨은 배지 장면과 겹치지 않게, 없을 때만 테스터 기념 안내 한 번
  const unsubscribe = ['character', 'body', 'runs', 'wallet', 'battles', 'settings', 'app', 'goals', 'appearance', 'gifts', 'certs', 'inbox']   // 선물함의 점도 바로 바뀐다. 선물을 열면 홈의 받을 선물 숫자가 바로 줄어든다
    .map(key => store.subscribe(key, scheduleDraw));
  return {
    unmount() {
      mounted = false;
      clearTimeout(noticeTimer);
      vibrationTimers.forEach(clearTimeout);
      unsubscribe.forEach(stop => stop());
      sheetObserver?.disconnect();
      closeSheet?.();
      avatar?.destroy();
    },
  };
}
