// 2026-12-12 첫 주 큰 안 넷(briefs/개발-첫주-큰안-넷.md): 결과 화면 하나로 · 목표 한 줄 · 캐릭터 탭 접기 · 달리기 탭 첫 화면
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as goalsLib from '../goals.js';
import { GROWTH, PAST_ON_RUN, GROWTH_MORE } from '../../copy/ko.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

// showGrowthMoment가 쓰는 만큼만 흉내 낸 DOM
function fakeDocument() {
  const all = [];
  const make = tag => {
    const el = {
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
    };
    all.push(el);
    return el;
  };
  const body = make('body');
  return { createElement: make, createTextNode: text => text, body };
}
const walk = node => [node, ...(node?.kids ?? []).flatMap(kid => (kid && typeof kid === 'object' ? walk(kid) : []))];
const texts = node => (typeof node === 'string' ? [node] : (node?.kids ?? []).flatMap(texts));

function memoryStore(values) {
  return { get: key => structuredClone(values[key]), set(key, value) { values[key] = structuredClone(value); }, subscribe: () => () => {} };
}

async function openMoment(t, { runs, target, result = {}, summary = {}, runId = 'today', runIds, batch, petCard = true, distanceM, restText }) {
  const previous = globalThis.document;
  const doc = fakeDocument();
  globalThis.document = doc;
  const life = new AbortController();
  t.after(() => { globalThis.document = doc; life.abort(); globalThis.document = previous; });   // 한 시험에서 여러 번 열어도 닫을 때 자기 문서로
  const { showGrowthMoment } = await import('../../run/lib/growth-moment.js');
  const store = memoryStore({ runs, goals: target ? { target, startedWeek: '2027-02-08', settled: [], achieved: 0, pending: [], picks: [] } : null, settings: {} });
  const ctx = {
    store, goals: goalsLib.make(store), navigate() {},
    pets: { card: () => globalThis.document.createElement('pet-card') },
  };
  showGrowthMoment({
    ctx, signal: life.signal, returnFocus: null, runId, runIds, batch, petCard, distanceM, restText,
    result: { gains: { endurance: 0.8 }, sweat: 20, ...result },
    summary: { gains: [{ stat: 'endurance', label: '지속력', value: '+0.8' }], reasons: [], notices: [], sweat: 20, ...summary },
  });
  const dialog = globalThis.document.body.kids.at(-1);
  return { dialog, inner: dialog.kids[0] };
}

const week = (day, id, minutes = 30) => ({ id, startedAt: `2027-02-${day}T19:40:00+09:00`, durationSec: minutes * 60, distanceM: 5000, source: 'health', applied: true });

test('결과 장면 줄 순서: 축하 → 이번 주 목표·행사 한 줄 → 펫 만남 → 첫 2주 조용한 줄 → 단추', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-11T21:00:00+09:00') });
  const { inner } = await openMoment(t, {
    runs: [week('09', 'mon'), week('11', 'today')], target: { type: 'days', n: 2 },
    result: { eventsDone: [{ note: '출시 기념 「첫 세 번」 행사' }] },
    distanceM: 5000,
    summary: { distanceLine: '오늘 5km는 서울 지하철 약 4정거장이에요', notices: [{ level: 1, quietEarly: true, text: '최근 일주일, 평소의 3.8배를 달렸어요.' }] },
  });
  const kids = inner.kids;
  const at = predicate => kids.findIndex(predicate);
  const title = at(node => node.tag === 'h1');
  const news = at(node => node.attrs?.['data-news'] === 'true');
  const pet = at(node => node.tag === 'pet-card');
  const quiet = at(node => node.className === 'j4-notice-stack');
  const actions = at(node => node.className === 'j4-moment-actions');
  assert.ok(title === 0 && title < news && news < pet && pet < quiet && quiet < actions, JSON.stringify({ title, news, pet, quiet, actions }));
  assert.deepEqual(texts(kids[title]), ['5.00km, 잘 달렸어요'], '거리 자리 수는 어디서 반영하든 같다');
  const newsText = texts(kids[news]);
  assert.equal(newsText[0], '이번 주 목표 주 2회를 채웠어요.', '목표 한 줄이 소식의 맨 앞');
  assert.match(newsText[1], /「첫 세 번」 행사 목표를 달성했어요/);
  assert.doesNotMatch(newsText.join(' '), /까지|남았|마감|놓치|서둘/, '재촉 말 없음');
  assert.deepEqual(texts(kids[quiet]), ['최근 일주일, 평소의 3.8배를 달렸어요.']);
  assert.ok(texts(kids[actions]).includes('인증으로 남기기'));
});

