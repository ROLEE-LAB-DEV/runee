import { equippedBonuses } from './wardrobe.js';

const HISTORY_PAGE_SIZE = 20;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CURVE_HELP = '성장 곡선은 게임 규칙이에요. 몸 상태를 재는 것이 아니에요.';

function svgElement(tag, attrs, label) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value);
  if (label != null) element.textContent = label;
  return element;
}

function curveGraph(curve, markers) {
  const values = curve.perMinute;
  const left = 34;
  const right = 268;
  const top = 10;
  const bottom = 86;
  const max = Math.max(1, ...values);
  const x = minute => left + minute / Math.max(1, values.length) * (right - left);
  const y = multiplier => bottom - multiplier / max * (bottom - top);
  const graph = svgElement('svg', {
    class: 'rn-growth__curve-svg', viewBox: '0 0 280 110', role: 'img',
    'aria-label': `이번 달리기 0분부터 ${values.length}분까지의 성장 배율. 세로축은 0배부터 ${Number(max.toFixed(2))}배까지예요.`,
  });
  graph.append(
    svgElement('path', { class: 'rn-growth__curve-axis', d: `M ${left} ${top} V ${bottom} H ${right}` }),
    svgElement('text', { x: left - 5, y: top + 4, 'text-anchor': 'end' }, `${Number(max.toFixed(2))}배`),
    svgElement('text', { x: left - 5, y: bottom, 'text-anchor': 'end' }, '0배'),
    svgElement('text', { x: left, y: 104 }, '0분'),
  );
  if (values.length) {
    graph.append(svgElement('text', { x: right, y: 104, 'text-anchor': 'end' }, `${values.length}분`));
  }
  for (const { minute, kind } of markers) {
    if (!markerInRange(minute, values.length)) continue;
    graph.append(svgElement('line', {
      class: 'rn-growth__curve-marker', 'data-kind': kind, x1: x(minute), x2: x(minute), y1: top, y2: bottom,
    }));
  }
  if (values.length) {
    const points = values.map((value, i) => `${x(i)},${y(value)}`);
    points.push(`${x(values.length)},${y(values.at(-1))}`);
    graph.append(svgElement('polyline', { class: 'rn-growth__curve-line', points: points.join(' ') }));
  }
  return graph;
}

function markerInRange(minute, duration) {
  return Number.isFinite(minute) && minute >= 0 && minute <= duration;
}

