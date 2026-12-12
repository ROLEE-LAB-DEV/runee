// 2026-12-12 2달째(29~60일)·오래 쉰 뒤 돌아온 사람 다듬기(briefs/개발-2달째·오래쉰뒤-경험-다듬기.md)
// 대결 "0명보다 빨라요" 문구 · 달리기 탭에서도 "되찾았어요" 한 줄 · 쉬는 동안 "4주 전과 지금" 표에 줄어든 숫자를 견주지 않음
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { competition } from '../../copy/competition.js';
import { GROWTH, REST } from '../../copy/ko.js';
import { comparisonRest, regainTotal, restBefore, restDaysOf, restLineAfter } from '../../run/lib/rest-line.js';

const memoryStore = values => ({ get: key => structuredClone(values[key]), set(key, value) { values[key] = structuredClone(value); } });
const KEYS = ['cardio', 'tempo', 'endurance', 'speed', 'strength'];
// 시험용 흉내 엔진: body.toRegain을 다섯 능력치에 똑같이 나눈다
const engine = { statParts: body => Object.fromEntries(KEYS.map(key => [key, { toRegain: (body?.toRegain ?? 0) / 5 }])) };
const run = (id, day) => ({ id, startedAt: `${day}T11:00:00.000Z`, endedAt: `${day}T11:30:00.000Z`, durationSec: 1800, distanceM: 5000, source: 'health', applied: true });

test('대결: 앞선 사람이 0명이면 "0명보다 빨라요" 대신 "아직 뒤쪽"', () => {
  assert.equal(competition.aheadCount({ ahead: 0, of: 10 }), '내 리그 10명 기준 · 예상 기록은 아직 뒤쪽');
  assert.doesNotMatch(competition.standing({ ahead: 0, of: 10 }), /0명보다/);
  assert.match(competition.standing({ ahead: 0, of: 10 }), /아직 뒤쪽/);
  assert.equal(competition.aheadCount({ ahead: 3, of: 10 }), '내 리그 10명 기준 · 3명보다 빠른 예상 기록');
});

test('쉰 날수: 이번 기록을 빼고 마지막 달리기 뒤 날수를 센다', () => {
  const runs = [run('a', '2027-02-26'), run('b', '2027-04-10')];
  assert.equal(restDaysOf(new Date('2027-04-10T12:00:00Z'), runs.filter(r => r.id !== 'b'), {}), 43);
  assert.equal(restDaysOf(new Date('2027-04-10T12:00:00Z'), [], {}), null);
});

test('되찾은 한 줄: 반영 전에 잰 되찾을 몫에서 남은 몫을 빼서 말한다(달리기 탭·홈 같은 셈)', () => {
  const values = { body: { toRegain: 0.5 }, runs: [run('a', '2027-02-26'), run('b', '2027-04-10')], settings: {} };
  const store = memoryStore(values);
  const before = restBefore({ engine, store, runId: 'b', now: new Date('2027-04-10T12:00:00Z') });
  assert.equal(Math.round(before.regain * 10) / 10, 0.5);
  assert.equal(before.gap, 43);
  store.set('body', { toRegain: 0 });   // 반영 뒤 다 되찾음
  assert.equal(restLineAfter({ engine, store, before }), REST.regained(before.regain, before.regain));
  assert.match(restLineAfter({ engine, store, before }), /다 되찾았어요\. 이번에 0\.5 돌아왔어요/);
  assert.equal(REST.regained(1.6, 0.4), '기본기를 0.4 되찾았어요. 남은 1.2도 곧 돌아와요');
  assert.equal(regainTotal(engine, { toRegain: 0 }), 0);
});

test('되찾을 몫이 없어도 2주 넘게 쉬었으면 "폼이 다시 올라오고 있어요", 짧게 쉬었으면 줄 없음', () => {
  const store = memoryStore({ body: { toRegain: 0 } });
  assert.equal(restLineAfter({ engine, store, before: { regain: 0, gap: 38 } }), REST.formBack);
  assert.equal(restLineAfter({ engine, store, before: { regain: 0, gap: 3 } }), null);
  assert.equal(restLineAfter({ engine, store, before: null }), null);
});

