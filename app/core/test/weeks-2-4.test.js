// 2026-12-12 2~4주차 경험 다듬기(briefs/개발-2~4주차-경험-다듬기.md)
// 리그 승급을 결과 장면에서 바로 알림 · 대결 결과의 라이벌·예상 문구 · 홈 완주 선물 카드 이름
import test from 'node:test';
import assert from 'node:assert/strict';
import { GROWTH, GIFT } from '../../copy/ko.js';
import { competition } from '../../copy/competition.js';
import * as ladderSeen from '../ladder-seen.js';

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
const memoryStore = values => ({ get: key => structuredClone(values[key]), set(key, value) { values[key] = structuredClone(value); }, subscribe: () => () => {} });

// 칸 = 힘(peakPower)을 10으로 나눈 몫, 리그 = 칸 4개씩(시험용 흉내 엔진)
const engine = {
  cellOf: power => Math.floor(power / 10),
  leagueOf: cell => ({ league: Math.floor(cell / 4) + 1, cell, summit: false }),
};
const leagueLabel = info => `산책로 리그 ${4 - (info.cell % 4)}`;

async function openMoment(t, { seenCell, peakPower, batch }) {
  const previous = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { life.abort(); globalThis.document = previous; });
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const store = memoryStore({ runs: [], settings: {}, body: { peakPower }, ladder: seenCell == null ? null : { seen: { cell: seenCell, league: 1 } } });
  const ctx = {
    store, navigate() {}, labels: { leagueLabel },
    promotion: { pending: () => ladderSeen.pending(store, engine), acknowledge: () => ladderSeen.acknowledge(store, engine) },
  };
  showGrowthMoment({
    ctx, signal: life.signal, returnFocus: null, runId: 'r1', runIds: ['r1'], batch,
    result: { gains: { endurance: 0.8 }, sweat: 20 },
    summary: { gains: [{ stat: 'endurance', label: '지속력', value: '+0.8' }], reasons: [], notices: [], sweat: 20 },
  });
  const inner = doc.body.kids.at(-1).kids[0];
  return { inner, store };
}
const promotionNode = inner => inner.kids.find(node => node?.attrs?.['data-league-up'] === 'true');

test('기록 하나를 반영해 칸이 오르면 결과 장면에 승급 줄과 까닭이 나오고, 대결 화면이 또 꺼내지 않게 확인 처리한다', async t => {
  const { inner, store } = await openMoment(t, { seenCell: 1, peakPower: 25 });   // 칸 1 → 2
  const node = promotionNode(inner);
  assert.ok(node, '승급 줄');
  assert.deepEqual(texts(node), [GROWTH.leagueUp('산책로 리그 3', '산책로 리그 2')]);
  assert.ok(inner.kids.some(n => n?.attrs?.['data-league-why'] === 'true' && texts(n).join('') === GROWTH.leagueWhy));
  assert.equal(store.get('ladder').seen.cell, 2, '보여 준 뒤 확인 처리');
  assert.equal(ladderSeen.pending(store, engine), null, '대결 화면의 takePromotion이 같은 승급을 다시 꺼내지 않는다');
});

test('칸이 그대로면 승급 줄이 없다', async t => {
  const { inner, store } = await openMoment(t, { seenCell: 2, peakPower: 27 });
  assert.equal(promotionNode(inner), undefined);
  assert.equal(store.get('ladder').seen.cell, 2);
});

test('묶음 반영이 건넨 승급 줄은 그대로 쓰고 확인 처리한다', async t => {
  const { inner, store } = await openMoment(t, { seenCell: 1, peakPower: 45, batch: { count: 3, lines: [], highlight: '산책로 리그 3 → 공원 리그 4 승급' } });
  assert.deepEqual(texts(promotionNode(inner)), ['산책로 리그 3 → 공원 리그 4 승급']);
  assert.equal(store.get('ladder').seen.cell, 4);
});

test('승급 까닭 문구는 달려서 오르고 내려가지 않는다고 말한다', () => {
  assert.match(GROWTH.leagueWhy, /달려서/);
  assert.match(GROWTH.leagueWhy, /내려가지 않아요/);
});

test('대결: 라이벌과의 차이는 누가 앞섰는지 문장으로 말한다', () => {
  assert.equal(competition.rivalResult({ name: '은빛별', gapSec: 54.94 }), '라이벌 은빛별보다 54.9초 늦었어요');
  assert.equal(competition.rivalResult({ name: '은빛별', gapSec: -2.8 }), '라이벌 은빛별보다 2.8초 빨랐어요');
  assert.equal(competition.rivalResult({ name: '은빛별', gapSec: 0 }), '라이벌 은빛별, 같은 기록이에요');
  assert.equal(competition.rival('은빛별', 1.4), '라이벌 은빛별보다 예상 기록이 1.4초 느려요');
  assert.equal(competition.rival('은빛별', -3), '라이벌 은빛별보다 예상 기록이 3초 빨라요');
  // 2026-12-17 원칙 17: 출전 화면은 예상 대신 지난번 결과만
  assert.equal(competition.rivalLast('은빛별'), '라이벌 은빛별');
  assert.equal(competition.rivalLast('은빛별', 1.7), '라이벌 은빛별, 지난번엔 1.7초 뒤졌어요');
  assert.equal(competition.rivalLast('은빛별', -2), '라이벌 은빛별, 지난번엔 2초 앞섰어요');
  assert.equal(competition.rivalLast('은빛별', 0), '라이벌 은빛별, 지난번엔 같이 들어왔어요');
  assert.equal(competition.leagueCompare, undefined);   // 경기 전 예상과 견주는 줄은 지웠다(2026-12-16)
});

