import test from 'node:test';
import assert from 'node:assert/strict';
import { mount as mountHome } from '../../screens/home.js';
import { mount as mountGrowth } from '../../screens/growth.js';
import { mount as mountGoals } from '../../screens/goals.js';
import { BADGE_COLLECTION, badgeCollection } from '../../../engine/index.js';
import * as catalog from '../catalog.js';
import * as contestLog from '../contest-log.js';
import * as goalsLib from '../goals.js';
import * as labels from '../labels.js';
import { LADDER_TEXT } from '../../copy/economy.js';
import * as medals from '../medals.js';

function h(tag, attrs, ...children) {
  const node = {
    tag, attrs,
    replaceChildren(...kids) { this.children = kids.flat(Infinity).filter(child => child != null && child !== false); },
    setAttribute(key, value) { this.attrs[key] = value; },
    style: { setProperty() {} },
  };
  node.replaceChildren(...children);
  return node;
}

function* walk(node) {
  yield node;
  for (const child of node.children ?? []) yield* walk(child);
}

const find = (root, match) => [...walk(root)].find(match);
const texts = root => [...walk(root)].filter(value => typeof value === 'string' || typeof value === 'number');
const rewardLines = (root, pattern) => texts(root).filter(value => typeof value === 'string' && pattern.test(value));
const stateStore = state => ({ get: key => state[key], subscribe: () => () => {} });
const noop = () => {};
const ui = {
  h, loadCss: noop, icon: noop, info: noop, INFO: { curve: [] },
  badge: noop, emptyArt: noop, empty: noop, statBar: () => h('div', {}),
  curveFigure: noop, note: noop, titleWithInfo: title => title,
  button: (label, onclick) => h('button', { onclick }, label),
  header: (title, sub, actions) => h('header', {}, title, sub, actions),
  card: (...children) => h('section', {}, children),
};

function closedDetails(root) {
  const details = find(root, node => node.tag === 'details' && node.children?.[0]?.tag === 'summary' && texts(node.children[0]).join('') === '보상 모두 보기');   // 2달째 접기("더 보기") 안쪽 칸이 아니라 보상 칸
  assert.ok(details);
  assert.equal(Object.hasOwn(details.attrs, 'open'), false);
  assert.equal(details.children[0].tag, 'summary');
  assert.deepEqual(texts(details.children[0]), ['보상 모두 보기']);
  return details;
}

test('홈 머리글의 땀방울 단추는 이름과 잔액을 보여 주고 누르면 쓰는 곳과 모으는 법을 알려 준다', t => {
  for (const [wallet, balance] of [[undefined, 0], [{ sweat: 125 }, 125]]) {
    const store = stateStore({ wallet });
    const container = h('main', {});
    const sheets = [];
    const screen = mountHome(container, {
      store, labels, ui: { ...ui, sheet: sheet => sheets.push(sheet) },
      engine: { stageProgress: () => ({ stage: 1, next: null }), displayStats: () => ({}) },
      shownCharacter: noop, character: {}, pets: { card: noop }, badges: { revealPending: noop },
      line: () => '', weeklyStreak: () => ({}), goals: { status: () => ({}) }, pendingRuns: () => [],
    });
    t.after(() => screen.unmount());
    const header = find(container, node => node.tag === 'header');
    const control = find(header, node => node.tag === 'button' && node.attrs.class?.includes('rn-coin'));
    assert.equal(control.attrs['aria-haspopup'], 'dialog');
    assert.deepEqual(texts(control).filter(value => value !== ' '), ['땀방울', balance]);
    assert.equal(sheets.length, 0);
    control.attrs.onclick();
    assert.equal(sheets[0].title, '땀방울');
    assert.deepEqual(texts(sheets[0].body), ['꾸미기 상점에서 써요. 달린 기록 반영·대결·주간 목표·완주 선물로 모여요.']);
  }
});

test('배지 보드는 다음 수집 보상만 펼쳐 두고 받은 보상과 이후 보상을 접는다', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  Object.defineProperty(globalThis, 'Image', { value: class Image {}, configurable: true });
  t.after(() => previous ? Object.defineProperty(globalThis, 'Image', previous) : delete globalThis.Image);
  for (const [count, next, hidden] of [[0, 3, [6, 10]], [3, 6, [3, 10]], [6, 10, [3, 6]], [10, null, [3, 6, 10]]]) {
    const earned = Object.fromEntries(Array.from({ length: count }, (_, i) => [`badge-${i}`, { at: '2026-12-01' }]));
    const collection = Object.fromEntries(BADGE_COLLECTION.filter(tier => tier.count <= count).map(tier => [tier.count, true]));
    const store = stateStore({ badges: { earned }, medals: { collection }, profile: { joinedAt: '2026-10-01T00:00:00Z' }, runs: [{ id: 'old', startedAt: '2026-10-01T10:00:00Z', durationSec: 1800, distanceM: 5000, source: 'health', applied: true }] });   // 첫 주가 지난 사람(첫 주 접기 밖, 2026-12-12)
    const engine = {
      BADGE_COLLECTION, badgeCollection, stageProgress: () => ({ stage: 1, next: null }),
      displayStats: () => ({}), gearBonus: () => ({}),
    };
    const container = h('main', {});
    const screen = mountGrowth(container, {
      store, engine, labels, ui, catalog: { ...catalog, MEDAL_ITEMS: [] }, contestLog: { ...contestLog, sync: noop },
      medals: { lib: medals, syncAll: noop, collection: () => medals.collectionStatus(store, engine), earned: () => [], courseWins: () => ({}) },
      badges: {
        sync: noop, revealPending: noop,
        evaluate: () => [{ id: 'badge-0', name: '첫 배지', now: 0, goal: 1, unit: '회' }],
      },
      appearance: { read: () => ({}) }, runnerType: () => ({ top: [] }), ownedItems: () => [], character: {},
    });
    t.after(() => screen.unmount());
    const details = closedDetails(container);
    const visible = detailsParent(container, details).children.filter(node => node !== details);
    const pattern = /^(?:✓ )?배지 \d+개 · 칭호/;
    const thresholds = root => rewardLines(root, pattern).map(line => Number(line.match(/\d+/)[0]));
    assert.deepEqual(thresholds(details), hidden);
    assert.deepEqual(thresholds({ children: visible }), next ? [next] : []);
    assert.equal(rewardLines(details, /^✓ 배지/).length, Object.keys(collection).length);
    assert.ok(find(container, node => node.tag === 'button' && node.attrs['aria-label']?.startsWith('첫 배지')));
    if (!next) assert.ok(texts(container).includes('배지 10개 · 모든 보상을 받았어요'));
  }
});

