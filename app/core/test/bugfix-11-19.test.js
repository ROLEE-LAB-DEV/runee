import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import * as engine from '../../../engine/index.js';
import * as app from '../app.js';
import { store } from '../store.js';
import { evaluate, pendingReveals } from '../badges.js';
import { longestRunM } from '../milestones.js';
import { addTogether } from '../pet.js';
import { sync } from '../contest-log.js';
import { shownCharacter } from '../appearance.js';
import { playerData, reconcileBattleRewards, recordBattle } from '../../game/lib/data.js';
import { ensure } from '../permissions.js';

const memory = values => ({
  get: (key, fallback) => structuredClone(values[key] ?? fallback),
  set: (key, value) => { values[key] = structuredClone(value); },
});
const date = day => `2026-11-${String(day).padStart(2, '0')}T09:00:00+09:00`;
const run = (day, extra = {}) => ({ id: `r${day}`, startedAt: date(day), durationSec: 3600,
  distanceM: 10000, applied: true, source: 'health', ...extra });

test('1. 저장 용량 초과 뒤 같은 기록을 다시 반영하면 몸과 보상이 한 번만 저장된다', t => {
  const values = new Map();
  let fail = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem(key, value) { if (fail && !key.endsWith('.runs')) throw new Error('QuotaExceededError'); values.set(key, value); },
    removeItem: key => values.delete(key),
  } });
  t.after(() => { delete globalThis.localStorage; });
  const record = run(9, { applied: false });
  const body = engine.newBody();
  store.set('body', body);
  store.set('runs', [record]);
  store.set('wallet', { sweat: 10 });
  store.set('pets', { v: 2, active: 'pet-dog', owned: { 'pet-dog': { name: '콩이', role: 'pace', metAt: date(8), sweat: 0 } }, queue: [], log: [{ id: 'pet-dog', since: date(8) }] });
  const apply = () => app.applyRunToStore(store, engine, record.id);
  fail = true;
  assert.throws(apply, /QuotaExceededError/);
  assert.deepEqual(store.get('runs'), [record]);
  assert.deepEqual(store.get('body'), body);
  assert.equal(store.get('wallet').sweat, 10);
  assert.equal(store.get('pets').owned['pet-dog'].sweat, 0);
  fail = false;
  const seen = [];
  const unsubscribe = store.subscribe('runs', () => seen.push(store.get('wallet').sweat));
  try {
    const result = apply();
    assert.ok(result.sweat > 0);
    assert.deepEqual(seen, [10 + result.sweat]);
    assert.equal(store.get('pets').owned['pet-dog'].sweat, result.sweat);
    assert.equal(apply(), null);
    assert.equal(store.get('history').length, 1);
    assert.equal(store.get('wallet').sweat, 10 + result.sweat);
    store.set('wallet', { ...store.get('wallet'), sweat: 0, sweatRun: 0 });
    assert.equal(store.get('wallet').sweat, 0);
    assert.equal(store.get('runs')[0].applied, true);
  } finally { unsubscribe(); }
});

test('2. 위치 응답을 기다리는 중 화면을 닫으면 녹화를 시작하지 않는다', async t => {
  let accept, grant, started = 0;
  const controller = new AbortController();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(ok) { grant = ok; } } });
  t.after(() => { delete navigator.geolocation; });
  for (const [name, value] of Object.entries({ document: { getElementById: () => ({}) },
    MutationObserver: class { observe() {} disconnect() {} } })) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { delete globalThis[name]; });
  }
  const ctx = { store: memory({}), toast() {}, ui: { h() {}, sheet({ actions }) { accept = actions[0].onclick; } } };
  const recording = ensure(ctx, 'route', { signal: controller.signal }).then(allowed => { if (allowed) started++; });
  accept();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof grant, 'function');
  controller.abort();
  grant();
  await recording;
  assert.equal(started, 0);
  assert.equal(ctx.store.get('settings'), undefined);
});

