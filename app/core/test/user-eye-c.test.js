import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { competition } from '../../copy/competition.js';
import { BACKUP_TITLE, RUN_NOTICE } from '../../copy/run-8.js';
import { selectNotices } from '../../run/lib/notices.js';
import { mount as mountGoals } from '../../screens/goals.js';
import { mount as mountShop } from '../../screens/shop.js';
import * as catalog from '../catalog.js';
import * as labels from '../labels.js';
import * as goalsLib from '../goals.js';
import { make as makeWallet } from '../wallet.js';
import { INFO } from '../../copy/ko.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('소개는 첫 장에만 권한을 안내하고 외형 단계를 표시하지 않는다', () => {
  const intro = read('../../screens/onboarding.js').split('if (current.slide) {')[1].split('if (current.customize)')[0];
  assert.match(intro, /index === 0 \? note\(LOOK\.introPermission\) : null/);
  assert.doesNotMatch(intro, /shownStage|}단계/);
});

test('첫 선물은 홈을 주 단추로, 주간 목표를 보조 단추로 연다', () => {
  const onboarding = read('../../screens/onboarding.js');
  assert.match(onboarding, /footer\(button\('주간 목표 고르기', \(\) => ctx.navigate\('goals'\), 'lg block'\),\s*button\('홈으로', \(\) => ctx.navigate\('home'\), 'primary lg block'\)\)/);
});

test('설정의 알림 제목과 설명은 첫 단계 토글과 백업 위치를 드러낸다', () => {
  assert.equal(RUN_NOTICE.setting, '평소보다 조금 많이 달린 날 알림');
  assert.equal(RUN_NOTICE.info[0], '내 최근 기록보다 조금 많이 달린 날 알려 줘요.');
  assert.match(RUN_NOTICE.info[1], /훨씬 많이 달린 날의 알림은 늘 보여요/);
  const notices = [1, 2, 3].map(level => ({ level, text: '달리기 알림 ' + level }));
  assert.deepEqual(selectNotices(notices, { loadNotices: false }).map(item => item.level), [3, 2]);
  assert.deepEqual(selectNotices(notices, { loadNotices: true }).map(item => item.level), [3, 2, 1]);
  assert.equal(BACKUP_TITLE, '백업·자료 옮기기');
  const settings = read('../../screens/settings.js');
  assert.match(settings, /settingSwitch\('loadNotices', RUN_NOTICE.setting, true, null, RUN_NOTICE.info\)/);
  assert.match(settings, /section\(BACKUP_TITLE,/);
});

function node(tag, attrs, ...kids) {
  const el = {
    tag, attrs, kids: [], disabled: false,
    replaceChildren(...children) { this.kids = children.flat(Infinity).filter(value => value != null && value !== false); },
    append(...children) { this.replaceChildren(this.kids, children); },
    setAttribute(key, value) { this.attrs[key] = value; },
    click() { if (!this.disabled) this.attrs?.onclick?.(); },
  };
  el.replaceChildren(kids);
  return el;
}

function storeOf(seed = {}) {
  const values = new Map(Object.entries(seed));
  const listeners = new Map();
  return {
    get: key => structuredClone(values.get(key)),
    transaction(change) { return change(this); },
    set(key, value) {
      values.set(key, structuredClone(value));
      for (const listener of listeners.get(key) ?? []) listener();
    },
    subscribe(key, listener) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(listener);
      return () => listeners.get(key).delete(listener);
    },
  };
}

const ui = {
  h: node, button: (label, onclick) => node('button', { onclick }, label),
  card: (...kids) => node('div', {}, kids), icon() {}, badge() {}, info() {},
  itemImg() {}, loadCss() {}, soon() {}, INFO: {},
};
const descendants = function* (root) {
  yield root;
  for (const child of root.kids ?? []) yield* descendants(child);
};
const contents = root => [...descendants(root)].filter(value => typeof value === 'string');

test('상점은 땀방울을 받는 곳을 안내하고, 꾸미기와 러닝복 둘 다 잔액에 맞춰 단추를 바꾼다', t => {
  const store = storeOf();
  const wallet = makeWallet(store);
  const container = node('main', {});
  const sheets = [];
  const screen = mountShop(container, {
    catalog, labels: {}, store, wallet, toast() {},
    ownedItems: () => [], petsPhase2: () => false,
    ui: { ...ui, sheet: options => { sheets.push(options); return () => {}; } },
  });
  t.after(() => screen.unmount());

  // 땀방울 모으는 길은 화면에 늘 두지 않고 상점 ⓘ에 둔다(2026-12-16 원칙 17)
  assert.ok(!contents(container).some(text => text.includes('땀방울을 모아요')));
  const explanation = INFO.shop.find(text => text.includes('땀방울은'));
  for (const source of ['달린 기록', '대결', '주간 목표', '완주 선물']) assert.ok(explanation.includes(source));
  const buyFor = name => [...descendants(container)].find(el => el.tag === 'button' && el.attrs['aria-label'] === name + ' ' + el.kids[0]);
  const outfit = catalog.SHOP.sweat.find(product => product.id === 'outfit-dawn');
  const decor = catalog.SHOP.sweat.find(product => product.id.startsWith('frame-') && !product.hidden && !product.later);
  const swatch = [...descendants(container)].find(el => el.tag === 'button' && el.attrs['aria-label']?.startsWith(outfit.name + ' ·'));
  swatch.click();
  for (const product of [outfit, decor]) {
    const buy = buyFor(product.name);
    assert.ok(buy, product.name);
    assert.equal(buy.disabled, true);
    assert.deepEqual(buy.kids, [`땀방울 ${product.price}개 더 필요`]);
    buy.click();
  }
  assert.equal(sheets.length, 0);

  wallet.earnRun(Math.max(outfit.price, decor.price));
  for (const product of [outfit, decor]) {
    const buy = buyFor(product.name);
    assert.equal(buy.disabled, false);
    assert.deepEqual(buy.kids, ['사기']);
  }
  buyFor(outfit.name).click();
  assert.equal(sheets.at(-1).title, '땀방울로 살까요?');
  const before = wallet.total();
  sheets.at(-1).actions[0].onclick();
  assert.equal(wallet.total(), before - outfit.price);
  assert.equal(store.get('inventory')[0].id, outfit.id);
  assert.equal(buyFor(decor.name).disabled, true);
});

