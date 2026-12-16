import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import * as engine from '../../../engine/index.js';
import * as catalog from '../catalog.js';
import * as labels from '../labels.js';
import * as inbox from '../inbox.js';
import * as tester from '../tester.js';
import * as appearance from '../appearance.js';
import { store } from '../store.js';
import { make as wallet } from '../wallet.js';
import * as badges from '../badges.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { healthImportBody } from '../health-ui.js';
import { recorded } from '../permissions.js';
import { giftTotals } from '../../screens/gift-sheet.js';
import { deliverGift, grantGifts, resolveOwned } from '../gift-grant.js';
import { mount as shop } from '../../screens/shop.js';
import { mount as wardrobe, equippedBonuses } from '../../screens/wardrobe.js';
import { look } from '../../copy/look.js';

const now = new Date('2026-12-17T12:00:00+09:00');
const runner = { name: '새벽바람', stage: 1, equipped: {} };
const band = (quality, value) => ({ type: 'gear', slot: 'accessory', grade: 0, stat: 'cardio', quality, bonus: { cardio: value } });
const daily = key => ({ kind: 'daily', key });
const day = d => '2026-12-' + String(d).padStart(2, '0');
const run = d => ({ id: day(d), startedAt: day(d) + 'T08:00:00+09:00', source: 'health', activity: 'run',
  applied: true, durationSec: 1800, distanceM: 5000 });
const account = { app: { onboarded: true, storeVersion: 4 }, profile: { joinedAt: day(7) + 'T00:00:00+09:00', birthDate: '1996-01-01' }, runs: [] };
const backup = () => readBackup(JSON.stringify(makeBackup(store, { now })));

function replaceGlobal(t, key, value) {
  const old = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else delete globalThis[key]; });
}