test('이번 주 목표 한 줄은 이 달리기로 채운 때만(이미 채운 주·목표 없음·지난주 기록이면 없다)', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-11T21:00:00+09:00') });
  const goalLine = async options => texts((await openMoment(t, options)).inner).includes('이번 주 목표 주 2회를 채웠어요.');
  assert.equal(await goalLine({ runs: [week('09', 'mon'), week('11', 'today')], target: { type: 'days', n: 2 } }), true);
  assert.equal(await goalLine({ runs: [week('08', 'a'), week('09', 'mon'), week('11', 'today')], target: { type: 'days', n: 2 } }), false, '이미 채운 주');
  assert.equal(await goalLine({ runs: [week('09', 'mon'), week('11', 'today')] }), false, '목표 없음');
  assert.equal(await goalLine({ runs: [week('09', 'mon'), week('11', 'b'), week('04', 'today')], target: { type: 'days', n: 2 } }), false, '지난주 기록');
  const { inner } = await openMoment(t, { runs: [week('08', 'a'), week('09', 'b'), week('11', 'c')], target: { type: 'days', n: 2 }, runId: 'c', runIds: ['b', 'c'] });
  assert.ok(texts(inner).includes('이번 주 목표 주 2회를 채웠어요.'), '여럿을 한꺼번에 반영해 채운 때도');
});

test('홈의 한 장 요약도 같은 결과 장면 틀: 제목 "달린 기록 N개, 잘 달렸어요"와 요약 줄', async t => {
  const { inner } = await openMoment(t, { runs: [], runId: 'c', batch: { count: 3, lines: ['3개 확인 · 성장 대상 3개 · 제외 0개', null] } });
  assert.deepEqual(texts(inner.kids[0]), ['달린 기록 3개, 잘 달렸어요']);
  assert.deepEqual(texts(inner.kids[1]), ['3개 확인 · 성장 대상 3개 · 제외 0개']);
  assert.equal(GROWTH.batchTitle(2), '달린 기록 2개, 잘 달렸어요');
});

