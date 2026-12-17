import * as tester from '../core/tester.js';
import { TESTER } from '../copy/tester.js';
import { stageBg } from '../core/stage-bg.js';
import { builtStageWithFloor, growthInputs, lookProgressShown, runHistoryForGrowth } from '../core/growth-profile.js';
import { equippedBonuses } from './wardrobe.js';
import { moneyFree } from '../core/release.js';
import { josa } from '../copy/josa.js';
import { look as LOOK } from '../copy/look.js';
import { BADGE_BOARD, GROWTH_MORE, HOME_GROWTH, LOOK as BODY_LOOK } from '../copy/ko.js';
import { kstDay } from '../core/kst.js';
import { dateKo } from '../core/labels.js';
// 대결·메달 날짜는 한국 날짜로(지난 대결 목록과 같게, 2026-12-17 반박 검사 ⑲). 낮 12시로 읽어 기기 시간대가 날짜를 바꾸지 않게 한다.
const kstDateKo = at => { const day = kstDay(at); return day ? dateKo(day + 'T12:00:00') : ''; };
import { isAppliedRun } from '../core/run-eligibility.js';
import { ALL_REWARDS } from '../copy/rewards.js';
import { reasonText } from '../copy/engine-text.js';
import { competition as copy } from '../copy/competition.js';
import { comparisonRuns } from '../game/lib/data.js';
import { bodyNotice, newLookGap, lookGetBox } from '../run/lib/body-notice.js';
import { comparisonRest } from '../run/lib/rest-line.js';
import { formatTime } from '../game/lib/ui.js';
import { packs as PACKS_COPY } from '../copy/packs.js';
import { TESTER_EDITION } from '../core/tester-edition.js';
import { longGoals, myRecords, paceText } from '../core/long-goals.js';
import { active as activePet } from '../core/pet.js';
import { LONG_GOALS } from '../copy/long-goals.js';

