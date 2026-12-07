import test from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../index.js';
import { formatPace, localIsoTime, makeRunId } from '../lib/geo.js';
import { mountLiveScreen } from '../lib/live-screen.js';
import { track as TRACK } from '../../copy/track.js';
import { LIVE_RUN } from '../../copy/live-run.js';
import { GROWTH } from '../../copy/ko.js';
import { SHARE } from '../../copy/share.js';
import { historySample } from '../../../tools/share-lab/render.mjs';
import * as ui from '../../core/ui.js';
import { installNavigation } from '../../core/navigation.js';
import { giftCard } from '../../screens/gift-sheet.js';
import { health } from '../../core/health.js';
import { recoverUnstoredTrack } from '../../core/native-track.js';
import { store } from '../../core/store.js';

class Element extends EventTarget {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
  }

  nodeType = 1;
  children = [];
  hidden = false;
  disabled = false;
  attributes = {};
  dataset = {};
  style = { setProperty: (key, value) => { this.style[key] = value; } };
  classList = {
    add() {},
    remove: name => { this.className = this.className.split(' ').filter(part => part !== name).join(' '); },
  };
  captures = new Set();

  get textContent() { return this.children.map(child => child.textContent).join(''); }
  set textContent(text) { this.replaceChildren({ textContent: text }); }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); return child; }
  replaceChildren(...children) { this.children = children; }
  hasChildNodes() { return this.children.length > 0; }
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith('data-')) this.dataset[name.slice(5)] = value;
    if (name === 'checked') this.checked = true;
    if (name === 'hidden') this.hidden = true;
    if (name === 'id' || name === 'value') this[name] = value;
  }
  removeAttribute(name) { delete this.attributes[name]; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  click() { this.dispatchEvent(new Event('click')); }
  focus() {}
  showModal() { this.open = true; }
  querySelector(tag) { return this.querySelectorAll(tag)[0] ?? null; }
  closest() { return null; }
  getContext() { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 270, height: 480 }; }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  remove() {}

  querySelectorAll(tag) {
    return this.children.flatMap(child => [
      ...(child.tagName === tag.toUpperCase() ? [child] : []),
      ...(child.querySelectorAll?.(tag) ?? []),
    ]);
  }
}

function setupDom(t, nativePlatform) {
  const document = Object.assign(new EventTarget(), {
    createElement: tag => new Element(tag),
    createTextNode: text => ({ nodeType: 3, textContent: text }),
    head: new Element('head'),
    body: new Element('body'),
    querySelectorAll: () => [],
  });
  const globals = {
    document,
    Capacitor: { isNativePlatform: () => nativePlatform, getPlatform: () => nativePlatform ? 'ios' : 'web' },
    navigator: { geolocation: { watchPosition: () => 1, clearWatch() {} } },
    Element,
    window: { matchMedia: () => ({ matches: false }) },
    ResizeObserver: class { observe() {} disconnect() {} },
    createImageBitmap: async () => ({ width: 720, height: 960, close() {} }),
    addEventListener() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => [] }));
}

const record = { id: 'past-run', title: '퇴근 뒤 달리기', startedAt: '2026-11-29T19:00:00+09:00',
  source: 'health', durationSec: 1200, distanceM: 3000, applied: true };

test('옛 위치 기록은 화면의 시간과 km별 페이스만 멈춘 시간을 빼서 보여 준다', async t => {
  setupDom(t, false);
  t.mock.method(Element.prototype, 'getContext', function () {
    const gradient = { addColorStop() {} };
    return new Proxy({
      canvas: this, createLinearGradient: () => gradient, createRadialGradient: () => gradient,
      measureText: () => ({ width: 0 }),
    }, { get: (target, key) => target[key] ?? (() => {}) });
  });
  const route = Array.from({ length: 561 }, (_, t) => ({
    lat: 18 + (t - Math.max(0, Math.min(t - 100, 60))) * 4 / 111_195, lon: -48, t,
  }));
  const run = Object.freeze({ ...record, source: 'gps', recordingMethod: 'active', route, durationSec: 560, distanceM: 2000 });
  for (const autoPause of [true, false]) {
    const container = new Element('main');
    const data = { runs: [run], settings: { autoPause, mapPolicy: 'off' } };
    const view = mount(container, { route: 'run', params: { runId: run.id }, store: { get: key => data[key] }, ui });
    try {
      assert.ok(container.textContent.includes(autoPause ? '시간8분 20초' : '시간9분 20초'));
      assert.equal(container.textContent.includes(TRACK.recalculatedTime), autoPause);
      assert.equal(container.textContent.includes('전체 9분 20초 · 멈춘 시간 1분은 뺐어요'), autoPause);
      const splits = container.querySelectorAll('li').filter(el => el.className === 'j4-split');
      assert.equal(splits.length, 2);
      assert.ok(splits[0].textContent.endsWith(formatPace(autoPause ? 250 : 310)));
      assert.ok(splits[1].textContent.endsWith(formatPace(250)));
      assert.equal(run.durationSec, 560);
      await new Promise(setImmediate);
    } finally {
      view.unmount();
    }
  }
});

test('긴 멈춤 카드는 계속 기록과 두 번 눌러 끝내기를 제공한다', async t => {
  setupDom(t, false);
  const shell = new Element('div'), screen = new Element('main');
  screen.parentNode = shell;
  shell.append(screen);
  document.getElementById = id => id === 'screen' ? screen : null;
  const state = { id: 'long-stop', status: 'recording', autoPaused: true, longStopPrompt: true, points: [], distanceM: 1800 };
  let render, stopCount = 0, continued = 0;
  const actions = {
    dismissLongStopPrompt() { continued++; state.longStopPrompt = false; render(state, 600, 1500); },
    async stop() { stopCount++; },
  };
  const lifetime = new AbortController();
  try {
    mountLiveScreen({}, lifetime.signal, { active: true, attach(fn) { render = fn; fn(state, 600, 1500); } }, actions);
    const card = shell.querySelectorAll('div').find(el => el.className === 'j4-live-long-stop');
    const find = text => card.querySelectorAll('button').find(el => el.textContent === text);
    assert.equal(card.hidden, false);
    assert.match(card.textContent, /멈춘 지 15분이에요 · 기록을 끝낼까요\?/);
    find('계속 기록').click();
    assert.equal(card.hidden, true);
    assert.equal(stopCount, 0);
    assert.equal(continued, 1);
    Object.assign(state, { id: 'next-long-stop', longStopPrompt: true });
    render(state, 600, 1500);
    find('끝내기').click();
    assert.equal(stopCount, 0);
    find('끝내기 확인').click();
    assert.equal(stopCount, 1);
    assert.equal(card.hidden, true);
  } finally {
    lifetime.abort();
  }
});

