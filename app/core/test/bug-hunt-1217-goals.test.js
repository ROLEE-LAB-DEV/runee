import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore, growthBatteryFor, saveGoalTarget, settleOnStart } from '../app.js';
import * as goals from '../goals.js';
import { goalWeeks } from '../gift-grant.js';
import { shareDays, stampDates, totalKm } from '../badges.js';
import { evaluate } from '../events.js';
import { BUILT_IN_EVENTS } from '../../data/events.js';
import { summarizeBatch } from '../growth-batch.js';
import { growthSummary } from '../../run/lib/growth-summary.js';
import { mount } from '../../screens/home.js';
import { mount as mountGoals } from '../../screens/goals.js';
import * as catalog from '../catalog.js';
import * as labels from '../labels.js';
import { LIMITS } from '../../copy/ko.js';

const at = (day, time = '21:00') => new Date(`2027-02-${String(day).padStart(2, '0')}T${time}:00+09:00`);
const run = (day, minutes = 30, km = 5, time = '19:00') => ({
  id: day + time, startedAt: at(day, time).toISOString(), durationSec: minutes * 60,
  distanceM: km * 1000, source: 'health', activity: 'run',
});
const choice = n => ({ type: n > 4 ? 'minutes' : 'days', n });
const weekly = store => store.get('gifts').entries.filter(e => e.kind === 'weekly').map(e => e.key);
const firstBadge = store => store.get('badges')?.earned['hidden-first-goal'];

function account(day = 8) {
  const joinedAt = at(day, '09:00').toISOString();
  const data = {
    profile: { joinedAt, userId: 'r19' }, app: { onboarded: true },
    gifts: { since: joinedAt, entries: [] }, character: { stage: 1, equipped: {} },
    runs: [], inventory: [],
  };
  const store = {
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set: (key, value) => { data[key] = structuredClone(value); },
    transaction: fn => fn(store), subscribe: () => () => {},
  };
  function add(record, now = new Date(Date.parse(record.startedAt) + record.durationSec * 1000 + 60000)) {
    store.set('runs', [...store.get('runs'), record]);
    return applyRunToStore(store, engine, record.id, { now });
  }
  return { store, add, g: goals.make(store), close: day => settleOnStart(store, at(day), engine) };
}

test('1 목표를 올리거나 내려도 지난주 정산과 선물은 지난주 목표로 판정한다', () => {
  for (const [from, to, earned] of [[2, 4, 1], [4, 2, 0], [60, 90, 1], [120, 60, 0]]) {
    const { store, add, g, close } = account(14);
    g.setTarget(choice(from), at(14));
    add(run(15));
    close(16);
    add(run(17));
    g.setTarget(choice(to), at(18));
    const runs = store.get('runs');
    assert.deepEqual(g.status(runs, at(22, '07:00')).target, choice(to));
    const gifts = () => goalWeeks(g.read(), runs, { fromKey: '2027-02-14', now: at(23) });
    const expected = earned ? ['2027-02-15'] : [];
    assert.deepEqual(gifts(), expected);
    assert.equal(g.settle(runs, at(22, '23:58')), 0);
    close(23);
    close(24);
    assert.equal(g.read().achieved, earned);
    assert.equal(g.read().pending.length, earned);
    assert.equal(store.get('wallet').sweatBattle, earned * goals.GOAL_SWEAT);
    assert.deepEqual(weekly(store), expected);
    assert.deepEqual(gifts(), expected);
    assert.equal(Boolean(firstBadge(store)), Boolean(earned));
  }
});

test('1 옛 저장의 예약 목표와 늦게 들어온 기록을 주별로 구분한다', () => {
  const { store, add, g, close } = account();
  store.set('goals', { startedWeek: '2027-02-08', target: choice(2), nextTarget: { ...choice(4), from: '2027-02-15' },
    achieved: 0, pending: [], picks: [], settled: [] });
  add(run(8));
  g.setTarget(choice(60), at(17));
  add(run(18));
  add(run(19));
  g.status(store.get('runs'), at(22));
  close(23);
  assert.deepEqual(g.read().missed, [{ week: '2027-02-08', ...choice(2) }, { week: '2027-02-15', ...choice(4) }]);
  add(run(12), at(24));
  close(24);
  assert.equal(g.read().achieved, 1);
  assert.deepEqual(weekly(store), ['2027-02-08']);
});

