import test from 'node:test';
import assert from 'node:assert/strict';
import { mount as mountRecords } from '../../screens/records.js';
import { mount as mountHome } from '../../screens/home.js';
import { mount as mountGrowth } from '../../screens/growth.js';
import { mount as mountGoals } from '../../screens/goals.js';
import { BADGE_COLLECTION, badgeCollection } from '../../../engine/lib/medal.js';
import * as catalog from '../catalog.js';
import * as goalsLib from '../goals.js';
import * as labels from '../labels.js';

function h(tag, attrs, ...children) {
  const el = {
    tag, attrs, dataset: {}, style: { setProperty() {} },
    setAttribute(key, value) { this.attrs[key] = value; },
    focus() {},
    closest() { return { addEventListener() {} }; },
    querySelector() { return null; },
    replaceChildren(...kids) { this.kids = kids; },
  };
  el.replaceChildren(...children.flat().filter(kid => kid != null && kid !== false));
  return el;
}

const noop = () => {};
const ui = {
  h, loadCss: noop, icon: noop, badge: noop, note: noop, empty: noop, emptyArt: noop,
  curveFigure: () => h('div', {}), info: noop, INFO: { curve: [] }, titleWithInfo: node => node,
  statBar: () => h('div', {}),
  header: (title, sub, right) => h('header', {}, title, sub, right),
  card: (...kids) => h('div', {}, ...kids),
  button: (label, onclick, style) => h('button', { onclick, style }, label),
};
const storeOf = values => ({ get: key => values[key], subscribe: () => noop });

function* walk(node, skipDetails = false) {
  yield node;
  for (const kid of node.kids ?? []) {
    if (skipDetails && node.tag === 'details' && kid.tag !== 'summary') continue;
    yield* walk(kid, skipDetails);
  }
}

const texts = (node, skipDetails) => [...walk(node, skipDetails)].filter(value => typeof value === 'string');
const button = (node, title) => [...walk(node)].find(el => el.tag === 'button' && el.kids[0] === title);

function records(t, runs) {
  const container = h('main', {});
  const calls = [];
  const screen = mountRecords(container, {
    store: storeOf({ runs }), labels, ui, toast: noop,
    navigate: (...params) => calls.push(params),
    memo: { get: (name, fallback) => fallback, set: noop },
  });
  t.after(() => screen.unmount());
  return { container, calls };
}

test('내 기록은 한국 시간으로 이번 주와 달을 정하고 각 판의 최신 기록을 전달한다', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T15:45:00Z') });
  const { container, calls } = records(t, [
    { id: 'before-signup', startedAt: '2026-11-30T14:00:00Z', utcOffsetMinutes: 840, past: true },
    { id: 'sample', startedAt: '2026-11-30T15:30:00Z', source: 'sample' },
    { id: 'previous-week', startedAt: '2026-11-29T14:59:00Z', applied: true },
    { id: 'not-applied', startedAt: '2026-11-30T14:50:00Z', applied: false, source: 'manual' },
  ]);
  const week = button(container, '이번 주 인증 만들기');
  const month = button(container, '이번 달 인증 만들기');
  assert.match(week.attrs.style, /primary/);
  assert.equal(button(container, '글로 복사').attrs.style, 'sm');
  week.attrs.onclick();
  month.attrs.onclick();
  assert.deepEqual(calls, [
    ['share', { runId: 'not-applied', board: 'week', from: 'records' }],
    ['share', { runId: 'before-signup', board: 'month', from: 'records' }],
  ]);
});

test('내 기록은 견본이나 기간 밖의 기록만 있으면 인증 단추를 숨긴다', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T15:45:00Z') });
  const { container } = records(t, [
    { id: 'november', startedAt: '2026-11-29T14:59:00Z', applied: true },
    { id: 'sample', startedAt: '2026-11-30T15:30:00Z', source: 'sample' },
  ]);
  assert.equal(button(container, '이번 주 인증 만들기'), undefined);
  assert.equal(button(container, '이번 달 인증 만들기'), undefined);
  assert.ok(button(container, '글로 복사'));
});