test('달리기 탭 제목은 오늘 기록이면 "오늘의 훈련", 지난 날 기록이면 그 날짜다', t => {
  setupDom(t, true);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T20:00:00+09:00') });
  const open = runs => {
    const container = new Element('main');
    document.getElementById = id => id === 'screen' ? container : null;
    const saved = { app: { onboarded: true }, settings: { permissionsAsked: { route: 'granted' } }, runs };
    const view = mount(container, { route: 'run', params: { runId: runs[0].id }, store: { get: key => saved[key] }, ui, setImmersive() {} });
    const titles = container.querySelectorAll('h2').map(el => el.textContent);
    view.unmount();
    return titles;
  };
  assert.ok(open([record]).includes(TRACK.trainingToday), '같은 날 기록은 오늘의 훈련');
  const earlier = { ...record, id: 'earlier-run', startedAt: '2026-11-25T19:00:00+09:00' };
  const titles = open([earlier]);
  assert.ok(titles.includes(TRACK.trainingOn(11, 25)));
  assert.ok(!titles.includes(TRACK.trainingToday));
});

test('달리기 탭은 제목과 뒤로 가기를 한 번 표시하고, 저장 직후에는 성장 반영을 먼저 보여 준다', async t => {
  setupDom(t, true);

  const accessibleClick = control => control.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
  for (const runs of [[], [record], [{ ...record, applied: false }]]) {
    const shell = new Element('div');
    const insert = (child, index = shell.children.length) => {
      shell.children.splice(index, 0, child);
      child.parentNode = shell;
      child.remove = () => {
        shell.children = shell.children.filter(item => item !== child);
        child.parentNode = null;
      };
    };
    shell.append = child => insert(child);
    shell.insertBefore = (child, next) => insert(child, shell.children.indexOf(next));
    const container = new Element('main');
    shell.append(container);
    document.getElementById = id => id === 'screen' ? container : null;
    let immersive = false;
    const saved = { app: { onboarded: true }, settings: { permissionsAsked: { route: 'granted' } }, runs };
    const view = mount(container, { route: 'run', params: runs[0]?.applied === false ? { runId: record.id } : {},
      store: { get: key => saved[key] }, ui, setImmersive: on => { immersive = on; } });
    try {
      const buttons = container.querySelectorAll('button');
      const start = buttons.find(el => el.textContent === '달리기 시작');
      const watch = buttons.find(el => el.textContent === '워치 기록 가져오기');
      assert.match(start.className, /rn-btn--primary rn-btn--lg rn-btn--block/);
      assert.equal(buttons.filter(el => el.textContent === '달리기 시작').length, 1);
      const actions = container.children[0].children.find(el => el.className?.includes('j4-run-start'));
      assert.ok(actions.querySelectorAll('button').includes(watch));
      assert.deepEqual(container.querySelectorAll('h1').map(el => el.textContent), ['달리기']);
      assert.equal(buttons.filter(el => el.attributes['aria-label'] === '뒤로 가기').length, 1);
      const more = container.querySelectorAll('details')[0];
      assert.equal(more.attributes.open, undefined);
      if (!runs.length) assert.match(more.textContent, /다른 앱 기록 파일\(GPX·CSV\) 넣기 · 견본으로 해 보기/);
      assert.equal(more.querySelectorAll('input').length, 1);
      assert.equal(more.textContent.includes(TRACK.phoneHint), Boolean(runs.length));
      assert.ok(actions.textContent.includes(TRACK.phoneHint) && !actions.textContent.includes(TRACK.phoneHintWeb));
      if (runs.length) {
        const secondary = actions.children.find(el => el.className === 'j4-run-secondary');
        assert.deepEqual(secondary.children, [watch, more]);
        // 지난 날(11월 29일) 기록을 열면 "오늘의 훈련"이 아니라 그 날짜가 제목이다(2026-12-07 점검 문제 6)
        assert.ok(container.querySelectorAll('h2').some(el => el.textContent === TRACK.trainingOn(11, 29)));
        assert.ok(!container.querySelectorAll('h2').some(el => el.textContent === TRACK.trainingToday));
      } else {
        assert.ok(watch.className.includes('rn-btn--block'));
        assert.ok(more.className.includes('rn-card'));
      }
      assert.equal(container.querySelectorAll('dialog').length, 0);
      assert.equal(container.textContent.includes(record.title), Boolean(runs.length));
      if (runs[0]?.applied === false) {
        const training = container.children[0].children[1];
        const apply = training.querySelectorAll('button').find(el => el.textContent === '성장에 반영하기');
        assert.match(apply.className, /rn-btn--primary rn-btn--lg/);
        assert.ok(training.textContent.includes(TRACK.growthReady));
        assert.equal(saved.runs[0].applied, false);
        assert.ok(training.textContent.indexOf(apply.textContent) < training.textContent.indexOf(record.title));
      } else assert.equal(container.children[0].children[1], actions);

      start.dispatchEvent(new Event('click'));
      await new Promise(setImmediate);
      const live = shell.children.find(el => el.className === 'j4-live');
      const controls = live.querySelectorAll('button');
      const pause = controls.find(el => el.textContent === '일시 정지');
      const resume = controls.find(el => el.textContent === '이어서 기록');
      const stop = controls.find(el => el.textContent === '종료');
      assert.ok(start.hidden && !pause.disabled && !stop.disabled && immersive && container.inert);

      controls.find(el => el.textContent === '작게 보기').click();
      assert.ok(!immersive && !container.inert);
      const banner = shell.children[0];
      assert.match(banner.textContent, /^기록 중 0:00:\d{2} · 돌아가기$/);
      banner.click();
      assert.ok(immersive && container.inert);

      accessibleClick(pause);
      assert.ok(resume.hidden);
      accessibleClick(pause);
      await new Promise(setImmediate);
      assert.ok(pause.hidden && !resume.hidden);
      resume.click();
      assert.ok(!pause.hidden && resume.hidden);
      accessibleClick(stop);
      assert.equal(stop.textContent, '종료');
      assert.ok(immersive);
      accessibleClick(stop);
      await new Promise(setImmediate);
      assert.ok(!start.hidden && !immersive && !container.inert);
    } finally {
      view.unmount();
    }
  }
});

