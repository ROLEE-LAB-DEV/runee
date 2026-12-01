import test from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../index.js';
import { track as TRACK } from '../../copy/track.js';
import { SHARE } from '../../copy/share.js';
import { historySample } from '../../../tools/share-lab/render.mjs';
import * as ui from '../../core/ui.js';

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
  classList = { add() {} };
  captures = new Set();

  get textContent() { return this.children.map(child => child.textContent).join(''); }
  set textContent(text) { this.replaceChildren({ textContent: text }); }
  append(...children) { this.children.push(...children); }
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
  click() { this.dispatchEvent(new Event('click')); }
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

test('달리기 탭은 제목과 뒤로 가기를 한 번 표시하고, 저장 직후에는 성장 반영을 먼저 보여 준다', async t => {
  setupDom(t, true);

  for (const runs of [[], [record], [{ ...record, applied: false }]]) {
    const container = new Element('main');
    const saved = { app: { onboarded: true }, settings: { permissionsAsked: { route: 'granted' } }, runs };
    const view = mount(container, { route: 'run', params: runs[0]?.applied === false ? { runId: record.id } : {}, store: { get: key => saved[key] }, ui });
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
      assert.equal(more.querySelectorAll('input').length, 1);
      assert.equal(more.textContent.includes(TRACK.phoneHint), Boolean(runs.length));
      assert.ok(actions.textContent.includes(TRACK.phoneHint) && !actions.textContent.includes(TRACK.phoneHintWeb));
      if (runs.length) {
        const secondary = actions.children.find(el => el.className === 'j4-run-secondary');
        assert.deepEqual(secondary.children, [watch, more]);
        assert.ok(container.querySelectorAll('h2').some(el => el.textContent === '오늘의 훈련'));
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
      const pause = buttons.find(el => el.textContent === '일시 정지');
      const stop = buttons.find(el => el.textContent === '종료');
      assert.ok(start.hidden && !pause.disabled && !stop.disabled);
      pause.dispatchEvent(new Event('click'));
      await new Promise(setImmediate);
      assert.equal(pause.textContent, '이어서 기록');
      stop.dispatchEvent(new Event('click'));
      assert.equal(stop.textContent, '한 번 더 누르면 끝내요');
      stop.dispatchEvent(new Event('click'));
      await new Promise(setImmediate);
      assert.equal(start.hidden, false);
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
  assert.ok(openSheet.mock.calls[0].arguments[0].body.every(el => el.tagName !== 'BUTTON'));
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
    const proof = buttons.find(el => el.textContent === SHARE.chips.proof && !el.dataset.template);
    const photoChip = buttons.find(el => el.attributes['aria-label'] === '사진 락업');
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

test('미리보기는 가로 쓸기만 판을 넘기고, 판 목록·기억·제목 추천을 함께 갱신한다', async t => {
  setupDom(t, false);
  const nothing = () => {};
  t.mock.method(Element.prototype, 'getContext', () => new Proxy({
    globalAlpha: 1,
    createLinearGradient: () => ({ addColorStop: nothing }),
    createRadialGradient: () => ({ addColorStop: nothing }),
    measureText: text => ({ width: text.length * 17, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 3 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
  }, { get: (target, key) => target[key] ?? nothing }));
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
    const dot = name => buttons.find(item => item.attributes['aria-label'] === name && !item.textContent);
    const canvas = container.querySelectorAll('canvas')[0];
    return { view, buttons, chip, dot, canvas, container };
  };
  const first = open(friday.id);
  try {
    const { chip, dot, canvas, container, buttons } = first;
    const send = (type, clientX, clientY, pointerId = 1) => {
      canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }));
    };
    const swipe = (x, y, endX, endY) => {
      send('pointerdown', x, y);
      send('pointerup', endX, endY);
    };
    assert.equal(dot(SHARE.chips.route).hidden, true);
    assert.equal(dot(SHARE.chips['then-now']).hidden, false);
    assert.equal(dot(SHARE.chips.passing).attributes['aria-pressed'], 'true');
    swipe(240, 40, 210, 220);
    swipe(240, 40, 221, 40);
    assert.equal(chip('passing').attributes['aria-pressed'], 'true');
    swipe(240, 40, 90, 41);
    assert.equal(chip('week').attributes['aria-pressed'], 'true');
    assert.equal(dot(SHARE.chips.week).attributes['aria-pressed'], 'true');
    assert.equal(saved.settings.shareStyle.template, 'week');
    chip('passing').click();
    assert.equal(dot(SHARE.chips.passing).attributes['aria-pressed'], 'true');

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
  t.mock.method(document.body, 'append', link => downloaded(link.attributes.download));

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