test('3. 걷기는 배지와 5km·10km 기념 기록에서 빠지고 옛 기록은 센다', () => {
  const walks = Array.from({ length: 12 }, (_, i) => run(1 + i, {
    startedAt: new Date(Date.parse(date(1)) + i * 3 * 86400000).toISOString(), activity: 'walk',
  }));
  assert.equal(longestRunM(walks), 0);
  assert.deepEqual(evaluate(memory({ runs: walks })).filter(badge => badge.met), []);
  const legacy = run(15);
  assert.equal(longestRunM([...walks, legacy]), legacy.distanceM);
  assert.equal(evaluate(memory({ runs: [...walks, legacy] })).find(badge => badge.id === 'badge-steady-1').now, 1);
  const goalState = memory({ runs: [run(9, { activity: 'walk' }), run(10, { activity: 'walk' })],
    goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-09', settled: [], achieved: 0, pending: [] } });
  app.settleOnStart(goalState, new Date(2026, 10, 19, 12));
  assert.equal(goalState.get('goals').achieved, 0);
  assert.deepEqual(pendingReveals(goalState), []);
});

test('4. 잔액 795개에서 대결 보상을 정산하면 800개에 멈추고 다시 지급하지 않는다', () => {
  const state = memory({ wallet: { sweat: 795 }, battles: [{ rewardId: 'r', rewards: { official: true, sweat: 15 } }] });
  reconcileBattleRewards(state);
  assert.equal(state.get('wallet').sweat, 800);
  assert.deepEqual(state.get('wallet').appliedRewardIds, ['r']);
  state.set('wallet', { ...state.get('wallet'), sweat: 790, sweatRun: 785 });
  reconcileBattleRewards(state);
  assert.equal(state.get('wallet').sweat, 790);
  state.set('wallet', { ...state.get('wallet'), sweat: 810 });
  reconcileBattleRewards(state);
  assert.equal(state.get('wallet').sweat, 800);
});

test('5. 펫을 만난 주 전체의 부하 중 동행분만 정산하고 늦은 기록도 다시 배분한다', () => {
  const before = run(9, { durationSec: 10800, distanceM: 26100, zones: [0, 0, 180, 0, 0] });
  const after = run(13, { ...before, id: 'after', startedAt: date(13) });
  const earlier = run(10, { ...before, id: 'earlier', startedAt: date(10) });
  const state = memory({ pets: { v: 2, active: 'pet-dog', owned: { 'pet-dog': { name: '콩이', role: 'pace', metAt: date(11), sweat: 0 } }, queue: [], log: [{ id: 'pet-dog', since: date(11) }] }, runs: [before, after] });
  const sweatOf = () => state.get('pets').owned['pet-dog'].sweat;
  const first = engine.applyRun(null, before, []);
  const second = engine.applyRun(null, after, [before]);
  assert.equal(second.capped.week, true);
  addTogether(state, after, second.rewards.sweat, engine);
  assert.equal(sweatOf(), (first.rewards.sweat + second.rewards.sweat) / 2);
  state.set('runs', [earlier, after, before]);
  addTogether(state, earlier, 0, engine);
  assert.ok(sweatOf() < (first.rewards.sweat + second.rewards.sweat) / 2);
  const settled = sweatOf();
  addTogether(state, after, second.rewards.sweat, engine);
  assert.equal(sweatOf(), settled);
});

test('6. 출전 장비를 기록하고 옛 판과 같은 입력에 중복된 판을 처리한다', () => {
  const gear = { id: 'shoes-1', slot: 'shoes' };
  const me = { id: 'me', gear: [gear] };
  const state = memory({ character: { equipped: { shoes: 'shoes-4' } } });
  recordBattle({ store: state, engine, draft: { me, entrants: [me], seed: 1 },
    result: { places: [{ id: 'me', rank: 1 }] }, rewards: { official: false },
    history: [], at: date(9), todayCount: 0 });
  const [race] = state.get('battles');
  const old = { id: 'old', place: 2, at: date(10) };
  state.set('battles', [race, old, old]);
  assert.equal(sync(state), 2);
  assert.deepEqual(state.get('contestLog').map(row => row.gearSummary), [
    { shoes: 'shoes-1', top: null, accessory: null }, null,
  ]);
  assert.equal(sync(state), 0);
  const legacyRow = { raceId: 'legacy', kind: 'battle', endedAt: date(8), gearSummary: { shoes: 'shoes-4' } };
  state.set('contestLog', [legacyRow, legacyRow, ...state.get('contestLog')]);
  assert.equal(sync(state), 0);
  assert.deepEqual(state.get('contestLog').map(row => row.gearSummary), [null, race.gearSummary, null]);
});

test('8. 보유한 신발·액세서리 색이 렌더링에 전달되고 성능 장비 ID는 유지된다', async t => {
  const character = { look: { hair: 'short-up' }, bodyType: 'round', stage: 2, equipped: { shoes: 'shoes-2', accessory: 'acc-belt' } };
  const state = memory({ appearance: { skin: { shoes: 'skin-shoes-neon', accessory: 'skin-acc-red' } },
    inventory: [{ id: 'skin-shoes-neon' }, { id: 'skin-acc-red' }] });
  const shown = shownCharacter(state, character);
  assert.deepEqual(shown.equipped, character.equipped);
  assert.deepEqual(shown.skinColors, { shoes: '#c6ff3d', accessory: '#e8453c' });
  const { assemble, partsFor } = await import('../../character/assemble.js');
  assert.ok(partsFor(shown, 'stand').patches.includes('cap'));

  // 신발 마스크와 액세서리 레이어를 대표하는 픽셀을 실제 합성기에 넘긴다.
  const recolored = new Map();
  const fakeDocument = { createElement() {
    let source;
    const context = {
      drawImage(image) { source = image.src; },
      getImageData() { return { data: Uint8ClampedArray.from(source?.includes('-mask.') ? [0, 0, 255, 255] : [128, 128, 128, 255]) }; },
      putImageData({ data }) { if (source) recolored.set(source, Array.from(data)); },
    };
    return { getContext: () => context };
  } };
  const fakeImage = class {
    naturalWidth = 1;
    naturalHeight = 1;
    set src(value) { this.url = value; queueMicrotask(() => this.onload()); }
    get src() { return this.url; }
  };
  for (const [key, value] of Object.entries({ document: fakeDocument, Image: fakeImage })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { delete globalThis[key]; });
  }
  await assemble(shown, 'stand', { 'shoes-2': '#808080' });
  const painted = suffix => [...recolored].find(([url]) => url.endsWith(suffix))?.[1];
  const [r, g, b] = painted('/round-2-stand.webp');
  assert.ok(g > r && r > b);
  const [red, green, blue] = painted('/short-up.cap.webp');
  assert.ok(red > green && red > blue);
  state.set('inventory', []);
  assert.deepEqual(shownCharacter(state, character).skinColors, { shoes: null, accessory: null });
});

test('9. 대결은 고정한 외형을 그리고 능력치는 실제 몸으로 계산한다', () => {
  const body = engine.newBody();
  const state = memory({ body, character: { stage: 4 }, appearance: { lockStage: 2 } });
  const { look, me } = playerData({ store: state, engine: { ...engine, stageOf: () => 4 },
    shownCharacter: character => shownCharacter(state, character) });
  assert.equal(look.stage, 2);
  assert.deepEqual(me.stats, engine.displayStats(body));
});

test('10. 단독 개발 화면에서 위치·사진 안내를 열 수 있는 ctx를 넘긴다', async () => {
  const html = await readFile(new URL('../../run/dev.html', import.meta.url), 'utf8');
  const devScript = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const code = devScript.replace(/^\s*import\s.+;$/gm, '').replace('import.meta.url', 'base');
  const node = { style: { setProperty() {} } };
  let ctx;
  const bootstrap = new Function('mount', 'ui', 'labels', 'engine', 'document', 'localStorage', 'addEventListener',
    'innerWidth', 'innerHeight', 'location', 'base', code);
  const ui = await import('../ui.js');
  bootstrap((_container, input) => { ctx = input; }, ui, {}, {},
    { querySelector: () => node, querySelectorAll: () => [] }, { getItem: () => null, setItem() {} },
    () => {}, 390, 844, { search: '' }, new URL('../../run/dev.html', import.meta.url));
  assert.equal(ctx?.ui?.sheet, ui.sheet);
  assert.equal(ctx?.toast, ui.toast);
});

test('11. 앱을 여는 첫 정산에서 주간 목표를 채우면 숨은 배지도 바로 열린다', () => {
  const state = memory({ goals: { target: { type: 'days', n: 2 }, startedWeek: '2026-11-09',
    settled: [], achieved: 0, pending: [] }, runs: [run(9), run(10)] });
  app.settleOnStart(state, new Date(2026, 10, 19, 12));
  assert.equal(state.get('goals').achieved, 1);
  assert.ok(pendingReveals(state).some(badge => badge.id === 'hidden-first-goal'));
});