test('웹 달리기의 기록 안내는 화면을 켜 둔 동안이며, 지난 기록의 워치 단추는 안내 창을 연다', t => {
  setupDom(t, false);
  const openSheet = t.mock.fn();
  for (const runs of [[], [record]]) {
    const container = new Element('main');
    const view = mount(container, { route: 'run', store: { get: key => key === 'runs' ? runs : undefined },
      ui: { ...ui, sheet: openSheet } });
    try {
      assert.ok(container.textContent.includes(TRACK.phoneHintWeb));
      assert.ok(!container.textContent.includes(TRACK.phoneHint));
      const more = container.querySelectorAll('details')[0];
      assert.equal(more.textContent.includes(TRACK.phoneHintWeb), Boolean(runs.length));
      const watch = container.querySelectorAll('button').find(el => el.textContent === TRACK.watchTitle);
      assert.equal(watch?.attributes['aria-haspopup'], runs.length ? 'dialog' : undefined);
      watch?.dispatchEvent(new Event('click'));
    } finally {
      view.unmount();
    }
  }
  assert.equal(openSheet.mock.callCount(), 1);
  assert.equal(openSheet.mock.calls[0].arguments[0].title, TRACK.watchTitle);
  const help = openSheet.mock.calls[0].arguments[0].body;
  assert.ok(help.every(el => el.tagName !== 'BUTTON'));
  assert.ok(help.some(el => el.textContent === '헬스 커넥트에서 달린 기록을 읽어 와요.'));
  assert.ok(help.some(el => el.textContent === '폰 앱에서 쓸 수 있어요.'));
  assert.ok(help.some(el => el.textContent === GALAXY_HINT));
});

test('저장된 기록 상세 맨 아래에서 확인을 거쳐 그 기록만 지울 수 있다', t => {
  setupDom(t, false);
  const container = new Element('main');
  const other = { ...record, id: 'other-run' };
  const data = { runs: [record, other] };
  const store = {
    get: key => data[key],
    set: (key, value) => { data[key] = value; },
  };
  const close = t.mock.fn();
  const openSheet = t.mock.fn(() => close);
  const navigate = t.mock.fn();
  const toast = t.mock.fn();
  const view = mount(container, { route: 'run', params: { runId: record.id }, store,
    ui: { ...ui, sheet: openSheet }, navigate, toast });
  t.after(() => view.unmount());
  const remove = container.querySelectorAll('button').at(-1);
  assert.equal(remove.textContent, '이 기록 지우기');
  assert.equal(remove.className, 'rn-btn rn-btn--sm');
  remove.click();
  assert.deepEqual(data.runs, [record, other]);
  const confirm = openSheet.mock.calls[0].arguments[0];
  confirm.actions.find(action => action.label === '지우기').onclick();
  assert.deepEqual(data.runs, [other]);
  assert.equal(close.mock.callCount(), 1);
  assert.deepEqual(navigate.mock.calls[0].arguments, ['run', {}, { replace: true }]);
  assert.deepEqual(toast.mock.calls[0].arguments, ['기록을 지웠어요.']);
});

const GALAXY_HINT = '갤럭시 워치는 삼성 헬스 앱에서 헬스 커넥트 연결을 켜 두면 기록이 넘어와요.';

test('안드로이드 워치 단추는 가져오기를 시작하며 갤럭시 안내를 보여 주고, 아이폰에는 안내가 없다', async t => {
  setupDom(t, true);
  const available = t.mock.method(health, 'available', async () => ({ available: false }));
  for (const platform of ['android', 'ios']) {
    Capacitor.getPlatform = () => platform;
    const container = new Element('main');
    const view = mount(container, { route: 'run', store: { get: key => key === 'runs' ? [record] : undefined }, ui });
    try {
      const hint = container.querySelectorAll('p').find(el => el.textContent === GALAXY_HINT);
      assert.equal(hint?.hidden, platform === 'android' ? true : undefined);
      container.querySelectorAll('button').find(el => el.textContent === TRACK.watchTitle).click();
      assert.equal(hint?.hidden, platform === 'android' ? false : undefined);
      await new Promise(setImmediate);
    } finally {
      view.unmount();
    }
  }
  assert.equal(available.mock.callCount(), 2);
});

test('오늘과 지난 달리기의 요약을 반영 설명 앞에 표시하고, 기록 시간에는 단위를 붙인다', t => {
  setupDom(t, false);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T21:00:00+09:00') });
  for (const [startedAt, durationSec, date, time] of [
    ['2026-12-01T19:00:00+09:00', 1204, '오늘', '20분 4초'],
    [record.startedAt, 3724, '11월 29일', '1시간 2분'],
  ]) {
    const waiting = { ...record, startedAt, durationSec, distanceM: 3010, applied: false };
    const container = new Element('main');
    const view = mount(container, { route: 'run', params: { runId: waiting.id },
      store: { get: key => key === 'runs' ? [waiting] : undefined }, ui });
    try {
      const summary = `${date} 3.01km · ${time}`;
      const growth = container.querySelectorAll('div').find(el => el.className === 'j4-run-body j4-growth-ready');
      assert.deepEqual(growth.querySelectorAll('p').map(el => el.textContent).slice(0, 2), [summary, TRACK.growthReady]);
      const metrics = container.querySelectorAll('article').find(el => el.className === 'j4-record');
      assert.ok(metrics.querySelectorAll('div').some(el => el.className === 'rn-metric' && el.textContent === `시간${time}`));
    } finally {
      view.unmount();
    }
  }
});

test('기준용 기록의 카드와 결과 창은 성장 수치와 첫 기록 알림 없이 쓰임을 안내한다', async t => {
  setupDom(t, false);
  for (const past of [true, false]) {
    const run = { ...record, past, applied: false };
    const container = new Element('main');
    const applyRun = t.mock.fn(() => ({
      gains: { endurance: 0 }, capped: { past: true }, sweat: 0,
      notices: [{ level: 1, code: 'first-record' }],
    }));
    const view = mount(container, { route: 'run', params: { runId: run.id }, store: { get: key => key === 'runs' ? [run] : undefined }, ui, applyRun });
    try {
      const apply = container.querySelectorAll('button').find(el => el.textContent === '성장에 반영하기');
      if (past) {
        assert.equal(apply, undefined);
        assert.equal(applyRun.mock.callCount(), 0);
      } else {
        apply.click();
        await new Promise(setImmediate);
        const dialog = document.body.querySelector('dialog');
        assert.ok(dialog.textContent.includes(GROWTH.pastBaseline));
        assert.doesNotMatch(dialog.textContent, /능력치 합계|땀방울|첫 기록|\+0/);
      }
      assert.ok(container.textContent.includes(GROWTH.pastBaseline));
      assert.doesNotMatch(container.textContent, /능력치 합계|땀방울|첫 기록|\+0/);
    } finally {
      view.unmount();
    }
  }
});