const detailsParent = (root, details) => find(root, node => node.children?.includes(details));

test('주간 목표는 다음 장비만 펼쳐 두고 이후 장비를 접으며 마지막 장비 뒤에는 땀방울을 안내한다', t => {
  // 2026-12-13부터 확정 품질 고르기(12·16·20번째)가 켜져 있다.
  for (const [achieved, next, later] of [[0, 1, [2, 3, 4, 6, 8, 12, 16, 20]], [5, 6, [8, 12, 16, 20]], [7, 8, [12, 16, 20]], [8, 12, [16, 20]]]) {
    const store = stateStore({ goals: { achieved } });
    const container = h('main', {});
    const screen = mountGoals(container, { store, goalsLib, goals: goalsLib.make(store), ui, catalog, labels });
    t.after(() => screen.unmount());
    const gearLine = no => goalsLib.ladderStep(no) ? LADDER_TEXT.reward(no, goalsLib.ladderStep(no).quality)
      : `${no}번째 달성 · ${labels.GRADES[goalsLib.gradeForAchievement(no)]} 장비 고르기`;
    const details = later.length ? closedDetails(container) : null;
    const pattern = /^\d+번째 달성 · /;
    const visible = details ? detailsParent(container, details).children.filter(node => node !== details) : [container];
    assert.deepEqual(rewardLines({ children: visible }, pattern), next ? [gearLine(next)] : []);
    if (details) assert.deepEqual(rewardLines(details, pattern), later.map(gearLine));
    else assert.equal(find(container, node => node.tag === 'details'), undefined);
    if (next) assert.ok(texts(container).includes(`다음 장비 보상까지 ${next - achieved}번 남았어요.`));
    else assert.ok(texts(container).includes(`달성할 때마다 땀방울 +${goalsLib.GOAL_SWEAT}`));
  }
});

// 2026-12-14(대결·보상 뒷정리): 12번째부터는 화면을 열 때 사다리 칸(12·16·20)을 고르기 대기열에 써 넣어서(goals.js ensureLadder)
//   읽기만 하는 가짜 저장소로는 열 수 없었다. 쓸 수 있는 저장소로 "마지막 장비(20번째) 뒤 땀방울 안내" 갈래를 다시 본다.
test('주간 목표 20번 달성 뒤에는 앞으로 받을 장비 대신 땀방울 안내만 보인다(쓸 수 있는 저장소)', t => {
  for (const achieved of [20, 27]) {
    const state = { goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-06-01', settled: [], achieved, pending: [], picks: [] } };
    const store = { get: (key, fallback) => state[key] ?? fallback, set: (key, value) => { state[key] = value; }, subscribe: () => () => {} };
    const container = h('main', {});
    const screen = mountGoals(container, { store, goalsLib, goals: goalsLib.make(store), ui, catalog, labels });
    t.after(() => screen.unmount());
    assert.ok(texts(container).includes(`지금까지 ${achieved}번 달성`), String(achieved));
    assert.ok(texts(container).includes(`달성할 때마다 땀방울 +${goalsLib.GOAL_SWEAT}`), String(achieved));
    assert.ok(!texts(container).includes('앞으로 받을 장비'), String(achieved));
    assert.equal(find(container, node => node.tag === 'details' && texts(node.children?.[0] ?? {}).join('') === '보상 모두 보기'), undefined);
    // 고르지 않은 사다리 칸(12·16·20)은 대기열에 남아 고를 수 있다(땀방울 안내와 함께 보인다)
    assert.deepEqual((state.goals.pending ?? []).filter(p => p.ladder).map(p => p.no), [12, 16, 20]);
  }
  // 20번째를 고른 뒤라면 더 고를 것이 없다
  const done = { goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-06-01', settled: [], achieved: 20, pending: [],
    picks: [12, 16, 20].map(no => ({ no, ladder: true, slot: 'shoes', stat: 'tempo', quality: 'q', at: '2026-12-01T00:00:00Z' })) } };
  const store = { get: (key, fallback) => done[key] ?? fallback, set: (key, value) => { done[key] = value; }, subscribe: () => () => {} };
  const container = h('main', {});
  const screen = mountGoals(container, { store, goalsLib, goals: goalsLib.make(store), ui, catalog, labels });
  t.after(() => screen.unmount());
  assert.ok(texts(container).includes(`달성할 때마다 땀방울 +${goalsLib.GOAL_SWEAT}`));
  assert.deepEqual((done.goals.pending ?? []).filter(p => p.ladder), []);
});
