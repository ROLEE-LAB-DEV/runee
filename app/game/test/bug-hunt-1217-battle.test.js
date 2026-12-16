import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { mount as battle } from '../index.js';
import { competition as copy } from '../../copy/competition.js';
import * as contestLog from '../../core/contest-log.js';
import * as medals from '../../core/medals.js';
import * as labels from '../../core/labels.js';
import * as catalog from '../../core/catalog.js';
import { mount as home } from '../../screens/home.js';
import { mount as records } from '../../screens/records.js';
import { compactBattle } from '../lib/data.js';
import { openMedalMoment } from '../lib/medal-moment.js';

// 실제 화면을 열어 단추 순서와 동작을 본다. 그림과 애니메이션은 그리지 않는다.
function element(tag, attrs = {}, ...children) {
  const node = {
    tag, ...attrs, dataset: {}, children: [], style: { setProperty() {} },
    classList: { add() {}, toggle() {}, contains: () => false },
    append(...items) {
      for (const item of items.flat(Infinity)) {
        if (item == null || item === false) continue;
        if (typeof item === 'object') item.parentElement = this;
        this.children.push(item);
      }
    },
    replaceChildren(...items) { this.children = []; this.append(...items); },
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    getAttribute(key) { return this[key]; },
    addEventListener(type, fn) { this['on' + type] = fn; },
    querySelector() { return null; }, scrollIntoView() {}, focus() {},
    remove() { this.parentElement.children = this.parentElement.children.filter(n => n !== this); },
    getBoundingClientRect: () => ({ width: 320, height: 352 }),
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }),
  };
  node.append(...children);
  return node;
}
const nodes = root => [root, ...(root.children ?? []).flatMap(nodes)];
const texts = root => nodes(root).filter(n => typeof n === 'string');
const findButton = (root, label) => nodes(root).find(n => n.tag === 'button' && texts(n).includes(label));

function setup(t, state = {}) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2027-02-14T21:40:00+08:00') });
  const document = Object.assign(new EventTarget(), {
    createElement: element, body: element('body'), querySelector: () => true, hidden: true,
  });
  for (const [key, value] of Object.entries({ document, window: { matchMedia: () => ({ matches: true }) }, Image: class {} })) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  }
  const store = new Map(Object.entries(state));
  store.subscribe = () => () => {};
  return { store, engine, root: element('main'), navigate(route) { this.route = route; } };
}

test('5 반영 대기 기록이 있으면 달리라는 안내 대신 홈으로 연결한다', async t => {
  const run = { id: 'health-1', source: 'health', startedAt: '2027-02-14T18:00:00+09:00', distanceM: 5000, durationSec: 1800 };
  const ctx = setup(t, { runs: [run] });
  const screen = battle(ctx.root, ctx);
  assert.ok(!texts(ctx.root).includes(copy.weekSweatRest));
  assert.ok(texts(ctx.root).includes('반영할 기록이 있어요.'));
  findButton(ctx.root, '홈으로').onclick();
  assert.equal(ctx.route, 'home');
  screen.unmount();
  const match = await start(ctx);
  findButton(ctx.root, '결과 바로 보기').onclick();
  assert.ok(findButton(ctx.root, '홈으로'));
  assert.ok(!texts(ctx.root).includes(copy.weekSweatRest));
  match.unmount();
  for (const extra of [{ past: true }, { deleted: true }, { pending: true }, { durationSec: 60 }, { source: 'sample' }]) {
    ctx.store.set('runs', [{ ...run, ...extra }]);
    const view = battle(ctx.root, ctx);
    assert.ok(texts(ctx.root).includes(copy.weekSweatRest));
    view.unmount();
  }
});

async function start(ctx) {
  const screen = battle(ctx.root, ctx);
  findButton(ctx.root, '작전 고르기').onclick();
  await findButton(ctx.root, '출발').onclick();
  return screen;
}

test('7 놓친 공식 메달은 연습을 건너뛰고 다음 공식 결과에서 한 번만 띄운다', async t => {
  const battles = [5, 6, 3].map((place, i) => ({
    id: 'official-' + i, at: '2027-02-14T21:0' + i + ':00+08:00', official: true, place, of: 8,
  }));
  const ctx = setup(t, { battles });
  const { store } = ctx;
  medals.sync(store, engine);
  contestLog.sync(store);
  const sync = () => medals.sync(store, engine);
  ctx.medals = { lib: medals, sync, syncAll: sync, markSeen: ids => medals.markSeen(store, ids) };
  const opened = [];
  ctx.labels = labels;
  ctx.ownedItems = () => [];
  ctx.medalImg = () => element('img');
  ctx.ui = { sheet: ({ body }) => opened.push(texts(body)) };
  ctx.openMedalMoment = (...args) => openMedalMoment(ctx, ...args);
  const [missed] = sync().newMedals; // 세 번째 공식 판 관전 중 종료
  for (const day of [14, 15, 15]) {
    t.mock.timers.setTime(Date.parse('2027-02-' + day + 'T21:45:00+08:00') + opened.length * 1000);
    const screen = await start(ctx);
    findButton(ctx.root, '결과 바로 보기').onclick();
    if (day === 14) {
      assert.ok(texts(ctx.root).includes(copy.practiceNoReward));
      assert.deepEqual(opened, []);
      assert.deepEqual(sync().newMedals, [missed]);
    } else {
      assert.equal(opened.length, 1);
      assert.ok(opened[0].includes('지난 공식 대결 · 첫 시상대 메달'));
      assert.deepEqual(sync().newMedals, []);
    }
    screen.unmount();
  }
  assert.equal(missed.raceId, 'official-2');
  assert.equal(medals.earned(store, engine).length, 1);
});