test('첫 기록의 성장 창과 반영 전후 카드에서 기록과 인증을 찾을 수 있다', async t => {
  setupDom(t, false);
  const run = { ...record, distanceM: 3010, applied: false };
  const saved = { runs: [run] };
  const navigate = t.mock.fn();
  const openGifts = t.mock.fn();
  const pending = [{ kind: 'daily' }];
  const ctx = {
    route: 'run', params: { runId: run.id }, store: { get: key => saved[key] }, ui, navigate, openGifts,
    giftsUnseen: () => pending,
    giftCard: options => giftCard(ctx, options),
    applyRun: id => {
      assert.equal(id, run.id);
      run.applied = true;
      return { gains: { tempo: 1.1, cardio: 0.2 }, notices: [{ level: 1, code: 'first-record', key: 'first-record' }] };
    },
  };

  function verifyActions(container) {
    const buttons = container.querySelectorAll('button');
    const [main, below] = buttons.filter(el => el.textContent === '인증 만들기');
    const grow = buttons.find(el => el.textContent === '성장 화면으로');
    const receive = buttons.find(el => el.textContent === '선물 받기');
    assert.match(main.className, /rn-btn--primary rn-btn--lg rn-btn--block/);
    assert.doesNotMatch(below.className, /rn-btn--primary/);
    assert.doesNotMatch(grow.className, /rn-btn--primary/);
    assert.doesNotMatch(receive.className, /rn-btn--primary/);
    main.click();
    below.click();
    grow.click();
    receive.click();
    assert.deepEqual(navigate.mock.calls.slice(-3).map(call => call.arguments),
      [['share', { runId: run.id }], ['share', { runId: run.id }], ['growth']]);
    assert.equal(openGifts.mock.calls.at(-1).arguments[0], pending);
  }

  const container = new Element('main');
  const view = mount(container, ctx);
  try {
    const buttons = container.querySelectorAll('button');
    assert.equal(buttons.filter(el => el.textContent === '인증 만들기').length, 1);
    buttons.find(el => el.textContent === '성장에 반영하기').click();
    await new Promise(setImmediate);
    const dialog = document.body.querySelector('dialog');
    const [title, line] = dialog.children[0].children;
    assert.equal(title.textContent, '첫 기록 3.01km, 잘 달렸어요');
    assert.equal(line.textContent, '가장 많이 오른 능력치 · 지속력 +1.1');
    dialog.querySelectorAll('button').find(el => el.textContent === '닫기').click();
    verifyActions(container);
  } finally {
    view.unmount();
  }

  const reopened = mount(container, ctx);
  try { verifyActions(container); } finally { reopened.unmount(); }
});

test('기록 크게는 4:5로 열리고 페이스만 따로 기억하며 닫을 때 사진과 비율, 가리기를 복원한다', async t => {
  setupDom(t, false);
  const container = new Element('main');
  const saved = { runs: [record], settings: { shareStyle: { pace: false } } };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };
  const view = mount(container, { route: 'share', store, setImmersive() {} });
  try {
    const buttons = container.querySelectorAll('button');
    const tab = key => buttons.find(el => el.dataset.ratio === key);
    const proof = buttons.find(el => el.textContent === SHARE.chips.proof && !el.dataset.board);
    const photoChip = buttons.find(el => el.dataset.board === 'photo');
    const pace = buttons.find(el => el.dataset.number === 'pace');
    const inputs = container.querySelectorAll('input');
    const photoInput = inputs.find(el => el.attributes.type === 'file');
    photoInput.files = [new File([], '견본.png')];
    photoInput.dispatchEvent(new Event('change'));
    await new Promise(setImmediate);
    assert.equal(photoChip.attributes['aria-pressed'], 'true');
    const hideEnds = inputs.find(el => el.attributes.role === 'switch' && el.checked);
    hideEnds.checked = false;
    tab('square').click();
    assert.equal(tab('square').attributes['aria-selected'], 'true');
    assert.equal(pace.attributes['aria-pressed'], 'false');
    proof.click();
    assert.equal(tab('feed').attributes['aria-selected'], 'true');
    assert.equal(container.querySelectorAll('canvas')[0].style['--j4-ratio'], .8);
    assert.equal(proof.attributes['aria-pressed'], 'true');
    assert.equal(pace.attributes['aria-pressed'], 'true');
    pace.click();
    assert.deepEqual(saved.settings.shareStyle, { pace: false, proofPace: false });
    tab('story').click();
    assert.equal(tab('story').attributes['aria-selected'], 'true');
    proof.click();
    assert.equal(tab('square').attributes['aria-selected'], 'true');
    assert.equal(photoChip.attributes['aria-pressed'], 'true');
    assert.equal(container.querySelectorAll('canvas')[0].style['--j4-ratio'], 1);
    assert.equal(hideEnds.checked, false);
    assert.equal(pace.attributes['aria-pressed'], 'false');
    proof.click();
    assert.equal(tab('feed').attributes['aria-selected'], 'true');
    assert.equal(pace.attributes['aria-pressed'], 'false');
    proof.click();
    buttons.find(el => el.textContent === SHARE.removePhoto).click();
  } finally {
    view.unmount();
  }
});

test('300m가 되지 않는 길은 판을 바꾸지 않고 흐린 단추를 누르면 까닭을 표시한다', t => {
  setupDom(t, false);
  const container = new Element('main');
  const short = { ...record, route: [{ lat: 37.5, lon: 126.9 }, { lat: 37.5025, lon: 126.9 }] };
  const store = { get: key => key === 'runs' ? [short] : key === 'settings' ? { shareStyle: { template: 'diary' } } : undefined };
  const view = mount(container, { route: 'share', store, setImmersive() {} });
  try {
    const buttons = container.querySelectorAll('button');
    const route = buttons.find(el => el.dataset.template === 'route');
    const passing = buttons.find(el => el.dataset.template === 'passing');
    const notice = container.querySelectorAll('p').find(el => el.textContent === SHARE.routeUnavailable);
    assert(!buttons.some(el => el.dataset.template === 'diary'));
    assert.equal(route.attributes['aria-disabled'], 'true');
    assert.equal(notice.hidden, true);
    route.click();
    assert.equal(notice.hidden, false);
    assert.equal(route.attributes['aria-pressed'], 'false');
    assert.equal(passing.attributes['aria-pressed'], 'true');
  } finally {
    view.unmount();
  }
});

function mockDrawing(t) {
  const nothing = () => {};
  t.mock.method(Element.prototype, 'getContext', () => new Proxy({
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: nothing }),
    createRadialGradient: () => ({ addColorStop: nothing }),
    measureText: text => ({ width: text.length * 17, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 3 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
  }, { get: (target, key) => target[key] ?? nothing }));
}