test('3 걸음 판정은 기록에 남고 목표·선물·배지에서 빠진다', () => {
  const { store, add, g, close } = account();
  g.setTarget(choice(2), at(8));
  for (const day of [8, 10]) {
    const result = add({ ...run(day, 30, 3), source: 'gpx', runCadenceShare: 0 });
    assert.equal(result.reasons[0].code, 'cadence-walk');
  }
  const runs = store.get('runs');
  assert.ok(runs.every(r => r.applied && r.growthExclusion === 'cadence-walk'));
  assert.deepEqual(goals.weekStats(runs, '2027-02-08'), { days: 0, minutes: 0 });
  assert.equal(totalKm(runs.map(({ runCadenceShare, ...r }) => r)), 0);
  assert.equal(shareDays(runs.map(r => ({ runId: r.id, at: r.startedAt })), runs), 0);
  assert.deepEqual(stampDates(runs), []);
  close(16);
  assert.equal(g.read().achieved, 0);
  assert.deepEqual(weekly(store), []);
  assert.equal(firstBadge(store), undefined);
  add(run(16));
  add(run(18));
  assert.deepEqual(weekly(store), ['2027-02-15']);
  assert.ok(firstBadge(store));
});

test('found4 3 기록 행사는 걸음을 빼고 한도에 걸린 달리기는 센다', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at(14) });
  const { store, add } = account();
  const event = runs => evaluate(BUILT_IN_EVENTS[0], { runs }, at(14));
  for (const day of [8, 10, 12]) add({ ...run(day, 12, 1.041), source: 'gpx', runCadenceShare: 0 });
  const walks = store.get('runs');
  assert.equal(event(walks).now, 0);
  assert.equal(event(walks.map(({ growthExclusion, ...r }) => r)).now, 0);
  assert.equal(event(walks.map(({ runCadenceShare, ...r }) => r)).met, false);
  assert.ok(!store.get('inbox')?.entries?.some(e => e.id === 'event:launch-2027'));
  const long = add(run(9, 180, 30, '12:00'), at(14));
  assert.ok(long.capped.dayCap);
  add(run(11), at(14));
  const last = add(run(13), at(14));
  assert.ok(last.eventsDone.some(e => e.id === 'event:launch-2027'));
  assert.equal(event(store.get('runs')).now, 3);
  assert.equal(event(store.get('runs')).met, true);
});

test('6 묶음은 거리 알림을 남기고 실제 한도만 안내한다', () => {
  const { store, add } = account();
  const results = [add(run(8, 20, 3)), add(run(10))];
  assert.equal(results[1].capped.distance, true);
  const sum = summarizeBatch(results, store.get('runs'));
  assert.equal(sum.notice.code, 'distance_spike');
  assert.match(sum.notice.text, /3\.0km.*5\.0km/);
  assert.equal(sum.capLine, null);
  const soft = add(run(12, 60, 10));
  assert.equal(soft.capped.day, true);
  assert.equal(summarizeBatch([soft], [run(12)]).capLine, null);
  const long = run(14, 180, 30, '12:00');
  const full = account().add(long);
  assert.ok(full.notices.some(n => n.code === 'day-cap'));
  assert.ok(summarizeBatch([soft, full], [run(12, 60, 10), long]).capLine);
});

test('6 묶음 중간의 3단계 알림이 뒤의 2단계보다 우선한다', () => {
  const { store, add } = account();
  const results = [8, 9, 10].map(day => add(run(day, 20, 3)));
  results.push(add(run(11, 65, 10)), add(run(12, 90, 14)));
  assert.ok(results.at(-1).notices.some(n => n.level === 2));
  const sum = summarizeBatch(results, store.get('runs'));
  assert.equal(sum.notice.level, 3);
  assert.equal(sum.notice.code, 'daily_time_spike');
});

