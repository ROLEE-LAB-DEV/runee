import { leagueLabel } from '../core/labels.js';
import { battleField, battleSweatState, courseFor, currentSlot, DAILY_LIMIT, playerData, reconcileBattleRewards,
  recentTips, recordBattle, resultComparison, rewardHistory, rivalTrend, seedOf, takePromotion } from './lib/data.js';
import { competition as copy } from '../copy/competition.js';
import { GROWTH } from '../copy/ko.js';
import { badge, button, card, el, formatTime, hint, icon, localNotice, points, portrait, profile, restSweatLine, runnerName, title, titleWithMatchInfo } from './lib/ui.js';
import { prepareRunners, watch } from './lib/watch.js';
import { resultScreen } from './lib/result.js';
import { runnerTypeName } from './lib/runner-type.js';

const plans = {
  front: { name: '앞에서 끌기', stats: ['cardio', 'legs'], icon: 'flag' },
  even: { name: '내 페이스', stats: ['endurance'], icon: 'stat-endurance' },
  closer: { name: '막판 스퍼트', stats: ['sprint', 'legs'], icon: 'stat-sprint' },
};

const opponentSlots = [['shoes', '신발'], ['top', '의류'], ['accessory', '액세서리']];

function opponentCard(ctx, { opponent, expected, gear }, opponentLabel) {
  const { STAT_KEYS, STAT_LABELS } = ctx.engine;
  return el('li', { className: 'rn-card rn-card--tight rg-opponent-card' },
    el('div', { className: 'rn-between rg-opponent-card-head' },
      el('strong', { className: 'rn-row' }, icon('flag'), runnerName(opponent.name)), badge(opponentLabel)),
    hint(runnerTypeName(ctx, opponent.stats)),
    el('dl', { className: 'rg-opponent-gear' }, opponentSlots.map(([slot, label]) => {
      const bonuses = STAT_KEYS.filter((key) => gear.bySlot[slot]?.[key] > 0)
        .map((key) => {
          const value = gear.bySlot[slot][key];
          const amount = value < 0.01 ? '+0.01 미만' : '+' + points(value);
          return el('span', {}, STAT_LABELS[key] + ' ' + amount);
        });
      return el('div', {}, el('dt', {}, label), el('dd', {}, bonuses.length ? bonuses : '없음'));
    })),
    el('div', { className: 'rn-between rn-cap' },
      el('span', {}, '예상 기록 ', el('strong', { className: 'rn-num' }, formatTime(expected))),
      el('span', { 'aria-label': '작전 비공개' }, '작전 ?')));
}

function withBattleLock(action) {
  return globalThis.navigator?.locks?.request
    ? navigator.locks.request('runee-battle-start', action)
    : action();
}