test('미리보기는 가로 쓸기만 판을 넘기고, 판 목록·기억·제목 추천을 함께 갱신한다', async t => {
  setupDom(t, false);
  mockDrawing(t);
  const friday = { ...record, id: '넘기기', startedAt: '2026-11-27T19:00:00+09:00' };
  const anotherFriday = { ...friday, id: '다음 금요일', startedAt: '2026-11-20T18:00:00+09:00' };
  const wednesday = { ...friday, id: '수요일', startedAt: '2026-11-25T19:00:00+09:00' };
  const saved = { runs: [anotherFriday, wednesday, friday], settings: { shareStyle: { runnerSize: 'small' } }, character: { stage: 1 } };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };
  const runner = { width: 37, height: 100 };
  const open = id => {
    const container = new Element('main');
    const view = mount(container, { route: 'share', params: { runId: id }, store, setImmersive() {},
      character: { image: async () => runner } });
    const buttons = container.querySelectorAll('button');
    const chip = key => buttons.find(item => item.dataset.template === key);
    const board = key => buttons.find(item => item.dataset.board === key);
    const canvas = container.querySelectorAll('canvas')[0];
    return { view, buttons, chip, board, canvas, container };
  };
  const first = open(friday.id);
  try {
    const { chip, board, canvas, container, buttons } = first;
    const send = (type, clientX, clientY, pointerId = 1) => {
      canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }));
    };
    const swipe = (x, y, endX, endY) => {
      send('pointerdown', x, y);
      send('pointerup', endX, endY);
    };
    assert.equal(board('route').hidden, true);
    assert.equal(board('then-now').hidden, false);
    assert.equal(board('passing').getAttribute('aria-pressed'), 'true');
    swipe(240, 40, 210, 220);
    swipe(240, 40, 221, 40);
    assert.equal(chip('passing').attributes['aria-pressed'], 'true');
    swipe(240, 40, 90, 41);
    assert.equal(chip('week').attributes['aria-pressed'], 'true');
    assert.equal(board('week').getAttribute('aria-pressed'), 'true');
    assert.equal(saved.settings.shareStyle.template, 'week');
    board('passing').click();
    assert.equal(board('passing').getAttribute('aria-pressed'), 'true');

    await new Promise(setImmediate);
    const hit = container.querySelectorAll('div').find(item => item.className === 'j4-preview-drag');
    assert.equal(hit.hidden, false);
    const x = (parseFloat(hit.style.left) + parseFloat(hit.style.width) / 2) * 2.7;
    const y = (parseFloat(hit.style.top) + parseFloat(hit.style.height) / 2) * 4.8;
    const size = key => buttons.find(item => item.textContent === SHARE.runnerSizes[key]);
    assert.equal(size('small').hidden, true);
    assert.equal(size('large').attributes['aria-pressed'], 'true');
    swipe(x, y, x, y);
    assert.equal(size('none').attributes['aria-pressed'], 'true');
    assert.equal(saved.settings.shareStyle.passingRunnerSize, 'none');
    swipe(x, y, x, y);
    assert.equal(size('large').attributes['aria-pressed'], 'true');
    assert.equal(saved.settings.shareStyle.passingRunnerSize, 'large');
    swipe(x, y, x - 120, y);
    assert.equal(chip('passing').attributes['aria-pressed'], 'true');
    const title = container.querySelectorAll('input').find(item => item.id === 'j4-share-title');
    assert.equal(title.placeholder, '금요일 저녁런 3k');
    buttons.find(item => item.textContent === '오늘 길 좋았다').click();
    assert.equal(title.value, '오늘 길 좋았다');
    swipe(240, 40, 90, 41);
  } finally {
    first.view.unmount();
  }
  for (const [record, firstSuggestion] of [[anotherFriday, '오늘 길 좋았다'], [wednesday, '퇴근런']]) {
    const { view, container, chip } = open(record.id);
    try {
      const choices = container.querySelectorAll('div').find(item => item.attributes['aria-label'] === SHARE.suggestionsLabel);
      assert.equal(choices.children[0].textContent, firstSuggestion);
      assert.equal(chip('week').attributes['aria-pressed'], 'true');
    } finally {
      view.unmount();
    }
  }
});

test('주소로 판을 열며 고를 수 없는 판은 오늘 기록으로 열고 판이 하나면 칸을 숨긴다', async t => {
  setupDom(t, false);
  const saved = historySample();
  const last = saved.runs.at(-1);
  const route = [{ lat: 37.5, lon: 126.9 }, { lat: 37.54, lon: 126.94 }];
  last.route = route;
  saved.settings = { shareStyle: { template: 'week' }, shareSuggest: false };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };

  for (const [board, selected, single] of [
    ['passing', 'passing'], ['route', 'route'], ['week', 'week'], ['month', 'month'], ['stack', 'then-now'],
    ['잘못된 값', 'passing'], ['route', 'passing', true], ['month', 'passing', true], ['stack', 'passing', true],
    [undefined, 'week'],
  ]) {
    const runId = single ? 'sample-board' : last.id;
    if (single) saved.runs = [{ ...last, id: runId, source: 'sample', route: null }];
    else saved.runs = historySample().runs.map(run => run.id === last.id ? last : run);
    const container = new Element('main');
    const view = mount(container, { route: 'share', params: { runId, board }, store, setImmersive() {} });
    try {
      const rail = container.querySelectorAll('div').find(el => el.getAttribute('aria-label') === SHARE.boardLabel);
      assert.equal(rail.hidden, Boolean(single));
      const active = rail.children.find(el => el.getAttribute('aria-pressed') === 'true');
      assert.equal(active.dataset.board, selected);
      assert.equal(active.textContent, SHARE.chips[selected]);
      assert.equal(active.hidden, false);
      assert.equal(saved.settings.shareStyle.template, 'week');
    } finally {
      view.unmount();
    }
  }
});

