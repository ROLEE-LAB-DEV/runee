import { friendsCode } from '../core/features.js';
import { competition as COMPETITION } from '../copy/competition.js';
import * as eventsLib from '../core/events.js';
import { kstDay } from '../core/kst.js';
import { EVENTS, FEED } from '../copy/inbox.js';
import * as eventFeed from '../core/event-feed.js';
import { TESTER_EDITION } from '../core/tester-edition.js';
// 정식 판(TESTER_EDITION=false)은 서버가 없어 열 수 없는 대결·대회를 단추로 늘어놓지 않고 한 줄로만 알린다(2026-12-09 출시 다듬기 1).
const PUBLIC = !TESTER_EDITION;
const TABS = [['battle', '캐릭터 대결'], ['record', '기록 대회']];
const BATTLE_NOTE = '캐릭터 대결 보상은 게임 안에서만 써요.';
// 대결이 무엇으로 겨루는지는 오늘의 대결 카드에 한 번만 둔다(2026-12-16 원칙 17). 땀방울 조건은 여기 ⓘ에만
const BATTLE_INFO = ['보상은 땀방울·칭호·메달·스킨처럼 게임 안에서만 써요.', '대결 땀방울은 최근 7일 안에 달린 날이 있을 때 받아요.'];
const RECORD_NOTE = '기록 대회에는 실제로 달린 기록만 써요.';

// 밤샘 그림(2026-11-24): 대회마다 포스터(ui/poster-<id>.jpg)와 메달(badges/medal-<id>.webp)이 있다. 없는 대회는 그림 없이 그대로.
const ART_CONTESTS = new Set(['start-cup', 'hill-cup', 'long-cup', 'pet-cup', 'sunrise', 'cherry']);
const posterUrl = id => (ART_CONTESTS.has(id) ? `assets/ui/poster-${id}.jpg` : null);
const medalUrl = id => (ART_CONTESTS.has(id) ? `assets/badges/medal-${id}-s.webp` : null);