const now = new Date('2026-12-01T03:00:00Z');
const joinedAt = '2026-11-22T15:00:00Z'; // 한국 시간 월요일 자정
const run = (date, minutes = 25) => ({ startedAt: date + 'T03:00:00Z', durationSec: minutes * 60, source: 'gps' });
const history = ['23', '25', '27', '29'].map(day => run(`2026-11-${day}`));

test('주간 목표 평균은 한국 시간으로 가입한 주부터 세고 이번 주와 가입 전 주는 뺀다', () => {
  const records = [...history, run('2026-12-01'), run('2026-11-22')];
  assert.deepEqual(goalsLib.recentAverage(records, now, undefined, joinedAt), { days: 4, minutes: 100, weeks: 1 });
  assert.equal(goalsLib.recommendedChoice(records, 'days', now, joinedAt).n, 4);
  assert.equal(goalsLib.recommendedChoice(records, 'minutes', now, joinedAt).n, 90);
  assert.deepEqual(goalsLib.recentAverage(history, now, undefined, '2026-10-12T03:00:00Z'), { days: 1, minutes: 25, weeks: 4 });
});

test('가입일 없는 자료는 가장 이른 유효한 달리기 주부터 쉬었던 주도 함께 센다', () => {
  const legacy = [history[0], run('2026-11-11'), { ...run('2026-10-01'), past: true }, { ...run('2026-10-02'), source: 'manual' }];
  assert.deepEqual(goalsLib.recentAverage(legacy, now), { days: 2 / 3, minutes: 50 / 3, weeks: 3 });
  assert.deepEqual(goalsLib.recentAverage([], now, undefined, joinedAt), { days: 0, minutes: 0, weeks: 1 });
  assert.equal(goalsLib.recentAverage([run('2026-12-01')], now), null);
  assert.equal(goalsLib.recommendedChoice(history, 'days', now, '2026-11-30T03:00:00Z'), null);
});

test('주간 목표 화면은 실제 주 수와 그 평균에 맞춘 추천을 보여 주고 첫 주에는 평균을 숨긴다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  for (const [joined, expected] of [[joinedAt, true], ['2026-11-30T03:00:00Z', false]]) {
    const store = storeOf({ runs: history, profile: { joinedAt: joined } });
    const container = node('main', {});
    const screen = mountGoals(container, {
      goalsLib, goals: goalsLib.make(store), store, ui, toast() {}, catalog, labels,
    });
    const text = contents(container);
    assert.equal(text.includes('지난 1주 평균 주 4회'), expected);
    assert.equal(text.includes('지난 1주 평균 주 100분'), expected);
    assert.equal(text.includes('아직 지난주 기록이 없어요.'), !expected);
    const choice = [...descendants(container)].find(el => el.tag === 'button' && contents(el).includes('주 4회'));
    assert.equal(contents(choice).includes('추천'), expected);
    screen.unmount();
  }
});

test('대결 결과는 그 경기 인원으로 순위를 말하고, 리그 인원 기준 예상 문구는 두지 않는다(2026-12-16)', () => {
  assert.equal(competition.ofPlayers(8), '위 / 8명');
  assert.equal(competition.aheadCount, undefined);
});

test('내 모습과 화면 스타일의 짧은 글은 한 줄이고, 자동 모습 체크는 글과 공간을 나눈다', () => {
  const growth = read('../../screens/growth.css');
  const settings = read('../../screens/settings.css');
  assert.match(growth, /\.rn-growth__stages\s*\{[^}]*repeat\(3,/);
  assert.match(growth, /\.rn-growth__lookchoice strong\s*\{\s*white-space: nowrap;/);
  assert.match(growth, /\[data-control="look-auto"\]\[aria-pressed="true"\]::after\s*\{\s*position: static;/);
  assert.match(settings, /\.rn-settings__style:has\(\[data-ui-style\]\)\s*\{\s*flex: 1;/);
  assert.match(settings, /\.rn-settings__style \[data-ui-style\]\s*\{\s*white-space: nowrap;/);
});