test('인증 닫기는 연 화면으로 돌아가고 주소에서 바로 열었을 때는 닫은 주소를 바꾼다', t => {
  setupDom(t, false);
  for (const [from, label] of [['records', SHARE.closeRecords], ['run', SHARE.closeRun], [null, SHARE.closeRun], ['주소-기록', SHARE.closeRecords]]) {
    const hash = '#/share?runId=past-run';
    const browser = new EventTarget();
    const entries = [{ hash: from === null || from === '주소-기록' ? hash : '#/home' }];
    let index = 0;
    browser.location = { get hash() { return entries[index].hash; } };
    browser.history = {
      get state() { return entries[index].state; },
      replaceState(state, _, hash) { entries[index] = { hash, state }; },
      pushState(state, _, hash) { entries.splice(++index, Infinity, { hash, state }); },
      back() { index--; browser.dispatchEvent(new Event('popstate')); },
    };
    let layer = null;
    const nav = installNavigation({ browser, web: true, render() {}, layer: () => layer });
    if (from === 'records' || from === 'run') {
      nav.navigate('#/' + from, { tab: from });
      if (from === 'records') {
        layer = {};
        nav.syncLayer();
      }
      nav.navigate(hash);
      layer = null;
    }
    const container = new Element('main');
    const view = mount(container, {
      route: 'share', params: { from: from === '주소-기록' ? 'records' : undefined }, previousHash: nav.previousHash(),
      navigate: (route, params, options) => nav.navigate('#/' + route + (params.runId ? '?runId=' + params.runId : ''), options),
      back: nav.back, store: { get: key => key === 'runs' ? [record] : undefined }, setImmersive() {},
    });
    try {
      container.querySelectorAll('button').find(el => el.getAttribute('aria-label') === label).click();
      assert.equal(browser.location.hash, from === 'records' || from === '주소-기록' ? '#/records'
        : from === 'run' ? '#/run' : '#/run?runId=past-run');
      nav.back();
      assert.equal(browser.location.hash, '#/home');
    } finally {
      view.unmount();
    }
  }
});

test('웹 저장은 권한 창 없이 버튼을 잠그고 같은 파일을 공유할 수 있는 알림을 낸다', { timeout: 3000 }, async t => {
  setupDom(t, false);
  mockDrawing(t);
  const previousFontFace = Object.getOwnPropertyDescriptor(globalThis, 'FontFace');
  Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: class { async load() { return this; } } });
  t.after(() => previousFontFace ? Object.defineProperty(globalThis, 'FontFace', previousFontFace) : delete globalThis.FontFace);
  document.fonts = { add() {} };
  const pngStarted = Promise.withResolvers();
  const pngDone = Promise.withResolvers();
  Object.defineProperty(Element.prototype, 'toBlob', { configurable: true, value: async callback => {
    pngStarted.resolve();
    callback(await pngDone.promise);
  } });
  t.after(() => delete Element.prototype.toBlob);
  const createUrl = t.mock.method(URL, 'createObjectURL');
  navigator.canShare = () => true;
  navigator.share = t.mock.fn(async () => {});
  const openSheet = t.mock.fn();
  const saved = { runs: [record], settings: { shareSuggest: false } };
  const container = new Element('main');
  const view = mount(container, { route: 'share', store: {
    get: key => saved[key], set: (key, value) => { saved[key] = value; },
  }, ui: { ...ui, sheet: openSheet }, setImmersive() {} });
  try {
    await new Promise(setImmediate);
    const save = container.querySelectorAll('button').find(el => el.textContent === '저장');
    assert.equal(save.disabled, false);
    save.click();
    assert.equal(save.textContent, SHARE.saving);
    assert.equal(save.disabled, true);
    await pngStarted.promise;
    assert.equal(save.textContent, SHARE.saving);
    assert.equal(openSheet.mock.callCount(), 0);
    assert.equal(document.body.querySelector('dialog'), null);
    pngDone.resolve(new Blob(['견본'], { type: 'image/png' }));
    await new Promise(setImmediate);
    const notice = container.querySelectorAll('div').find(el => el.className === 'j4-share-message');
    const [message, share] = notice.children;
    assert.equal(message.getAttribute('role'), 'status');
    assert.equal(message.textContent, SHARE.savedToDevice);
    assert.equal(share.textContent, '공유하기');
    assert.equal(share.hidden || share.disabled || save.disabled, false);
    const file = createUrl.mock.calls.at(-1).arguments[0];
    assert.equal(file.name, document.body.querySelector('a').getAttribute('download') ?? document.body.querySelector('a').download);
    share.click();
    await new Promise(setImmediate);
    assert.equal(navigator.share.mock.calls[0].arguments[0].files[0], file);
    assert.equal(openSheet.mock.callCount(), 0);
  } finally {
    pngDone.resolve(new Blob());
    view.unmount();
  }
});

test('러너 오류는 쌓인 기록에 그림이 없을 때만 보이고 정상 판에서는 글도 비운다', async t => {
  setupDom(t, false);
  const saved = historySample();
  const container = new Element('main');
  const view = mount(container, { route: 'share', params: { board: 'stack' },
    store: { get: key => saved[key], set: (key, value) => { saved[key] = value; } }, setImmersive() {} });
  try {
    await new Promise(setImmediate);
    const error = container.querySelectorAll('p').find(el => el.textContent === SHARE.stackRunnerError);
    assert.equal(error.hidden, false);
    container.querySelectorAll('button').find(el => el.dataset.board === 'passing').click();
    assert.equal(error.hidden, true);
    assert.equal(error.textContent, '');
    assert.equal(container.textContent.includes(SHARE.fontError), false);
  } finally {
    view.unmount();
  }
});

test('인증 화면에서 추천을 열고 끄며 두 번째 기록부터 쌓인 기록을 열 수 있다', t => {
  setupDom(t, false);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T19:00:00+09:00') });
  const saved = historySample();
  saved.settings = { hideRouteEnds: true, shareSuggestionsSeen: { month: ['2026-10'] } };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };
  const open = (run, verify) => {
    const container = new Element('main');
    const view = mount(container, { route: 'share', params: { runId: run.id }, store, setImmersive() {} });
    try {
      const buttons = container.querySelectorAll('button');
      const chip = template => buttons.find(item => item.dataset.template === template);
      verify(container, buttons, chip);
    } finally {
      view.unmount();
    }
  };
  const last = saved.runs.at(-1);
  last.applied = false;
  open(last, (container, buttons, chip) => {
    const offer = buttons.find(item => item.textContent === SHARE.weekSuggestion);
    assert.equal(offer.hidden, false);
    offer.click();
    assert.equal(chip('week').attributes['aria-pressed'], 'true');
    assert.equal(offer.hidden, true);
    assert.equal(container.querySelectorAll('canvas')[0].style['--j4-ratio'], 9 / 16);
    chip('then-now').click();
    assert.equal(chip('then-now').attributes['aria-pressed'], 'true');
    assert.equal(buttons.find(item => item.textContent === SHARE.runnerSizes.large).attributes['aria-pressed'], 'true');
    assert(!buttons.some(item => ['처음 모습', '바로 앞 단계'].includes(item.textContent)));
    const more = container.querySelectorAll('details')[0];
    const off = more.querySelectorAll('label').find(item => item.textContent === SHARE.suggestOff);
    const input = off.querySelectorAll('input')[0];
    input.checked = true;
    input.dispatchEvent(new Event('change'));
    assert.equal(saved.settings.shareSuggest, false);
    assert.equal(saved.settings.hideRouteEnds, true);
    assert.equal(saved.certs, undefined);
  });
  open(last, (_container, buttons) => assert(!buttons.some(item => item.textContent === SHARE.weekSuggestion)));
  open(saved.runs[0], (container, _buttons, chip) => {
    const stack = chip('then-now');
    assert.equal(stack.hidden, true);
    assert.equal(stack.attributes['aria-disabled'], 'true');
    assert(container.textContent.includes(SHARE.stackUnavailable));
    stack.click();
    assert.equal(stack.attributes['aria-pressed'], 'false');
  });
  saved.appearance = { lockStage: 2 };
  open(saved.runs[1], (_container, _buttons, chip) => {
    assert.notEqual(chip('then-now').attributes['aria-disabled'], 'true');
    chip('then-now').click();
    assert.equal(chip('then-now').attributes['aria-pressed'], 'true');
  });
  const sample = { ...last, id: 'sample-인증', source: 'sample', startedAt: '2026-09-27T18:00:00+09:00' };
  saved.runs.push(sample);
  saved.settings.shareStyle = { template: 'week' };
  open(sample, (_container, _buttons, chip) => {
    assert.equal(chip('week').hidden, true);
    assert.equal(chip('month').hidden, true);
    assert.equal(chip('passing').attributes['aria-pressed'], 'true');
  });
});