test('달리기 탭도 반영 전에 쉼을 재서 결과 장면에 restText를 넘긴다', () => {
  const src = readFileSync(new URL('../../run/index.js', import.meta.url), 'utf8');
  assert.match(src, /restBefore\(/);
  assert.match(src, /restLineAfter\(/);
  assert.match(src, /returnFocus: certify, restText, petCard/);
  const home = readFileSync(new URL('../../screens/home.js', import.meta.url), 'utf8');
  assert.match(home, /from '\.\.\/run\/lib\/rest-line\.js'/);
});

test('4주 전과 지금: 쉬는 동안·되찾는 동안에는 표 대신 한 줄(줄어든 숫자를 견주지 않음)', () => {
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 18.9, nowDays: 0 }), 'resting');
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 20.2, nowDays: 1 }), 'regaining');
  assert.equal(comparisonRest({ pastMean: 18.7, nowMean: 25.4, nowDays: 12 }), null);
  assert.equal(comparisonRest({ pastMean: 20.3, nowMean: 20.28, nowDays: 3 }), null);
  for (const text of [competition.growthResting, competition.growthRegaining]) {
    assert.doesNotMatch(text, /줄었|잃|떨어|\d+일/);
  }
  const src = readFileSync(new URL('../../screens/growth.js', import.meta.url), 'utf8');
  assert.match(src, /comparisonRest\(/);
});

function fakeDocument() {
  const make = tag => ({
    tag, nodeType: 1, kids: [], attrs: {}, style: { setProperty() {} }, dataset: {}, parent: null,
    classList: { add() {}, remove() {} },
    addEventListener() {}, removeEventListener() {},
    append(...nodes) { for (const node of nodes) { this.kids.push(node); if (node && typeof node === 'object') node.parent = this; } },
    replaceChildren(...nodes) { this.kids = []; this.append(...nodes); },
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter(kid => kid !== this); this.parent = null; },
    setAttribute(key, value) { this.attrs[key] = value; },
    showModal() { this.open = true; }, focus() {},
    querySelector(selector) { return walk(this).find(node => node.tag === selector) ?? null; },
    getAnimations: () => [],
    get isConnected() { return Boolean(this.parent); },
  });
  return { createElement: make, createTextNode: text => text, body: make('body') };
}
const walk = node => [node, ...(node?.kids ?? []).flatMap(kid => (kid && typeof kid === 'object' ? walk(kid) : []))];
const texts = node => (typeof node === 'string' ? [node] : (node?.kids ?? []).flatMap(texts));

async function momentText(t, { capped, capMessage = '', restText = null }) {
  const previous = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { life.abort(); globalThis.document = previous; });
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const store = memoryStore({ runs: [], settings: {}, body: {} });
  showGrowthMoment({
    ctx: { store, navigate() {} }, signal: life.signal, returnFocus: null, runId: 'r1', restText,
    result: { gains: { endurance: 0.4 }, sweat: 0, sweatFull: true, capped },
    summary: { gains: [{ stat: 'endurance', label: '지구력', value: '+0.4' }], reasons: [], notices: [{ level: 1, code: 'welcome-back', text: '오랜만의 달리기를 성장에 반영했어요.' }], sweat: 0, capMessage },
  });
  return texts(doc.body.kids.at(-1)).join('\n');
}

test('땀방울이 가득 찬 줄은 주간 한도 문구가 나오는 날에는 뺀다(원칙 9-1)', async t => {
  assert.doesNotMatch(await momentText(t, { capped: { week: true }, capMessage: '이번 주 성장은 여기까지예요.' }), new RegExp(GROWTH.sweatFull));
});

test('땀방울이 가득 찬 줄은 능력치 하나의 한도에 닿은 날에도 뺀다', async t => {
  assert.doesNotMatch(await momentText(t, { capped: { stats: { endurance: true } } }), new RegExp(GROWTH.sweatFull));
});

test('땀방울이 가득 찬 줄은 한도 없는 날에는 그대로 둔다', async t => {
  assert.match(await momentText(t, { capped: {} }), new RegExp(GROWTH.sweatFull));
});

test('결과 장면: 되찾은 한 줄이 있으면 "오랜만의 달리기" 알림 대신 그 줄이 나온다', async t => {
  const all = await momentText(t, { capped: {}, restText: REST.regained(1.3, 1.3) });
  assert.match(all, /다 되찾았어요\. 이번에 1\.3 돌아왔어요/);
  assert.doesNotMatch(all, /오랜만의 달리기/);
});