// 실제 저장 모듈을 쓰되 시험마다 다른 기기처럼 시작한다.
function device(t, data = {}) {
  const values = new Map();
  const storage = {
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  replaceGlobal(t, 'localStorage', storage);
  store.transaction(draft => {
    for (const [key, value] of Object.entries({ character: runner, inventory: [], ...data })) draft.set(key, value);
  });
  return storage;
}

// 화면이 만든 단추를 눌러 확인 창까지 따라간다.
const nodes = el => [el, ...(el?.children ?? []).flatMap(nodes)];
const textOf = el => nodes(el).filter(n => typeof n === 'string').join('');
const h = (tag, attrs, ...children) => ({
  tag, attrs, children: children.flat(), dataset: {},
  get firstChild() { return this.children[0]; },
  append(...items) { this.children.push(...items); },
  replaceChildren(...items) { this.children = items; },
  setAttribute(key, value) { this.attrs[key] = value; },
  contains() { return false; }, querySelector() { return null; },
});
function screen(t, mount) {
  replaceGlobal(t, 'document', {});
  const root = h('main', {});
  const view = { root, routes: [], messages: [] };
  const ui = {
    h, INFO: {}, loadCss() {}, icon() {}, info() {}, itemImg() {}, soon() {}, badge() {}, note() {},
    card: child => child, button: (label, onclick) => h('button', { onclick }, label),
    sheet(options) { view.sheet = options; return () => {}; },
  };
  const mounted = mount(root, {
    store, engine, ui, catalog, labels, appearance, wallet: wallet(store), petsPhase2: () => false,
    ownedItems: () => resolveOwned(store.get('inventory')), shownCharacter: ch => appearance.shownCharacter(store, ch),
    character: { render: () => ({ destroy() {} }) }, petLook: () => ({}),
    navigate: route => view.routes.push(route), toast: msg => view.messages.push(msg),
  });
  t.after(() => mounted.unmount());
  return view;
}

test('2 가방 저장이 실패하면 잔액을 지키고 다시 사면 한 번만 차감한다', async t => {
  const storage = device(t, { wallet: { sweatRun: 130, sweatBattle: 70 } });
  const view = screen(t, shop);
  const id = 'skin-shoes-white';
  const buy = () => nodes(view.root).find(n => n?.attrs?.['aria-label'] === '흰 신발 사기').attrs.onclick();
  buy();
  const confirm = view.sheet.actions[0].onclick;
  const save = storage.setItem;
  storage.setItem = (key, value) => {
    if (key.startsWith('runee.v2.k.inventory~')) throw new DOMException('inventory', 'QuotaExceededError');
    save(key, value);
  };
  confirm();
  assert.deepEqual(view.messages, []);
  assert.equal(store.get('trialStats'), null);
  const reopened = (await import('../store.js?reopen')).store;
  for (const s of [store, reopened]) {
    assert.equal(wallet(s).total(), 200);
    assert.deepEqual(s.get('inventory'), []);
  }
  storage.setItem = save;
  buy();
  view.sheet.actions[0].onclick();
  confirm();
  assert.equal(reopened.get('wallet').sweatRun, 50);
  assert.equal(reopened.get('wallet').sweatBattle, 0);
  assert.deepEqual(reopened.get('inventory').map(i => i.id), [id]);
  assert.equal(reopened.get('trialStats').sweatBuys, 1);
});

test('3 새 폰에서 권한을 다시 묻고 기록 읽기 중 권한이 사라져도 재시도한다', async t => {
  device(t, { ...account, settings: { permissionsAsked: { health: 'granted', route: 'granted', photo: 'informed' },
    batteryAsked: true, hideRouteEnds: true, largeText: true } });
  const file = backup();
  restoreBackup(store, engine, file, { now });
  assert.deepEqual(store.get('settings'), { permissionsAsked: {}, hideRouteEnds: true, largeText: true });
  assert.equal(file.data.settings.permissionsAsked.health, 'granted');
  let granted = false, requests = 0, reads = 0;
  const status = () => ({ readAuthorized: granted ? ['workouts', 'distance'] : [] });
  const plugin = {
    isAvailable: () => ({ available: true }), checkAuthorization: status,
    requestAuthorization() { requests++; granted = true; return status(); },
    queryWorkouts() {
      reads++;
      if (reads === 1) { granted = false; throw new Error('permission lost'); }
      assert.ok(granted);
      return { workouts: [] };
    },
  };
  replaceGlobal(t, 'Capacitor', { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => plugin });
  replaceGlobal(t, 'document', { getElementById: () => ({}) });
  replaceGlobal(t, 'MutationObserver', class { observe() {} disconnect() {} });
  const ctx = { store, engine, ui: {
    h, button: (label, onclick) => h('button', { onclick }, label),
    sheet: ({ actions }) => queueMicrotask(actions[0].onclick),
  } };
  let imported = 0;
  const [, , go] = healthImportBody(ctx, { onImported: () => imported++ });
  await go.attrs.onclick();
  assert.equal(reads, 1);
  assert.equal(imported, 0);
  assert.equal(requests, 1);
  await go.attrs.onclick();
  assert.equal(requests, 2);
  assert.equal(imported, 1);
  assert.equal(recorded(ctx, 'health'), 'granted');
  assert.equal(recorded(ctx, 'route'), null);
  await go.attrs.onclick();
  assert.equal(requests, 2);
});

test('5 옛 백업 복원 직후 장비 세 칸과 내 모습 고정이 돌아온다', t => {
  const equipped = { shoes: 'shoes-basic', top: 'top-basic', accessory: 'acc-band' };
  device(t, { ...account, app: { onboarded: true, storeVersion: 1 }, character: { ...runner, equipped },
    inventory: Object.values(equipped).map(id => ({ id })), settings: { bodyChangeVisible: false }, runs: [run(12)] });
  const file = backup();
  store.set('appearance', { lockStage: 4 });
  restoreBackup(store, engine, file, { now });
  const ch = store.get('character');
  assert.deepEqual(ch.equipped, { shoes: 'shoes-1', top: 'top-1', accessory: 'acc-headband' });
  const worn = equippedBonuses(resolveOwned(store.get('inventory')), ch);
  assert.equal(worn.length, 3);
  assert.equal(engine.gearBonus(worn).sum, 0.4);
  assert.equal(ch.stage, 2);
  assert.equal(appearance.shownCharacter(store, ch).stage, 1);
  const current = backup();
  restoreBackup(store, engine, current, { now });
  assert.deepEqual(store.get('inventory'), current.data.inventory);
  assert.equal(appearance.read(store).lockStage, 1);
});

test('6 받을 러닝복은 상점과 미리보기에서 선물함을 열고 결제하지 않는다', t => {
  device(t, { wallet: { sweat: 300 } });
  const view = screen(t, shop);
  const name = catalog.itemById(tester.OUTFIT_ID).name;
  const find = (label, root = view.root) => nodes(root).find(n => n?.attrs?.['aria-label'] === label);
  find(name + ' · ' + look.shape.state.locked).attrs.onclick();
  find(name + ' 사기').attrs.onclick();
  const confirm = view.sheet.actions[0].onclick;
  inbox.add(store, tester.entryOf('frame', now.toISOString()));
  assert.equal(find(name + ' 사기'), undefined);
  find(name + ' 선물함 열기').attrs.onclick();
  const card = nodes(view.root).find(n => n?.tag === 'article' && find(name + ' 선물함 열기', n));
  nodes(card).find(n => n?.tag === 'button' && textOf(n) === look.previewButton).attrs.onclick();
  assert.equal(view.sheet.actions[0].label, '선물함 열기');
  view.sheet.actions[0].onclick();
  assert.deepEqual(view.routes, ['inbox', 'inbox']);
  confirm(); // 선물이 오기 전에 열어 둔 확인 창
  assert.equal(wallet(store).total(), 300);
  assert.deepEqual(store.get('inventory'), []);
  assert.equal(inbox.claimAll(store).count, 1);
  assert.equal(store.get('inventory').filter(i => i.id === tester.OUTFIT_ID).length, 1);
  assert.equal(find(name + ' 선물함 열기'), undefined);
  assert.equal(find(name + ' 사기'), undefined);
});

test('9 모두 열기는 교체한 장비도 땀방울로 세고 가방에 남은 품질만 센다', t => {
  device(t, { ...account, profile: { ...account.profile, userId: 'u2' }, runs: [7, 9, 11, 14, 15, 16].map(run),
    goals: { startedWeek: day(7), target: { type: 'days', n: 3 } }, gifts: { since: account.profile.joinedAt, entries: [] } });
  const entries = grantGifts(store, engine, { now });
  assert.equal(entries.length, 8);
  const totals = giftTotals(entries);
  assert.equal(totals.converted, 3);
  assert.equal(totals.sweat, 15);
  assert.equal(totals.gearCount, 2);
  assert.deepEqual(totals.gear, { plain: 0, fine: 1, select: 1 });
  const saved = store.get('gifts').entries;
  assert.deepEqual(giftTotals(saved), totals);
  for (const entry of saved) for (const item of entry.items) if (item.replaced) delete item.replaced.ids;
  assert.deepEqual(giftTotals(saved, store.get('inventory')), totals, '교체한 번호가 없는 옛 원장');
  // 이전에 열었던 장비를 교체했으면 이번 선물로 남는 장비는 그대로 한 개다.
  const upgrade = entries.find(entry => entry.items.some(item => item.replaced));
  const one = giftTotals([upgrade]);
  assert.equal(one.gearCount, 1);
  assert.equal(one.converted, 1);
});

test('10 일곱 요일 손목 밴드는 실제로 주는 판에서만 보상으로 보인다', t => {
  device(t, { runs: [3, 5, 7, 9, 11, 13, 15].map(run) });
  const reveal = () => badges.pendingReveals(store).find(b => b.id === 'hidden-seven-days');
  const bands = () => store.get('inventory').filter(i => i.id === 'acc-seven-band');
  badges.sync(store, now);
  assert.equal(reveal().reward, undefined);
  assert.equal(bands().length, 0);
  store.set('dev', { petsPhase2: true });
  badges.sync(store, now);
  badges.sync(store, now);
  assert.match(reveal().reward, /일곱 요일 손목 밴드/);
  assert.equal(bands().length, 1);
});

test('11 정식 판은 저장값과 주소의 개발 스위치를 무시하고 백업에서도 받지 않는다', async t => {
  // 빌드 파일을 건드리지 않고 이 두 모듈에서만 출시 표시를 바꾼다.
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === './release-flag.js' && context.parentURL?.endsWith('?public')) {
        return { url: 'data:text/javascript,export const RELEASE = true', shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  t.after(() => hooks.deregister());
  const features = await import('../features.js?public');
  const releaseBackup = await import('../backup.js?public');
  const dev = { petsPhase2: true, friendsCode: true };
  device(t, { ...account, dev });
  assert.equal(features.petsPhase2(store), false);
  assert.equal(features.friendsCode(store), false);
  assert.equal(features.showDevPanel(store, '?dev=1'), false);
  assert.equal(features.applyUrlFlags(store, '?phase=2'), false);
  assert.equal(features.applyLadderFlag(store, '?ladder=1'), false);
  const file = backup();
  assert.equal(Object.hasOwn(file.data, 'dev'), false);
  file.data.dev = dev;
  releaseBackup.restoreBackup(store, engine, file, { now });
  assert.equal(store.has('dev'), false);
  features.setPetsPhase2(store, true);
  assert.equal(store.has('dev'), false);
});

test('12 완주 선물 장비의 가방 목록과 상세에 같은 받은 곳이 나온다', t => {
  device(t);
  const gift = deliverGift(store, daily('2026-12-17'), band('plain', 0.15), 0, 'u0', now);
  const view = screen(t, wardrobe);
  const row = nodes(view.root).find(n => n?.attrs?.['data-control'] === 'item-' + gift.itemId);
  assert.match(textOf(row), /완주 선물/);
  row.attrs.onclick();
  assert.match(textOf(view.sheet.body), /받은 곳완주 선물/);
});