test('월요일의 지난 주 결산은 그 주 마지막 기록의 길과 가리기를 쓴다', t => {
  setupDom(t, false);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T21:00:00+09:00') });
  const saved = historySample();
  saved.runs.at(-1).route = [{ lat: 37.5, lon: 126.9 }, { lat: 37.53, lon: 126.93 }];
  const monday = { ...record, id: '월요일 기록', startedAt: '2026-11-30T19:00:00+09:00' };
  saved.runs.push(monday);
  saved.settings = { hideRouteEnds: true, shareSuggestionsSeen: { month: ['2026-10', '2026-11'] } };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };
  const container = new Element('main');
  const view = mount(container, { route: 'share', params: { runId: monday.id }, store, setImmersive() {} });
  try {
    const buttons = container.querySelectorAll('button');
    const privacy = buttons.find(item => item.className === 'j4-privacy-link');
    const hideAll = container.querySelectorAll('label').find(item => item.textContent === '길 전체 가리기').querySelectorAll('input')[0];
    container.querySelectorAll('select')[0].value = '200';
    assert.equal(hideAll.disabled, true);
    buttons.find(item => item.textContent === SHARE.weekSuggestion).click();
    assert.match(privacy.textContent, /출발·도착 근처 \d+m/);
    assert.equal(hideAll.disabled, false);
    hideAll.checked = true;
    hideAll.dispatchEvent(new Event('change'));
    assert.match(privacy.textContent, /길 전체를 가렸어요/);
    buttons.find(item => item.dataset.template === 'passing').click();
    assert.equal(privacy.textContent, SHARE.privacy + ' ›');
    assert.equal(hideAll.disabled, true);
  } finally {
    view.unmount();
  }
});

test('인증에서 지난달 도장을 열고 두 색의 스티커에 마감한 달 이름을 붙여 저장한다', { timeout: 4000 }, async t => {
  setupDom(t, false);
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-02T20:00:00+09:00') });
  const previousFont = Object.getOwnPropertyDescriptor(globalThis, 'FontFace');
  Object.defineProperty(globalThis, 'FontFace', { configurable: true, value: class { async load() { return this; } } });
  t.after(() => previousFont ? Object.defineProperty(globalThis, 'FontFace', previousFont) : delete globalThis.FontFace);
  document.fonts = { add() {} };
  document.body = new Element('body');
  t.mock.method(document, 'createElement', tag => Object.assign(new Element(tag), {
    toBlob: done => done(new Blob(['한 달'], { type: 'image/png' })),
  }));
  const text = [];
  const nothing = () => {};
  t.mock.method(Element.prototype, 'getContext', () => new Proxy({
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: nothing }),
    measureText: value => ({ width: value.length * 14, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 3 }),
    fillText: value => text.push(value),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
  }, { get: (target, key) => target[key] ?? nothing }));
  let downloaded;
  t.mock.method(document.body, 'append', link => downloaded(link.download));

  const current = { ...record, id: '이번 달', startedAt: '2026-12-02T17:00:00+09:00' };
  const previous = { ...record, id: '지난달 마지막', startedAt: '2026-12-01T02:00:00Z', utcOffsetMinutes: -480 };
  const saved = { runs: [current, previous], settings: { permissionsAsked: { photo: 'informed' }, shareStyle: { template: 'month' } } };
  const store = { get: key => saved[key], set: (key, value) => { saved[key] = value; } };
  const container = new Element('main');
  const view = mount(container, { route: 'share', params: { runId: current.id }, store, setImmersive() {} });
  try {
    const buttons = container.querySelectorAll('button');
    const chips = buttons.filter(item => item.dataset.template);
    assert.deepEqual(chips.map(item => item.dataset.template), ['passing', 'route', 'week', 'month', 'then-now']);
    const offer = buttons.find(item => item.textContent === SHARE.monthSuggestion(11));
    assert.equal(offer.hidden, false);
    assert(text.includes('12월 · 1번'));
    text.length = 0;
    offer.click();
    assert.equal(offer.hidden, true);
    assert(text.includes('11월 · 1번'));
    assert(text.includes('km · 11.30'));
    assert.deepEqual(saved.settings.shareSuggestionsSeen.month, ['2026-11']);
    await new Promise(setImmediate);
    const save = buttons.find(item => item.textContent === '저장');
    const download = () => new Promise(resolve => {
      downloaded = resolve;
      save.click();
    });
    assert.match(await download(), /-한달-2026-11\.png$/);
    buttons.find(item => item.dataset.format === 'sticker').click();
    buttons.find(item => item.dataset.ratio === 'square').click();
    assert.match(await download(), /-한달-2026-11-스티커-흰\.png$/);
    buttons.find(item => item.dataset.tone === 'ink').click();
    assert.match(await download(), /-한달-2026-11-스티커-먹\.png$/);
    buttons.find(item => item.dataset.format === 'png').click();
    text.length = 0;
    chips.find(item => item.dataset.template === 'month').click();
    assert(text.includes('12월 · 1번'));
  } finally {
    view.unmount();
  }
});