// 브라우저 대신 화면이 만든 글과 단추를 모은다.
const texts = node => typeof node === 'string' ? [node] : (node?.kids ?? []).flatMap(texts);
const nodes = node => [node, ...(node?.kids ?? []).flatMap(nodes)];
const h = (tag, attrs, ...kids) => ({
  tag, attrs, kids: kids.flat(), nodeType: 1, dataset: {}, style: { setProperty() {} },
  classList: { add() {}, remove() {} }, setAttribute() {}, focus() {}, remove() {},
  addEventListener() {}, removeEventListener() {}, showModal() { this.open = true; },
  append(...items) { this.kids.push(...items); },
  replaceChildren(...items) { this.kids = items; },
  querySelector(selector) { return nodes(this).find(node => node?.tag === selector); },
});
const ui = {
  h, loadCss() {}, header: (...args) => h('header', {}, ...args), icon() {}, statBar() {}, INFO: {},
  titleWithInfo: node => node, button: (label, onclick) => h('button', { onclick }, label),
  vibrate() {}, info() {}, card: (...kids) => h('section', {}, ...kids),
};
function home(store) {
  let lines, draws = 0;
  const container = h('main', {});
  container.replaceChildren = page => { container.kids = [page]; lines = texts(page); draws++; };
  const screen = mount(container, {
    store, labels, goals: goals.make(store), goalsLib: goals, ui,
    applyRun: id => applyRunToStore(store, engine, id),
    engine: { stageProgress: () => ({ stage: 1, average: 1, next: 2, toNext: 1 }), displayStats: engine.displayStats, newBody: engine.newBody },
    character: { render() {} }, shownCharacter() {}, petLook() {}, pets: { card() {} }, badges: { revealPending() {} },
    line: () => '', weeklyStreak: () => ({}), pendingRuns: () => [], growthBattery: () => growthBatteryFor(store, engine),
  });
  return { ...screen, container, text: () => lines.join('\n'), draws: () => draws };
}

test('6 첫 주 홈에서 묶음 반영을 누르면 결과에 거리 알림이 한 번 보인다', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(10) });
  const previous = globalThis.document;
  const body = h('body', {});
  globalThis.document = { body, createElement: tag => h(tag, {}), createTextNode: text => text };
  const { store } = account();
  store.set('settings', { bodyChangeVisible: false });
  store.set('runs', [run(8, 20, 3), run(10)]);
  const view = home(store);
  t.after(() => { view.unmount(); globalThis.document = previous; });
  nodes(view.container).find(n => n?.tag === 'button' && texts(n).includes('달린 기록 2개 성장에 반영하기')).attrs.onclick();
  await Promise.resolve();
  const dialog = body.querySelector('dialog');
  assert.equal(texts(dialog).filter(line => /3\.0km.*5\.0km/.test(line)).length, 1);
  assert.doesNotMatch(texts(dialog).join('\n'), /하루·주간 한도/);
});

test('7 주간 성장량이 줄어도 오른 값이 있으면 결과와 홈에 종료 안내가 없다', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(14) });
  const { store, add } = account();
  for (const day of [8, 10, 12, 14]) {
    const result = add(run(day, 60, 10));
    if (day < 12) continue;
    assert.ok(store.get('app').lastRun.weekCap);
    assert.ok(Object.values(result.gains).some(n => n > 0));
    assert.notEqual(growthSummary(result).capMessage, LIMITS.week);
    assert.equal(summarizeBatch([result], [run(day)]).capLine, null);
    const view = home(store);
    t.after(() => view.unmount());
    assert.ok(!view.text().includes(LIMITS.week));
  }
});

test('7 반올림으로 증가량이 0이어도 다음 날 성장할 수 있다', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(12) });
  const { store, add } = account(1);
  for (let day = 1; day < 12; day++) add(run(day, 75, 12.5));
  const result = add(run(12, 75, 12.5));
  assert.ok(store.get('app').lastRun.weekCap);
  assert.ok(Object.values(result.gains).every(n => n === 0));
  assert.equal(result.sweat, 0);
  assert.notEqual(growthSummary(result).capMessage, LIMITS.week);
  const view = home(store);
  t.after(() => view.unmount());
  assert.ok(!view.text().includes(LIMITS.week));
  assert.ok(Object.values(add(run(13, 75, 12.5)).gains).some(n => n > 0));
});

