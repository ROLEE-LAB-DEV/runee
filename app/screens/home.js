const AVATAR_SIZE = 260;
const NOTICE_DURATION = 3 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const VISIT_KEY = 'runee.home.visits';
const CAP_COPY = '오늘 성장은 여기까지 반영돼요. 달린 기록과 인증은 그대로 저장돼요. 내일 다시 채워져요.';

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

function greeting(now, runs) {
  const today = calendarDay(now);
  let latest = -Infinity;
  for (const run of runs) {
    if (run.source === 'manual' || !run.startedAt) continue;
    const day = calendarDay(new Date(run.startedAt));
    if (day <= today) latest = Math.max(latest, day);
  }
  if (latest === -Infinity) return '첫 기록을 기다리고 있어요';
  const days = today - latest;
  if (days === 0) return '오늘도 함께 달렸어요!';
  if (days <= 2) return null;
  if (days <= 13) return '다시 만나서 반가워요';
  return '기다리고 있었어요. 천천히 시작해요';
}

function loadNotice(h, notice, closeButton = null) {
  return h('div', { class: 'rn-note home-load-notice', 'data-level': notice.level },
    h('p', {}, notice.text), closeButton);
}

function weekOf(now, runs) {
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);

  const boundaries = Array.from({ length: 8 }, (_, i) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + i);
    return day;
  });

  return boundaries.slice(0, 7).map((date, i) => {
    const dailyRuns = runs.filter(run => {
      const started = new Date(run.startedAt);
      return started >= date && started < boundaries[i + 1];
    });
    return { date, count: dailyRuns.length, meters: dailyRuns.reduce((sum, run) => sum + (run.distanceM ?? 0), 0) };
  });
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
    try { result = ctx.applyRun(runId); }
    catch { result = { pending: true }; }
    if (!result) {
      draw();
      return;
    }

    const showLevelOne = store.get('settings')?.loadNotices !== false;
    const notice = result.notices?.find(item => showLevelOne || item.level !== 1);
    const content = result.pending
      ? ui.errorBox('성장을 반영하지 못했어요', button('다시 시도', () => {
        sheetObserver?.disconnect();
        sheetObserver = null;
        closeSheet?.();
        closeSheet = null;
        apply(runId);
      }))
      : growthResult(result, notice);
    closeSheet = ui.sheet({
      title: result.pending || notice ? '' : '달리기를 성장에 반영했어요',
      body: content,
    });
    const dialog = content.closest('.rn-sheet');
    dialog.setAttribute('aria-label', result.pending ? '반영 대기' : '달리기를 성장에 반영했어요');
    // 공통 시트는 닫기 버튼과 바깥 영역 모두에서 요소를 제거한다.
    sheetObserver = new MutationObserver(() => {
      if (dialog.isConnected) return;
      sheetObserver.disconnect();
      sheetObserver = null;
      closeSheet = null;
      draw();
      const next = container.querySelector('.home-next-step');
      (next?.querySelector('button') ?? next)?.focus({ preventScroll: true });
    });
    sheetObserver.observe(dialog.parentElement, { childList: true });
    if (!result.pending) {
      const settings = store.get('settings');
      ui.vibrate('growth', settings);
      // 진동 패턴이 서로 끊기지 않도록 이어서 울려요.
      vibrationTimers.forEach(clearTimeout);
      vibrationTimers = [];
      if (result.stageUp) vibrationTimers.push(setTimeout(() => ui.vibrate('stage', settings), 15));
      if (result.newItems?.length) {
        vibrationTimers.push(setTimeout(() => ui.vibrate('medal', settings), result.stageUp ? 115 : 15));
      }
    }
  }

  function retryPending() {
    ctx.retryPending();
    scheduleDraw();
  }

  function growthResult(result, notice) {
    const { day, daily, week, distance, dayCap } = result.capped ?? {};
    const battery = result.curve?.battery;
    const cappedToday = dayCap || result.curve?.dayCapHit;
    const newItems = result.newItems ?? [];
    const itemNames = newItems.map(id => ctx.catalog.itemById(id)?.name).filter(Boolean);
    const compact = notice?.level >= 2;

    return h('div', { class: 'rn-stack home-result' },
      notice ? loadNotice(h, notice) : null,
      h('div', { class: compact ? 'rn-stack home-result-summary home-result-summary--quiet' : 'rn-stack home-result-summary' },
        result.stageUp ? h('p', { class: 'home-stage-up' }, `외형이 ${result.stageUp.to}단계가 됐어요`) : null,
        h('dl', { class: 'home-gains' }, labels.STAT_KEYS.map((key, index) => {
          const gain = Math.max(0, result.gains?.[key] ?? 0);
          const amount = h('span', { class: 'rn-num', 'aria-hidden': 'true' });
          const delay = index * 150;
          ui.countUp(amount, 0, gain, { digits: 1, ms: 600, delay });
          return h('div', { class: 'rn-between' },
            h('dt', {}, labels.STATS[key].name),
            h('dd', { class: 'home-gain-value' },
              h('span', { class: 'rn-cap' }, '오른 값'),
              amount,
              h('span', { class: 'rn-sr' }, gain.toFixed(1)),
              gain > 0 ? h('span', {
                class: 'home-gain-float rn-num', 'aria-hidden': 'true',
                style: { animationDelay: `${delay}ms` },
              }, `+${gain.toFixed(1)}`) : null));
        })),
        h('p', { class: 'rn-row' }, icon('sweat'), h('strong', {}, `땀방울 +${result.sweat ?? 0}`))),
      (result.reasons ?? []).map(({ text }) => h('p', { class: 'rn-sub' }, text)),
      cappedToday ? h('div', { class: 'rn-between' },
        h('span', { class: 'rn-sub' }, '오늘 성장 배터리'), batteryCells(4, true))
        : battery ? h('p', { class: 'rn-sub rn-num' }, `오늘 성장 배터리 ${Math.round(battery.before)}% → ${Math.round(battery.after)}%`) : null,
      result.sweatFull && !cappedToday ? ui.note('땀방울이 가득 찼어요. 쓰면 다시 쌓여요.') : null,
      newItems.length ? ui.note(['새 이력 아이템을 얻었어요', itemNames.length ? ` · ${itemNames.join(', ')}` : null]) : null,
      cappedToday ? ui.note(CAP_COPY)
        : week || distance
          ? ui.note('오늘 성장은 여기까지 반영돼요. 달린 기록과 인증은 그대로 저장돼요.') : null);
  }

  function noticeCard(now) {
    const app = store.get('app');
    const lastNotice = app?.lastNotice;
    const notice = lastNotice?.items?.[0];
    if (notice?.level === 2 && labels.isToday(lastNotice.at)) {
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      noticeTimer = setTimeout(scheduleDraw, midnight - now);
      return loadNotice(h, notice);
    }
    if (notice?.level !== 3) return null;

    const at = Date.parse(lastNotice.at);
    const expires = at + NOTICE_DURATION;
    if (!(now >= at && now < expires) || Date.parse(app.noticeDismissed) > at) return null;
    noticeTimer = setTimeout(scheduleDraw, expires - now);
    const dismiss = button('✕', () => {
      store.set('app', { ...store.get('app'), noticeDismissed: new Date().toISOString() });
    }, 'ghost icon');
    dismiss.setAttribute('aria-label', '홈 알림 닫기');
    return loadNotice(h, notice, dismiss);
  }

  function batteryCells(step, flash = false) {
    return h('span', {
      class: flash ? 'home-battery-cells home-battery-cells--flash' : 'home-battery-cells',
      'data-step': step, 'aria-hidden': 'true',
    }, Array.from({ length: 4 }, (_, i) => h('i', { class: i < step ? 'is-filled' : null })));
  }

  function batteryCard(battery) {
    const { percent, step, fullMinutesLeft, dayCapHit } = battery;
    return h('section', { class: 'rn-card rn-stack home-battery' },
      h('div', { class: 'rn-between' },
        ui.titleWithInfo(h('strong', {}, `오늘 성장 배터리 ${Math.round(percent)}%`), '성장 곡선',
          [ui.curveFigure(ctx.store.get('app')?.lastRun?.curve), ...ui.INFO.curve]),
        batteryCells(step)),
      dayCapHit ? h('p', { class: 'rn-sub' }, CAP_COPY)
        : fullMinutesLeft > 0 ? h('p', { class: 'rn-sub' }, `${Math.ceil(fullMinutesLeft)}분 더 가득 자라요`) : null);
  }

  function goalRow(runs) {
    const { target, days, minutes } = ctx.goals.status(runs);
    const goalButton = button(target ? '목표 보기 ›' : '주간 목표 정하기 ›', () => navigate('goals'), 'ghost home-goal-link');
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

  function weekCard(days, runs, madeAt) {
    const total = days.reduce((sum, day) => sum + day.meters, 0);
    const count = days.filter(day => day.count > 0).length;
    const scale = Math.max(1, ...days.map(day => day.meters));
    const { current: streak } = ctx.weeklyStreak();
    const madeDay = calendarDay(new Date(madeAt ?? NaN));

    return h('section', { class: 'rn-card rn-stack' },
      h('div', { class: 'rn-between' }, h('h2', { class: 'rn-h2' }, '이번 주'), h('span', { class: 'rn-cap' }, 'km')),
      h('ul', { class: 'home-week', 'aria-label': '요일별 달리기' },
        days.map(({ date, count: runCount, meters }, index) => {
          const today = labels.isToday(date);
          const ran = runCount > 0;
          const made = calendarDay(date) === madeDay;
          return h('li', { class: 'home-week-day', 'aria-current': today ? 'date' : null },
            h('span', { class: 'rn-sr' }, `${labels.dateKo(date)}${ran ? `, 달리기 ${labels.km(meters)}` : ''}${made ? ', 캐릭터를 만든 날' : ''}`),
            h('span', { class: 'home-week-marks', 'aria-hidden': 'true' },
              h('span', { class: ran ? 'home-week-stamp home-week-stamp--ran' : 'home-week-stamp' },
                ran ? icon('check') : null),
              made ? icon('star', 'home-week-star') : null),
            h('span', { class: 'home-week-track', 'aria-hidden': 'true' },
              ran ? h('i', { style: { height: `${meters / scale * 100}%` } }) : null),
            h('span', { class: 'rn-num', 'aria-hidden': 'true' }, ran ? labels.km(meters).slice(0, -2) : null),
            h('span', { class: 'home-week-label', 'aria-hidden': 'true' }, '월화수목금토일'[index]));
        })),
      days.some(({ date }) => calendarDay(date) === madeDay)
        ? h('p', { class: 'rn-row rn-cap home-week-legend' }, icon('star'), '캐릭터를 만든 날이에요') : null,
      h('p', { class: 'rn-sub rn-num' }, `이번 주 달린 날 ${count}일 · 합계 ${labels.km(total)}`),
      streak >= 2 ? h('p', { class: 'rn-cap' }, `${streak}주째 이어 달리는 중`) : null,
      goalRow(runs));
  }

  function nextStep(newRun, battleAvailable, nextStage, weeklyDays, openBattle) {
    let step;
    if (newRun) {
      step = button('새 기록 반영하기', () => apply(newRun.id), 'primary lg block');
    } else if (battleAvailable) {
      step = button('오늘의 대결', openBattle, 'primary lg block');
    } else if (nextStage) {
      step = button(`${nextStage.name}까지 조금 남았어요`, () => navigate('growth'), 'primary lg block');
    } else {
      step = h('p', { class: 'rn-h2 rn-num' }, `이번 주 달린 날 ${weeklyDays}일`);
    }
    return h('section', { class: 'rn-card rn-stack home-next-step', tabindex: '-1', 'aria-label': '다음 한 걸음' },
      h('h2', { class: 'rn-h3' }, '다음 한 걸음'), step);
  }

  function draw() {
    clearTimeout(noticeTimer);
    avatar?.destroy();
    avatar = null;

    const now = new Date();
    const character = store.get('character');
    // 오늘 달린 기록이 없으면 펫이 낮잠을 자요(쉬는 날 그림). 달린 날에는 캐릭터 옆에 서 있어요. 쉬는 것을 벌처럼 보이게 하지 않는다.
    const petId = character?.equipped?.pet;
    const ranToday = (store.get('runs') ?? []).some(run => run.source !== 'manual' && run.startedAt && labels.isToday(run.startedAt));
    const napping = Boolean(petId && !ranToday && ctx.character.petImageSrc);
    const characterData = ctx.shownCharacter(napping ? { ...character, equipped: { ...character.equipped, pet: null } } : character);
    const body = store.get('body') ?? ctx.engine.newBody?.();
    const runs = store.get('runs') ?? [];
    const battery = ctx.growthBattery?.();
    const week = weekOf(now, runs);
    const pendingCount = ctx.pendingRuns().length;
    const newRun = runs.filter(run => !run.applied && !run.pending)
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
    const { stage, average, next, toNext } = ctx.engine.stageProgress(body);
    const shown = Math.max(1, Math.min(5, Math.round(character?.stage ?? stage))); // 이름·단계는 진짜 단계(그림만 고정할 수 있다)
    const stageName = labels.STAGES.find(item => item.n === shown)?.name ?? labels.STAGES[0].name;
    const thresholds = ctx.engine.STAGE_THRESHOLDS ?? labels.STAGE_THRESHOLDS;
    const currentThreshold = thresholds?.[stage - 2] ?? 0;
    const progress = next == null ? 1 : Math.max(0, Math.min(1, (average - currentThreshold) / (next - currentThreshold)));
    const nextLabel = next == null ? '마지막 단계에 도달했어요' : `다음 문턱까지 ${toNext.toFixed(1)}`;
    const stats = ctx.engine.displayStats(body);
    const condition = Math.round(Math.min(75, Math.max(30, body?.condition ?? 50)));
    const conditionText = condition >= 60 ? '좋아요' : condition >= 45 ? '보통' : '쉬어 가요';
    const todayBattles = (store.get('battles') ?? [])
      .filter(battle => battle.contestId === 'daily' && labels.isToday(battle.at))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const battleAvailable = todayBattles.length < 3;
    const openBattle = () => navigate('battle', { contestId: 'daily', gear: '1' });
    const nextStage = next != null && toNext <= 1 ? labels.STAGES.find(item => item.n === stage + 1) : null;
    const today = calendarDay(now);
    if (today !== speechDay) {
      speechDay = today;
      reopened = reopenedToday(now);
      monologue = undefined;
    }
    const speech = (reopened ? null : greeting(now, runs)) ?? (monologue ??= ctx.line());

    const settings = button(icon('settings'), () => navigate('settings'), 'icon circle');
    settings.setAttribute('aria-label', '설정');
    const coin = h('span', { class: 'rn-coin' },
      h('span', { class: 'rn-coin__dot' }, icon('sweat')),
      h('span', { class: 'rn-sr' }, '땀방울 '), store.get('wallet')?.sweat ?? 0);
    const figure = h('div', { class: 'rn-stage__char home-avatar', role: 'img', 'aria-label': '서 있는 내 캐릭터' });

    container.replaceChildren(h('div', { class: 'rn-page home-page' },
      ui.header(character?.name ? `안녕하세요, ${character.name}` : '안녕하세요', labels.dateKo(now.toISOString()),
        h('div', { class: 'rn-row home-header-actions' }, coin, settings)),
      h('section', { class: 'rn-stage rn-stage--float home-stage' },
        h('div', { class: 'rn-stage__floor', 'aria-hidden': 'true' }),
        figure,
        napping ? h('img', { class: 'home-nap', src: ctx.character.petImageSrc(petId, { pose: 'nap', small: false }), alt: `${store.get('pets')?.name ?? '펫'}가 낮잠을 자요`,
          onerror: event => event.currentTarget.remove() }) : null,
        h('p', { class: 'rn-bubble home-bubble' }, speech),
        h('div', { class: 'home-stage-info' },
          h('h2', { class: 'home-stage-name' }, character?.name || '내 러너'),
          h('p', { class: 'home-stage-level' }, `${shown}단계 · ${stageName}`),
          h('div', {
            class: 'rn-progress', role: 'progressbar', 'aria-label': '외형 단계 진행',
            'aria-valuenow': Math.round(progress * 100), 'aria-valuetext': nextLabel,
          }, h('i', { style: { '--val': progress } })),
          h('p', { class: 'home-stage-next rn-num' }, nextLabel))),
      nextStep(newRun, battleAvailable, nextStage, week.filter(day => day.count > 0).length, openBattle),
      weekCard(week, runs, store.get('app')?.onboardedAt),
      noticeCard(now),
      pendingCount > 0 ? h('section', { class: 'rn-card rn-between home-pending' },
        h('strong', {}, `반영 대기 ${pendingCount}개`),
        button('다시 시도', retryPending, 'ghost')) : null,
      battery ? batteryCard(battery) : null,
      h('section', { class: 'rn-card rn-stack' },
        h('h2', { class: 'rn-h2' }, '능력치 요약'),
        h('div', {}, labels.STAT_KEYS.map(key => {
          const value = stats[key] ?? 10;
          const bar = ui.statBar(key, value, 0, 100);
          bar.style.setProperty('--val', String(Math.max(0.02, Math.min(1, value / labels.STAT_BAR_MAX))));
          return bar;
        })),
        h('div', { class: 'home-condition rn-stack' },
          h('div', { class: 'rn-between' }, ui.titleWithInfo(h('strong', {}, '컨디션'), '컨디션', ui.INFO.condition),
            h('span', { class: 'rn-sub rn-num' }, `${conditionText} · ${condition}`)),
          h('div', { class: 'rn-progress rn-progress--gold', 'aria-hidden': 'true',
            style: `--val: ${condition / 100}` }, h('i', {}))),
        button('성장 자세히 보기', () => navigate('growth'), 'block')),
      h('section', { class: 'rn-card rn-stack' },
        h('div', { class: 'rn-row' }, icon('swords'), ui.titleWithInfo(h('h2', { class: 'rn-h2' }, '오늘의 대결'), '비슷한 실력끼리 붙어요', ui.INFO.match)),
        h('p', { class: 'rn-sub' }, '달려서 키운 능력치와 장착 아이템의 수치로 겨뤄요'),
        todayBattles.length ? h('p', { class: 'rn-body' }, `오늘의 결과 · ${todayBattles[0].place}위`) : null,
        !battleAvailable ? button('연습 대결 보기', openBattle, 'block')
          : newRun ? button('대결 보기', openBattle, 'block') : null),
      h('nav', { class: 'rn-grid-3 home-shortcuts', 'aria-label': '바로가기' },
        newRun ? button([icon('run'), '오늘의 훈련'], () => navigate('run', { runId: newRun.id }), 'sm') : null,
        button([icon('shirt'), '꾸미기'], () => navigate('wardrobe'), 'sm'),
        battery?.dayCapHit ? null : button([icon('bag'), '상점'], () => navigate('shop'), 'sm'),
        button([icon('trophy'), '대회'], () => navigate('contests'), 'sm'))));

    if (character) {
      // 고양이(2차)는 달리지 않는다: 달린 날 돌아온 캐릭터를 일어서서 마중하고, 그 밖에는 옆에 앉아 기다린다(character/index.js render가 앉기를 기본으로 쓴다)
      avatar = ctx.character.render(figure, characterData, { pose: 'stand', size: AVATAR_SIZE, ...ctx.petLook(), ...(petId === 'pet-cat' && ranToday ? { petPose: 'greet-2' } : {}) });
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
  ctx.badges.revealPending(ctx);
  const unsubscribe = ['character', 'body', 'runs', 'wallet', 'battles', 'settings', 'app', 'goals', 'appearance']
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
