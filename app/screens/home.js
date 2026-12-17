import { lookProgressShown } from '../core/growth-profile.js';
import * as tester from '../core/tester.js';
import { hasPending as inboxHasPending } from '../core/inbox.js';
import * as faceLib from '../core/face.js';
import { INBOX } from '../copy/inbox.js';
import { TESTER } from '../copy/tester.js';
import { GROWTH, HOME_GROWTH, LIMITS, LOOK } from '../copy/ko.js';
import { showGrowthMoment } from '../run/lib/growth-moment.js';
import { restBefore, restDaysOf, restLineAfter } from '../run/lib/rest-line.js';
import { growthSummary } from '../run/lib/growth-summary.js';
import { voice } from '../copy/voice.js';
import { stageBg } from '../core/stage-bg.js';
import { ratingText } from '../core/release.js';
import * as growthBatch from '../core/growth-batch.js';
import { josa } from '../copy/josa.js';
import { recentLevelThree, selectNotices, inEarlyWeeks, isSpikeNotice } from '../run/lib/notices.js';
import { active as activePet, legacyRepickChoices, repickLegacy, resting } from '../core/pet.js';
import { longGoals } from '../core/long-goals.js';
import { LONG_GOALS } from '../copy/long-goals.js';
import { runHistoryForGrowth } from '../core/run-growth-replay.js';
import { hasDayStamp, weekOf } from '../core/record-summary.js';
import { kstDay, kstMonday, recordDateText, recordDay } from '../core/kst.js';
import { growthCategory, isAppliedRun, isRecordedRun, isSampleRun, isWaitingRun } from '../core/run-eligibility.js';
import { PET_REPICK } from '../copy/run-8.js';
import { currentSlot, dayOf } from '../game/lib/data.js';
import { competition as COMPETITION } from '../copy/competition.js';
import { HOME_SWEAT } from '../copy/rewards.js';
import { ECONOMY } from '../copy/economy.js';

const AVATAR_SIZE = 260;
const DAY_MS = 24 * 60 * 60 * 1000;
const VISIT_KEY = 'runee.home.visits';
const CAP_COPY = LIMITS.day;
const DAILY_BATTLE = { contestId: 'daily', gear: '1' };

function hasCertification(certs, runId) {
  return certs.some(cert => cert?.runId === runId);
}

function reopenedToday(now) {
  const date = kstDay(now);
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
  if (days === 0) return voice('ranToday', today);   // 날짜로 돌리는 다섯 줄
  if (days <= 2) return null;
  if (days <= 13) return voice('backSoon');
  return voice('backLong');
}