test('홈의 완주 선물 카드는 선물함(운영자 선물)과 다른 이름으로 부른다', () => {
  assert.equal(GIFT.pending(12), '완주 선물 12개가 와 있어요');
  assert.doesNotMatch(GIFT.pending(3), /받을 선물/);
});

test('한 달 인증 권유: 가입 전 기록뿐인 지난달은 권하지 않고, 가입 뒤 기록이 있는 달은 그대로 권한다', async () => {
  const { shareSuggestions } = await import('../../run/lib/share-history.js');
  const run = (id, day) => ({ id, startedAt: `${day}T20:00:00+09:00`, durationSec: 1800, distanceM: 5000, source: 'health', applied: true });
  const runs = [run('p1', '2027-01-19'), run('p2', '2027-02-02'), run('r1', '2027-02-08'), run('r8', '2027-02-15')];
  const store = memoryStore({ runs, profile: { joinedAt: '2027-02-08T20:30:00+09:00' }, settings: {} });
  const feb15 = new Date('2027-02-15T21:00:00+09:00');
  assert.ok(!shareSuggestions(store, runs[3], null, feb15).some(s => s.template === 'month'), '1월은 가입 전 기록뿐');
  const mar1 = new Date('2027-03-01T21:00:00+09:00');
  const marRuns = [...runs, run('r22', '2027-03-01')];
  const store2 = memoryStore({ runs: marRuns, profile: { joinedAt: '2027-02-08T20:30:00+09:00' }, settings: {} });
  const month = shareSuggestions(store2, marRuns.at(-1), null, mar1).find(s => s.template === 'month');
  assert.equal(month?.key, '2027-02', '2월은 가입 뒤 기록이 있어 권한다');
});

test('주간 한도에 닿은 달리기는 하루 성장 여유 줄을 빼고, 하루 한도 문구는 그대로 둔다', async () => {
  const { growthFeedback } = await import('../../run/lib/notices.js');
  const preview = { curve: { battery: { before: 100, after: 83 } } };
  assert.equal(growthFeedback({ capped: { week: true }, notices: [] }, preview, {}).batteryLine, '');
  assert.match(growthFeedback({ capped: {}, notices: [] }, preview, {}).batteryLine, /100%에서 83%가 됐어요/);
});

test('오른 능력치가 없으면(+0.0) 결과 장면에 "올랐어요" 까닭 줄을 두지 않는다', async t => {
  const previous = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { life.abort(); globalThis.document = previous; });
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const store = memoryStore({ runs: [], settings: {}, body: {} });
  showGrowthMoment({
    ctx: { store, navigate() {} }, signal: life.signal, returnFocus: null, runId: 'r1',
    result: { gains: { endurance: 0.01 }, sweat: 2, capped: { week: true } },
    summary: { gains: [], reasons: ['편하게 달린 구간에서 지구력이 올랐어요'], notices: [], sweat: 2, capMessage: '이번 주 성장은 여기까지예요.' },
  });
  const all = texts(doc.body.kids.at(-1)).join('\n');
  assert.doesNotMatch(all, /올랐어요/);
  assert.match(all, /이번 주 성장은 여기까지예요/);
});

test('홈: 이번 주가 주간 한도면 성장 여유 칸이 그 말을 하고 상점 바로가기를 숨긴다(원칙 9-1)', async () => {
  const { readFileSync } = await import('node:fs');
  const home = readFileSync(new URL('../../screens/home.js', import.meta.url), 'utf8');
  assert.match(home, /weekCapHit \? h\('p', \{ class: 'rn-sub', 'data-week-cap': 'true' \}, LIMITS\.week\)/);
  assert.match(home, /battery\?\.dayCapHit \|\| weekCapHit \? null : button\(\[icon\('bag'\), '상점'\]/);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /weekCap: Boolean\(result\.capped\?\.week\)/);
});

test('첫 기록(첫 2단계) 장면에는 승급 줄을 넣지 않고 확인 처리도 미룬다', async t => {
  const previous = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { life.abort(); globalThis.document = previous; });
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const store = memoryStore({ runs: [], settings: {}, body: { peakPower: 15 }, ladder: { seen: { cell: 0, league: 1 } } });
  const ctx = { store, navigate() {}, labels: { leagueLabel },
    promotion: { pending: () => ladderSeen.pending(store, engine), acknowledge: () => ladderSeen.acknowledge(store, engine) } };
  showGrowthMoment({ ctx, signal: life.signal, returnFocus: null, runId: 'r1',
    result: { gains: { endurance: 1 }, sweat: 18, stageUp: { from: 1, to: 2, first: true } },
    summary: { gains: [], reasons: [], notices: [], sweat: 18 } });
  assert.equal(promotionNode(doc.body.kids.at(-1).kids[0]), undefined);
  assert.equal(store.get('ladder').seen.cell, 0, '다음 승급 때 함께 알린다');
});