export function mount(container, ctx) {
  const { catalog, navigate, store, ui } = ctx;
  const { badge, button, card, empty, h, header, icon, info, INFO, loadCss, note, sheet, soon, titleWithInfo } = ui;
  loadCss(import.meta.url, 'contests.css');

  const page = h('div', { class: 'rn-page rn-contests' });
  container.replaceChildren(page);
  const contests = catalog.CONTESTS;
  const records = contests.filter(contest => contest.kind === 'record');
  const entries = () => store.get('entries') ?? [];
  const isInterest = entry => entry?.kind === 'interest';
  const backToRecords = () => navigate('contests', { tab: 'record' });
  const goToBattle = contestId => (contestId === 'friend' ? navigate('friends') : navigate('battle', { contestId, gear: '1' })); // 모든 캐릭터 대결에 장착 아이템이 반영된다(장비 수치 없이 겨룸)
  let closeSheet;
  let unsubscribe;

  // 포스터 한 장(위 1/3은 제목 자리로 비어 있다). 안 불러와지면 그림만 빠진다.
  function posterImg(contest) {
    const src = posterUrl(contest.id);
    return src ? h('img', { class: 'rn-contests__poster-img', src, alt: '', loading: 'lazy', onerror: event => event.target.remove() }) : null;
  }
  function medalImg(contest, size = 56) {
    const src = medalUrl(contest.id);
    return src ? h('img', { class: 'rn-contests__medal', src, alt: '', width: size, height: size, onerror: event => event.target.remove() }) : null;
  }

  function statusBadge(status) {
    if (status === 'open') return badge('지금 가능', 'accent');
    return soon();
  }

  function rewardsText(contest) {
    return contest.rewards?.length ? contest.rewards.join(' · ') : '보상은 없어요';
  }

  function showBattle(contest) {
    if (contest.status === 'open') {
      goToBattle(contest.id);
      return;
    }

    closeSheet?.();
    closeSheet = sheet({
      title: contest.name,
      body: [
        posterImg(contest),
        h('div', {}, soon()),
        h('p', {}, contest.desc),
        h('div', { class: 'rn-stack' },
          h('h3', { class: 'rn-h3' }, '보상'),
          h('div', { class: 'rn-row' }, medalImg(contest), h('p', { class: 'rn-sub' }, rewardsText(contest)))),
      ].filter(Boolean),
    });
  }

  function contestRow(contest, iconName, onClick, details, reward, previewOnly = false) {
    const content = [
      iconName ? h('span', { class: 'rn-item__thumb' }, icon(iconName)) : null,
      h('span', { class: 'rn-item__body' },
        h('span', { class: 'rn-item__title' }, contest.name),
        h('span', { class: 'rn-item__sub' }, details),
        reward ? h('span', { class: 'rn-item__sub rn-contests__reward' }, reward) : null),
      statusBadge(contest.status),
    ];
    if (previewOnly) {
      const guide = button(COMPETITION.viewGuide, onClick, 'ghost sm');
      guide.setAttribute('aria-label', COMPETITION.viewContestGuide(contest.name));
      return h('div', { class: 'rn-contests__preview' }, h('div', { class: 'rn-item' }, content), guide);
    }
    return h('button', { class: 'rn-item rn-contests__row', type: 'button', onclick: onClick }, content);
  }

  function battleList() {
    const daily = contests.find(contest => contest.kind === 'battle' && contest.id === 'daily' && contest.status === 'open');
    const battles = contests.filter(contest => contest.kind === 'battle' && contest !== daily && (contest.id !== 'friend' || friendsCode(store)));   // 친구 러너 친선전은 기능 스위치(core/features.js)가 켜졌을 때만
    const rowOf = contest => contestRow(contest, 'swords', () => showBattle(contest),
      contest.when, contest.rewards?.length ? '보상 ' + rewardsText(contest) : rewardsText(contest), contest.status !== 'open');
    const openNow = battles.filter(contest => contest.status === 'open');
    const soonList = battles.filter(contest => contest.status !== 'open');
    const featured = daily && h('section', { class: 'rn-card rn-card--tinted rn-stack rn-contests__daily' },
      h('div', { class: 'rn-between' },
        titleWithInfo(h('h2', { class: 'rn-h2' }, '오늘의 대결'), '비슷한 실력끼리 붙어요', INFO.match),
        h('span', { class: 'rn-item__thumb' }, icon('swords'))),
      h('p', { class: 'rn-row' }, icon('clock'), daily.when),
      h('p', { class: 'rn-sub' }, '능력치와 장비로 겨뤄요'),
      h('p', { class: 'rn-row rn-contests__reward' }, icon('gift'), '보상 ', rewardsText(daily)),
      button(COMPETITION.viewBattle, () => goToBattle(daily.id), 'primary block'));

    return [
      featured,
      openNow.length ? h('section', { class: 'rn-stack' },
        h('h2', { class: 'rn-h2' }, '지금 나갈 수 있는 대결'),
        card(h('div', { class: 'rn-list' }, openNow.map(rowOf))))
        : daily ? null : empty('지금 열린 대결이 없어요', null, null, 'ui/empty-no-contest.png'),
      PUBLIC ? (soonList.length ? h('p', { class: 'rn-sub' }, COMPETITION.battlesLater) : null)
        : laterGroup(soonList, contests => h('div', { class: 'rn-list' }, contests.map(rowOf))),
      h('div', { class: 'rn-row' }, h('div', { style: { flex: '1', minWidth: '0' } }, note(BATTLE_NOTE)), info('대결 보상과 수치', BATTLE_INFO)),
    ];
  }

  function interestCount() {
    const recordIds = new Set(records.map(contest => contest.id));
    return new Set(entries().filter(entry => isInterest(entry) && recordIds.has(entry.contestId))
      .map(entry => entry.contestId)).size;
  }

  function laterGroup(contests, rows) {
    return contests.length ? h('details', { class: 'rn-card rn-card--flat rn-contests__record-later' },
      h('summary', {}, `나중에 열릴 대회 ${contests.length}개`), rows(contests)) : null;
  }

  function recordList() {
    if (PUBLIC) return [h('p', { class: 'rn-sub' }, COMPETITION.recordsLater)];
    if (!records.length) return [empty('열리는 기록 대회가 없어요', null, null, 'ui/empty-no-contest.png')];

    const [featured, ...upcoming] = records.filter(contest => contest.status !== 'later');
    const later = records.filter(contest => contest.status === 'later');
    const showEvent = contest => navigate('event', { id: contest.id });
    const detailsOf = contest => [contest.period, contest.distance].filter(Boolean).join(' · ');
    const rows = contests => h('div', { class: 'rn-list' }, contests.map(contest =>
      contestRow(contest, null, () => showEvent(contest), detailsOf(contest), null, contest.status === 'later')));

    return [
      featured ? h('button', {
        class: 'rn-card rn-card--press rn-contests__poster', type: 'button',
        style: posterUrl(featured.id) ? { '--rn-poster': `url('assets/ui/poster-${featured.id}.jpg')` } : null,
        onclick: () => showEvent(featured),
      },
      statusBadge(featured.status),
      h('span', { class: 'rn-h2' }, featured.name),
      h('span', { class: 'rn-contests__poster-info' }, detailsOf(featured))) : null,
      upcoming.length ? card(rows(upcoming)) : null,
      laterGroup(later, rows),
    ].filter(Boolean);
  }

  // 기록 행사 칸(2026-12-08, design/A16 1-1): 곧 열림 / 진행 / 지난 행사. 조건을 채우면 선물함으로 간다. [자세히]에 규칙 전문.
  // 못 채운 것을 빨간색·마감 재촉으로 보이지 않고, 상점·결제 안내를 두지 않는다(원칙 9-1).
  // 이미 쓰는 사람(답하지 않은 사람)에게 행사 칸을 처음 열 때 "행사·소식 받기"를 한 번 묻는다(2026-12-07 사용자 결정, A16 3-2)
  function askFeedOnce() {
    if (!eventFeed.shouldAskInContests(store)) return;
    store.set('settings', { ...(store.get('settings') ?? {}), eventFeedAskedAt: new Date().toISOString() });
    const answer = on => { eventFeed.setChoice(store, on); ui.toast?.(on ? FEED.savedYes : FEED.savedNo); };
    closeSheet?.();
    closeSheet = sheet({
      title: FEED.askTitle,
      body: [h('p', { class: 'rn-sub' }, FEED.askBody), h('p', { class: 'rn-cap' }, FEED.askKeep)],
      actions: [{ label: FEED.yes, onclick: () => answer(true) }, { label: FEED.no, onclick: () => answer(false) }],   // 한쪽을 강조하지 않는다(미리 고르지 않음과 같은 결)
    });
  }

  function eventSection() {
    // 행사 칸을 열 때 1시간이 지났으면 목록을 다시 받는다(켜져 있을 때만, core/event-feed.js)
    eventFeed.sharedEventFeed()?.refresh({ reason: 'open' }).catch(() => {});
    setTimeout(askFeedOnce, 0);
    let board;
    try { eventsLib.sync(store); board = eventsLib.board(store); } catch (e) { console.warn('[events]', e); return null; }
    const current = board.list.filter(({ event, result }) => ['soon', 'open', 'judging'].includes(result.state) ||
      (result.state === 'got' && kstDay(new Date()) <= event.claimTo));
    const rank = { open: 0, judging: 1, soon: 2, got: 3 };
    current.sort((x, y) => rank[x.result.state] - rank[y.result.state]);
    const past = board.list.filter(x => !current.includes(x));
    const names = event => event.reward.map(id => catalog.itemById(id)?.name ?? id).join(' + ');
    const title = event => (event.text.tag ? event.text.tag + ' ' : '') + '「' + event.text.name + '」';
    function details(event) {
      closeSheet?.();
      closeSheet = sheet({
        title: title(event),
        body: [h('p', {}, event.text.desc), h('ul', { class: 'rn-contests__rules rn-sub' }, EVENTS.rules(event, names(event)).map(line => h('li', {}, line)))],
        actions: [{ label: EVENTS.close }],
      });
    }
    function row({ event, result }) {
      const state = result.state;
      const progress = event.kind === 'goal' && (state === 'open' || state === 'judging');
      const line = state === 'soon' ? EVENTS.soonLine(event) : state === 'got' ? (event.kind === 'all' ? EVENTS.gotAllLine : EVENTS.gotLine) : state === 'judging' ? EVENTS.judgingLine(event) : state === 'closed' ? EVENTS.closedLine : null;
      return h('div', { class: 'rn-events__row', 'data-event': event.id, 'data-state': state },
        h('div', { class: 'rn-between' }, h('strong', { class: 'rn-body' }, title(event)),
          state === 'open' ? badge(EVENTS.state.open, 'accent') : badge(EVENTS.state[state] ?? '', 'soon')),
        h('span', { class: 'rn-sub' }, EVENTS.period(event)),
        h('p', { class: 'rn-sub' }, event.text.desc),
        progress ? h('div', { class: 'rn-events__progress', role: 'progressbar', 'aria-label': EVENTS.progress(event, result),
          'aria-valuenow': String(result.now), 'aria-valuemax': String(result.goal) },
          h('i', { style: { '--val': String(Math.min(1, result.goal ? result.now / result.goal : 0)) } })) : null,
        progress ? h('span', { class: 'rn-cap rn-num' }, EVENTS.progress(event, result)) : null,
        line ? h('span', { class: 'rn-cap' }, line) : null,
        h('span', { class: 'rn-cap' }, EVENTS.rewardLine(names(event))),
        h('div', { class: 'rn-row' },
          button(EVENTS.more, () => details(event), 'ghost sm'),
          state === 'got' ? button(EVENTS.toInbox, () => navigate('inbox'), 'ghost sm') : null));
    }
    return h('section', { class: 'rn-card rn-stack rn-events', 'aria-label': EVENTS.section },
      h('h2', { class: 'rn-h2' }, EVENTS.section),
      h('p', { class: 'rn-sub' }, EVENTS.lead),
      board.paused ? note(EVENTS.paused, 'clock') : null,
      current.length ? h('div', {}, current.map(row)) : h('p', { class: 'rn-sub' }, EVENTS.empty),
      past.length ? h('details', { class: 'rn-contests__record-later' }, h('summary', {}, EVENTS.pastHead(past.length)), h('div', {}, past.map(row))) : null);
  }

  function listPage() {
    let active = ctx.params?.tab ? (ctx.params.tab === 'record' ? 'record' : 'battle') : ctx.memo.get('tab', 'battle');
    const panel = h('div', { class: 'rn-stack-4' });
    const count = h('p', { class: 'rn-sub', 'aria-live': 'polite' });

    function updateCount() {
      const total = interestCount();
      count.hidden = total === 0;
      count.textContent = total ? `관심 등록한 대회 ${total}개` : '';
    }

    function showTab() {
      for (const [kind, tab] of tabs) tab.setAttribute('aria-pressed', String(kind === active));
      if (active === 'battle') {
        panel.replaceChildren(...battleList().filter(Boolean));
        return;
      }

      if (!PUBLIC) updateCount();
      panel.replaceChildren(...[
        h('p', { class: 'rn-sub' }, '실제로 달린 기록으로 참가하는 대회예요.'),
        eventSection(),
        PUBLIC ? null : count,
        ...recordList(),
        note(RECORD_NOTE)].filter(Boolean));
    }

    const tabs = TABS.map(([kind, label]) => [kind, h('button', {
      class: 'rn-seg__item', type: 'button', onclick: () => {
        if (active === kind) return;
        active = kind;
        ctx.memo.set('tab', kind);
        showTab();
      },
    }, label)]);
    page.append(header('대회'), h('div', { class: 'rn-seg', role: 'group', 'aria-label': '대회 종류' },
      tabs.map(([, tab]) => tab)), panel);
    showTab();
    const offEntries = store.subscribe('entries', updateCount);
    // 원격 목록이 새로 들어오거나 지워지면(받기 켬·끔) 행사 칸을 다시 그린다
    const feedKey = () => { const b = store.get('inbox'); return `${b?.feed?.at ?? ''}|${b?.feed?.updated ?? ''}|${(b?.entries ?? []).length}`; };
    let lastFeed = feedKey();
    const offInbox = store.subscribe('inbox', () => {
      const k = feedKey();
      if (k === lastFeed || !page.isConnected) return;
      lastFeed = k;
      if (active === 'record') showTab();
    });
    unsubscribe = () => { offEntries?.(); offInbox?.(); };
  }

  function eventPage() {
    const contest = records.find(record => record.id === ctx.params?.id);
    const back = button([icon('back'), '기록 대회 목록'], backToRecords, 'ghost');
    page.append(h('div', {}, back));

    if (!contest) {
      page.append(empty('기록 대회를 찾을 수 없어요', '기록 대회 목록에서 열릴 대회를 찾아보세요.'));
      return;
    }

    const info = [['기간', contest.period], ['거리', contest.distance], ['참가 방법', contest.how]];
    if (contest.who) info.push(['대상', contest.who]);
    const rewards = h('div', { class: contest.reviewing?.length ? 'rn-grid-2' : 'rn-stack' },
      h('div', { class: 'rn-card rn-card--flat rn-card--tight rn-stack' },
        h('h3', { class: 'rn-h3' }, '게임 안의 보상'),
        h('div', { class: 'rn-row' }, medalImg(contest), h('p', { class: 'rn-sub' }, rewardsText(contest)))),
      contest.reviewing?.length ? h('div', { class: 'rn-card rn-card--flat rn-card--tight rn-stack' },
        h('h3', { class: 'rn-h3' }, '검토 중'),
        h('div', {}, soon('검토 중이에요(확정 아님)')),
        h('p', { class: 'rn-sub' }, contest.reviewing.join(' · '))) : null);
    const rules = [
      '직접 입력한 기록은 쓰지 않아요.',
      '참가는 무료예요.',
      contest.id === 'town' ? '구는 달린 길로 확인해요.' : null,
      '기록 대회 순위는 실제 기록만으로 정해요.',
      '승부 예측이나 참가비 상금은 없어요.',
    ];

    page.append(
      ...[posterImg(contest)].filter(Boolean),   // 포스터 없는 대회에 "null" 글자가 붙었다(4-12)
      h('div', { class: 'rn-stack' },
        h('div', {}, statusBadge(contest.status)),
        h('h1', { class: 'rn-h1' }, contest.name),
        h('p', { class: 'rn-sub' }, contest.desc)),
      card(h('dl', { class: 'rn-contests__info' }, info.map(([label, value]) =>
        h('div', {}, h('dt', { class: 'rn-sub' }, label), h('dd', {}, value ?? '미정'))))),
      h('section', { class: 'rn-stack' }, h('h2', { class: 'rn-h2' }, '보상'), rewards),
      h('section', { class: 'rn-stack' },
        titleWithInfo(h('h2', { class: 'rn-h2' }, '대회 규칙'), '대회 규칙', rules.filter(Boolean)),
        card(h('ul', { class: 'rn-contests__rules rn-sub' },
          rules.filter(Boolean).filter((rule, i) => i < 2 || (contest.id === 'town' && i === 2)).map(rule => h('li', {}, rule))))));

    if (contest.status === 'soon') {
      const matches = entry => isInterest(entry) && entry.contestId === contest.id;
      const interest = button('관심 등록', () => {
        const current = entries();
        const next = current.some(matches) ? current.filter(entry => !matches(entry)) :
          [...current, { contestId: contest.id, kind: 'interest', at: new Date().toISOString() }];
        store.set('entries', next);
      }, 'primary block');

      function updateInterest() {
        const selected = entries().some(matches);
        interest.textContent = selected ? '관심 등록 취소' : '관심 등록';
      }

      updateInterest();
      unsubscribe = store.subscribe('entries', updateInterest);
      page.append(interest, note('관심 등록은 이 기기에 저장돼요. 알림은 폰 앱에서 받을 수 있어요.', 'bell'));
    } else {
      page.append(h('p', { class: 'rn-sub' }, contest.status === 'later' ? '열릴 예정' : COMPETITION.recordPending));
    }
  }

  if (ctx.route === 'event') eventPage();
  else listPage();

  return {
    unmount() {
      unsubscribe?.();
      closeSheet?.();
    },
  };
}