test('아주 짧은 기록의 거리와 페이스를 내 기록 목록과 기록 창에서 똑같이 표시한다', t => {
  const runs = [
    { id: 'short-distance', source: 'gps', distanceM: 12, durationSec: 72, startedAt: '2026-12-02T06:00:00Z' },
    { id: 'short-time', source: 'gps', distanceM: 1200, durationSec: 90, startedAt: '2026-12-02T07:00:00Z', applied: true },
  ];
  const container = h('main', {});
  let sheet;
  const screen = mountRecords(container, {
    store: storeOf({ runs }), labels, navigate: noop, toast: noop,
    ui: { ...ui, sheet: options => { sheet = options; return noop; } },
    memo: { get: (name, fallback) => fallback, set: noop },
  });
  t.after(() => screen.unmount());
  for (const [run, distance] of [[runs[0], '12m'], [runs[1], '1.2km']]) {
    const row = [...walk(container)].find(node => node.dataset?.recordId === run.id).kids[0];
    const metric = `${distance} · ${labels.dur(run.durationSec)} · 페이스 —`;
    assert.ok(texts(row).includes(metric));
    row.attrs.onclick({ currentTarget: row });
    assert.ok(texts(sheet.body).includes(metric));
  }
});

test('내 기록의 확인을 거쳐 지우면 홈·내 기록·주간 목표의 숫자가 함께 줄어든다', t => {
  const now = new Date('2026-11-26T12:00:00+09:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  const runs = [23, 24, 25].map(day => ({ id: 'run-' + day, source: 'health', applied: true,
    startedAt: '2026-11-' + day + 'T07:00:00+09:00', durationSec: 1800, distanceM: 5000 }));
  const state = { runs, goals: { target: { type: 'days', n: 3 }, startedWeek: '2026-11-23', settled: [] } };
  const subscribers = new Map();
  const store = {
    ...storeOf(state),
    set(key, value) { state[key] = value; for (const render of subscribers.get(key) ?? []) render(); },
    subscribe(key, render) {
      if (!subscribers.has(key)) subscribers.set(key, new Set());
      subscribers.get(key).add(render);
      return () => subscribers.get(key).delete(render);
    },
  };
  const recordsPage = h('main', {});
  const sheets = [];
  const recordsView = mountRecords(recordsPage, {
    store, labels, navigate: noop, toast: noop,
    ui: { ...ui, sheet: options => { sheets.push(options); return noop; } },
    memo: { get: (name, fallback) => fallback, set: noop },
  });
  t.after(() => recordsView.unmount());
  const row = [...walk(recordsPage)].find(node => node.dataset?.recordId === runs[1].id).kids[0];
  row.attrs.onclick({ currentTarget: row });
  assert.equal(sheets[0].actions.at(-1).label, '이 기록 지우기');
  sheets[0].actions.at(-1).onclick();
  assert.equal(state.runs.length, 3);
  sheets[1].actions.at(-1).onclick();
  assert.equal(state.runs.length, 2);
  assert.ok(texts(recordsPage).includes('달린 날 2일'));
  const month = [...walk(recordsPage)].find(node => node.kids?.[0]?.kids?.[0] === '이번 달 거리');
  assert.deepEqual(texts(month), ['이번 달 거리', '10.0', 'km']);

  const goals = goalsLib.make(store);
  const goalsPage = h('main', {});
  const goalsView = mountGoals(goalsPage, { store, goals, goalsLib, catalog, labels, ui });
  t.after(() => goalsView.unmount());
  assert.ok(texts(goalsPage).includes('이번 주 2회 / 3회'));

  const homePage = h('main', {});
  const homeView = mountHome(homePage, {
    store, labels, ui, goals, goalsLib, navigate: noop, character: {}, shownCharacter: noop,
    engine: { stageProgress: () => ({ stage: 1, average: 0, next: 4, toNext: 4 }), displayStats: () => ({}) },
    pets: { card: noop }, badges: { revealPending: noop }, line: () => '', weeklyStreak: () => ({}),
    pendingRuns: () => [],
  });
  t.after(() => homeView.unmount());
  assert.ok(texts(homePage).includes('이번 주 달린 날 2일 · 합계 10.0km'));
});

