import { kstDay, kstMonday, recordDateText, recordDay, recordTimeText } from '../core/kst.js';
import { growthCategory, isSampleRun, isTooShortRun, isVisibleRun, isWaitingRun } from '../core/run-eligibility.js';
import { confirmRunDeletion } from '../core/run-delete.js';
import { RUN_DELETE } from '../copy/run-delete.js';
import { runHistoryForGrowth } from '../core/run-growth-replay.js';
import { recordDayFor } from '../core/run-days.js';
import { runTotals, weekStamps } from '../core/record-summary.js';
import { voice } from '../copy/voice.js';
import { RECORD_SHARE } from '../copy/ko.js';
import { orderedShareRuns } from '../run/lib/share-rules.js';
import { fastRemovalText, recordDuration, track as TRACK } from '../copy/track.js';
import { runDisplayDistanceM } from '../run/lib/auto-pause.js';
import { displayRunTiming, listTimings } from '../core/fast-baseline.js';
import { dayOf } from '../game/lib/data.js';
import { formatTime } from '../game/lib/ui.js';
import { gainsLine } from '../core/growth-batch.js';
const PAGE_SIZE = 10;
const SECTIONS = [
  ['runs', '달린 기록'],
  ['certs', '지난 인증'],
  ['battles', '지난 대결'],
];
const SOURCES = {
  sample: '견본',
  gpx: '파일',
  gps: '위치 기록',
  health: '헬스 커넥트',
  manual: '직접 입력',
};
const CERT_KINDS = {
  image: '이미지',
  video: '영상',
  gif: 'GIF',
  그림: '그림',
  영상: '영상',
};