test('9 관전 장면 바로 아래에 배속과 결과 단추가 순위표보다 먼저 나온다', async t => {
  const ctx = setup(t);
  const screen = await start(ctx);
  const watch = nodes(ctx.root).find(n => n.className?.includes('rg-watch-stage')).parentElement;
  const [, stage, actions, ranking] = watch.children;
  assert.ok(stage.className.includes('rg-watch-stage'));
  assert.deepEqual(texts(actions), ['×1', '×2', '결과 바로 보기']);
  assert.ok(texts(ranking).includes('실시간 순위'));
  const twice = findButton(actions, '×2');
  twice.onclick();
  assert.equal(twice['aria-pressed'], 'true');
  findButton(actions, '결과 바로 보기').onclick();
  assert.ok(texts(ctx.root).includes('대결 결과'));
  screen.unmount();
});

const ui = {
  h: element, loadCss() {}, header: (...kids) => element('header', {}, ...kids), icon() {}, statBar() {}, leagueEmblem() {}, info() {}, INFO: {},
  titleWithInfo: title => title, note() {}, emptyArt() {}, badge: label => element('span', {}, label),
  button: (label, onclick) => element('button', { onclick }, label),
};
function pastBattles(ctx) {
  const view = records(ctx.root, { ...ctx, labels, catalog, ui, memo: new Map([['tab', 'runs']]) });
  findButton(ctx.root, '지난 대결').onclick();
  const rows = nodes(ctx.root).filter(n => n.class?.includes('records-battle-row'));
  view.unmount();
  return rows;
}

test('10 지난 대결 한 줄에 코스와 내 기록을 표시하고 옛 기록도 읽는다', t => {
  const full = { contestId: 'daily', at: '2027-02-14T12:00:00Z', course: { name: '막판 언덕 10km' },
    place: 3, of: 8, meId: 'runner', places: [{ id: 'other', timeSec: 3500 }, { id: 'runner', timeSec: 3564.08 }] };
  const old = { contestId: 'daily', at: '2027-02-12T12:00:00Z', place: 5 };
  const ctx = setup(t, { battles: [full, compactBattle(full), old] });
  const rows = pastBattles(ctx);
  assert.equal(rows.length, 3);
  for (const row of rows.slice(0, 2)) {
    assert.deepEqual(texts(row), ['막판 언덕 10km · 59:24.08', '2월 14일 (일)', '3위 / 8명', '보상 없음']);
  }
  assert.equal(texts(rows[2])[0], '오늘의 대결');
});

test('11 한국 자정에 홈과 출전의 공식 판 수, 지난 대결 날짜가 함께 바뀐다', t => {
  const tz = process.env.TZ;
  process.env.TZ = 'Asia/Singapore';
  t.after(() => { if (tz == null) delete process.env.TZ; else process.env.TZ = tz; });
  const previous = { at: '2027-02-14T21:00:00+08:00', contestId: 'daily', place: 4 };
  const ctx = setup(t, {
    runs: [{ id: 'yesterday', source: 'health', startedAt: '2027-02-13T10:00:00Z', durationSec: 1800, distanceM: 5000, applied: true }],
    battles: [previous, previous, { ...previous, contestId: 'hill-cup' }],
  });
  function check(label, mode) {
    const view = home(ctx.root, {
      ...ctx, labels, ui, character: {}, shownCharacter() {}, pets: { card() {} }, badges: { revealPending() {} },
      line: () => '', weeklyStreak: () => ({}), goals: { status: () => ({}) }, pendingRuns: () => [],
    });
    assert.ok(findButton(ctx.root, label), label);
    view.unmount();
    const entry = battle(ctx.root, ctx);
    assert.ok(texts(ctx.root).includes(mode), mode);
    entry.unmount();
  }
  check('연습 대결 보기', '연습 · 보상 없음');
  t.mock.timers.setTime(Date.parse('2027-02-14T23:30:00+08:00'));
  check('대결 보기', '오늘 공식 대결 3/3 남음');
  const first = { ...previous, at: new Date().toISOString(), officialCountAfter: 1 };
  ctx.store.set('battles', [first, { ...first, meId: 'other' }, { ...first, official: false }]);
  check('대결 보기', '오늘 공식 대결 2/3 남음');
  assert.equal(contestLog.toLogEntry(first).dayKey, '2027-02-15');
  assert.ok(texts(pastBattles(ctx)[0]).includes('2월 15일 (월)'));
  ctx.store.set('battles', [{ ...first, official: false, officialCountAfter: 3 }]);
  check('연습 대결 보기', '연습 · 보상 없음');
});