test('8 반영 전 기록과 지속력 한도는 오늘 전체 성장을 끝내지 않는다', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(8) });
  const { store, add } = account();
  add(run(8, 30, 5, '07:00'));
  const morning = growthBatteryFor(store, engine);
  const later = run(8, 30, 5, '20:00');
  store.set('runs', [...store.get('runs'), later]);
  assert.deepEqual(growthBatteryFor(store, engine), morning);
  const waiting = home(store);
  assert.match(waiting.text(), /이번 주 달린 날 1일 · 합계 5\.0km/);
  waiting.unmount();
  const result = applyRunToStore(store, engine, later.id);
  assert.ok(result.notices.some(n => n.code === 'stat-cap'));
  assert.ok(growthBatteryFor(store, engine).percent > 0);
  assert.equal(growthBatteryFor(store, engine).dayCapHit, false);
  const view = home(store);
  t.after(() => view.unmount());
  assert.ok(!view.text().includes(LIMITS.day));
  assert.ok(Object.values(add(run(8, 20, 3, '22:00')).gains).some(n => n > 0));
});

test('8 하루 전체 한도일 때만 홈 성장 여유가 0이 된다', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(8) });
  const { store, add } = account();
  add(run(8, 180, 30, '12:00'));
  assert.equal(growthBatteryFor(store, engine).percent, 0);
  const view = home(store);
  t.after(() => view.unmount());
  assert.ok(view.text().includes(LIMITS.day));
});

test('10 첫 목표 저장 즉시 주간 선물과 배지를 한 번만 준다', t => {
  t.mock.timers.enable({ apis: ['Date'], now: at(10) });
  const { store, add, g, close } = account();
  add(run(8, 20, 3));
  add(run(10));
  assert.deepEqual(weekly(store), []);
  assert.equal(firstBadge(store), undefined);
  const page = h('main', {});
  const screen = mountGoals(page, { store, goals: g, goalsLib: goals, catalog, labels, ui, toast() {},
    saveGoalTarget: target => saveGoalTarget(store, engine, target) });
  t.after(() => screen.unmount());
  const click = label => nodes(page).find(n => n?.tag === 'button' && texts(n).includes(label)).attrs.onclick();
  click('주 2회');
  click('이 목표로 정하기');
  assert.deepEqual(weekly(store), ['2027-02-08']);
  assert.equal(firstBadge(store).at, at(10).toISOString());
  saveGoalTarget(store, engine, choice(2), at(11));
  assert.equal(g.read().achieved, 0);
  assert.deepEqual(g.read().pending, []);
  close(16);
  assert.deepEqual(weekly(store), ['2027-02-08']);
  assert.equal(firstBadge(store).at, at(10).toISOString());
  assert.equal(g.read().achieved, 1);
});

test('11 한국 자정과 앱 복귀 때 날짜가 바뀌면 홈을 다시 그린다', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at(15, '00:00').getTime() - 3000 });
  const previous = globalThis.document;
  globalThis.document = new EventTarget();
  t.after(() => { globalThis.document = previous; });
  const { store, add, g } = account();
  g.setTarget(choice(2), at(8));
  add(run(12));
  add(run(14));
  const view = home(store);
  t.after(() => view.unmount());
  assert.match(view.text(), /^안녕하세요\n2월 14일 \(일\)/);
  assert.match(view.text(), /주 2회 · 2일 \/ 60분/);
  t.mock.timers.tick(3000);
  await Promise.resolve();
  assert.match(view.text(), /^안녕하세요\n2월 15일 \(월\)/);
  assert.match(view.text(), /주 2회 · 0일 \/ 0분/);
  const resume = async () => { document.dispatchEvent(new Event('visibilitychange')); await Promise.resolve(); };
  await resume();
  assert.equal(view.draws(), 2);
  t.mock.timers.setTime(at(16).getTime());
  await resume();
  assert.match(view.text(), /^안녕하세요\n2월 16일 \(화\)/);
  view.unmount();
  t.mock.timers.tick(86400000);
  await resume();
  assert.equal(view.draws(), 3);
});
