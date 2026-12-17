import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { mount } from '../../screens/onboarding.js';
import * as character from '../../character/index.js';
import * as catalog from '../catalog.js';
import * as labels from '../labels.js';
import * as onboardingLib from '../onboarding-data.js';
import * as ui from '../ui.js';
import { friends as FRIENDS } from '../../copy/friends.js';
import { look as LOOK } from '../../copy/look.js';

function node(tag) {
  return {
    tag, nodeType: 1, attrs: {}, children: [], dataset: {}, style: { setProperty() {} },
    events: {}, classList: { add() {}, remove() {}, toggle() {} }, ownText: '', disabled: false,
    get textContent() { return this.ownText; },
    set textContent(value) { this.ownText = value; this.children = []; },
    get childElementCount() { return this.children.length; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(key, value) {
      this.attrs[key] = value;
      if (key === 'id') this.id = value;
      if (key === 'value') this.value = value;
      if (key === 'data-build') this.dataset.build = value;
    },
    removeAttribute(key) { delete this.attrs[key]; },
    addEventListener(type, listener) { this.events[type] = listener; },
    querySelector(selector) { return [...walk(this)].find(el => el.className?.split(' ').includes(selector.slice(1))); },
    click() { if (!this.disabled) this.events.click?.({ currentTarget: this }); },
    focus() { this.focused = true; },
  };
}

function* walk(el) {
  yield el;
  for (const child of el.children ?? []) yield* walk(child);
}

const text = el => (typeof el === 'string' ? el : el.textContent + el.children.map(text).join(''));
const pageWith = { name: '저녁러너', birthDate: '1995-01-02' };

function setup(t, seed = {}, params = {}) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: node, createTextNode: value => value, head: node('head'), querySelectorAll: () => [],
  };
  t.after(() => { globalThis.document = previous; });
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-02T03:00:00Z') });
  const state = structuredClone(seed);
  const store = {
    get: key => structuredClone(state[key]),
    set(key, value) { state[key] = structuredClone(value); },
  };
  const container = node('main');
  const route = [];
  const preview = [];
  const images = [];
  let renderCount = 0;
  const ctx = {
    store, labels, catalog, onboardingLib, params, engine: {},
    ui: { ...ui, loadCss() {}, slotBox: () => node('button') },
    navigate: name => route.push(name),
    character: {
      ...character,
      render(target, data) {
        renderCount++;
        preview.push(structuredClone(data));
        return {
          update(value) { preview.push(structuredClone(value)); return Promise.resolve(); },
          destroy() {},
        };
      },
      async image(data, pose, { size }) {
        images.push({ ...structuredClone(data), size });
        return node('canvas');
      },
    },
  };
  let screen;
  function remount() { screen?.unmount(); screen = mount(container, ctx); }
  remount();
  t.after(() => screen.unmount());

  function find(match, root = container) {
    const found = [...walk(root)].find(match);
    assert.ok(found, String(match));
    return found;
  }
  const byRole = role => find(el => el.attrs?.role === role);
  const heading = () => text(find(el => el.tag === 'h1'));
  const buttons = root => [...walk(root)].filter(el => el.tag === 'button');
  const choice = name => find(el => el.tag === 'button' && (el.attrs['aria-label'] ?? text(el)) === name);
  const tab = name => find(el => el.attrs?.role === 'tab' && (name == null ? el.attrs['aria-selected'] === 'true' : text(el) === name));
  const progress = (current, total) => {
    const dots = byRole('img');
    assert.equal(dots.attrs['aria-label'], '전체 ' + total + '단계 중 ' + current + '단계');
    assert.equal(dots.children.length, total);
    assert.deepEqual(dots.children.map((dot, i) => dot.attrs['data-current'] ? i + 1 : null).filter(Boolean), [current]);
  };
  const tap = name => { t.mock.timers.tick(301); choice(name).click(); };
  const submitName = ({ name, birthDate } = pageWith) => {
    const form = find(el => el.tag === 'form');
    const input = find(el => el.tag === 'input', form);
    input.value = name;
    const [year, month, day] = birthDate.split('-').map(Number);
    [...walk(form)].filter(el => el.tag === 'select').forEach((el, i) => { el.value = [year, month, day][i]; });
    t.mock.timers.tick(301);
    form.events.submit({ preventDefault() {} });
  };
  return { store, route, preview, images, get renderCount() { return renderCount; },
    byRole, heading, choice, tab, progress, tap, submitName, remount, buttons };
}