// 달 묶음(2026-12-12 3달째 이후): 기록이 100~300개 쌓여도 어느 달인지 보이게 목록 사이에 달 이름 줄을 넣는다(지우거나 접지 않는다)
export const monthOf = value => (typeof value === 'string' && /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : null);
export const monthLabel = key => key ? `${key.slice(0, 4)}년 ${Number(key.slice(5, 7))}월` : '날짜 알 수 없음';
/** items(새것부터)를 달마다 묶는다: [{ key, items }] */
export function byMonth(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, { key, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

function newestFirst(items, field) {
  return [...items].sort((a, b) => Date.parse(b[field]) - Date.parse(a[field]));
}

export function mount(container, ctx) {
  const { store, navigate, labels, toast, ui } = ctx;
  const { h, badge, button, icon, emptyArt } = ui;
  ui.loadCss(import.meta.url, 'records.css');

  let selected = ctx.memo.get('tab', 'runs');
  let limit = PAGE_SIZE;
  let closeDetail, closeDelete;
  let copying = false;
  const read = key => store.get(key) ?? [];
  const sourceName = run => SOURCES[run.source] ?? '출처 알 수 없음';
  const summary = h('section', { class: 'rn-card rn-card--tight rn-stack', 'aria-label': '달리기 요약' });
  const weekPreview = h('div', { class: 'records-week-preview' });
  const copyStatus = h('div', { class: 'records-copy-status' });
  const copyButton = button(RECORD_SHARE.copyWeek, copyWeek, 'sm');
  const weekHeading = h('div', { class: 'records-week' }, h('h2', { class: 'rn-h3' }, '이번 주'), weekPreview, copyButton);
  const panel = h('section', { id: 'records-panel', class: 'rn-stack', 'aria-label': SECTIONS[0][1] });
  const settings = button(icon('settings'), () => navigate('settings'), 'icon circle');
  settings.setAttribute('aria-label', '설정');

  const tabs = SECTIONS.map(([key, label]) => h('button', {
    type: 'button',
    class: 'rn-seg__item',
    'aria-pressed': String(selected === key),
    'aria-controls': 'records-panel',
    onclick: () => {
      if (selected === key) return;
      selected = key;
      limit = PAGE_SIZE;
      ctx.memo.set('tab', key);
      tabs.forEach((tab, index) => tab.setAttribute('aria-pressed', String(SECTIONS[index][0] === key)));
      panel.setAttribute('aria-label', label);
      drawPanel();
    },
  }, label));

  function runMetrics(run, settings, timing) {
    const distance = runDisplayDistanceM(run, timing);
    const seconds = timing.movingSec ?? 0;
    const short = isTooShortRun(run, settings);
    const pace = short ? ' · 페이스 —' : distance ? ` · 페이스 ${labels.pace(seconds, distance)}/km` : '';
    const time = timing.stoppedSec > 0 || timing.fastSec > 0 ? recordDuration(seconds) : labels.dur(seconds);
    const length = short && distance < 1000 ? `${Math.round(distance)}m` : labels.km(distance);
    return `${length} · ${time}${pace}`;
  }

  // 목록에는 덧말을 두지 않는다(기록 창에서만 보인다, 12-02 본기지).
  function timingNote() {
    return null;
  }

  function metric(label, value) {
    return h('div', { class: 'rn-metric' },
      h('dt', { class: 'rn-metric__label' }, label),
      h('dd', { class: 'rn-metric__value' }, value));
  }

  function distanceMetric(label, meters) {
    const formatted = labels.km(meters);
    return metric(label, [formatted.slice(0, -2), h('span', { class: 'rn-metric__unit' }, 'km')]);
  }

  function copyWithTextarea(text, trigger) {
    const field = h('textarea', { class: 'records-copy-field', readonly: true, tabindex: '-1' });
    field.value = text;
    document.body.append(field);
    try {
      field.focus({ preventScroll: true });
      field.select();
      field.setSelectionRange(0, text.length);
      if (!document.execCommand('copy')) throw new Error('Copy unavailable');
    } finally {
      field.remove();
      trigger.focus({ preventScroll: true });
    }
  }

  async function copyWeek(event) {
    if (copying) return;
    copying = true;
    const trigger = event.currentTarget;
    try {
      const text = ctx.weekCopy();
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else copyWithTextarea(text, trigger);
      if (!copyButton.isConnected) return;
      if (copyStatus.contains(document.activeElement)) copyButton.focus({ preventScroll: true });
      copyStatus.replaceChildren();
      toast('복사했어요');
    } catch {
      if (!copyButton.isConnected) return;
      const moveFocus = copyStatus.contains(document.activeElement);
      const retry = button('다시 시도', copyWeek);
      copyStatus.replaceChildren(ui.errorBox('복사하지 못했어요', retry));
      if (moveFocus) retry.focus({ preventScroll: true });
    } finally {
      copying = false;
    }
  }

  function shareButton(run, board, style) {
    return run && button(RECORD_SHARE[board], () => navigate('share', { runId: run.id, board, from: 'records' }), style);
  }

  function drawSummary(runs) {
    const now = new Date();
    const today = kstDay(now);
    const monday = kstMonday(today);
    const month = today.slice(0, 7);
    const ordered = orderedShareRuns(runs, { includePast: true });
    const history = runHistoryForGrowth(store, ordered);
    const dayOf = recordDayFor(history, store.get('settings'));
    const weekRun = ordered.findLast(run => Date.parse(run.startedAt) <= +now && kstMonday(dayOf(run)) === monday);
    const monthRun = ordered.findLast(run => dayOf(run)?.slice(0, 7) === month);
    const monthShare = shareButton(monthRun, 'month', 'block');
    const cells = weekStamps(history, now, store.get('settings'));
    const count = cells.filter(Boolean).length;
    weekPreview.replaceChildren(
      h('ul', { class: 'records-stamps', 'aria-label': '요일별 도장' }, cells.map((ran, index) =>
        h('li', { 'aria-label': `${'월화수목금토일'[index]}${ran ? ', 달린 날' : ''}` },
          h('span', { class: ran ? 'records-stamp records-stamp--ran' : 'records-stamp', 'aria-hidden': 'true' },
            ran ? icon('check') : null),
          h('span', { 'aria-hidden': 'true' }, '월화수목금토일'[index])))),
      h('p', { class: 'rn-sub' }, `달린 날 ${count}일`));
    const { monthDistance, monthCount, totalDistance, totalSeconds } = runTotals(runs, now, store.get('settings'), dayOf);
    const minutes = Math.round(totalSeconds / 60);
    const hours = Math.floor(minutes / 60);
    summary.replaceChildren(
      h('section', { class: 'rn-stack', 'aria-label': '이번 주' }, weekHeading,
        shareButton(weekRun, 'week', 'primary block'), copyStatus),
      h('dl', { class: 'rn-metrics records-metrics' },
        distanceMetric('이번 달 거리', monthDistance),
        metric('이번 달 횟수', [monthCount, h('span', { class: 'rn-metric__unit' }, '회')]),
        distanceMetric('누적 거리', totalDistance)),
      ...(monthShare ? [monthShare] : []),
      h('p', { class: 'rn-sub rn-num' }, `달린 시간 누적 ${hours}시간 ${labels.dur((minutes % 60) * 60)}`));
  }

  function openRun(run, trigger) {
    closeDetail?.();
    const hasRoute = Array.isArray(run.route) && run.route.length > 0;
    const settings = store.get('settings');
    const timing = displayRunTiming(run, store);
    const first = run.growthBeforeRoute;
    const changed = first && (Math.abs(first.distanceM - run.distanceM) >= 1 || Math.abs(first.durationSec - run.durationSec) >= 1);
    const content = h('div', { class: 'rn-stack' },
      h('p', { class: 'rn-body rn-num' }, runMetrics(run, settings, timing)),
      changed && h('p', { class: 'rn-cap' }, TRACK.lateRouteChanged),
      timing.stoppedSec > 0 && h('p', { class: 'rn-cap' }, TRACK.stoppedTime(recordDuration(timing.elapsedSec), recordDuration(timing.stoppedSec))),
      timing.fastSec > 0 && h('p', { class: 'rn-cap' }, fastRemovalText(timing)),
      timingNote(timing),
      h('p', { class: 'rn-row' }, icon('route'), hasRoute ? '달린 길이 있어요' : '저장된 길이 없어요'),
      h('p', { class: 'rn-row' }, '기록 출처', badge(sourceName(run))),
      run.source === 'manual' ? ui.note('대회에는 쓰이지 않아요') : null);

    function dismiss() {
      closeDetail?.();
      closeDetail = null;
      trigger.focus({ preventScroll: true });
      return false;
    }

    closeDetail = ui.sheet({
      title: `${recordDateText(run)} 달리기`,
      body: content,
      actions: [
        { label: '인증 만들기', cls: 'primary', onclick: () => navigate('share', { runId: run.id }) },
        { label: TRACK.viewMap, onclick: () => navigate('run', { runId: run.id }) },
        { label: '닫기', cls: 'ghost', onclick: dismiss },
        { label: RUN_DELETE.open, cls: 'sm', onclick: () => {
          closeDelete = confirmRunDeletion(ctx, run.id, () => {
            dismiss();
            (panel.querySelector('.records-row-action') ?? tabs[0]).focus({ preventScroll: true });
          });
          return false;
        } },
      ],
    });
    content.closest('.rn-sheet').addEventListener('keydown', event => {
      if (event.key === 'Escape') dismiss();
    });
  }

  function rowAction(title, subtitle, tag, onclick) {
    return h('button', { type: 'button', class: 'records-row-action', onclick },
      h('span', { class: 'rn-item__body records-row-text' },
        h('strong', { class: 'rn-item__title' }, title),
        h('span', { class: 'rn-item__sub rn-num' }, subtitle)),
      tag, icon('chevron'));
  }

  // 같은 날짜가 목록에 둘 이상이면 그 줄들에만 시각(오후 7:32)을 덧붙여 서로 구분한다(2026-12-07 점검 N3)
  function runTitle(run, sameDay) {
    const date = recordDateText(run);
    const time = sameDay?.get(date) > 1 ? recordTimeText(run) : '';
    return time ? `${date} · ${time}` : date;
  }

  function runRow(run, sameDay, settings, timing) {
    const short = growthCategory(run, settings) === 'short';
    const details = rowAction(runTitle(run, sameDay), runMetrics(run, settings, timing), badge(sourceName(run)),
      event => openRun(run, event.currentTarget));
    details.setAttribute('aria-haspopup', 'dialog');
    const row = h('li', { class: 'rn-item records-run-row' }, details,
      h('div', { class: 'rn-between records-run-status' },
        short ? h('p', { class: 'rn-item__sub' }, TRACK.shortNoGrowth)
          : isSampleRun(run) ? null : badge(run.past ? '가입 전 기록이에요' : run.applied ? '성장에 반영했어요' : '아직 반영 전이에요', run.applied ? 'accent' : ''),
        isWaitingRun(run, settings) ? button('성장에 반영하기', () => {
          try {
            const result = ctx.applyRun(run.id);
            if (result?.pending) ctx.toast('성장을 반영하지 못했어요. 기록은 그대로 있어요. 다시 시도해 주세요.');
            else if (result) {
              // 얼마나 올랐는지 한 줄로 알린다(2026-12-07 점검 N2). 값은 반영하며 계산한 그대로다.
              const line = gainsLine(result.gains, labels.STATS);
              ctx.toast(line ? `달리기를 성장에 반영했어요 · ${line}` : '달리기를 성장에 반영했어요');
            }
          } catch {
            ctx.toast('성장을 반영하지 못했어요. 기록은 그대로 있어요. 다시 시도해 주세요.');
          }
          const updated = [...panel.querySelectorAll('[data-record-id]')]
            .find(row => row.dataset.recordId === String(run.id));
          updated?.querySelector('.records-row-action')?.focus({ preventScroll: true });
        }, 'sm soft') : null),
      timingNote(timing),
      run.mergedFrom?.length ? h('p', { class: 'rn-item__sub' }, '같은 달리기로 합쳤어요') : null,
      run.source === 'manual' ? h('p', { class: 'rn-item__sub' }, '대회에는 쓰이지 않아요') : null);
    row.dataset.recordId = run.id;
    return row;
  }

  function emptyState(symbol, text, label, route, art) {
    return h('div', { class: 'rn-card rn-stack records-empty' },
      art ? emptyArt(art) : icon(symbol), h('p', {}, text), button(label, () => navigate(route), 'primary'));
  }

  function runList(runs) {
    if (!runs.length) return emptyState('run', voice('emptyRuns'), '달리기로 가기', 'run', 'ui/empty-no-runs.webp');

    const ordered = newestFirst(runs, 'startedAt');
    const sameDay = new Map();
    for (const run of ordered) {
      const date = recordDateText(run);
      sameDay.set(date, (sameDay.get(date) ?? 0) + 1);
    }
    // 달 이름 줄에는 그 달 전체(보이는 기록)의 횟수·거리를 적는다
    const settings = store.get('settings');
    const dayOf = recordDayFor(runHistoryForGrowth(store, runs), settings);
    // 먼저 달별로 묶고 열 개씩 보여야 더 보기로 늘릴 때 앞의 줄 순서가 바뀌지 않는다.
    const groups = byMonth(ordered, run => monthOf(dayOf(run)));
    const timings = listTimings(groups.flatMap(group => group.items).slice(0, limit), store);
    let remaining = limit;
    const list = h('ul', { class: 'rn-list' }, groups.flatMap(({ key, items }) => {
      if (remaining <= 0) return [];
      const visible = items.slice(0, remaining);
      remaining -= visible.length;
      const meters = items.reduce((sum, run) => sum + (run.distanceM ?? 0), 0);
      return [monthRow(key, groups.length > 1 ? `${items.length}번, ${labels.km(meters)}` : null),
        ...visible.map(run => runRow(run, sameDay, settings, timings.get(run)))];
    }));
    return h('div', { class: 'rn-card rn-card--tight rn-stack records-list-card' }, list, moreButton(ordered.length, '.records-row-action'));
  }

  function monthRow(key, summary) {
    return h('li', { class: 'records-month', 'data-month': key ?? '' }, h('strong', { class: 'rn-cap' }, monthLabel(key)), summary ? h('span', { class: 'rn-cap rn-num' }, summary) : null);
  }

  // 더 보기: 열 개씩 더(달린 기록·지난 인증·지난 대결이 같은 방식)
  function moreButton(total, rowSelector) {
    return total > limit ? button('더 보기', () => {
      const firstNew = limit;
      limit += PAGE_SIZE;
      drawPanel();
      panel.querySelectorAll(rowSelector)[firstNew]?.focus({ preventScroll: true });
    }, 'block') : null;
  }

  function certList(runs) {
    const certs = newestFirst(read('certs'), 'at');
    if (!certs.length) return emptyState('image', '달린 길이 생기면 여기서 다시 볼 수 있어요', '오늘의 훈련 보기', 'run');

    const runsById = new Map(runs.map(run => [run.id, run]));
    const certRow = cert => {
        const run = runsById.get(cert.runId);
        const kind = CERT_KINDS[String(cert.kind).toLowerCase()] ?? '인증';
        const date = recordDateText(run ?? { startedAt: cert.at, utcOffsetMinutes: cert.utcOffsetMinutes });
        const kindBadge = badge(isSampleRun(run) ? `${kind} · 견본` : kind);
        return h('li', { class: 'rn-item' }, run
          ? rowAction(date, labels.km(run.distanceM ?? 0), kindBadge, () => navigate('share', { runId: run.id }))
          : h('div', { class: 'rn-between records-cert-missing' },
            h('div', { class: 'records-row-text' },
              h('strong', { class: 'rn-item__title' }, date),
              h('p', { class: 'rn-item__sub' }, '달린 기록을 찾을 수 없어요')),
            kindBadge));
    };
    const groups = byMonth(certs.slice(0, limit), cert => monthOf(recordDay(runsById.get(cert.runId) ?? { startedAt: cert.at, utcOffsetMinutes: cert.utcOffsetMinutes })));
    return h('div', { class: 'rn-card rn-card--tight rn-stack records-list-card' },
      h('ul', { class: 'rn-list' }, groups.flatMap(({ key, items }) => [monthRow(key, null), ...items.map(certRow)])),
      moreButton(certs.length, '.rn-list > li.rn-item'));
  }

  function battleList() {
    const battles = newestFirst(read('battles'), 'at');
    if (!battles.length) return emptyState('swords', '지금 나갈 수 있는 대결을 둘러봐요', '대결 보기', 'contests');

    const battleRow = battle => {
        const course = battle.course?.name || ctx.catalog.contestById(battle.contestId)?.name || '캐릭터 대결';
        const time = Array.isArray(battle.places) ? battle.places.find(p => p?.id === (battle.meId || 'me'))?.timeSec : null;
        const title = Number.isFinite(time) && time > 0 ? course + ' · ' + formatTime(time, true) : course;
        const rank = battle.of ? `${battle.place}위 / ${battle.of}명` : `${battle.place}위`;
        return h('li', { class: 'rn-item records-battle-row' },
          h('div', { class: 'rn-item__body records-row-text' },
            h('strong', { class: 'rn-item__title' }, title),
            h('div', { class: 'rn-between' },
              h('p', { class: 'rn-item__sub' }, recordDateText({ startedAt: dayOf(battle.at), utcOffsetMinutes: 0 })),
              badge(rank, 'accent')),
            h('p', { class: 'rn-sub' }, battle.reward || '보상 없음')));
    };
    const groups = byMonth(battles.slice(0, limit), battle => monthOf(dayOf(battle.at)));
    return h('div', { class: 'rn-card rn-card--tight rn-stack records-list-card' },
      h('ul', { class: 'rn-list' }, groups.flatMap(({ key, items }) => [monthRow(key, null), ...items.map(battleRow)])),
      moreButton(battles.length, '.rn-list > li.rn-item'));
  }

  function drawPanel(runs = read('runs').filter(isVisibleRun)) {
    const list = selected === 'runs' ? runList(runs)
      : selected === 'certs' ? certList(runs) : battleList();
    panel.replaceChildren(list);
  }

  function updateRuns(first = false) {
    const runs = read('runs').filter(isVisibleRun);
    drawSummary(runs);
    // 처음 그릴 때는 지난 대결 탭도 그린다: 그 탭을 고른 채 다른 화면에 갔다 오면 목록이 비었다(2026-12-17 버그 사냥)
    if (first || selected !== 'battles') drawPanel(runs);
  }

  container.replaceChildren(h('div', { class: 'rn-page records-page' },
    ui.header('내 기록', null, settings),
    summary,
    h('div', { class: 'rn-seg records-seg', role: 'group', 'aria-label': '기록 종류' }, tabs),
    panel,
    ui.note('달린 길은 이 기기에만 저장돼요. 공유할 때는 출발·도착 근처가 자동으로 가려져요.')));

  updateRuns(true);
  const unsubscribe = [
    store.subscribe('runs', () => updateRuns()),
    store.subscribe('settings', () => updateRuns()),
    store.subscribe('certs', () => { if (selected === 'certs') drawPanel(); }),
    store.subscribe('battles', () => { if (selected === 'battles') drawPanel(); }),
  ];
  return {
    unmount() {
      unsubscribe.forEach(stop => stop());
      closeDelete?.();
      closeDetail?.();
    },
  };
}