test('짧은 직접 기록은 버리면 즉시 지우고, 저장하면 다음 앱 시작 또는 새 달리기까지 기기 파일을 남긴다', async t => {
  setupDom(t, false);
  t.mock.method(Element.prototype, 'getContext', function () {
    const gradient = { addColorStop() {} };
    return new Proxy({
      canvas: this, createLinearGradient: () => gradient, createRadialGradient: () => gradient,
      measureText: () => ({ width: 0 }),
    }, { get: (target, key) => target[key] ?? (() => {}) });
  });
  const { mount: mountShortRun } = await import('../index.js?short-run-test');
  const start = Date.parse('2026-12-02T07:00:00+09:00');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  let file;
  const discarded = [], opened = [];
  const api = {
    async recover() { return file ?? { exists: false }; },
    async start({ id, startedAt }) {
      if (file) throw new Error('unresolved');
      file = { exists: true, id, startedAt, startTs: Date.now(), state: 'running', serviceRunning: true, points: [], events: [] };
    },
    async drain({ from }) { return { points: file.points.slice(from), next: file.points.length, running: true }; },
    async stop() {
      Object.assign(file, { state: 'ended', serviceRunning: false, events: [{ type: 'end', ts: Date.now() }] });
    },
    async discard({ id }) {
      assert.equal(id, file.id);
      discarded.push(id);
      file = undefined;
    },
    async batteryStatus() { return { ignoring: true }; },
  };
  Object.assign(Capacitor, { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => api });
  const shell = new Element('div'), screen = new Element('main');
  shell.append(screen);
  screen.parentNode = shell;
  document.getElementById = id => id === 'screen' ? screen : null;

  let webView = new Map();
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => webView.get(key) ?? null,
    setItem: (key, value) => webView.set(key, value),
    removeItem: key => webView.delete(key),
  } });
  t.after(() => storageDescriptor ? Object.defineProperty(globalThis, 'localStorage', storageDescriptor) : delete globalThis.localStorage);
  store.set('settings', { permissionsAsked: { route: 'granted' }, autoPause: false, mapPolicy: 'off' });
  store.set('runs', []);
  const ctx = { route: 'run', store, ui, navigate: (_, { runId }) => opened.push(runId) };
  const turn = () => new Promise(setImmediate);
  const buttonNamed = (name, root = screen) => root.querySelectorAll('button').find(el => el.textContent === name);
  let disk;
  let view = mountShortRun(screen, ctx);
  try {
    await turn();
    for (const [i, choice] of [TRACK.shortDiscard, TRACK.shortSave, TRACK.shortSave].entries()) {
      const time = start + i * 180_000;
      t.mock.timers.setTime(time);
      const previousFile = file;
      buttonNamed('달리기 시작').click();
      await turn();
      assert.equal(file.state, 'running');
      if (previousFile) assert.equal(discarded.at(-1), previousFile.id, '다음 달리기를 시작하기 전에 이전 파일 정리');
      const { id } = file;
      file.points = [0, 4, 8, 12].map((meters, j) => ({ lat: 18 + meters / 111_195, lon: -48, acc: 4, t: time + j * 1000 }));
      t.mock.timers.setTime(time + 72_000);
      const stop = shell.querySelectorAll('button').filter(el => el.textContent === LIVE_RUN.stop).at(-1);
      const activate = () => stop.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }));
      activate();
      activate();
      await turn();
      assert.match(screen.textContent, /기록이 아주 짧아요\(12m · 1분 12초\)\. 저장할까요\?/);
      assert.match(buttonNamed(TRACK.shortSave).className, /rn-btn--primary/);
      assert.doesNotMatch(buttonNamed(TRACK.shortDiscard).className, /rn-btn--primary/);
      assert.equal(store.get('runs').length, Math.max(0, i - 1));
      buttonNamed(choice).click();
      await turn();
      assert.equal(store.get('runs').length, i);
      if (i === 0) assert.equal(discarded.at(-1), id);
      else {
        assert.equal(file.id, id, 'localStorage 저장 직후에도 파일이 남는다');
        assert.equal(file.state, 'ended');
        assert.equal(store.get('runs').at(-1).id, id);
        if (i === 1) disk = new Map(webView);
        view.unmount();
        view = mountShortRun(screen, ctx);
        await turn();
        assert.equal(buttonNamed(TRACK.recoverSave), undefined);
        assert.equal(file.id, id, '같은 앱 실행 중 화면을 다시 열어도 파일을 지우지 않는다');
      }
    }
    assert.equal(opened.length, 2);
  } finally {
    view.unmount();
  }

  const lost = store.get('runs').at(-1);
  webView = disk;   // 마지막 WebView 쓰기보다 먼저 앱이 종료된 경우
  assert.equal(store.get('runs').length, 1);
  assert.equal((await recoverUnstoredTrack(store, undefined, { clearStored: true })).id, lost.id);
  const { mount: mountReopened } = await import('../index.js?reopened-track-test');
  const reopened = mountReopened(screen, ctx);
  try {
    await turn();
    buttonNamed(TRACK.recoverSave).click();
    await turn();
    assert.deepEqual(store.get('runs').map(run => run.id), opened.slice(0, 2));
    assert.equal(store.get('runs').at(-1).durationSec, 72);
    assert.equal(store.get('runs').at(-1).distanceM, lost.distanceM);
    assert.equal(store.get('runs').at(-1).applied, false);
    assert.equal(file.id, lost.id, '복구해서 다시 저장할 때도 파일을 남긴다');
  } finally {
    reopened.unmount();
  }

  // 이번에는 새 앱이 디스크에서 저장된 runs를 읽으므로 조용히 정리한다.
  webView = new Map(webView);
  assert.equal(await recoverUnstoredTrack(store, undefined, { clearStored: true }), null);
  assert.equal(file, undefined);
  assert.equal(store.get('runs').filter(run => run.id === lost.id).length, 1);

  const detail = mountShortRun(screen, { ...ctx, params: { runId: opened[0] } });
  try {
    assert.ok(screen.textContent.includes(TRACK.shortNoGrowth));
    assert.equal(buttonNamed('성장에 반영하기'), undefined);
    await turn();
  } finally {
    detail.unmount();
  }

  // 위치가 잡히지 않아도 시간만 기록하고 저장한 달리기는 복구할 수 있다.
  const startTs = start + 540_000;
  const startedAt = localIsoTime(startTs);
  const id = makeRunId('gps', startedAt);
  t.mock.timers.setTime(startTs + 75_000);
  file = { exists: true, id, startedAt, startTs, state: 'ended', points: [], events: [{ type: 'end', ts: Date.now() }] };
  const noRoute = mountReopened(screen, ctx);
  try {
    await turn();
    buttonNamed(TRACK.recoverSave).click();
    const saved = store.get('runs').find(run => run.id === id);
    assert.equal(saved?.durationSec, 75);
    assert.equal(saved.distanceM, 0);
  } finally {
    noRoute.unmount();
  }
});
