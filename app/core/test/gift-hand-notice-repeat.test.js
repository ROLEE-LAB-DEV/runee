// 2026-12-12 완주 선물 건네기(결과 장면) + "평소보다 많이" 알림 같은 주 반복 줄이기
// (briefs/개발-완주선물건네기-알림반복.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import { GIFT } from '../../copy/ko.js';
import { markRepeatSpikes, softenRepeatNotices, growthFeedback, selectNotices, spikeWeek } from '../../run/lib/notices.js';

function fakeDocument() {
  const make = tag => ({
    tag, nodeType: 1, kids: [], attrs: {}, style: { setProperty() {} }, dataset: {}, parent: null, handlers: {},
    classList: { add() {}, remove() {} },
    addEventListener(type, fn) { this.handlers[type] = fn; }, removeEventListener() {},
    append(...nodes) { for (const node of nodes) { this.kids.push(node); if (node && typeof node === 'object') node.parent = this; } },
    replaceChildren(...nodes) { this.kids = []; this.append(...nodes); },
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(kid => kid !== this); this.parent = null; },
    setAttribute(key, value) { this.attrs[key] = value; },
    showModal() { this.open = true; }, focus() {},
    querySelector(selector) { return walk(this).find(node => node.tag === selector) ?? null; },
    getAnimations: () => [], querySelectorAll() { return []; },
    get isConnected() { return Boolean(this.parent); },
  });
  return { createElement: make, createTextNode: text => text, body: make('body'), head: make('head'), querySelectorAll: () => [], querySelector: () => null };
}
const walk = node => [node, ...(node?.kids ?? []).flatMap(kid => (kid && typeof kid === 'object' ? walk(kid) : []))];
const texts = node => (typeof node === 'string' ? [node] : (node?.kids ?? []).flatMap(texts));
const memoryStore = values => ({ get: (key, fallback) => structuredClone(values[key] ?? fallback), set(key, value) { values[key] = structuredClone(value); }, subscribe: () => () => {} });

const entry = (kind, key) => ({ kind, key, items: [] });

async function openMoment(t, { gifts, unseen = gifts, stageUp = null, notices = [] }) {
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { life.abort(); });
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const opened = [];
  const ctx = { store: memoryStore({ runs: [], settings: {}, body: {} }), navigate() {}, giftsUnseen: () => unseen, openGifts: (...args) => opened.push(args) };
  showGrowthMoment({
    ctx, signal: life.signal, returnFocus: null, runId: 'r1', runIds: ['r1'],
    result: { gains: { endurance: 0.8 }, sweat: 20, gifts, stageUp },
    summary: { gains: [{ stat: 'endurance', label: '지속력', value: '+0.8' }], reasons: [], notices, sweat: 20 },
  });
  const inner = doc.body.kids.at(-1).kids[0];
  return { inner, opened, line: walk(inner).find(node => node?.attrs?.['data-gift-line'] === 'true') };
}

test('이번 달리기로 오늘의 완주 선물이 생기면 결과 장면에 한 줄과 선물 열기 단추가 나온다', async t => {
  const { line, opened } = await openMoment(t, { gifts: [entry('daily', '2026-12-12')] });
  assert.ok(line);
  assert.deepEqual(texts(line).filter(Boolean), [GIFT.arrivedDaily, GIFT.openOne]);
  walk(line).find(node => node.tag === 'button').handlers.click({ stopPropagation() {} });
  assert.equal(opened.length, 1);
  assert.equal(opened[0][0].length, 1);
  assert.equal(opened[0][1], undefined);
});

test('주간 선물만이면 주간 문구, 2개 이상이면 모두 열기 (N개) 단추가 한 번에 연다', async t => {
  const weekly = await openMoment(t, { gifts: [entry('weekly', '2026-12-07')] });
  assert.equal(texts(weekly.line)[0], GIFT.arrivedWeekly);
  const both = [entry('daily', '2026-12-12'), entry('weekly', '2026-12-07')];
  const { line, opened } = await openMoment(t, { gifts: both });
  assert.deepEqual(texts(line).filter(Boolean), [GIFT.arrivedMany(2), '모두 열기 (2개)']);
  walk(line).find(node => node.tag === 'button').handlers.click({ stopPropagation() {} });
  assert.deepEqual(opened[0][1], { all: true });
  assert.equal(opened[0][0].length, 2);
});