test('홈 물방울은 잔액을 읽을 수 있고 누르면 얻는 곳과 쓰는 곳을 안내한다', t => {
  const container = h('main', {});
  const sheets = [];
  const screen = mountHome(container, {
    store: storeOf({ wallet: { sweat: 37 } }), labels, navigate: noop,
    ui: { ...ui, sheet: sheet => sheets.push(sheet) },
    engine: {
      stageProgress: () => ({ stage: 1, average: 0.4, next: 4, toNext: 3.6 }),
      displayStats: () => ({}),
    },
    shownCharacter: noop, character: {}, pets: { card: noop }, badges: { revealPending: noop },
    line: () => '', weeklyStreak: () => ({}), goals: { status: () => ({}) },
    pendingRuns: () => [], growthBattery: () => ({ percent: 100, step: 4 }),
  });
  t.after(() => screen.unmount());
  const coin = [...walk(container)].find(el => el.attrs?.['aria-label'] === '땀방울 37');
  assert.equal(coin.tag, 'button');
  assert.equal(coin.attrs.title, '땀방울 37');
  assert.equal(coin.attrs['aria-haspopup'], 'dialog');
  coin.attrs.onclick();
  assert.equal(sheets[0].title, '땀방울');
  assert.deepEqual(texts(sheets[0].body), ['꾸미기 상점에서 써요. 달린 기록 반영·대결·주간 목표·완주 선물로 모여요.']);
});

test('배지 보드는 다음 수집 보상만 펴고 받은 보상과 이후 보상을 접는다', t => {
  const container = h('main', {});
  const state = { medals: { collection: { 3: true } }, profile: { joinedAt: '2026-10-01T00:00:00Z' }, runs: [{ id: 'old', startedAt: '2026-10-01T10:00:00Z', durationSec: 1800, distanceM: 5000, source: 'health', applied: true }] };   // 첫 주가 지난 사람(첫 주 접기 밖, 2026-12-12)
  const screen = mountGrowth(container, {
    store: storeOf(state), labels, ui, catalog,
    engine: {
      BADGE_COLLECTION,
      stageProgress: () => ({ stage: 1, average: 0.4, next: 4, toNext: 3.6 }),
      displayStats: () => ({}), gearBonus: () => ({}),
    },
    runnerType: () => ({ name: '러너', top: [] }), ownedItems: () => [],
    appearance: { read: () => ({}) },
    badges: { sync: noop, evaluate: () => [], revealPending: noop },
    contestLog: { sync: noop, summarize: () => ({ byCourse: {} }) },
    medals: {
      collection: () => ({ count: 4, ...badgeCollection(4) }),
      earned: () => [], courseWins: () => ({}), syncAll: noop,
      lib: { COLLECTION_SKIN: { name: '스킨' }, bonusText: () => '' },
    },
    medalImg: noop,
  });
  t.after(() => screen.unmount());
  const details = [...walk(container)].find(el => el.tag === 'details' && texts(el.kids[0]).join('') === '보상 모두 보기');   // 2달째 접기("더 보기") 안쪽 칸을 찾는다
  assert.equal(details.attrs.open, undefined);
  assert.equal(details.kids[0].tag, 'summary');
  assert.deepEqual(texts(details.kids[0]), ['보상 모두 보기']);
  const lines = values => values.filter(line => /배지 \d+개 · 칭호/.test(line));
  const board = [...walk(container)].find(el => el.kids?.includes(details));   // 보상 칸이 든 묶음("더 보기" 안쪽)
  assert.match(lines(texts(board, true)).join('\n'), /^배지 6개/);
  assert.equal(lines(texts(board, true)).length, 1);
  assert.deepEqual(lines(texts(details)).map(line => line.match(/배지 (\d+)개/)[1]), ['3', '10']);
  assert.match(lines(texts(details))[0], /^✓ /);
});

test('주간 목표는 다음 장비 한 줄을 펴고 더 남은 장비가 있을 때만 접는 목록을 낸다', t => {
  // 2026-12-13부터 확정 품질 고르기(12·16·20번째)가 켜져 있다. 그 줄은 "…품질로 골라요"라 아래 lines()에는 잡히지 않고 접는 목록만 남긴다.
  for (const [achieved, next, later, folded] of [[2, 3, [4, 6, 8], true], [6, 8, [], true], [8, null, [], true]]) {
    const container = h('main', {});
    const store = storeOf({ goals: { achieved } });
    const screen = mountGoals(container, { store, goals: goalsLib.make(store), goalsLib, catalog, labels, ui });
    t.after(() => screen.unmount());
    const lines = values => values.filter(line => line.endsWith('장비 고르기')).map(line => Number(line.match(/^\d+/)[0]));
    assert.deepEqual(lines(texts(container, true)), next == null ? [] : [next]);
    const details = [...walk(container)].find(el => el.tag === 'details');
    assert.equal(Boolean(details), folded);
    if (details) {
      assert.equal(details.attrs.open, undefined);
      assert.deepEqual(texts(details.kids[0]), ['보상 모두 보기']);
      assert.deepEqual(lines(texts(details)), later);
    }
  }
});