export function mount(container, ctx) {
  const { store, engine, labels, ui } = ctx;
  const { h, badge, button, empty, icon, note, sheet, statBar } = ui;
  const { STATS, STAT_KEYS, STAGES, STAGE_THRESHOLDS } = labels;
  ui.loadCss(import.meta.url, 'growth.css');

  const overview = h('div', { class: 'rn-stack-4' });
  const curveSection = h('section', { class: 'rn-card rn-stack' });
  const statsSection = h('section', { class: 'rn-card rn-stack' });
  const bodyDisplay = h('section', { class: 'rn-card rn-stack' });
  const historySection = h('section', { class: 'rn-card rn-stack' });
  const medalSection = h('section', { class: 'rn-card rn-stack' });
  const page = h('div', { class: 'rn-page rn-growth' }, overview, bodyDisplay, historySection, medalSection);
  container.replaceChildren(page);

  let heroController;
  let thumbnails = [];
  let closeStat;
  let historyLimit = HISTORY_PAGE_SIZE;

  const heading = title => h('h2', { class: 'rn-h3' }, title);
  const visible = () => store.get('settings')?.bodyChangeVisible !== false;
  const zeroStats = Object.fromEntries(STAT_KEYS.map(key => [key, 0]));

  function readBody() {
    const body = store.get('body');
    return {
      ...body,
      mastery: { ...zeroStats, ...body?.mastery },
      training: { ...zeroStats, ...body?.training },
    };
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
    const controller = ctx.character.render(host, data, { pose: 'stand', size });
    controller.ready?.catch(() => {
      host.replaceChildren(h('span', { class: 'rn-cap' }, '그림을 불러오지 못했어요'));
    });
    return controller;
  }

  function renderOverview(character, shown, { average, next }, body) {
    heroController?.destroy();
    heroController = null;
    const stageLabel = STAGES.find(entry => entry.n === shown);
    const { name, top } = ctx.runnerType();
    const art = h('div', { class: 'rn-stage__char rn-growth__art', 'aria-hidden': 'true' });
    const stageView = h('div', { class: 'rn-stage rn-growth__stage' }, h('div', { class: 'rn-stage__floor' }), art);
    const hero = h('section', { class: 'rn-stack' },
      character ? stageView : null,
      h('div', { class: 'rn-growth__identity' },
        h('div', { class: 'rn-growth__name' },
          h('h1', { class: 'rn-h1' }, character?.name || '내 러너'),
          h('p', { class: 'rn-body' }, `내 유형 · ${name}`),
          badge(`${shown}단계`, 'accent')),
        h('p', { class: 'rn-sub' }, '달려서 키운 능력치 가운데 가장 높은 두 가지로 붙인 이름이에요. 몸을 판단하는 말이 아니에요.'),
        top.length ? h('div', {}, badge(top.map(key => STATS[key].name).join(' · '))) : null,
        h('p', { class: 'rn-h3' }, stageLabel?.name),
        h('p', { class: 'rn-sub' }, stageLabel?.note)));

    const nextStep = h('section', { class: 'rn-card rn-stack' },
      heading('다음 문턱'),
      next == null
        ? h('p', { class: 'rn-body' }, '건강하고 탄탄한 러너예요')
        : h('div', { class: 'rn-stack' },
          h('p', { class: 'rn-sub rn-num' }, `숙련 평균 ${average.toFixed(1)} / 다음 단계 문턱 ${next}`),
          progress('다음 단계까지의 숙련 평균', average, 0, next)),
      h('p', { class: 'rn-sub' }, '숙련은 줄지 않아요. 달린 시간과 나에게 힘든 정도로 쌓여요.'));

    const condition = Math.round(Math.min(75, Math.max(30, body?.condition ?? 50)));
    const conditionLabel = condition >= 60 ? '좋아요' : condition >= 45 ? '보통' : '쉬어 가요';
    const conditionView = h('section', { class: 'rn-card rn-stack' },
      h('div', { class: 'rn-between' }, heading('컨디션'), badge(`${conditionLabel} · ${condition}`)),
      h('div', { class: 'rn-growth__scale' },
        progress('컨디션', condition, 30, 75, true),
        h('div', { class: 'rn-between rn-cap rn-num', 'aria-hidden': 'true' }, h('span', {}, '30'), h('span', {}, '75'))),
      h('p', { class: 'rn-sub' }, '그날 상태예요. 성장값이 아니라서 쉬어도 벌을 받지 않아요.'));

    overview.replaceChildren(hero, nextStep, curveSection, statsSection, conditionView);
    if (character) heroController = drawCharacter(art, character, 244);
  }

  function renderCurve() {
    const lastRun = store.get('app')?.lastRun;
    const curve = lastRun?.curve;
    const help = h('p', { class: 'rn-sub' }, CURVE_HELP);
    if (!curve) {
      curveSection.replaceChildren(help, h('p', { class: 'rn-sub' }, '달리고 나면 여기에 이번 달리기의 성장 곡선이 보여요'));
      return;
    }

    const markers = [
      { minute: curve.warmupMinutes, label: '준비 끝', kind: 'warmup' },
      { minute: curve.softFrom, label: '줄어들기 시작', kind: 'soft' },
    ];
    curveSection.replaceChildren(
      heading('성장 곡선'),
      curveGraph(curve, markers),
      h('p', { class: 'rn-growth__curve-phases rn-sub' }, '준비 → 정점 → 줄어듦'),
      h('ul', { class: 'rn-growth__curve-key rn-sub' }, markers.map(({ minute, label, kind }) => {
        const inRange = markerInRange(minute, curve.perMinute.length);
        return h('li', { 'data-kind': kind, 'data-in-range': String(inRange) },
          `${label} ${Math.round(minute)}분${inRange ? '' : ' (그래프 범위 밖)'}`);
      })),
      ...(lastRun.reasons ?? []).map(({ text }) => h('p', { class: 'rn-sub' }, text)),
      help,
    );
  }

  function showStat(key, trigger) {
    const body = readBody();
    closeStat?.();
    closeStat = sheet({
      title: STATS[key].name,
      body: h('div', { class: 'rn-stack' },
        h('p', {}, STATS[key].desc),
        h('dl', { class: 'rn-stack' },
          h('div', { class: 'rn-between' }, h('dt', {}, '숙련'), h('dd', { class: 'rn-num' }, (body?.mastery?.[key] ?? 0).toFixed(1))),
          h('div', { class: 'rn-between' }, h('dt', {}, '단련'), h('dd', { class: 'rn-num' }, (body?.training?.[key] ?? 0).toFixed(1)))),
        h('p', { class: 'rn-sub' }, '단련은 쉬면 천천히 줄어요.')),
      actions: [{ label: '닫기', onclick: () => trigger.focus() }],
    });
  }

  function renderStats() {
    const stats = engine.displayStats(readBody());
    const { top } = ctx.runnerType();
    const gear = engine.gearBonus(equippedBonuses(ctx.ownedItems(), store.get('character')));
    const sections = [heading('능력치'),
      h('div', { class: 'rn-list' }, STAT_KEYS.map(key => {
        const bar = statBar(key, stats[key], gear.total?.[key] ?? 0);
        // 공통 도우미가 넘긴 CSS 변수 값을 스타일 선언에 등록해요.
        if (bar.style['--val']) bar.style.setProperty('--val', bar.style['--val']);
        const row = h('button', {
          type: 'button', class: 'rn-growth__stat', 'aria-haspopup': 'dialog',
          onclick: () => showStat(key, row),
        }, h('div', {}, top.includes(key) ? h('span', { class: 'rn-cap' }, '높은 능력치') : null, bar), icon('chevron'));
        return row;
      })),
      note('장비 보정은 캐릭터 대결에서만 반영돼요'),
      Object.values(gear.cut ?? {}).some(value => value > 0)
        ? h('p', { class: 'rn-sub' }, '상한을 넘은 장비 보정은 일부만 반영돼요.') : null];
    statsSection.replaceChildren(...sections.filter(Boolean));
  }

  function visibilitySwitch(label, id) {
    const isVisible = visible();
    const toggle = h('input', {
      type: 'checkbox', class: 'rn-switch', role: 'switch', checked: isVisible,
      onchange: () => {
        store.set('settings', { ...store.get('settings'), bodyChangeVisible: toggle.checked });
        bodyDisplay.querySelector('#growth-body-switch')?.focus();
      },
      id,
    });
    return h('label', { class: 'rn-between rn-growth__switch' },
      h('span', {}, label), h('span', { class: 'rn-cap', 'aria-hidden': 'true' }, isVisible ? '켜짐' : '꺼짐'), toggle);
  }

  function renderBodyDisplay(character, shown, bodyChangeVisible) {
    thumbnails.forEach(controller => controller.destroy());
    thumbnails = [];
    const artHosts = [];
    const strip = h('ol', { class: 'rn-growth__stages', 'aria-label': '외형 5단계' }, STAGES.map(({ n }) => {
      const art = bodyChangeVisible && character ? h('div', { class: 'rn-growth__thumb', 'aria-hidden': 'true' }) : null;
      if (art) artHosts.push([art, n]);
      return h('li', { class: n > shown ? 'rn-growth__step rn-growth__step--future' : 'rn-growth__step',
        'aria-current': n === shown ? 'step' : null },
        art,
        h('strong', {}, `${n}단계`),
        h('span', { class: 'rn-cap rn-num' }, h('span', { class: 'rn-sr' }, '숙련 평균 문턱 '), STAGE_THRESHOLDS[n - 2] ?? 0),
        n === shown ? h('span', { class: 'rn-growth__current' }, '현재') : null);
    }));

    const sections = [heading('외형 5단계'), strip,
      bodyChangeVisible ? h('p', { class: 'rn-cap' }, '캐릭터의 몸은 게임 속 표현이에요.')
        : note('몸 변화 표현이 꺼져 있어요', 'eye-off'),
      visibilitySwitch('몸 변화 표현', 'growth-body-switch')];
    bodyDisplay.replaceChildren(...sections.filter(Boolean));
    thumbnails = artHosts.map(([host, n]) => drawCharacter(host, { ...character, stage: n }, 96));
  }

  function renderHistory(focusIndex) {
    const history = [...(store.get('history') ?? [])].sort((a, b) => new Date(b.at) - new Date(a.at));
    const rows = history.slice(0, historyLimit).map(entry => {
      const gains = STAT_KEYS.filter(key => entry.gains?.[key] > 0).map(key =>
        h('span', { class: 'rn-gain', 'data-stat': key }, `${STATS[key].name} +${entry.gains[key].toFixed(2)}`));
      if (entry.stageUp?.to) gains.push(badge(`외형 ${entry.stageUp.to}단계`, 'accent'));
      return h('li', { class: 'rn-item', tabindex: '-1' },
        h('div', { class: 'rn-growth__run' },
          h('strong', {}, entry.at ? labels.dateKo(entry.at) : '날짜 정보 없음'),
          h('p', { class: 'rn-cap rn-num' }, labels.km((entry.km ?? 0) * 1000))),
        h('div', { class: 'rn-growth__gains' }, gains));
    });
    const sections = [heading('지금까지의 변화'),
      history.length ? h('ol', { class: 'rn-list' }, rows)
        : empty('아직 쌓인 변화가 없어요', '달리면 여기에 하루씩 쌓여요'),
      history.length > historyLimit ? button('더 보기', () => {
        const nextIndex = historyLimit;
        historyLimit += HISTORY_PAGE_SIZE;
        renderHistory(nextIndex);
      }, 'block') : null];
    historySection.replaceChildren(...sections.filter(Boolean));
    rows[focusIndex]?.focus();
  }

  function renderAppearance() {
    const character = store.get('character');
    const bodyChangeVisible = visible();
    const data = character ? { ...character, bodyChangeVisible } : null;
    const body = readBody();
    const stageProgress = engine.stageProgress(body);
    const shown = ctx.character.stageOf?.(data)?.shown ?? (bodyChangeVisible ? data?.stage ?? stageProgress.stage : 1);
    renderOverview(data, shown, stageProgress, body);
    renderBodyDisplay(data, shown, bodyChangeVisible);
  }

  function renderMedals() {
    const owned = new Set((store.get('inventory') ?? []).map(item => item.id));
    const medals = ctx.catalog.ITEMS.filter(item => item.slot === 'medal' && item.unlock?.stampDays);
    const next = medals.filter(item => !owned.has(item.id))
      .map(item => {
        const { now, goal } = ctx.milestones.progress(store, item);
        return { item, now, goal, remaining: Math.max(0, goal - now) };
      })
      .sort((a, b) => a.remaining - b.remaining || a.goal - b.goal)[0];

    medalSection.replaceChildren(
      heading('훈장까지'),
      next ? h('div', { class: 'rn-stack' },
        h('div', { class: 'rn-between' },
          h('strong', {}, next.item.name),
          h('span', { class: 'rn-cap rn-num' }, `${Math.min(next.now, next.goal)} / ${next.goal}일`)),
        progress(next.item.name, next.now, 0, next.goal, true),
        h('p', { class: 'rn-body' }, `다음 훈장까지 달린 날 ${next.remaining}번`))
        : h('p', { class: 'rn-body' }, '모든 훈장을 모았어요'),
      h('p', { class: 'rn-sub' }, '한 주에 최대 4일까지만 세어요.'));
  }

  function renderGrowth() {
    renderAppearance();
    renderStats();
  }

  renderGrowth();
  renderCurve();
  renderHistory();
  renderMedals();
  const unsubscribe = [
    store.subscribe('body', renderGrowth),
    store.subscribe('character', renderGrowth),
    store.subscribe('settings', renderAppearance),
    store.subscribe('inventory', renderStats),
    store.subscribe('inventory', renderMedals),
    store.subscribe('runs', renderMedals),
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