test('첫 기록 장면(첫 2단계)과 선물이 없을 때, 이미 연 선물에는 줄이 없다', async t => {
  assert.equal((await openMoment(t, { gifts: [entry('daily', '2026-12-12')], stageUp: { from: 1, to: 2, first: true } })).line, undefined);
  assert.equal((await openMoment(t, { gifts: [], unseen: [] })).line, undefined);
  assert.equal((await openMoment(t, { gifts: [entry('daily', '2026-12-12')], unseen: [] })).line, undefined);
  // 선물 줄은 한 줄 소식 가운데 맨 끝
  const { inner } = await openMoment(t, { gifts: [entry('daily', '2026-12-12')] });
  const news = walk(inner).find(node => node?.attrs?.['data-news'] === 'true');
  assert.equal(news.kids.at(-1).attrs['data-gift-line'], 'true');
});

test('홈의 선물 카드: 2개 이상이면 모두 열기 (N개)가 기본 단추, 하나씩 열기도 남는다', async t => {
  globalThis.document = fakeDocument();
  const { giftCard } = await import('../../screens/gift-sheet.js');
  const calls = [];
  const ctx = { giftsUnseen: () => [entry('daily', '2026-12-10'), entry('daily', '2026-12-11'), entry('daily', '2026-12-12')], openGifts: (...a) => calls.push(a) };
  const card = giftCard(ctx);
  const buttons = walk(card).filter(node => node.tag === 'button');
  assert.deepEqual(buttons.map(node => texts(node)[0]), ['모두 열기 (3개)', GIFT.oneByOne]);
  buttons[0].handlers.click();
  buttons[1].handlers.click();
  assert.deepEqual(calls[0][1], { all: true });
  assert.equal(calls[1][1], undefined);
  const one = giftCard({ ...ctx, giftsUnseen: () => [entry('daily', '2026-12-12')] });
  assert.deepEqual(walk(one).filter(node => node.tag === 'button').map(node => texts(node)[0]), [GIFT.receive]);
});

// ── 알림: 같은 주 첫 번만 크게 ──
const spike = { level: 2, code: 'over-usual', text: '평소의 2.2배를 달렸어요.' };
const joined = '2026-11-01T00:00:00+09:00';
const mon = '2026-12-07T10:00:00+09:00', tue = '2026-12-08T10:00:00+09:00', sun = '2026-12-13T22:00:00+09:00', nextMon = '2026-12-14T09:00:00+09:00';

test('같은 주(한국 월~일) 첫 번은 크게, 둘째부터는 quietRepeat가 붙고 다음 주 첫 번은 다시 크게', () => {
  assert.equal(spikeWeek(new Date(sun)), '2026-12-07');
  let app = {};
  const first = markRepeatSpikes([spike], app, joined, new Date(mon));
  assert.equal(first.notices[0].quietRepeat, undefined);
  assert.equal(first.spikeBigWeek, '2026-12-07');
  app = { spikeBigWeek: first.spikeBigWeek };
  const second = markRepeatSpikes([spike], app, joined, new Date(tue));
  assert.equal(second.notices[0].quietRepeat, true);
  assert.equal(markRepeatSpikes([spike], app, joined, new Date(sun)).notices[0].quietRepeat, true);   // 일요일(같은 주)
  const next = markRepeatSpikes([spike], app, joined, new Date(nextMon));
  assert.equal(next.notices[0].quietRepeat, undefined);
  assert.equal(next.spikeBigWeek, '2026-12-14');
});

test('level 3과 다른 알림은 그대로, 첫 2주는 그 주 첫 번 자리를 쓰지 않는다', () => {
  const three = { level: 3, code: 'week-over', text: '이번 주 한도' };
  const app = { spikeBigWeek: '2026-12-07' };
  const out = markRepeatSpikes([three, { level: 1, code: 'x', text: 'y' }], app, joined, new Date(tue)).notices;
  assert.ok(out.every(notice => !notice.quietRepeat));
  const early = markRepeatSpikes([spike], {}, '2026-12-05T00:00:00+09:00', new Date(tue));
  assert.equal(early.spikeBigWeek, undefined);
});

test('quietRepeat 알림은 결과에서 조용한 한 줄(level 1)이 되고 홈 선택·저장 표시를 지킨다', () => {
  const marked = { ...spike, quietRepeat: true };
  assert.deepEqual(softenRepeatNotices([marked, spike]).map(n => n.level), [1, 2]);
  const kept = selectNotices([marked]);
  assert.equal(kept[0].quietRepeat, true);
  const feedback = growthFeedback({ notices: [marked] }, null, { loadNotices: false }, joined);   // 작은 알림 숨기기를 켜도 남는다
  assert.deepEqual(feedback.notices.map(n => [n.level, n.quietEarly]), [[1, true]]);
  const big = growthFeedback({ notices: [spike] }, null, undefined, joined);
  assert.equal(big.notices[0].level, 2);
});