export function mount(container, ctx) {
  const stylesheet = new URL('./game.css', import.meta.url).href;
  if (!document.querySelector('link[data-runee-game]')) {
    document.head.append(el('link', { rel: 'stylesheet', href: stylesheet, 'data-runee-game': '' }));
  }
  const root = el('div', { className: 'rg-root' });
  container.append(root);
  const { engine, store } = ctx;
  async function recoverRewards() {
    try {
      await withBattleLock(() => reconcileBattleRewards(store));
    } catch (error) {
      console.error('[runee] 대결 보상 저장 오류', error);
    }
  }
  recoverRewards();
  const contestId = ctx.params?.contestId || 'daily';
  const primary = 'rn-btn--primary rn-btn--block';
  let course = engine.COURSES?.find(({ id }) => id === courseFor(contestId));
  let screenCleanup = () => {};
  let phase = '';
  let disposed = false;
  let starting = false;
  let practiceNumber = 0;
  let draft;
  let selected;

  function setImmersive(on) {
    if (ctx.setImmersive) ctx.setImmersive?.(on);
    else if (on) document.body.dataset.immersive = '1';
    else delete document.body.dataset.immersive;
  }

  function show(name, screen, cleanup = () => {}, focus = true) {
    screenCleanup();
    phase = name;
    screenCleanup = cleanup;
    setImmersive(name === 'watch' || name === 'result');
    root.replaceChildren(screen);
    if (focus) {
      const heading = screen.querySelector('h1');
      screen.scrollIntoView({ block: 'start' });
      heading?.focus({ preventScroll: true });
    }
  }

  if (!course || !engine.pickLineup || !engine.cellStanding || !engine.battleWhatIf
    || !engine.makeOpponents || !engine.battleReward || !engine.describeStrategy || !engine.gearTimeDelta) {
    show('unavailable', el('div', { className: 'rg-screen' },
      title('캐릭터 대결', 1), hint('대결을 준비하고 있어요.'),
      button('대회 목록으로', () => ctx.navigate('contests'))), undefined, false);
    return { unmount() { setImmersive(false); root.remove(); } };
  }

  function prepare() {
    const { me, look, bonus, cell, peakCell, stage: realStage } = playerData(ctx);
    const at = new Date().toISOString();
    const slot = currentSlot(at, me.id, store.get('battles') ?? []);
    const seed = slot.official ? seedOf(slot.day, slot.count + 1, me.id)
      : seedOf(slot.day, at, me.id, ++practiceNumber);
    const field = battleField(engine, { me, cell, course, seed, official: slot.official, store });
    const sweat = battleSweatState(ctx, at, me.id);
    return { ...slot, me, look, realStage, bonus, cell, peakCell, seed, ...field, sweat, retry: false };
  }

  // 경기 전 예상 순위와 추천 작전은 보여 주지 않는다(2026-12-16 원칙 17: 결과는 겪어서 알게).
  // 미리 달려 보는 계산(forecastPlan)도 부르지 않는다. 작전은 지난번에 고른 것(없으면 내 페이스)에서 시작한다.
  function lastStrategy() {
    const mine = (store.get('battles') ?? []).filter(record => !record.meId || record.meId === draft.me.id);
    const last = mine.at(-1)?.strategy;
    return engine.STRATEGIES.some(({ id }) => id === last) ? last : 'even';
  }

  // 출전 화면의 대결 땀방울 한 줄. 규칙(주 첫 세 판에 5씩)은 대회 탭 카드에만 두고, 여기는 그 규칙과 다를 때만 말한다(2026-12-16 원칙 17).
  // 쉰 주에는 홈에서 반영할 기록이 있는지부터 확인한다.
  function sweatLine(state) {
    if (!state) return null;
    if (state.weekOfficial >= state.perWeek) return copy.weekSweatDone;   // 이번 주 공식 세 판을 다 치렀으면 달려도 더 붙지 않는다(2026-12-17 결정 ㉯)
    if (!state.ranRecently) return restSweatLine(ctx);
    if (state.left <= 0) return copy.weekSweatDone;
    return state.left === state.perWeek ? null : copy.weekSweatLeft(state.left);
  }

  function modeLabel() {
    return draft.official ? '오늘 공식 대결 ' + draft.remaining + '/' + DAILY_LIMIT + ' 남음'
      : '연습 · 보상 없음';
  }

  function entry(focus = true, focusCourse = false) {
    draft = prepare();
    const { me, look, realStage, bonus, cell, peakCell, standing, official, rival } = draft;
    const trend = rival ? rivalTrend(store.get('contestLog') ?? [], rival.id, course.id) : [];
    const opponentLabel = official ? '리그 러너' : '연습 상대';
    const runner = el('div', { className: 'rg-hero-figure', role: 'img', 'aria-label': '서 있는 내 캐릭터' });
    const stopPortrait = portrait(runner, ctx.character, look, 'stand', 104, 0);
    const gear = me.gear.length ? el('ul', { className: 'rg-gear' }, me.gear.map((item) => {
      const art = ctx.character?.itemSrc?.(item.id);
      return el('li', {}, art ? el('img', { src: art, alt: '', loading: 'lazy' }) : null, item.name);
    })) : hint('장착한 장비가 없어요.');
    const clipped = Object.values(bonus.cut).reduce((sum, value) => sum + value, 0);
    const stats = el('dl', { className: 'rg-stats', 'aria-label': '출전 능력치와 장비 효과' },
      engine.STAT_KEYS.map((key) => el('div', { className: 'rg-stat rg-stat--' + key },
        el('dt', {}, icon('stat-' + key), engine.STAT_LABELS[key]),
        el('dd', { className: 'rn-num' }, points(me.stats[key]),
          el('span', { className: 'rg-bonus', 'aria-label': '장비 효과 ' + points(bonus.total[key]) },
            GROWTH.gearBonus(bonus.total[key]))))));
    const myExpected = standing.timeSec;
    const opponents = draft.entrants.slice(1).map((opponent) => {
      const gear = engine.gearBonus(opponent.gear);
      return { opponent, gear, expected: engine.expectedTime(opponent.stats, gear.total, course) };
    });
    const closest = opponents.toSorted((a, b) => Math.abs(a.expected - myExpected) - Math.abs(b.expected - myExpected))
      .slice(0, 3);
    // 상대 소개는 접어 둔다(2026-12-16 원칙 17): 출전 화면에서 내릴 결정은 코스와 출발뿐이라, 궁금한 사람만 펼쳐 본다
    const previews = el('ul', { className: 'rn-chips rg-opponent-cards', tabindex: '0', 'aria-label': opponentLabel + ' 소개' },
      closest.map((opponent) => opponentCard(ctx, opponent, opponentLabel)));
    const opponentList = el('ul', { className: 'rg-opponents' },
      el('li', { className: 'rg-opponents-me' }, el('strong', {}, '내 예상 기록'),
        el('span', { className: 'rn-num' }, formatTime(myExpected)), el('span')),
      opponents.map(({ opponent, expected }) => {
        return el('li', {}, el('span', {}, runnerName(opponent.name), opponent.id === rival?.id ? ` · ${copy.rivalTag}` : null),
          el('span', { className: 'rn-num' }, formatTime(expected)),
          el('span', { 'aria-label': '작전 비공개' }, '?'));
      }));
    const courses = engine.COURSES.map((option) => button([
      el('span', { className: 'rg-option-copy' },
        el('strong', {}, option.name), el('span', { className: 'rn-cap' }, option.hint),
        el('span', { className: 'rn-cap rn-num rg-course-wins' }, '이 코스 1위 ' + Math.min(engine.COURSE_MASTER_WINS ?? 5, ctx.medals?.courseWins?.()[option.id] ?? 0) + '/' + (engine.COURSE_MASTER_WINS ?? 5))),
      profile(option),
    ], () => {
      if (course.id !== option.id) {
        course = option;
        entry(false, true);
      }
    }, '', { className: 'rn-choice rg-option rg-course-option', 'aria-pressed': String(option.id === course.id) }));
    const details = el('details', { className: 'rg-opponent-panel' },
      el('summary', {}, opponentLabel + ' 7명 보기'),
      official ? null : hint('컴퓨터가 만든 연습 상대예요.'),
      previews,
      el('div', { className: 'rg-opponent-head rn-cap', 'aria-hidden': 'true' }, el('span', {}, '이름'),
        el('span', {}, '예상 기록'), el('span', {}, '작전')), opponentList);
    const { seconds: gearSeconds } = engine.gearTimeDelta(me.stats, me.gear, course);
    const gearEffect = gearSeconds < 0 ? '장비 덕분에 예상 기록 약 ' + points(-gearSeconds) + '초 빨라져요.'
      : gearSeconds > 0 ? '장비를 장착하면 예상 기록이 약 ' + points(gearSeconds) + '초 늦어져요.'
        : '장비를 장착해도 예상 기록은 같아요.';
    const gearDetails = el('details', { className: 'rg-panel' },
      el('summary', { className: 'rg-summary' }, icon('shoe'),
        '장비 효과 +' + points(bonus.sum) + ' / 최대 ' + points(engine.GEAR_CAP.total), icon('chevron')),
      el('div', { className: 'rg-panel-body' }, gear,
        me.gear.length ? hint(gearEffect) : null,
        clipped > 0 ? hint('최대치를 넘은 ' + points(clipped) + '점은 빠졌어요.') : null));
    // 코스 상성(2026-12-13): 이 코스에서 유리한 몸과, 내 러너와 맞는 정도. 다음 판에 코스를 바꿔 볼 수 있게 더 맞는 코스도 말한다
    let matchupLine = null;
    try {
      const fit = engine.courseFit?.(me.stats, course);
      // 2026-12-17(원칙 17): 늘 보이는 것은 내 러너와 맞는 정도 한 문장, 어떤 몸이 유리한지는 눌렀을 때
      if (fit) matchupLine = el('details', { className: 'rg-matchup' },
        el('summary', { className: 'rn-sub' }, fit.mine), el('p', { className: 'rn-cap' }, fit.line));
    } catch (error) {
      console.warn('[runee] 코스 상성 오류', error);
    }
    let promotion = null;
    try {
      promotion = takePromotion(ctx);
    } catch (error) {
      console.warn('[runee] 승급 확인 오류', error);
    }
    const sweatNote = official && sweatLine(draft.sweat);
    const firstEntry = !(store.get('battles') ?? []).length && !(store.get('contestLog') ?? []).length;
    const content = el('div', { className: 'rg-screen rg-entry', 'data-theme': 'night' },
      el('header', { className: 'rg-entry-cover' },
        el('div', { className: 'rg-page-head' }, titleWithMatchInfo(ctx, title('캐릭터 대결', 1), official), badge(modeLabel())),
        // 라이벌 줄(2026-12-17 원칙 17): 예상 기록 대신 이 코스에서 지난번 결과만 말한다
        title(course.name), rival ? el('p', { className: 'rn-sub' }, copy.rivalLast(runnerName(rival.name), trend.at(-1))) : null),
      // 처음 대결하는 사람(대결 기록이 없음)에게는 본 적 없는 아래 리그에서 "승급했어요"라고 하지 않고 시작 칸만 말한다(2026-12-14 본기지 결정)
      firstEntry ? el('p', { className: 'rn-card rn-card--tinted rn-card--tight rg-promotion', role: 'status', 'data-first-league': '' },
        copy.firstLeague(leagueLabel(engine.leagueOf(peakCell))))
        : promotion ? el('p', { className: 'rn-card rn-card--tinted rn-card--tight rg-promotion', role: 'status' },
          promotion.leagueUp ? '새 리그로 승급했어요. ' : '승급했어요. ',
          promotion.from ? leagueLabel(promotion.from) + ' → ' + leagueLabel(promotion.to) : leagueLabel(promotion.league)) : null,
      sweatNote ? el('p', { className: 'rn-cap rg-week-sweat' }, sweatNote) : null,
      el('section', { className: 'rn-card rg-hero' },
        el('div', { className: 'rg-hero-top' }, el('div', {}, el('p', { className: 'rn-eyebrow' }, '내 캐릭터'),
          title(me.name), el('p', { className: 'rn-sub' }, runnerTypeName(ctx, me.stats)),
          el('p', { className: 'rn-sub' }, (realStage ?? look.stage) + '단계')), runner),
        stats),
      gearDetails,
      el('section', { className: 'rg-section' }, title('코스 고르기'), el('div', { className: 'rn-chips rg-courses', role: 'group', 'aria-label': '코스' }, courses),
        matchupLine),
      // 처음 대결하는 사람은 위의 "…에서 시작해요"가 리그를 말하므로 같은 칸을 되풀이하지 않는다
      firstEntry && peakCell === cell && !draft.settling ? null : card(title('내 리그'), hint(leagueLabel(engine.leagueOf(peakCell))),
        peakCell !== cell ? hint('오늘 달릴 리그 · ' + leagueLabel(engine.leagueOf(cell))) : null,
        draft.settling ? hint(copy.settling) : null),
      button('작전 고르기', () => tactics(), primary),
      details,
      localNotice());
    show('entry', content, stopPortrait, focus);
    const activeCourse = courses.find((item) => item.getAttribute('aria-pressed') === 'true');
    const courseStrip = activeCourse.parentElement;
    courseStrip.scrollLeft = Math.max(0, activeCourse.offsetLeft + activeCourse.offsetWidth - courseStrip.clientWidth);
    if (focusCourse) activeCourse.focus({ preventScroll: true });
  }

  function tactics(message = '', focus = true) {
    try { prepareRunners(ctx, draft); } catch { /* 관전에서 다시 만든다 */ }   // 출발을 누르기 전에 주자 컷을 미리 만든다(2026-12-06)
    selected = selected || lastStrategy();
    const choices = engine.STRATEGIES.map((plan) => {
      const { name, stats, icon: planIcon } = plans[plan.id];
      const evidence = stats.map((key) => engine.STAT_LABELS[key] + ' ' + points(draft.me.stats[key])).join(' · ');
      return button([
        el('span', { className: 'rg-plan-icon', 'data-stat': stats[0] }, icon(planIcon)),
        el('span', { className: 'rg-option-copy' },
          el('span', { className: 'rn-row rg-plan-name' }, el('strong', {}, name),
            el('small', { className: 'rn-cap' }, plan.label)),
          el('span', { className: 'rn-sub' }, plan.hint),
          el('span', { className: 'rn-badge rg-plan-evidence', 'data-stat': stats[0] }, evidence)),
      ], () => {
        selected = plan.id;
        choices.forEach((choice, index) => choice.setAttribute('aria-pressed',
          String(engine.STRATEGIES[index].id === selected)));
      }, '', { className: 'rn-choice rg-option rg-plan', 'aria-pressed': String(plan.id === selected) });
    });
    const warning = el('p', { className: 'rg-error rn-sub', role: 'status' }, message);
    const depart = button([icon('play'), '출발'], async () => {
      if (starting) return;
      starting = true;
      depart.disabled = true;
      warning.textContent = '';
      try {
        const launch = () => {
          if (disposed || phase !== 'tactics') return;
          const at = new Date().toISOString();
          const history = store.get('battles') ?? [];
          const slot = currentSlot(at, draft.me.id, history);
          if (!draft.retry && (slot.day !== draft.day || slot.count !== draft.count)) {
            draft = prepare();
            tactics('오늘 남은 공식 경기 수가 바뀌었어요. 확인하고 출발해 주세요.');
            return;
          }
          const entrants = [{ ...draft.me, strategy: selected }, ...draft.entrants.slice(1)];
          const input = { entrants, course, seed: draft.seed, ...(draft.luck !== undefined ? { luck: draft.luck } : {}) };
          const result = engine.battle(input);
          const me = result.places.find(({ id }) => id === draft.me.id);
          try {
            draft.tip = engine.nextTip?.({ result, meId: draft.me.id, stats: draft.me.stats, course, strategy: selected }) ?? null;
            // 이미 막판 스퍼트로 달렸는데 또 막판 스퍼트를 권하지 않는다(엔진 조언은 쓴 작전을 보지 않는 갈래가 있다, 2026-12-17 버그 사냥 4-8)
            if (draft.tip?.key === 'late' && selected === 'closer') draft.tip = null;
            // 같은 조언이 두 판 이어 나왔으면 이번 판은 쉰다(24판 내내 같은 말이 나왔다, 2026-12-17 반박 검사 ⑱)
            const lastTips = recentTips(history, draft.me.id, 2);
            if (draft.tip && lastTips.length === 2 && lastTips.every(key => key === draft.tip.key)) draft.tip = null;
          } catch (error) {
            console.warn('[runee] 다음 작전 오류', error);
            draft.tip = null;
          }
          let comparison = null;
          try {
            comparison = resultComparison(ctx, input, me, at);
          } catch (error) {
            console.warn('[runee] 대결 결과 비교 오류', error);
          }
          // 대결 땀방울은 출발하는 순간의 판정으로 다시 센다(출전 화면을 오래 열어 둔 사이에 주가 바뀌어도 맞게)
          const sweat = battleSweatState(ctx, at, draft.me.id);
          draft.sweat = sweat;
          const rewards = engine.battleReward({
            result, meId: draft.me.id, todayCount: draft.retry ? DAILY_LIMIT : slot.count,
            history: rewardHistory(history, draft.me.id, engine.COURSES),
            weekPaid: sweat.weekPaid, weekOfficial: sweat.weekOfficial, ranRecently: sweat.ranRecently,
          });
          const saved = recordBattle({ store, engine, draft, result, rewards, history, at, contestId,
            strategy: selected, todayCount: slot.count });
          // 출발 때 장착은 맞추되, 못 본 메달은 공식 결과를 열 때만 확인한다.
          try { if (rewards.official) ctx.medals?.syncAll?.(); } catch (error) { console.warn('[runee] 메달 정산 오류', error); }
          if (disposed) return;
          const viewing = watch(ctx, draft, result, () => {
            if (!disposed && phase === 'watch') results(result, rewards, saved, at, comparison);
          }, () => entry());
          show('watch', viewing.content, viewing.dispose);
        };
        await withBattleLock(launch);
      } catch (error) {
        console.error('[runee] 대결 시작 오류', error);
        warning.textContent = '대결을 시작하지 못했어요. 저장된 경기는 지난 대결에서 볼 수 있어요. 다시 시도해 주세요.';
      } finally {
        starting = false;
        depart.disabled = false;
      }
    }, primary);
    show('tactics', el('div', { className: 'rg-screen', 'data-theme': 'night' },
      el('header', { className: 'rg-page-head' }, title('작전 고르기', 1), badge(modeLabel())),
      card(el('div', { className: 'rn-between' }, el('div', {}, title(course.name), hint(course.hint)), profile(course))),
      el('div', { className: 'rg-options', role: 'group', 'aria-label': '작전' }, choices),
      warning, depart,
      button('출전 화면으로', () => entry(), 'rn-btn--block'), localNotice()), undefined, focus);
  }

  // 새 친구(펫) 만남은 결과를 닫은 뒤에 띄운다(결과 화면을 가리지 않게, 2026-11-24)
  let pendingMeet = null;
  function openPendingMeet() {
    if (!pendingMeet) return;
    const entryToMeet = pendingMeet;
    pendingMeet = null;
    try { ctx.pets.openMeet(entryToMeet); } catch (error) { console.warn('[runee] 펫 만남 오류', error); }
  }
  function results(result, rewards, { newTitle, raceId }, at, comparison) {
    let unseen = [];
    if (rewards.official) {
      try { unseen = ctx.medals?.sync?.().newMedals ?? []; } catch (error) { console.warn('[runee] 메달 확인 오류', error); }
    }
    const newMedals = unseen.filter(medal => medal.raceId === raceId);
    const screen = resultScreen(ctx, draft, result, rewards, newTitle, (id) => plans[id]?.name ?? id,
      () => { entry(); openPendingMeet(); }, [
      button('다시 하기', () => { selected = null; entry(); openPendingMeet(); }, primary),
      rewards.official ? null : button('작전 바꿔 다시', () => {
        draft = { ...draft, official: false, retry: true };
        tactics();
        openPendingMeet();
      }, 'rn-btn--block'),
      button('대회 목록으로', () => { ctx.navigate('contests'); openPendingMeet(); }, 'rn-btn--block'),
    ], at, comparison, newMedals);
    show('result', screen.content, screen.dispose);
    if (unseen.length && ctx.openMedalMoment) {
      ctx.openMedalMoment(unseen, draft.look, raceId);
      ctx.medals.markSeen(unseen.map(medal => medal.id));
    }
    // 공식 경기 횟수 같은 대결 조건으로 새 친구를 만날 차례가 되면 결과 화면에서 만나게 한다(7차)
    try {
      const waiting = ctx.pets?.sync?.().added ?? [];
      if (waiting.length) pendingMeet = waiting[0];
    } catch (error) { console.warn('[runee] 펫 정산 오류', error); }
  }

  entry(false);
  return {
    unmount() {
      if (disposed) return;
      disposed = true;
      openPendingMeet();
      screenCleanup();
      setImmersive(false);
      root.remove();
    },
  };
}