test('처음 설정은 소개부터 첫 선물까지 10화면이고 소개만 건너뛸 수 있다', t => {
  const page = setup(t);
  page.progress(1, 10);
  assert.equal(page.choice('뒤로 가기').disabled, true);
  page.tap('다음');
  page.progress(2, 10);
  page.tap('다음');
  page.progress(3, 10);
  page.tap('소개 건너뛰기');
  page.progress(4, 10);
  page.tap('뒤로 가기');
  page.progress(3, 10);
  page.tap('캐릭터 만들기');
  page.submitName();
  for (let i = 0; i < 3; i++) {
    assert.equal(page.heading(), onboardingLib.QUESTIONS[i].title);
    page.progress(5 + i, 10);
    page.tap('다음');
  }
  assert.equal(page.heading(), '캐릭터 만들기');
  page.progress(8, 10);
  assert.deepEqual(page.buttons(page.byRole('tablist')).map(text), ['체격', '체형', '러너', '머리색', '키']);
  page.tap('머리색');
  page.tap('다음');
  assert.equal(text(page.tab()), '체격');
  assert.equal(page.tab().focused, true);
  assert.equal(text(page.byRole('status')), '체격을 골라 주세요');
  assert.ok(page.buttons(page.byRole('tabpanel')).every(btn => btn.attrs['aria-pressed'] === 'false'));
  page.tap('남성형');
  page.tap('다음');
  assert.equal(text(page.tab()), '체형');
  assert.equal(page.tab().focused, true);
  assert.equal(text(page.byRole('status')), '체형을 골라 주세요');
  assert.deepEqual(page.buttons(page.byRole('tabpanel')).map(btn => [btn.attrs['aria-label'], btn.attrs['aria-pressed']]),
    [['체형 선택 1', 'false'], ['체형 선택 2', 'false']]);
  assert.doesNotMatch(text(page.byRole('tabpanel')), /체형 선택|추천/);
  page.tap('체형 선택 2');
  assert.equal(text(page.byRole('status')), '');
  page.tap('다음');
  page.progress(9, 10);
  assert.equal(page.heading(), '헬스 커넥트 연결');
  assert.ok(page.choice('개인정보 처리방침'));
  assert.ok(page.choice('이용약관'));
  page.tap('뒤로 가기');
  page.progress(8, 10);
  assert.equal(page.choice('체형 선택 2').attrs['aria-pressed'], 'true');
  page.tap('다음');
  page.tap('연결하지 않고 시작하기');
  page.progress(10, 10);
  assert.equal(page.heading(), '첫 선물');
  assert.equal(page.store.get('onboardingDraft'), undefined);
  assert.deepEqual(page.store.get('character'), {
    id: 'me', name: pageWith.name, bodyType: 'slim', height: 'mid', stage: 1, outfit: 'basic',
    look: { hair: 'short-up', hairColor: 'black', face: 'f2', skin: 's2', eyewear: null, beard: null, build: 'a', person: 'slim-short-up' },
    equipped: { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband', medal: null, tattoo: null, charm: null, pet: null },
  });
  assert.equal(page.store.get('profile').onboarding.bodyPick, 'slim');
});

test('탭을 넘겨도 미리보기는 유지되고 체격·체형에 맞춰 그림과 러너가 바뀐다', async t => {
  const page = setup(t, { onboardingDraft: { ...pageWith, stepId: 'character' } });
  const pane = page.byRole('tabpanel');
  assert.deepEqual(page.buttons(pane).map(btn => btn.attrs['aria-label']), ['남성형', '여성형']);
  await setImmediate();
  assert.deepEqual(page.images.map(image => [image.look.build, image.bodyType]), [
    ['a', 'round'], ['a', 'slim'], ['b', 'round'], ['b', 'slim'],
  ]);

  async function checkPictures(tab, build, bodyType) {
    await setImmediate();
    const before = page.images.length;
    page.tap(tab);
    await setImmediate();
    const pictures = page.images.slice(before).filter(image => image.size > 52);
    assert.equal(page.renderCount, 1);
    const people = bodyType ? character.runnersOf(bodyType, build) : ['round', 'slim'].map(body => character.nearestPerson(body, page.preview.at(-1).look.hair, build));
    assert.deepEqual(pictures.slice(0, people.length).map(image => image.look.person), people.map(person => person.id));
    if (bodyType) assert.equal(page.buttons(pane).length, people.length);
  }

  page.tap('남성형');
  await checkPictures('체형', 'a');
  page.tap('체형 선택 1');
  await checkPictures('러너', 'a', 'round');
  assert.ok(text(pane).includes(LOOK.photoSoon));
  page.tap('체격');
  page.tap('여성형');
  assert.equal(page.preview.at(-1).look.build, 'b');
  await checkPictures('러너', 'b', 'round');
  await checkPictures('체형', 'b');
  page.tap('체형 선택 2');
  assert.equal(page.preview.at(-1).bodyType, 'slim');
  await checkPictures('러너', 'b', 'slim');
  page.tap('러너 4');
  assert.equal(page.preview.at(-1).look.person, character.runnersOf('slim', 'b')[3].id);
  page.tab().events.keydown({ key: 'ArrowRight', preventDefault() {} });
  assert.equal(text(page.tab()), '머리색');
  for (const key of ['hairColor', 'skin', 'eyewear']) {
    const option = character.options[key].find(choice => choice.id !== page.preview.at(-1).look[key]);
    page.tap(option.name);
    assert.equal(page.preview.at(-1).look[key], option.id);
  }
  page.tap('키');
  assert.match(text(pane), /키는 그림에만 반영돼요/);
  page.tap(character.options.height[0].name);
  assert.equal(page.preview.at(-1).height, character.options.height[0].id);
  const draft = page.store.get('onboardingDraft');
  assert.equal(draft.characterTab, 'height');
  assert.equal(draft.bodyChosen, true);
  page.remount();
  assert.equal(text(page.tab()), '키');
  assert.equal(page.choice(character.options.height[0].name).attrs['aria-pressed'], 'true');
  assert.deepEqual(page.preview.at(-1).look, draft.look);
  page.tap('다음');
  page.tap('연결하지 않고 시작하기');
  const saved = page.store.get('character');
  assert.deepEqual(saved.look, draft.look);
  assert.equal(saved.height, draft.height);
  await setImmediate();
});

test('옛 체형 단계는 직접 고르게 하고, 이미 통과한 러너 단계는 그 선택을 복원한다', t => {
  const page = setup(t, { onboardingDraft: { ...pageWith, stepId: 'body', bodyType: 'round', look: { build: 'b' } } });
  assert.equal(text(page.tab()), '체형');
  assert.equal(page.choice('체형 선택 1').attrs['aria-pressed'], 'false');
  page.tap('다음');
  assert.equal(text(page.byRole('status')), '체형을 골라 주세요');
  page.store.set('onboardingDraft', { ...pageWith, stepId: 'look-0', bodyType: 'slim', look: { build: 'b', hair: 'bob' } });
  page.remount();
  assert.equal(text(page.tab()), '러너');
  assert.equal(page.preview.at(-1).look.person, 'f-slim-bob');
  page.tap('다음');
  assert.equal(page.heading(), '헬스 커넥트 연결');
});

test('만 14세 미만은 캐릭터 화면 뒤 헬스 커넥트 대신 마무리로 간다', t => {
  const page = setup(t, { onboardingDraft: { stepId: 'name' } });
  page.submitName({ name: '어린 러너', birthDate: '2015-02-01' });
  for (let i = 0; i < 3; i++) page.tap('다음');
  page.tap('여성형');
  page.tap('다음');
  page.tap('체형 선택 1');
  page.tap('다음');
  page.progress(9, 10);
  assert.equal(page.heading(), FRIENDS.underTitle);
  assert.equal(page.store.get('onboardingDraft').stepId, 'end');
  page.remount();
  assert.equal(page.heading(), FRIENDS.underTitle);
  page.tap('시작하기');
  page.progress(10, 10);
});

test('다시 만들기는 같은 탭 화면에서 시작하고 이름 확인 뒤 설정으로 돌아온다', t => {
  const previous = { id: 'me', name: pageWith.name, stage: 4, bodyType: 'round', height: 'mid',
    look: { ...character.lookForPerson('round-dandy'), hairColor: 'black', skin: 's2', eyewear: null },
    equipped: { shoes: 'shoes-2' }, outfit: 'dawn' };
  const page = setup(t, {
    app: { onboarded: true }, character: previous, profile: { birthDate: pageWith.birthDate },
    inventory: [{ id: 'shoes-2' }], body: { stage: 4 },
  }, { redo: '1' });

  page.progress(1, 2);
  assert.equal(page.heading(), '캐릭터 다시 만들기');
  assert.equal(page.choice('남성형').attrs['aria-pressed'], 'true');
  page.tap('뒤로 가기');
  assert.deepEqual(page.route, ['settings']);
  page.tap('여성형');
  page.tap('다음');
  page.progress(2, 2);
  assert.equal(page.heading(), '이름');
  page.tap('뒤로 가기');
  assert.equal(page.choice('여성형').attrs['aria-pressed'], 'true');
  page.tap('다음');
  page.submitName({ ...pageWith, name: '새벽러너' });
  assert.deepEqual(page.route, ['settings', 'settings']);
  const saved = page.store.get('character');
  assert.deepEqual(saved, { ...previous, name: '새벽러너', look: { ...page.preview.at(-1).look } });
  assert.equal(saved.look.build, 'b');
  assert.equal(saved.look.person, 'f-round-bob');
  assert.deepEqual(page.store.get('inventory'), [{ id: 'shoes-2' }]);
  assert.deepEqual(page.store.get('body'), { stage: 4 });
  assert.equal(page.store.get('onboardingDraft'), undefined);
});