const HISTORY_PAGE_SIZE = 20;
const HISTORY_RECENT = 5;   // 처음에는 최근 몇 칸만(2026-12-12 2달째 화면 정리)
const DAY_MS = 24 * 60 * 60 * 1000;
export function mount(container, ctx) {
  const { store, engine, labels, ui } = ctx;
  const { h, badge, button, curveFigure, empty, emptyArt, icon, info, INFO, note, sheet, statBar, titleWithInfo } = ui;
  const { STATS, STAT_KEYS, STAGES, STAGE_THRESHOLDS } = labels;
  ui.loadCss(import.meta.url, 'growth.css');

  const overview = h('div', { class: 'rn-stack-4' });
  const curveSection = h('section', { class: 'rn-card rn-stack' });
  const statsSection = h('section', { class: 'rn-card rn-stack' });
  const comparisonSection = h('section', { class: 'rn-card rn-stack' });
  const bodyDisplay = h('section', { class: 'rn-card rn-stack' });
  const historySection = h('section', { class: 'rn-card rn-stack' });
  const medalSection = h('div', { class: 'rn-stack-4' });
  const page = h('div', { class: 'rn-page rn-growth' }, overview, bodyDisplay, historySection, medalSection);
  container.replaceChildren(page);
  // 첫 주 접기(2026-12-12): 첫 반영 전이거나 가입 7일째까지는 내 모습·다음 모습·능력치만 펼치고 나머지는 "더 보기" 안에(지우지 않는다)
  const moreBody = h('div', { class: 'rn-stack-4 rn-growth__more-body' });
  const more = h('details', { class: 'rn-card rn-growth__more', 'data-first-week': 'true' },
    h('summary', { class: 'rn-item__title' }, GROWTH_MORE.summary, ' ', h('span', { class: 'rn-cap' }, GROWTH_MORE.hint)), moreBody);
  // 2달째 접기(2026-12-12): 자주 보는 것(모습·비교·다음 모습·리그·능력치·최근 변화)만 위에 두고 긴 묶음은 접는다
  const laterBody = h('div', { class: 'rn-stack-4 rn-growth__more-body' });
  const later = h('details', { class: 'rn-card rn-growth__more', 'data-later': 'true' },
    h('summary', { class: 'rn-item__title' }, GROWTH_MORE.summary, ' ', h('span', { class: 'rn-cap' }, GROWTH_MORE.laterHint)), laterBody);

  let heroController;
  let thumbnails = [];
  let closeStat;
  let historyLimit = HISTORY_RECENT;

  const heading = title => h('h2', { class: 'rn-h3' }, title);

  function firstWeek(now = new Date()) {
    const runs = store.get('runs') ?? [];
    if (!runs.some(run => isAppliedRun(run) || run?.pending)) return true;   // 아직 반영한 기록이 없다
    const joined = kstDay(store.get('profile')?.joinedAt ?? store.get('app')?.onboardedAt);
    if (!joined) return false;
    return (Date.parse(kstDay(now)) - Date.parse(joined)) / DAY_MS + 1 <= 7;   // 가입한 날이 1일째
  }
  const zeroStats = Object.fromEntries(STAT_KEYS.map(key => [key, 0]));

  function readBody() {
    const body = store.get('body');
    return {
      ...body,
      mastery: { ...zeroStats, ...body?.mastery },
      training: { ...zeroStats, ...body?.training },
    };
  }

  // 능력치마다 { floor, start, base, toRegain, form }. 엔진이 없는(간이) 판이면 몸 값으로 같은 모양을 만든다.
  function partsOf(body) {
    return engine.statParts?.(body) ?? Object.fromEntries(STAT_KEYS.map(key => [key,
      { floor: 10, start: body?.start?.[key] ?? 0, base: (body?.base ?? body?.mastery)?.[key] ?? 0, toRegain: 0, form: body?.training?.[key] ?? 0 }]));
  }

  function progress(label, value, min, max, gold = false) {
    const bounded = Math.max(min, Math.min(max, value));
    const bar = h('div', {
      class: 'rn-progress rn-progress--lg ' + (gold ? 'rn-progress--gold' : 'rn-progress--mint'),
      role: 'progressbar', 'aria-label': label,
      'aria-valuenow': bounded, 'aria-valuemin': min, 'aria-valuemax': max,
    }, h('i', {}));
    bar.style.setProperty('--val', (bounded - min) / (max - min));
    return bar;
  }

  function drawCharacter(host, character, size) {
    const data = { ...character };
    // 임시 그림 모듈은 이름을 SVG 문자열에 넣어요. 화면 이름은 별도로 표시해요.
    if (ctx.character.isLite) delete data.name;
    const controller = ctx.character.render(host, data, { pose: 'stand', size, ...ctx.petLook() });
    controller.ready?.catch(() => {
      host.replaceChildren(h('span', { class: 'rn-cap' }, '그림을 불러오지 못했어요'));
    });
    return controller;
  }

  // ── 다음 모습까지(2026-12-09): 보이는 단계 기준 네 칸과 다음 모습 미리보기. 쉬어서 낮게 보이면 조용히 한 줄. ──
  function nextLookCard(raw, shown, progressNow, body) {
    const lp = lookProgressShown(engine, body, store.get('character'));   // 업데이트 바닥이면 바닥 단계 기준
    const next = lp ? lp.next : progressNow.next;
    const fraction = lp ? lp.fraction : next == null ? 1 : Math.max(0, Math.min(1, progressNow.average / next));
    const toNext = lp ? lp.toNext : progressNow.toNext;
    const locked = !!ctx.appearance.read(store).lockStage || store.get('settings')?.bodyChangeVisible === false;
    const resting = !!lp?.resting && !locked;
    const filled = next == null ? 4 : Math.min(3, Math.floor(fraction * 4));
    const cells = h('div', { class: 'rn-growth__nextcells', role: 'progressbar', 'aria-label': BODY_LOOK.nextTitle, 'aria-valuemin': 0, 'aria-valuemax': 4, 'aria-valuenow': filled,
      style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' } },
    ...[0, 1, 2, 3].map(i => h('i', { 'data-on': i < filled ? '1' : null, style: { height: '10px', borderRadius: '5px', background: i < filled ? 'var(--rn-mint, #2bb673)' : 'var(--rn-line, #e3e6ea)' } })));
    const wantsPreview = next != null && raw && shown < 9;
    // 다음 모습 그림이 이 폰에 없으면(몸 꾸러미 전) 다른 단계 그림으로 대신하지 않고 흐린 자리 + 받기(2026-12-10)
    const gap = wantsPreview ? newLookGap(ctx, shown + 1, { preview: true }) : { missing: false };
    const preview = wantsPreview ? h('div', { class: 'rn-growth__nextpic' + (gap.missing ? ' rn-growth__nextpic--missing' : ''), 'aria-hidden': 'true', 'data-look-gap': gap.missing ? '1' : null,
      style: gap.missing ? { width: '72px', height: '96px', flex: '0 0 auto', border: '2px dashed rgba(128, 128, 128, 0.45)', borderRadius: '12px', background: 'rgba(128, 128, 128, 0.14)' } : { width: '72px', height: '96px', flex: '0 0 auto' } }) : null;
    const notice = bodyNotice(ctx);   // 새 모습 그림(몸 꾸러미)을 아직 못 받았을 때만(2026-12-10). "내 모습 고정"까지 반영한 단계로 정해진다
    const getBox = gap.missing ? lookGetBox(ctx, gap.person, { onReady: renderAppearance, button: !notice }) : null;   // 같은 카드에 본 그림 안내의 "다시 받기"가 있으면 단추는 그 하나만
    const card = h('section', { class: 'rn-card rn-stack', 'data-next-look': String(next == null ? 'top' : shown + 1) },
      titleWithInfo(heading(BODY_LOOK.nextTitle), BODY_LOOK.nextTitle, BODY_LOOK.info),
      next == null ? h('div', { class: 'rn-stack', 'data-top-look': 'true' }, h('p', { class: 'rn-body' }, BODY_LOOK.top), topSinceLine())
        : h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center' } }, preview,
          h('div', { class: 'rn-stack', style: { flex: '1 1 auto' } },
            h('p', { class: 'rn-sub' }, `${BODY_LOOK.nextPreview} · ${STAGES[shown]?.name ?? ''}`),
            cells,
            h('p', { class: 'rn-cap rn-num' }, resting ? BODY_LOOK.resting
              : toNext < 0.05 && !(store.get('runs') ?? []).some(run => run.applied) ? HOME_GROWTH.firstLook
                : toNext < 0.05 && shown === 1 ? BODY_LOOK.firstLater : BODY_LOOK.nextPoints(toNext)),   // 첫 달리기 전 "0.0점 남았어요" 대신(2026-12-11)
            getBox)),
      resting && next == null ? h('p', { class: 'rn-cap', 'data-rest-look': 'true' }, BODY_LOOK.resting) : null,
      notice);
    if (resting) card.dataset.restLook = 'true';
    if (preview && !gap.missing) thumbnails.push(drawCharacter(preview, { ...raw, stage: shown + 1, bodyChangeVisible: true, artPreview: shown + 1 === 9, equipped: { ...(raw.equipped ?? {}), pet: null } }, 96));
    return card;
  }

  // 가장 높은 모습(9단계)에 처음 오른 날(지금까지의 변화에서). 없으면 줄을 두지 않는다.
  function topSinceLine() {
    const first = (store.get('history') ?? []).filter(entry => entry.stageUp?.to === 9 && entry.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
    return first ? h('p', { class: 'rn-cap' }, LONG_GOALS.topSince(labels.dateKo(first.at))) : null;
  }

  // ── 다음에 쫓을 것(2026-12-12 3달째 이후): 이미 있는 배지·수집 단계·펫·이정표 가운데 가까운 셋 + 내 기록 ──
  function longGoalsCard() {
    const pet = activePet(store);
    const { goals, hiddenLeft, badgesDone } = longGoals(store, engine, { pet });
    const runs = store.get('runs') ?? [];
    const mine = myRecords(runHistoryForGrowth(store, runs), runs);
    if (!goals.length && !mine.days) return null;
    // 한 줄: 왼쪽에 목표 이름과 막대(보상이 있으면 그 아래 한 줄), 오른쪽에 "N 남았어요"
    const rows = goals.map(goal => h('li', { class: 'rn-item growth-goal', 'data-long-goal': goal.kind },
      h('div', { class: 'rn-item__body rn-stack' },
        h('p', { class: 'rn-body growth-goal__title' }, goal.title),
        h('div', { class: 'rn-progress rn-progress--mint', role: 'progressbar', 'aria-label': goal.title, 'aria-valuenow': Math.min(goal.now, goal.goal), 'aria-valuemin': 0, 'aria-valuemax': goal.goal },
          h('i', { style: { '--val': Math.max(0, Math.min(1, goal.now / goal.goal)) } })),
        goal.reward ? h('p', { class: 'rn-cap' }, LONG_GOALS.reward(goal.reward)) : null),
      h('span', { class: 'rn-item__end rn-cap rn-num' }, LONG_GOALS.left(goal.left, goal.unit))));
    const records = [mine.days ? LONG_GOALS.totals(mine.days, mine.km) : null, mine.longestKm ? LONG_GOALS.longest(mine.longestKm) : null,
      mine.best5kPace ? LONG_GOALS.best5k(paceText(mine.best5kPace)) : null].filter(Boolean);
    return h('section', { class: 'rn-card rn-stack', 'aria-label': LONG_GOALS.title, 'data-long-goals': 'true' },
      titleWithInfo(heading(LONG_GOALS.title), LONG_GOALS.title, LONG_GOALS.info),
      rows.length ? h('ul', { class: 'rn-list' }, rows) : null,
      badgesDone ? h('p', { class: 'rn-cap' }, LONG_GOALS.allDone) : hiddenLeft ? h('p', { class: 'rn-cap' }, LONG_GOALS.hiddenLeft(hiddenLeft)) : null,
      records.length ? h('div', { class: 'rn-stack', 'data-my-records': 'true' }, h('strong', { class: 'rn-cap' }, LONG_GOALS.records), ...records.map(line => h('p', { class: 'rn-sub rn-num' }, line))) : null);
  }

  function renderOverview(character, shown, { average, next, toNext }, body, raw) {
    heroController?.destroy();
    heroController = null;
    const stageLabel = STAGES.find(entry => entry.n === shown);
    const { name, top } = ctx.runnerType();
    const art = h('div', { class: 'rn-stage__char rn-growth__art', 'aria-hidden': 'true' });
    // 6차: 늘 보이는 곳 — 낀 메달 표지(이름 옆), 칭호, 배지 수집 테두리(동·은). 설정에서 끌 수 있다.
    const showMark = store.get('settings')?.showMedalMark !== false;
    const collection = ctx.medals.collection();
    const medal = ctx.medals.earned().find(m => m.id === store.get('character')?.equipped?.charm);
    const stageView = h('div', { class: 'rn-stage rn-growth__stage' + (showMark && collection.frame ? ` rn-growth__stage--frame-${collection.frame}` : ''), style: stageBg('home') ? { '--rn-stage-bg': `url('${stageBg('home')}')` } : null, 'data-bg': stageBg('home') ? '1' : null }, h('div', { class: 'rn-stage__floor' }), art);
    const hero = h('section', { class: 'rn-stack' },
      character ? stageView : null,
      h('div', { class: 'rn-growth__identity' },
        h('div', { class: 'rn-growth__name' },
          h('h1', { class: 'rn-h1' }, character?.name || '내 캐릭터', showMark && medal ? h('span', { class: 'rn-growth__medalmark', title: medal.name }, ctx.medalImg(medal, { small: true }), h('span', { class: 'rn-sr' }, medal.name)) : null),
          showMark && collection.title ? h('p', { class: 'rn-cap rn-growth__title' }, `칭호 · ${collection.title}`) : null,
          showMark && tester.hasPatch(store) ? h('p', { class: 'rn-cap rn-growth__title' }, TESTER.titleLine(TESTER.title)) : null,
          h('div', { class: 'rn-info-row' }, h('p', { class: 'rn-body' }, `내 유형 · ${name}`), info('내 유형', INFO.runnerType)),
          badge(`${shown}단계`, 'accent')),
        top.length ? h('div', {}, badge(top.map(key => STATS[key].name).join(' · '))) : null,
        h('p', { class: 'rn-h3' }, stageLabel?.name),
        h('p', { class: 'rn-sub' }, stageLabel?.note)));

    const nextStep = nextLookCard(raw, shown, { average, next, toNext }, body);

    const ladderView = ladderCard(body);

    if (firstWeek()) {
      overview.replaceChildren(hero, nextStep, statsSection);
      moreBody.replaceChildren(comparisonSection, ladderView, curveSection, bodyDisplay, historySection, medalSection);
      page.replaceChildren(overview, more);
    } else {
      overview.replaceChildren(hero, comparisonSection, nextStep, ladderView, ...[longGoalsCard()].filter(Boolean), statsSection);
      laterBody.replaceChildren(curveSection, bodyDisplay, medalSection);
      page.replaceChildren(overview, historySection, later);
    }
    if (character) heroController = drawCharacter(art, character, 244);
  }

  // 내 리그(가장 높이 오른 칸)와 오늘의 상대 칸. 쉬는 중이면 되찾을 몫을 재촉 없이 한 줄로.
  function ladderCard(body) {
    const parts = engine.statParts?.(body);
    const toRegain = parts ? STAT_KEYS.reduce((sum, key) => sum + parts[key].toRegain, 0) : 0;
    const restDays = restDaysFrom(store.get('runs') ?? []);
    const restNote = toRegain > 0 ? labels.REST_COPY.toRegain(toRegain)
      : restDays != null && restDays >= 21 && restDays < 28 ? labels.REST_COPY.week3 : null;
    if (!engine.ladderAt || !engine.leagueOf || body?.peakPower == null) {
      return restNote ? h('section', { class: 'rn-card rn-stack' }, h('p', { class: 'rn-sub', 'data-rest': 'true' }, restNote)) : h('div', {});
    }
    const mine = engine.ladderAt(body.peakPower);
    const today = engine.leagueOf(body.cell ?? mine.cell);
    const sameCell = (body.cell ?? mine.cell) === mine.cell;
    return h('section', { class: 'rn-card rn-stack', 'aria-label': '내 리그' },
      h('div', { class: 'rn-between' }, titleWithInfo(heading('내 리그'), '내 리그와 오늘의 상대', INFO.league), h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, ui.leagueEmblem(mine, 36), badge(labels.leagueLabel(mine), 'accent'))),
      h('p', { class: 'rn-sub rn-num' }, mine.summit ? '가장 높은 리그에 올랐어요' : mine.toNextSeconds > 0 ? `강변 5km 캐릭터 기록을 약 ${Math.max(1, Math.round(mine.toNextSeconds))}초 줄이면 승급해요` : '다음 승급이 가까워요'),
      sameCell ? null : h('p', { class: 'rn-sub' }, `오늘은 ${labels.leagueLabel(today)} 러너들과 달려요`),   // 내 리그와 같으면 되풀이라 뺀다(2026-12-16 원칙 17, 홈과 같게)
      restNote ? h('p', { class: 'rn-sub', 'data-rest': 'true' }, restNote) : null);
  }

  function restDaysFrom(runs) {
    const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    const times = runs.filter(run => run.source !== 'manual' && run.recordingMethod !== 'manual' && run.startedAt).map(run => day(new Date(run.startedAt)));
    return times.length ? day(new Date()) - Math.max(...times) : null;
  }

  function renderCurve() {
    const lastRun = store.get('app')?.lastRun;
    const curve = lastRun?.curve;
    const lines = [...INFO.curve];
    if (curve) {
      lines.splice(1, 0, `이번 달리기 · 워밍업 ${Math.round(curve.warmupMinutes)}분 · ${Math.round(curve.softFrom)}분부터 효율 감소`);
    }
    curveSection.replaceChildren(
      titleWithInfo(heading('성장 곡선'), '성장 곡선', lines),
      curveFigure(curve),
      ...(lastRun?.reasons ?? []).slice(0, 1).map(reason => h('p', { class: 'rn-sub' }, reasonText(reason))));
  }

  function showStat(key, trigger) {
    const body = readBody();
    const p = partsOf(body)[key];
    closeStat?.();
    closeStat = sheet({
      title: STATS[key].name,
      body: h('div', { class: 'rn-stack' },
        h('p', {}, STATS[key].desc),
        h('dl', { class: 'rn-stack' },
          h('div', { class: 'rn-between' }, h('dt', {}, '기본값'), h('dd', { class: 'rn-num' }, p.floor.toFixed(1))),
          p.start > 0 ? h('div', { class: 'rn-between' }, h('dt', {}, '시작 성향'), h('dd', { class: 'rn-num' }, p.start.toFixed(1))) : null,
          h('div', { class: 'rn-between' }, h('dt', {}, '오래 남는 기본기'), h('dd', { class: 'rn-num' }, p.base.toFixed(1))),
          h('div', { class: 'rn-between' }, h('dt', {}, '최근 6주에 오른 폼'), h('dd', { class: 'rn-num' }, p.form.toFixed(1))),
          p.toRegain > 0 ? h('div', { class: 'rn-between' }, h('dt', {}, '되찾을 기본기'), h('dd', { class: 'rn-num' }, p.toRegain.toFixed(1))) : null,
          h('div', { class: 'rn-between' }, h('dt', {}, '지금 능력치'), h('dd', { class: 'rn-num' }, (p.floor + p.start + p.base + p.form).toFixed(1)))),
        h('p', { class: 'rn-sub' }, '폼은 최근 6주 달리기로 오르내리고, 기본기는 오래 남아요.')),
      actions: [{ label: '닫기', onclick: () => trigger.focus() }],
    });
  }

  function renderComparison() {
    const river = engine.COURSES?.find(course => course.id === 'river-5k');
    comparisonSection.hidden = !river || !engine.rebuildBody || !engine.expectedTime;
    if (comparisonSection.hidden) return;
    const at = new Date().toISOString();
    const { runs, pastRuns, now: pastAt, hadRunner } = comparisonRuns(store, at);
    if (!hadRunner) {
      comparisonSection.replaceChildren(heading(copy.growthTitle), h('p', { class: 'rn-sub' }, copy.growthUnavailable));
      return;
    }
    const fourWeeks = Date.parse(at) - Date.parse(pastAt);
    function snapshot(body, records, date) {
      const stats = engine.displayStats(body);
      const end = Date.parse(date);
      const window = records.filter(run => {
        const start = Date.parse(run.startedAt);
        return start >= end - fourWeeks && start + run.durationSec * 1000 <= end;
      });
      return [engine.expectedTime(stats, undefined, river),
        STAT_KEYS.reduce((total, key) => total + stats[key], 0) / STAT_KEYS.length,
        ctx.badges.stampDates(window).length];
    }
    const input = growthInputs(pastRuns, { ...ctx.engineOptions(pastAt), now: pastAt });
    const past = snapshot(engine.rebuildBody(input.runs, input.options), pastRuns, pastAt);
    const present = snapshot(readBody(), runs, at);
    // 쉬는 동안·되찾는 동안에는 줄어든 숫자를 표로 견주지 않고 한 줄만(2026-12-12 2달째·오래 쉰 뒤, 원칙 9-1)
    const rest = comparisonRest({ pastMean: past[1], nowMean: present[1], nowDays: present[2], restDays: restDaysFrom(runs) });
    if (rest) {
      comparisonSection.replaceChildren(heading(copy.growthTitle),
        h('p', { class: 'rn-sub', 'data-rest': rest }, rest === 'resting' ? copy.growthResting : copy.growthRegaining));
      return;
    }
    const metrics = [[copy.expectedRiver, formatTime], [copy.meanStats, n => n.toFixed(1)], [copy.runDays, copy.days]];
    comparisonSection.replaceChildren(heading(copy.growthTitle), h('table', { style: { width: '100%' } },
      h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, copy.growthPast), h('th', { scope: 'col' }, copy.growthNow))),
      h('tbody', {}, metrics.map(([name, format], index) => h('tr', {}, h('th', { scope: 'row' }, name),
        h('td', { class: 'rn-num' }, format(past[index])), h('td', { class: 'rn-num' }, format(present[index])))))));
  }

  function renderStats() {
    const body = readBody();
    const stats = engine.displayStats(body);
    const parts = partsOf(body);
    const regainAny = STAT_KEYS.some(key => parts[key].toRegain > 0);
    const { top } = ctx.runnerType();
    const gear = engine.gearBonus(equippedBonuses(ctx.ownedItems(), store.get('character')));
    const sections = [titleWithInfo(heading('능력치'), '기본기와 폼', INFO.mastery),
      h('div', { class: 'rn-list' }, STAT_KEYS.map(key => {
        const bar = statBar(key, stats[key], gear.total?.[key] ?? 0, undefined, parts[key]);
        // 공통 도우미가 넘긴 CSS 변수 값을 스타일 선언에 등록해요.
        if (bar.style['--val']) bar.style.setProperty('--val', bar.style['--val']);
        const row = h('button', {
          type: 'button', class: 'rn-growth__stat', 'aria-haspopup': 'dialog',
          onclick: () => showStat(key, row),
        }, h('div', {}, top.includes(key) ? h('span', { class: 'rn-cap' }, '높은 능력치') : null, bar), icon('chevron'));
        return row;
      })),
      h('p', { class: 'rn-cap rn-stat-legend' },
        h('span', {}, h('i', {}), '오래 남는 기본기'),
        h('span', {}, h('i', { class: 'is-form' }), '최근 6주에 오른 폼'),
        regainAny ? h('span', {}, h('i', { class: 'is-regain' }), '되찾을 기본기') : null),
      note('장비 효과는 캐릭터 대결에만 들어가요'),
      Object.values(gear.cut ?? {}).some(value => value > 0)
        ? h('p', { class: 'rn-sub' }, '최대치를 넘은 장비 효과는 일부만 들어가요.') : null];
    statsSection.replaceChildren(...sections.filter(Boolean));
  }

  // ── 내 모습 고정(B3 6-5): 성장·외형 단계·단계 이름은 그대로 오르고, 그림만 고른 모습으로 고정한다. 기본은 "자라는 대로". ──
  function renderMyLook(character, stage) {
    const lock = ctx.appearance.read(store).lockStage;
    const artHosts = [];
    // 그림이 이 폰에 없는 단계(몸 꾸러미 전)는 고를 수 없다. 이미 그 단계로 고정해 둔 사람은 그대로(가장 가까운 그림으로 보임)
    const gaps = new Set();
    let gapPerson = null;
    const option = (n, label) => {
      const active = (lock ?? null) === n;
      const gap = n && character ? newLookGap(ctx, n) : { missing: false };
      const blocked = gap.missing && !active;
      if (blocked) { gaps.add(n); gapPerson = gap.person; }
      const art = n && character ? h('div', { class: 'rn-growth__thumb', 'aria-hidden': 'true',
        style: blocked ? { border: '2px dashed rgba(128, 128, 128, 0.45)', borderRadius: '12px', background: 'rgba(128, 128, 128, 0.14)' } : null }) : null;
      if (art && !blocked) artHosts.push([art, n]);
      return h('li', {}, h('button', {
        type: 'button', class: 'rn-choice rn-growth__lookchoice', 'aria-pressed': String(active), 'data-control': 'look-' + (n ?? 'auto'),
        disabled: blocked || null, 'aria-disabled': blocked ? 'true' : null, 'data-look-gap': blocked ? '1' : null,
        onclick: () => { if (!active && !blocked) { ctx.appearance.setLock(store, n); ctx.toast(n ? `${n}단계 모습으로 고정했어요` : '성장에 맞춰 보여요'); } },
      }, art, h('strong', {}, label)));
    };
    const options = [option(null, '성장에 맞춰'), ...STAGES.filter(entry => entry.n <= stage).map(entry => option(entry.n, `${entry.n}단계`))];
    const lockedGap = !!(lock && character && newLookGap(ctx, lock).missing);
    bodyDisplay.replaceChildren(
      titleWithInfo(heading('내 모습'), '내 모습 고정', ['열린 단계 중 원하는 모습으로 그림을 고정해요.', '그림만 고정되고 성장은 그대로 이어져요. 인증·대결에도 고른 모습이 나와요.', '새 단계가 열리면 여기에 더해져요.']),
      h('ol', { class: 'rn-growth__stages', 'aria-label': '내 모습 고르기' }, options),
      ...(gaps.size ? [lookGetBox(ctx, gapPerson, { onReady: renderAppearance, note: PACKS_COPY.body.lockMissing })] : []),
      ...(lockedGap ? [h('p', { class: 'rn-cap', 'data-look-locked-missing': 'true' }, PACKS_COPY.body.lockedMissing)] : []),
      h('p', { class: 'rn-cap' }, lock ? `그림은 ${lock}단계 모습으로 고정했어요. 단계 이름은 ${josa(STAGES[stage - 1].name, '이에요/예요')}.` : '캐릭터의 몸은 게임 속 표현이에요.'));
    thumbnails.push(...artHosts.map(([host, n]) => drawCharacter(host, { ...character, stage: n, bodyChangeVisible: true }, 96)));
  }

  function renderHistory(focusIndex) {
    const updated = new Map((store.get('runs') ?? []).filter(r => r.growthBeforeRoute).map(r => [r.id, r.distanceM]));
    const history = [...(store.get('history') ?? [])].sort((a, b) => new Date(b.at) - new Date(a.at));
    const rows = history.slice(0, historyLimit).map(entry => {
      const gains = STAT_KEYS.filter(key => entry.gains?.[key] > 0).map(key =>
        h('span', { class: 'rn-gain', 'data-stat': key }, `${STATS[key].name} +${entry.gains[key].toFixed(2)}`));
      if (entry.stageUp?.to) gains.push(badge(`${entry.stageUp.to}단계로 성장`, 'accent'));
      return h('li', { class: 'rn-item', tabindex: '-1' },
        h('div', { class: 'rn-growth__run' },
          h('strong', {}, entry.at ? labels.dateKo(entry.at) : '날짜 정보 없음'),
          h('p', { class: 'rn-cap rn-num' }, labels.km(updated.get(entry.runId) ?? (entry.km ?? 0) * 1000))),
        h('div', { class: 'rn-growth__gains' }, gains));
    });
    const sections = [heading('지금까지의 변화'),
      history.length ? h('ol', { class: 'rn-list' }, rows)
        : empty('아직 쌓인 변화가 없어요', '달린 날마다 여기에 남아요', null, 'ui/empty-growth.webp'),
      history.length > historyLimit ? button(GROWTH_MORE.history, () => {
        const nextIndex = historyLimit;
        historyLimit += HISTORY_PAGE_SIZE;
        renderHistory(nextIndex);
      }, 'block') : null];
    historySection.replaceChildren(...sections.filter(Boolean));
    rows[focusIndex]?.focus();
  }

  function renderAppearance() {
    thumbnails.forEach(controller => controller.destroy());
    thumbnails = [];
    const character = store.get('character');
    const body = readBody();
    const stageProgress = engine.stageProgress(body);
    const real = Math.max(1, Math.min(9, Math.round(character?.stage ?? stageProgress.stage)));   // 보이는 단계(쉬면 내려갈 수 있다)
    // 열린 단계(내 모습 고르기): 쌓은 단계. 쉬어서 낮게 보여도 한 번 연 모습은 고를 수 있다.
    const counted = engine.stageOf?.(body) ?? stageProgress.stage;
    // 쌓은 단계(옮기기 바닥 포함)와 보이는 단계(업데이트 바닥 포함) 가운데 높은 쪽. 쉼 차이를 보이는 단계에 더하면 바닥이 있을 때 열지 않은 모습까지 열렸다(2026-12-17)
    const built = Math.min(9, Math.max(real, character && engine.stageOf ? builtStageWithFloor(engine, body, character) : real + Math.max(0, counted - (engine.visibleStageOf?.(body) ?? counted))));
    const data = character ? ctx.shownCharacter(character) : null;
    renderOverview(data, real, stageProgress, body, character);
    renderMyLook(character, built);
  }

  // ── 배지 보드(공개 + 숨은 배지), 기록 기념, 메달·내 대회 기록장 (B3 4장, 첫 시험 1차 10개) ──
  // 배지·메달 그림(캐릭터 방 app/assets/badges). 없으면 아이콘으로 대신한다.
  function badgeImage(id, label) {
    const img = new Image();
    img.alt = ''; img.decoding = 'async';
    img.src = ctx.character.badgeSrc?.(id) ?? '';   // 작은 그림(96px)은 폰 배율 3에서 흐려 큰 그림(256px)을 쓴다(2026-11-23)
    img.onerror = () => { img.replaceWith(h('span', { class: 'rn-growth__silhouette rn-growth__silhouette--plain' }, icon('star'))); };
    return img;
  }

  function badgeTile(b, state) {
    const got = state.earned?.[b.id];
    const item = ctx.catalog.itemById(b.id);
    const secret = b.hidden && !got;
    const looks = h('span', { class: 'rn-growth__badgeart', 'aria-hidden': 'true' }, badgeImage(secret ? 'hidden-locked' : b.id));
    const sub = got ? labels.dateKo(got.at) : secret ? b.hint[0] : BADGE_BOARD.progress(b.now, b.goal, b.unit);
    const tile = h('button', {
      type: 'button', class: 'rn-growth__badge' + (got ? ' is-earned' : ''), 'aria-haspopup': 'dialog',
      'aria-label': secret ? `숨은 배지, 힌트 ${b.hint[0]}` : `${b.name}${got ? ', 받았어요' : ''}`,
      onclick: () => {
        const lines = secret ? [`힌트 · ${b.hint[0]}`, b.hint[1], '받으면 조건이 공개돼요.']
          : [b.how, got ? `받은 날 · ${labels.dateKo(got.at)}` : `지금까지 ${sub}`, b.reward ? `보상 · ${b.reward}` : null];
        sheet({ title: secret ? '숨은 배지' : b.name, body: lines.filter(Boolean).map(t => h('p', { class: 'rn-info__line' }, t)) });
      },
    }, looks, h('strong', {}, secret ? '숨은 배지' : b.name), h('span', { class: 'rn-cap' }, sub));
    return tile;
  }

  // 다음 수집 보상을 먼저 보여 주고, 받은 보상과 그 뒤 보상은 접어 둔다.
  function collectionBlock() {
    const info = ctx.medals.collection();
    const st = store.get('medals')?.collection ?? {};
    const rewardText = tier => [`${st[String(tier.count)] ? '✓ ' : ''}배지 ${tier.count}개`, `칭호 「${tier.title}」`,
      tier.frame ? (tier.frame === 'silver' ? '은 테두리' : '동 테두리') : null,
      '수집 선물', tier.count === 10 ? copy.collectionSkin(ctx.medals.lib.COLLECTION_SKIN.name) : null].filter(Boolean).join(' · ');
    const otherTiers = ctx.engine.BADGE_COLLECTION.filter(tier => tier.count !== info.next?.count);
    return h('div', { class: 'rn-stack' },
      h('p', { class: 'rn-body rn-num' }, `배지 ${info.count}개${info.next ? ` · 다음 보상까지 ${info.left}개` : ' · 모든 보상을 받았어요'}`),
      info.next ? h('p', { class: 'rn-sub' }, rewardText(info.next)) : null,
      h('details', {}, h('summary', { class: 'rn-sub' }, ALL_REWARDS),
        h('ul', { class: 'rn-growth__tiers' }, otherTiers.map(tier => h('li', { class: 'rn-sub' }, rewardText(tier))))),
      h('p', { class: 'rn-cap' }, '배지를 모으면 칭호·테두리·선물을 받아요(능력치 없음).'));
  }

  function renderMedals() {
    ctx.badges.sync(store);
    ctx.contestLog.sync(store);
    try { ctx.medals.syncAll(); } catch (error) { console.warn('[medals]', error); }
    const state = store.get('badges') || { earned: {}, revealed: [] };
    const list = ctx.badges.evaluate(store);
    const open = list.filter(b => !b.hidden), secret = list.filter(b => b.hidden);
    const earnedOpen = open.filter(b => state.earned?.[b.id]).length;
    const earnedSecret = secret.filter(b => state.earned?.[b.id]).length;
    const owned = new Set((store.get('inventory') ?? []).map(item => item.id));
    const keepsakes = ctx.catalog.ITEMS.filter(item => item.keepsake && !item.contestMedal && owned.has(item.id) && ctx.catalog.visibleItem(item, ctx.petsPhase2(), true));

    const boardSection = h('section', { class: 'rn-card rn-stack' },
      titleWithInfo(heading('배지 보드'), '배지', ['숨은 배지는 받은 뒤에 조건이 공개돼요.', '달린 날은 하루 10분 이상이고 한 주에 최대 4일까지 세어요. 직접 입력한 기록은 세지 않아요.', '한 번 받은 배지는 보드에 계속 남아요.', '배지는 앞으로 더 늘어나요.']),
      h('p', { class: 'rn-sub rn-num' }, `배지 ${earnedOpen} / ${open.length} · 숨은 배지 ${earnedSecret} / ${secret.length}`),
      collectionBlock(),
      h('div', { class: 'rn-growth__badges' }, [...open, ...secret].map(b => badgeTile(b, state))),
      keepsakes.length ? h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, '기록 기념'),
        h('ul', { class: 'rn-list' }, keepsakes.map(item => h('li', { class: 'rn-item' }, h('span', { class: 'rn-item__thumb', 'aria-hidden': 'true' }, ui.itemImg(item)),
          h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, item.name), h('span', { class: 'rn-item__sub' }, moneyFree(item.how))))))) : null);

    // 메달과 내 대회 기록장: 하루 공식 3판 안의 판만 센다. 순위 옆에는 늘 판의 크기를 적는다("8명 중 2위").
    const log = store.get('contestLog') ?? [];
    const sum = ctx.contestLog.summarize(log, id => engine.COURSES?.find(course => course.id === id)?.name ?? ctx.catalog.contestById(id)?.name ?? id);
    const bestTimes = Object.values(sum.byCourse).filter(course => course.bestTimeSec != null);
    // 메달 진열장: 딴 메달은 딴 순서와 날, 못 딴 메달은 조건(메달의 조건은 공개)과 진행. 능력치 숫자는 작게.
    const wins = ctx.medals.courseWins();
    const ownedMedals = new Map(ctx.medals.earned().map(m => [m.id, m]));
    const wearing = store.get('character')?.equipped?.charm;
    const medalLines = [...ownedMedals.values(), ...ctx.catalog.MEDAL_ITEMS.filter(item => !ownedMedals.has(item.id))].map(item => {
      const got = ownedMedals.get(item.id);
      const goal = ctx.engine.COURSE_MASTER_WINS ?? 5;
      const progress = !got && item.kind === 'course' ? ` · ${Math.min(goal, wins[item.course] ?? 0)}/${goal}` : '';
      return h('li', { class: 'rn-item rn-growth__medal-row' + (got ? '' : ' is-locked') },
        ctx.medalImg(item),
        h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, item.name),
          h('span', { class: 'rn-item__sub' }, got ? `${kstDateKo(got.earnedAt)} · ${item.how}` : `${item.how}${progress}`),
          h('span', { class: 'rn-cap rn-num' }, ctx.medals.lib.bonusText(item, STATS) + (wearing === item.id ? ' · ' + LOOK.pinOn : ''))));
    });
    const recent = [...log].sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt)).slice(0, 8);
    const logSection = h('section', { class: 'rn-card rn-stack' },
      titleWithInfo(heading('메달 진열장과 대회 기록장'), '내 대회 기록장', ['캐릭터 대결의 경기마다 순위가 이 기기에 남아요.', '공식 경기의 순위로 메달을 따요. 연습 경기는 세지 않아요.', '순위는 "8명 중 3위"처럼 그 경기 인원과 함께 적어요.']),
      sum.races ? h('p', { class: 'rn-sub rn-num' }, `공식 경기 ${sum.races}번 · 우승 ${sum.wins}번 · 시상대 ${sum.podiums}번`) : null,
      h('ul', { class: 'rn-list' }, medalLines),
      ownedMedals.size ? null : emptyArt('ui/empty-medals.webp', 140),
      ownedMedals.size ? null : h('p', { class: 'rn-sub' }, '아직 메달이 없어요. 공식 경기 결과가 여기에 남아요.'),
      bestTimes.length ? h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, copy.bestByCourse),
        h('ul', { class: 'rn-list' }, bestTimes.map(course => h('li', { class: 'rn-item rn-between' },
          h('span', {}, course.name), h('strong', { class: 'rn-num' }, formatTime(course.bestTimeSec, true)))))) : null,
      recent.length ? h('div', { class: 'rn-stack' }, h('h3', { class: 'rn-body' }, '최근 경기'),
        h('ul', { class: 'rn-list' }, recent.map(e => h('li', { class: 'rn-item' },
          h('span', { class: 'rn-item__body' }, h('span', { class: 'rn-item__title' }, ctx.catalog.contestById(e.contestId)?.name ?? e.contestId),
            h('span', { class: 'rn-item__sub' }, `${kstDateKo(e.endedAt)}${e.rewardEligible ? '' : ' · 연습'}`),
            e.result?.rival?.name ? h('span', { class: 'rn-item__sub' }, copy.rivalResult(e.result.rival)) : null,
            e.result?.timeSec != null ? h('span', { class: 'rn-item__sub rn-num' }, formatTime(e.result.timeSec, true)) : null),
          h('span', { class: 'rn-item__end rn-num' }, ctx.contestLog.rankText(e)))))) : null,
      TESTER_EDITION ? h('p', { class: 'rn-sub' }, '리그·컵 메달은 준비 중이에요.') : null);   // 정식 판은 열 수 없는 것을 알리지 않는다
    // 첫 시험 기념(core/tester.js): 받은 사람에게만. 능력치 없음, 배지 개수에 세지 않는다
    let testerSection = null;
    if (tester.hasPatch(store)) {
      tester.sync(store);
      const p = tester.progress(store);
      const frameLine = p.done ? TESTER.frameDone : p.open ? TESTER.frameProgress(p.now, p.goal) : TESTER.frameClosed;
      testerSection = h('section', { class: 'rn-card rn-stack' },
        titleWithInfo(heading(TESTER.section), TESTER.section, TESTER.info),
        h('p', { class: 'rn-body' }, TESTER.titleLine(TESTER.title)),
        h('div', { class: 'rn-stack' }, h('strong', { class: 'rn-body' }, TESTER.patchName + ' ✓'), h('p', { class: 'rn-sub' }, TESTER.patchHow)),
        h('div', { class: 'rn-stack' }, h('strong', { class: 'rn-body' }, TESTER.frameName + (p.done ? ' ✓' : '')),
          h('p', { class: 'rn-sub' }, TESTER.frameHow), h('p', { class: 'rn-sub rn-num' }, frameLine)),
        h('p', { class: 'rn-cap' }, TESTER.deviceOnly));
    }
    medalSection.replaceChildren(...[testerSection, boardSection, logSection].filter(Boolean));
    medalSection.className = 'rn-stack-4';
  }

  function renderGrowth() {
    renderAppearance();
    renderComparison();
    renderStats();
  }

  renderGrowth();
  renderCurve();
  renderHistory();
  renderMedals();
  ctx.badges.revealPending(ctx); // 새로 연 숨은 배지가 있으면 조용한 공개 장면 한 번
  const unsubscribe = [
    store.subscribe('body', renderGrowth),
    store.subscribe('character', renderGrowth),
    store.subscribe('appearance', renderAppearance),
    store.subscribe('settings', renderAppearance),
    store.subscribe('badges', renderMedals),
    store.subscribe('contestLog', renderMedals),
    store.subscribe('inventory', renderStats),
    store.subscribe('inventory', renderMedals),
    store.subscribe('runs', renderMedals),
    store.subscribe('runs', renderComparison),
    store.subscribe('runs', () => {
      // 길만 채우면 몸과 성장 내역은 바뀌지 않아 두 곳의 거리도 여기서 갱신한다.
      renderAppearance();
      renderHistory();
    }),
    store.subscribe('history', () => renderHistory()),
    store.subscribe('app', renderCurve),
  ];

  return { unmount() {
    unsubscribe.forEach(stop => stop());
    heroController?.destroy();
    thumbnails.forEach(controller => controller.destroy());
    closeStat?.();
  } };
}