test('홈의 "성장에 반영하기"는 공통 결과 장면을 쓰고, 예전 홈 전용 창(growthResult)은 없다', () => {
  const home = read('screens/home.js');
  assert.doesNotMatch(home, /function growthResult|function compareFor/);
  assert.match(home, /import \{ showGrowthMoment \} from '\.\.\/run\/lib\/growth-moment\.js'/);
  assert.match(home, /import \{ growthSummary \} from '\.\.\/run\/lib\/growth-summary\.js'/);
  assert.match(home, /openMoment\(\{\s*result, summary, runId, runIds: \[runId\], distanceM: appliedRun\?\.distanceM,/);
  assert.match(home, /openMoment\(\{ result, summary, runId: latest\?\.id, runIds: done\.map\(run => run\.id\), batch: \{ count: results\.length, lines, highlight \}, meeting \}\)/);
  assert.match(home, /petCard: !meeting/, '닫자마자 만남 창이 열리면 결과 안의 만남 카드는 뺀다');
  assert.match(read('run/index.js'), /export \{ growthSummary \} from '\.\/lib\/growth-summary\.js'/);
});

test('캐릭터 탭: 첫 반영 전·가입 7일째까지는 내 모습·다음 모습·능력치만 펼치고 나머지는 "더 보기"', () => {
  const growth = read('screens/growth.js');
  assert.match(growth, /overview\.replaceChildren\(hero, nextStep, statsSection\);\s*moreBody\.replaceChildren\(comparisonSection, ladderView, curveSection, bodyDisplay, historySection, medalSection\);/);
  assert.match(growth, /\/ DAY_MS \+ 1 <= 7/);
  assert.equal(GROWTH_MORE.summary, '더 보기');
});

test('달리기 탭: 가입 뒤 기록이 없으면 가입 전 기록을 크게 열지 않고 "내 기록" 길 한 줄', () => {
  const run = read('run/index.js');
  assert.match(run, /\?\? runs\.find\(record => !isPastRun\(record\)\);/);
  assert.match(run, /if \(!run\) return h\('div', \{ class: 'j4-page j4-stack' \}, top, start, pastRunsLine\(ctx, runs\)\);/);
  assert.match(run, /ctx\.navigate\('records'\)/);
  assert.equal(PAST_ON_RUN.line(4), '가입 전 기록 4개는 평소 달리기 수준을 알아보는 데만 썼어요.');
});

// 후속(12-12 본기지): 한 장 요약의 리그 승급 큰 줄, 같은 뜻 줄 합치기, 한 줄 소식·다음 모습 대비
test('기록 여럿을 한꺼번에 반영해 리그가 오르면 제목 아래 "리그 4 → 리그 5 승급" 큰 줄이 예전처럼 보인다', async t => {
  const { inner } = await openMoment(t, { runs: [], runId: 'c', batch: { count: 3, lines: ['3개 확인 · 성장 대상 3개 · 제외 0개'], highlight: GROWTH.leagueUp('리그 4', '리그 5') } });
  assert.deepEqual(texts(inner.kids[0]), ['달린 기록 3개, 잘 달렸어요']);
  assert.equal(inner.kids[1].attrs['data-league-up'], 'true');
  assert.deepEqual(texts(inner.kids[1]), ['리그 4에서 리그 5로 올라갔어요']);
  const plain = (await openMoment(t, { runs: [], runId: 'c', batch: { count: 2, lines: [] } })).inner;
  assert.ok(!walk(plain).some(node => node.attrs?.['data-league-up']), '오르지 않으면 없다');
  const home = read('screens/home.js');
  assert.match(home, /const promotion = sum\.leagueUp \? ctx\.promotion\?\.pending\?\.\(\) : null;/);
  assert.match(home, /GROWTH\.leagueUp\(labels\.leagueLabel\(promotion\.from\), labels\.leagueLabel\(promotion\.to\)\)/);
  assert.match(home, /batch: \{ count: results\.length, lines, highlight \}/);
});

test('쉬고 돌아온 한 줄이 있으면 같은 뜻의 "오랜만의 달리기" 알림은 한 번만', async t => {
  const welcome = { level: 1, code: 'welcome-back', text: '오랜만의 달리기를 성장에 반영했어요.' };
  const withRest = (await openMoment(t, { runs: [], summary: { notices: [welcome] }, restText: '기본기 +0.4 되찾음 · 1.2 중' })).inner;
  assert.ok(texts(withRest).includes('기본기 +0.4 되찾음 · 1.2 중'));
  assert.ok(!texts(withRest).includes(welcome.text));
  const noRest = (await openMoment(t, { runs: [], summary: { notices: [welcome] } })).inner;
  assert.ok(texts(noRest).includes(welcome.text), '쉬고 돌아온 줄이 없으면 알림은 그대로');
});

test('한 줄 소식은 흰 바탕 칸에 본문 색·크기, 다음 모습 줄도 흰 바탕(대비 4.5:1 이상)', () => {
  const css = read('run/run.css');
  const block = selector => css.slice(css.lastIndexOf(selector + ' {'), css.indexOf('}', css.lastIndexOf(selector + ' {')));
  assert.match(block('.j4-moment [data-news]'), /background: white/);
  assert.match(block('.j4-moment [data-news] .j4-caption'), /color: var\(--ink-900\)[\s\S]*font-size: var\(--fs-15\)/);
  assert.match(block('.j4-moment .j4-look-next'), /background: white/);
  assert.match(block('.j4-moment .j4-look-next :is(.rn-sub, .j4-caption)'), /color: var\(--ink-900\)/);
  // 대비: ink-900 #1b1d2e, ink-700 #33375a를 흰 바탕에서
  const lum = hex => { const c = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = hex => 1.05 / (lum(hex) + 0.05);
  assert.ok(ratio('1b1d2e') >= 4.5 && ratio('33375a') >= 4.5);
});