// 마지막 달리기 뒤 날수(restDaysOf)와 쉬고 돌아온 한 줄은 run/lib/rest-line.js(달리기 탭과 같은 셈, 2026-12-12)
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
  let midnightTimer;
  let bagTidyShown = false;
  let vibrationTimers = [];
  let mounted = true;
  let queued = false;
  const openedAt = new Date();
  let shownDay = kstDay(openedAt);
  let reopened = reopenedToday(openedAt);
  let monologue;
  const app = store.get('app');
  if (!app?.onboardedAt && store.get('character')) {
    store.set('app', { ...app, onboardedAt: openedAt.toISOString() });
  }

  function apply(runId) {
    let result;
    const rest = restBefore({ engine: ctx.engine, store, runId });
    const firstGoalBefore = store.get('goals')?.firstMetWeek;
    try { result = ctx.applyRun(runId); }
    catch { result = { pending: true }; }
    if (!result) {
      draw();
      return;
    }

    if (result.pending) {
      const content = ui.errorBox('성장을 반영하지 못했어요', button('다시 시도', () => {
        sheetObserver?.disconnect();
        sheetObserver = null;
        closeSheet?.();
        closeSheet = null;
        apply(runId);
      }));
      closeSheet = ui.sheet({ title: '', body: content });
      const dialog = content.closest('.rn-sheet');
      dialog.setAttribute('aria-label', '성장을 반영하지 못했어요');
      sheetObserver = new MutationObserver(() => {
        if (dialog.isConnected) return;
        sheetObserver.disconnect();
        sheetObserver = null;
        closeSheet = null;
        draw();
      });
      sheetObserver.observe(dialog.parentElement, { childList: true });
      return;
    }

    // 2026-12-12 결과 화면 하나로: 달리기 탭과 같은 결과 장면(제목 "5.1km, 잘 달렸어요", 처음↔지금, 인증 단추, 펫 만남, 한 줄 소식, 첫 2주 조용한 줄)
    const appliedRun = (store.get('runs') ?? []).find(run => run.id === runId);
    const settings = store.get('settings');
    const summary = growthSummary(result, {
      stats: labels.STATS,
      bodyChangeVisible: settings?.bodyChangeVisible !== false && !store.get('appearance')?.lockStage,
      settings, run: appliedRun, recordSaved: Boolean(appliedRun),
      joinedAt: store.get('profile')?.joinedAt,   // 첫 2주: 평소보다 많이·주간 한도 알림은 결과 아래 조용한 한 줄(2026-12-11)
    });
    const meeting = !firstGoalBefore && store.get('goals')?.firstMetWeek && result.petQueue?.find(entry => entry.kind === 'basic');
    openMoment({
      result, summary, runId, runIds: [runId], distanceM: appliedRun?.distanceM,
      restText: restLineAfter({ engine: ctx.engine, store, before: rest }), meeting,
    });
    vibrate(result.stageUp, result.newItems?.length);
  }

  // 결과 장면을 연다(홈의 한 건·여러 건 공통). 닫으면 홈을 다시 그리고, 이번 주 목표를 처음 채운 주면 만남 창을 연다.
  // 창 안의 "친구가 기다려요"는 닫자마자 만남 창이 열리는 때 두 번 보이지 않게 뺀다(2026-12-11)
  function openMoment({ meeting, ...options }) {
    const life = new AbortController();
    closeSheet = () => life.abort();
    showGrowthMoment({
      ctx, signal: life.signal, returnFocus: null, petCard: !meeting, ...options,
      onClose: () => {
        closeSheet = null;
        if (!mounted) return;
        draw();
        if (meeting && ctx.pets.queue().some(entry => entry.key === meeting.key)) {
          ctx.pets.openMeet(meeting);
          return;
        }
        const next = container.querySelector('.home-next-step');
        (next?.querySelector('button') ?? next)?.focus({ preventScroll: true });
      },
    });
  }

  // 효과음은 결과 장면이 낸다. 진동만 이어서 울려요(패턴이 서로 끊기지 않게).
  function vibrate(stageUp, newItemCount) {
    const settings = store.get('settings');
    ui.vibrate('growth', settings);
    vibrationTimers.forEach(clearTimeout);
    vibrationTimers = [];
    if (stageUp) vibrationTimers.push(setTimeout(() => ui.vibrate('stage', settings), 115));
    if (newItemCount) vibrationTimers.push(setTimeout(() => ui.vibrate('medal', settings), stageUp ? 215 : 115));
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
    const dateText = iso => labels.dateKo(new Date(iso));
    const copy = growthBatch.BATCH_COPY;
    const meeting = !firstGoalBefore && store.get('goals')?.firstMetWeek && results.flatMap(r => r.petQueue ?? []).find(entry => entry.kind === 'basic');
    // 2026-12-12 결과 화면 하나로: 한 장 요약도 같은 결과 장면 틀에(제목 "달린 기록 N개, 잘 달렸어요", 그 아래 요약 줄)
    const last = results.at(-1);
    const result = {
      gains: sum.gains, sweat: sum.sweat, ladder: { leagueUp: sum.leagueUp },
      stageUp: sum.stageUp ? { ...sum.stageUp, first: sum.stageUp.from === 1 && !sum.stageUp.back } : null,
      look: last?.look, collection: sum.collection, newItems: sum.newItems,
      eventsDone: results.flatMap(r => r.eventsDone ?? []),   // 이 묶음으로 채운 행사(2026-12-11)
      giftWeekFull: last?.giftWeekFull, bondUp: results.map(r => r.bondUp).filter(Boolean).at(-1),
    };
    const summary = growthSummary(result, { stats: labels.STATS, settings: store.get('settings'), useRunExclusion: false });
    summary.capMessage = sum.capLine || '';
    // 첫 2주에도 묶음 결과 아래에 한 줄은 남긴다. 별도 알림 창은 열지 않는다.
    summary.notices = sum.notice ? [{ ...sum.notice, level: 1 }] : [];
    summary.batteryLine = '';
    summary.reasons = [];
    const lines = [
      copy.title(sum),   // "N개 확인 · 성장 대상 M개 · 제외 K개"
      sum.fromDay ? copy.period(dateText(sum.fromDay + 'T12:00:00'), dateText(sum.toDay + 'T12:00:00'), sum.days) : null,
      // 기본기·폼 합계 줄은 뺐다(2026-12-16 원칙 17): 아래 능력치 표와 "가장 많이 오른 것"이 같은 숫자를 이미 보여 준다
      sum.manual ? copy.manual(sum.manual) : null,
      sum.merged ? copy.merged(sum.merged) : null,
    ];
    // 인증은 성장에 들어간 실제 기록으로 만든다(손 입력이 가장 늦어도 그것을 공유하지 않게)
    // 걷기로 판정돼 성장에서 뺀 기록도 고르지 않는다: 반영 뒤 저장값으로 다시 본다(2026-12-17 반박 검사 ⑩)
    const savedById = new Map((store.get('runs') ?? []).map(run => [run.id, run]));
    const real = done.map(run => savedById.get(run.id) ?? run).filter(run => growthCategory(run) === 'applied');
    const latest = [...(real.length ? real : done)].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).at(-1);
    // 리그 승급 큰 줄(예전 한 장 요약처럼, 2026-12-12 후속)
    const promotion = sum.leagueUp ? ctx.promotion?.pending?.() : null;
    const highlight = promotion ? GROWTH.leagueUp(labels.leagueLabel(promotion.from), labels.leagueLabel(promotion.to)) : null;
    openMoment({ result, summary, runId: latest?.id, runIds: done.map(run => run.id), batch: { count: results.length, lines, highlight }, meeting });
    if (stuck) ctx.toast?.(`${stuck}개는 성장을 반영하지 못했어요. 기록은 그대로 있어요.`);
    vibrate(result.stageUp, sum.newItems.length);
  }

  function retryPending() {
    ctx.retryPending();
    scheduleDraw();
  }

  function noticeCard(now) {
    const app = store.get('app');
    const lastNotice = app?.lastNotice;
    // 첫 2주에는 결과 아래 한 줄로 이미 알린 평소보다 많이·주간 한도 알림을 홈 상자로 다시 띄우지 않는다(2026-12-11)
    const early = inEarlyWeeks(store.get('profile')?.joinedAt, now);
    const notice = selectNotices(lastNotice?.items).find(item => !item.quietRepeat && (!early || !isSpikeNotice(item)));   // 같은 주 둘째부터의 알림은 홈에서 다시 크게 꺼내지 않는다(2026-12-12)
    if (notice?.level === 2 && kstDay(lastNotice.at) === kstDay(now)) return loadNotice(h, notice);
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

  // 업데이트 뒤 한 번: 겹친 선물 장비를 정리했다는 알림(core/migrate.js 4판, 2026-12-12). 닫거나 홈을 떠나면 다시 꺼내지 않는다
  function bagTidyCard() {
    const tidy = store.get('app')?.bagTidy;
    if (!tidy?.count || store.get('app')?.bagTidySeen) return null;
    bagTidyShown = true;
    const close = button(ECONOMY.bagTidyClose, () => store.set('app', { ...store.get('app'), bagTidySeen: new Date().toISOString() }), 'ghost');
    return loadNotice(h, { level: 1, text: ECONOMY.bagTidied(tidy.count, tidy.sweat) }, close);
  }

  function batteryCells(step, flash = false) {
    return h('span', {
      class: flash ? 'home-battery-cells home-battery-cells--flash' : 'home-battery-cells',
      'data-step': step, 'aria-hidden': 'true',
    }, Array.from({ length: 4 }, (_, i) => h('i', { class: i < step ? 'is-filled' : null })));
  }

  function batteryCard(battery, appliedToday, weekCapHit = false) {
    const { percent, step, dayCapHit } = battery;
    // 평소의 "반영하면 여유가 줄어요"는 ⓘ로 옮기고, 오늘 달린 뒤에만 방금 일어난 일을 한 줄로 말한다(2026-12-16 원칙 17)
    const hint = appliedToday && Math.round(percent) === 100 ? HOME_GROWTH.roomAfterRun : null;
    return h('section', { class: 'rn-card rn-stack home-battery' },
      h('div', { class: 'rn-between' },
        ui.titleWithInfo(h('strong', {}, HOME_GROWTH.room(percent)), HOME_GROWTH.roomTitle, HOME_GROWTH.roomInfo),
        batteryCells(step)),
      dayCapHit && percent === 0 ? h('p', { class: 'rn-sub' }, CAP_COPY)
        : weekCapHit ? h('p', { class: 'rn-sub', 'data-week-cap': 'true' }, LIMITS.week)   // 하루 여유가 100%여도 이번 주는 한도(2026-12-12 2~4주차)
          : hint ? h('p', { class: 'rn-sub' }, hint) : null);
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
      // 목표 숫자는 목표 화면과 같은 기준(반영 전 기록도 센다, health-import.js)으로. 그래프와 도장만 반영한 기록으로(2026-12-17 반박 검사 ⑪)
      goalRow(store.get('runs') ?? [], showGoalLink));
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
    const sameCell = (body.cell ?? mine.cell) === mine.cell;
    const toNext = mine.summit ? null : mine.toNextSeconds > 0 ? HOME_GROWTH.promotion(mine.toNextSeconds) : HOME_GROWTH.promotionClose;
    const inCell = mine.summit ? 1 : Math.max(0, Math.min(1, 1 - mine.toNext / Math.max(0.1, mine.high - mine.low)));
    return h('section', { class: 'rn-card rn-stack home-league', 'aria-label': '내 리그' },
      h('div', { class: 'rn-between' },
        ui.titleWithInfo(h('h2', { class: 'rn-h3' }, '내 리그'), '내 리그와 오늘의 상대', ui.INFO.league),
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, ui.leagueEmblem(mine, 40), h('strong', { class: 'home-league-name' }, myLabel))),
      h('div', { class: 'rn-progress', role: 'progressbar', 'aria-label': '다음 승급까지', 'aria-valuenow': Math.round(inCell * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h('i', { style: { '--val': inCell } })),
      h('p', { class: 'rn-sub rn-num' }, mine.summit ? '가장 높은 리그에 올랐어요' : toNext),
      !sameCell ? h('p', { class: 'rn-sub' }, `오늘은 ${todayLabel} 러너들과 달려요`) : null,   // 오래 쉰 뒤에도 같은 말로(2026-12-13, 옛 "오늘의 상대 · … 러너들")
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
    clearTimeout(midnightTimer);
    midnightTimer = setTimeout(scheduleDraw, Date.parse(day + 'T00:00:00+09:00') + DAY_MS - now.getTime());
    const todayRuns = runs.filter(run => isRecordedRun(run, store.get('settings')) && !isSampleRun(run) && kstDay(run.startedAt) === day);
    const battery = ctx.growthBattery?.();
    // 옛 저장의 weekCap만으로는 성장이 줄었는지 멈췄는지 알 수 없다.
    const lastRun = store.get('app')?.lastRun;
    const weekCapHit = Boolean(lastRun?.weekCap && lastRun.weekStopped && lastRun.runAt && kstMonday(kstDay(lastRun.runAt)) === kstMonday(day));
    const applied = runs.filter(isAppliedRun);
    const week = weekOf(now, applied, store.get('settings'), runHistoryForGrowth(store, runs));
    const pendingCount = ctx.pendingRuns().length;
    const newRun = runs.filter(run => isWaitingRun(run, store.get('settings')) && !run.pending)
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
    // 다음 모습까지(2026-12-09): 엔진 3.0이면 보이는 단계 기준(lookProgress), 아니면 쌓은 단계 기준
    const sp = ctx.engine.stageProgress(body);
    const lp = lookProgressShown(ctx.engine, body, character) ?? null;   // 업데이트 바닥이면 바닥 단계 기준(2026-12-17)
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
    // 가장 높은 모습(9단계)이면 다 찬 막대 아래에 "다음 목표" 한 줄(2026-12-12 3달째 이후, core/long-goals.js)
    const topGoal = next == null && !restingLook ? longGoals(store, ctx.engine, { pet: activePet(store), max: 1 }).goals[0] : null;
    const nextLabel = next == null ? (topGoal ? LONG_GOALS.homeLine(topGoal) : HOME_GROWTH.topLook) : restingLook ? LOOK.resting
      : beforeFirst && toNext < 0.05 ? HOME_GROWTH.firstLook
        : shown === 1 && toNext < 0.05 ? LOOK.firstLater : HOME_GROWTH.nextLook(toNext);   // 10분 못 채운 첫 기록 뒤 "0.0점" 대신
    const stats = ctx.engine.displayStats(body);
    const parts = ctx.engine.statParts?.(body) ?? null;
    const toRegainTotal = parts ? labels.STAT_KEYS.reduce((sum, key) => sum + parts[key].toRegain, 0) : 0;
    const restDays = restDaysOf(now, runs, store.get('settings'));
    const league = leagueCard(body, restDays, toRegainTotal);
    const battles = store.get('battles') ?? [];
    const meId = character?.id || 'me';
    const { day: battleDay, official: battleAvailable } = currentSlot(now, meId, battles);
    const todayBattles = battles
      .filter(battle => battle.contestId === 'daily' && (!battle.meId || battle.meId === meId) && dayOf(battle.at) === battleDay)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const openBattle = () => navigate('battle', DAILY_BATTLE);
    const nextStage = next != null && toNext <= 1 ? labels.STAGES.find(item => item.n === stage + 1) : null;
    const recommended = nextStep(newRun, battleAvailable, nextStage, week.filter(hasDayStamp).length, todayRuns);
    if (day !== shownDay) {
      shownDay = day;
      reopened = reopenedToday(now);
      monologue = undefined;
    }
    const speech = (reopened ? null : greeting(now, runs, store.get('settings'))) ?? (monologue ??= ctx.line());

    const settings = button(icon('settings'), () => navigate('settings'), 'icon circle');
    settings.setAttribute('aria-label', '설정');
    // 선물함 단추(A16 1-1): 늘 있다. 받을 것이 있으면 작은 점만(빨강 아님, 숫자·알림 없음)
    const hasGift = inboxHasPending(store) || (faceLib.enabled(store) && faceLib.receivable(store));   // 닮은 러너 그림도 선물함에 뜬다(A18)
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
      ui.header(character?.name ? `${character.name} 님, 안녕하세요` : '안녕하세요', recordDateText({ startedAt: now }),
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
      weekCard(week, applied, store.get('app')?.onboardedAt, recommended.destination !== 'goals'),
      noticeCard(now),
      bagTidyCard(),
      pendingCount > 0 ? h('section', { class: 'rn-card rn-between home-pending' },
        h('strong', {}, `성장에 반영하지 못한 기록 ${pendingCount}개`),
        button('다시 시도', retryPending, 'ghost')) : null,
      battery && !beforeFirst ? batteryCard(battery, todayRuns.some(isAppliedRun), weekCapHit) : null,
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
            h('span', {}, h('i', {}), '오래 남는 기본기'),
            h('span', {}, h('i', { class: 'is-form' }), '최근 6주에 오른 폼'),
            toRegainTotal > 0 ? h('span', {}, h('i', { class: 'is-regain' }), '되찾을 기본기') : null)) : null,
        recommended.destination !== 'growth' ? button(HOME_GROWTH.viewGrowth, () => navigate('growth'), 'block') : null),
      beforeFirst ? null : h('section', { class: 'rn-card rn-stack' },
        h('div', { class: 'rn-row' }, icon('swords'), ui.titleWithInfo(h('h2', { class: 'rn-h2' }, '오늘의 대결'), '비슷한 실력끼리 붙어요', ui.INFO.match)),
        todayBattles.length ? h('p', { class: 'rn-body' }, `오늘의 결과 · ${todayBattles[0].place}위`) : null,
        recommended.destination === 'battle' ? null
          : !battleAvailable ? button('연습 대결 보기', openBattle, 'block')
            : button(COMPETITION.viewBattle, openBattle, 'block')),
      h('nav', { class: 'rn-grid-3 home-shortcuts', 'aria-label': '바로가기' },
        button([icon('shirt'), '꾸미기'], () => navigate('wardrobe'), 'sm'),
        battery?.dayCapHit || weekCapHit ? null : button([icon('bag'), '상점'], () => navigate('shop'), 'sm'))));   // 한도 화면에 상점 안내를 두지 않는다(원칙 9-1)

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

  // 백그라운드에서 타이머가 멈춰 있었으면 돌아올 때 한국 날짜를 다시 본다.
  function checkDay() {
    if (!globalThis.document?.hidden && shownDay !== kstDay(new Date())) scheduleDraw();
  }

  draw();
  globalThis.document?.addEventListener?.('visibilitychange', checkDay);
  globalThis.window?.addEventListener?.('pageshow', checkDay);
  if (!ctx.badges.revealPending(ctx)) tester.revealGot(ctx, TESTER);   // 숨은 배지 장면과 겹치지 않게, 없을 때만 테스터 기념 안내 한 번
  const unsubscribe = ['character', 'body', 'runs', 'wallet', 'battles', 'settings', 'app', 'goals', 'appearance', 'gifts', 'certs', 'inbox']   // 선물함의 점도 바로 바뀐다. 선물을 열면 홈의 받을 선물 숫자가 바로 줄어든다
    .map(key => store.subscribe(key, scheduleDraw));
  return {
    unmount() {
      mounted = false;
      if (bagTidyShown && !store.get('app')?.bagTidySeen) store.set('app', { ...store.get('app'), bagTidySeen: new Date().toISOString() });
      clearTimeout(noticeTimer);
      clearTimeout(midnightTimer);
      globalThis.document?.removeEventListener?.('visibilitychange', checkDay);
      globalThis.window?.removeEventListener?.('pageshow', checkDay);
      vibrationTimers.forEach(clearTimeout);
      unsubscribe.forEach(stop => stop());
      sheetObserver?.disconnect();
      closeSheet?.();
      avatar?.destroy();
    },
  };
}
