// 행사·소식 목록 받기 (2026-12-08, design/A16 3-2·4장, 7-1 ②): 꺼짐·실패·64KB·옛 파일·Date·이용자 값 없음·간격·멈춤,
// 공지 하루 하나·결과 화면 위 금지·본 공지·소식 30일, 묻기 흐름(처음 설정·행사 칸·설정 스위치), 저장소 차림(_headers·검사).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as feedLib from '../event-feed.js';
import * as ev from '../events.js';
import * as inbox from '../inbox.js';

const BASE = 'https://assets.example/v1';
function mem(initial = {}) {
  const m = new Map(Object.entries(initial));
  const s = { get: (k, d = null) => (m.has(k) ? structuredClone(m.get(k)) : d), set: (k, v) => (v === undefined ? m.delete(k) : m.set(k, structuredClone(v))), keys: () => [...m.keys()] };
  s.transaction = fn => fn(s);
  return s;
}
const on = (extra = {}) => mem({ app: { onboarded: true }, profile: { joinedAt: '2026-12-01T00:00:00+09:00', birthDate: '1993-05-01' }, settings: { eventFeed: true }, inventory: [], ...extra });
const NOTICE = { id: 'thanks-test', from: '2026-12-08', to: '2027-01-10', level: 'list', title: '고마워요', body: '고마워요.', go: null };
const SHEET = { id: 'maint-1', from: '2026-12-08', to: '2026-12-20', level: 'sheet', title: '점검', body: '새벽 점검이 있어요.', go: 'inbox' };
const feedJson = (over = {}) => ({ format: 1, updated: '2026-12-08T22:00:00+09:00', events: [], notices: [NOTICE], ...over });

function res(body, { status = 200, date = 'Tue, 08 Dec 2026 13:00:00 GMT', length } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const headers = new Map([['date', date], ...(length != null ? [['content-length', String(length)]] : [])]);
  return { ok: status >= 200 && status < 300, status, headers: { get: k => headers.get(k.toLowerCase()) ?? null }, text: async () => text };
}
function fakeFetch(answer) {
  const calls = [];
  const fn = async (url, opts) => { calls.push({ url, opts }); return typeof answer === 'function' ? answer(url, opts) : answer; };
  fn.calls = calls;
  return fn;
}
let clock = new Date('2026-12-08T22:00:00+09:00');
const now = () => new Date(clock);

test('꺼짐: 묻기 전·받지 않기·만 14세 미만이면 부르지 않는다', async () => {
  for (const settings of [{}, { eventFeed: false }]) {
    const store = on({ settings });
    const fetchFn = fakeFetch(res(feedJson()));
    const r = await feedLib.createEventFeed({ store, fetchFn, baseUrl: BASE, now }).refresh({ force: true });
    assert.equal(r.why, 'off');
    assert.equal(fetchFn.calls.length, 0);
  }
  const young = on({ profile: { birthDate: '2016-01-01' } });
  assert.equal(feedLib.choice(young), 'off');
  const fetchFn = fakeFetch(res(feedJson()));
  await feedLib.createEventFeed({ store: young, fetchFn, baseUrl: BASE, now }).refresh({ force: true });
  assert.equal(fetchFn.calls.length, 0);
});

test('이용자 값 없음: 모두 같은 주소(물음표 뒤 값 없음), 머리말 없음, 쿠키·보낸 곳 없음, no-cache', async () => {
  const seen = [];
  for (const store of [on({ profile: { joinedAt: '2026-12-01T00:00:00+09:00', birthDate: '1990-01-01' }, character: { name: '가나' } }),
    on({ profile: { joinedAt: '2026-11-11T00:00:00+09:00', birthDate: '1999-09-09' }, character: { name: '다라' } })]) {
    const fetchFn = fakeFetch(res(feedJson()));
    await feedLib.createEventFeed({ store, fetchFn, baseUrl: BASE, now }).refresh({ force: true });
    assert.equal(fetchFn.calls.length, 1);
    seen.push(fetchFn.calls[0]);
  }
  for (const { url, opts } of seen) {
    assert.equal(url, BASE + '/events.json');
    assert.ok(!url.includes('?') && !url.includes('#'));
    assert.equal(opts.headers, undefined);
    assert.equal(opts.cache, 'no-cache');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.referrerPolicy, 'no-referrer');
  }
  const strip = c => JSON.stringify({ url: c.url, ...c.opts, signal: undefined });
  assert.equal(strip(seen[0]), strip(seen[1]));
  // 기본 저장소 주소는 옷 꾸러미와 같은 곳
  assert.equal(feedLib.feedUrl('https://runee-assets.ronlee.kr/v1/'), 'https://runee-assets.ronlee.kr/v1/events.json');
  assert.equal(feedLib.feedUrl(''), null);
});

test('받으면: Date → highWater, 본문 → 사본, sync까지(공지가 보임)', async () => {
  const store = on();
  const r = await feedLib.createEventFeed({ store, fetchFn: fakeFetch(res(feedJson())), baseUrl: BASE, now }).refresh({ force: true });
  assert.equal(r.ok, true);
  const box = inbox.read(store);
  assert.equal(box.highWater, '2026-12-08T13:00:00.000Z');
  assert.equal(box.feed.updated, '2026-12-08T13:00:00.000Z');
  assert.deepEqual(ev.activeNotices(box, now()).map(n => n.id), ['thanks-test']);
  assert.ok(box.feedTriedAt);
});

test('실패(인터넷 없음·500·404·깨진 JSON): 조용히 넘어가고 지난 사본을 그대로 쓴다', async () => {
  const store = on();
  await feedLib.createEventFeed({ store, fetchFn: fakeFetch(res(feedJson())), baseUrl: BASE, now }).refresh({ force: true });
  const before = inbox.read(store).feed;
  const answers = [() => { throw new TypeError('Failed to fetch'); }, res('x', { status: 500 }), res('x', { status: 404 }), res('{나쁨')];
  const whys = [];
  for (const a of answers) {
    const r = await feedLib.createEventFeed({ store, fetchFn: fakeFetch(a), baseUrl: BASE, now }).refresh({ force: true });
    assert.equal(r.ok, false);
    whys.push(r.why);
    assert.deepEqual(inbox.read(store).feed, before);
  }
  assert.deepEqual(whys, ['offline', 'offline', 'missing', 'format']);
});

test('64KB가 넘으면 버린다(길이 머리말로도, 실제 본문으로도)', async () => {
  const store = on();
  const big = JSON.stringify(feedJson({ pad: 'ㄱ'.repeat(30000) }));   // 한글 3바이트 × 3만 = 약 90KB
  assert.ok(big.length < 64 * 1024 && new TextEncoder().encode(big).length > 64 * 1024);
  for (const r0 of [res(big), res(feedJson(), { length: 70000 })]) {
    const r = await feedLib.createEventFeed({ store, fetchFn: fakeFetch(r0), baseUrl: BASE, now }).refresh({ force: true });
    assert.equal(r.why, 'too-big');
    assert.equal(inbox.read(store).feed, null);
  }
  // 흐름(body)으로 읽어도 넘는 순간 멈춘다
  const chunk = new Uint8Array(40 * 1024);
  let reads = 0;
  const streamed = { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({ read: async () => (reads++ < 3 ? { done: false, value: chunk } : { done: true }), cancel: async () => {} }) } };
  const r = await feedLib.createEventFeed({ store, fetchFn: fakeFetch(streamed), baseUrl: BASE, now }).refresh({ force: true });
  assert.equal(r.why, 'too-big');
  assert.equal(reads, 2);
});

test('옛 파일(updated가 이른 것)은 버리고 새 사본을 지킨다. Date는 그래도 적는다', async () => {
  const store = on();
  await feedLib.createEventFeed({ store, fetchFn: fakeFetch(res(feedJson())), baseUrl: BASE, now }).refresh({ force: true });
  const old = feedJson({ updated: '2026-12-01T00:00:00+09:00', notices: [] });
  const r = await feedLib.createEventFeed({ store, fetchFn: fakeFetch(res(old, { date: 'Wed, 09 Dec 2026 00:00:00 GMT' })), baseUrl: BASE, now }).refresh({ force: true });
  assert.equal(r.why, 'older');
  assert.equal(inbox.read(store).feed.data.notices.length, 1);
  assert.equal(inbox.read(store).highWater, '2026-12-09T00:00:00.000Z');
});

test('간격: 앞으로 가져올 때 6시간, 선물함·행사 칸을 열 때 1시간. 폰 시계가 뒤로 가면 다시 받는다', async () => {
  const store = on();
  const fetchFn = fakeFetch(() => res(feedJson()));
  const feed = feedLib.createEventFeed({ store, fetchFn, baseUrl: BASE, now });
  clock = new Date('2026-12-08T12:00:00+09:00');
  await feed.refresh({ reason: 'foreground' });
  assert.equal(fetchFn.calls.length, 1);
  clock = new Date('2026-12-08T12:59:00+09:00');
  assert.equal((await feed.refresh({ reason: 'open' })).why, 'fresh');
  clock = new Date('2026-12-08T13:01:00+09:00');
  await feed.refresh({ reason: 'open' });
  assert.equal(fetchFn.calls.length, 2);
  clock = new Date('2026-12-08T18:30:00+09:00');
  assert.equal((await feed.refresh({ reason: 'foreground' })).why, 'fresh');
  clock = new Date('2026-12-08T19:02:00+09:00');
  await feed.refresh({ reason: 'foreground' });
  assert.equal(fetchFn.calls.length, 3);
  clock = new Date('2026-12-07T19:02:00+09:00');   // 시계를 하루 뒤로
  await feed.refresh({ reason: 'foreground' });
  assert.equal(fetchFn.calls.length, 4);
  clock = new Date('2026-12-08T22:00:00+09:00');
});

test('끄면: 진행 중인 요청을 멈추고 원격 사본을 지운다(받은 선물·highWater는 남김). 늦게 온 답은 적지 않는다', async () => {
  const store = on();
  await feedLib.createEventFeed({ store, fetchFn: fakeFetch(res(feedJson())), baseUrl: BASE, now }).refresh({ force: true });
  inbox.add(store, { id: 'tester:patch', from: 'tester', items: ['patch-tester'], at: now().toISOString() });
  let release;
  const slow = fakeFetch((url, opts) => new Promise((resolve, reject) => {
    opts.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    release = () => resolve(res(feedJson({ updated: '2026-12-09T00:00:00+09:00' })));
  }));
  const feed = feedLib.createEventFeed({ store, fetchFn: slow, baseUrl: BASE, now });
  const pending = feed.refresh({ force: true });
  assert.equal(feed.busy(), true);
  feedLib.setChoice(store, false);
  feed.stop();
  release?.();
  const r = await pending;
  assert.equal(r.why, 'aborted');
  const box = inbox.read(store);
  assert.equal(box.feed, null);
  assert.equal(box.highWater, '2026-12-08T13:00:00.000Z');
  assert.equal(box.entries.length, 1);
  assert.equal(slow.calls[0].opts.signal.aborted, true);
});

test('공지 시트: 하루 하나(한국 날짜), 본 것은 다시 안 띄움, list는 시트로 안 띄움', () => {
  const store = on();
  ev.acceptFeed(store, feedJson({ notices: [NOTICE, SHEET, { ...SHEET, id: 'maint-2', title: '둘째' }] }), { now: now() });
  const at = new Date('2026-12-09T08:00:00+09:00');
  const first = feedLib.noticeToShow(inbox.read(store), { now: at, route: 'home' });
  assert.equal(first.id, 'maint-1');
  feedLib.markShown(store, first, at);
  assert.equal(feedLib.noticeToShow(inbox.read(store), { now: new Date('2026-12-09T23:50:00+09:00'), route: 'home' }), null);   // 같은 날 둘째는 안 됨
  const next = feedLib.noticeToShow(inbox.read(store), { now: new Date('2026-12-10T00:10:00+09:00'), route: 'home' });
  assert.equal(next.id, 'maint-2');   // 다음 날, 본 것은 건너뜀
  feedLib.markShown(store, next, new Date('2026-12-10T00:10:00+09:00'));
  assert.equal(feedLib.noticeToShow(inbox.read(store), { now: new Date('2026-12-11T09:00:00+09:00'), route: 'home' }), null);   // list 공지는 시트로 안 뜸
  assert.deepEqual(inbox.read(store).seenNotices, ['maint-1', 'maint-2']);
});

test('공지 시트는 달리기(결과 화면 포함)·인증·대결·처음 설정 위에는 띄우지 않는다', () => {
  const store = on();
  ev.acceptFeed(store, feedJson({ notices: [SHEET] }), { now: now() });
  for (const route of ['run', 'share', 'battle', 'onboarding']) assert.equal(feedLib.noticeToShow(inbox.read(store), { now: now(), route }), null, route);
  for (const route of ['home', 'contests', 'records']) assert.equal(feedLib.noticeToShow(inbox.read(store), { now: now(), route })?.id, 'maint-1', route);
});

test('소식 칸: 시작한 소식만, 끝난 지 30일이 지나면 빠진다. 공지 go는 contests·settings·inbox만', () => {
  const store = on();
  ev.acceptFeed(store, feedJson({ notices: [NOTICE, { ...SHEET, id: 'later', from: '2026-12-20', to: '2026-12-21' }, { ...SHEET, id: 'shop', go: 'shop' }] }), { now: now() });
  const box = inbox.read(store);
  assert.deepEqual(feedLib.newsList(box, new Date('2026-12-09T12:00:00+09:00')).map(n => n.id), ['thanks-test']);
  assert.deepEqual(feedLib.newsList(box, new Date('2026-12-22T12:00:00+09:00')).map(n => n.id), ['later', 'thanks-test']);
  // 끝(to) 01-10 → 02-09까지 보이고 02-10에 빠진다(받은 지 오래돼도 소식 칸은 30일 규칙만 본다)
  assert.ok(feedLib.newsList(box, new Date('2027-02-09T12:00:00+09:00')).some(n => n.id === 'thanks-test'));
  assert.ok(!feedLib.newsList(box, new Date('2027-02-10T12:00:00+09:00')).some(n => n.id === 'thanks-test'));
  assert.ok(!box.feed.data.notices.some(n => n.id === 'shop'));
});

test('묻기 흐름: 처음 설정 전에는 행사 칸에서 묻지 않고, 답하지 않은 사람에게 한 번만, 답하면 다시 안 묻는다', () => {
  const fresh = mem({ settings: {} });
  assert.equal(feedLib.shouldAskInContests(fresh), false);   // 처음 설정 전
  const user = mem({ app: { onboarded: true }, settings: {} });
  assert.equal(feedLib.choice(user), 'ask');
  assert.equal(feedLib.shouldAskInContests(user), true);
  user.set('settings', { ...user.get('settings'), eventFeedAskedAt: '2026-12-09T00:00:00Z' });   // 행사 칸이 한 번 물음(닫기만 해도)
  assert.equal(feedLib.shouldAskInContests(user), false);
  const answered = mem({ app: { onboarded: true }, settings: {} });
  feedLib.setChoice(answered, false);
  assert.equal(feedLib.choice(answered), 'off');
  assert.equal(feedLib.shouldAskInContests(answered), false);
  feedLib.setChoice(answered, true);
  assert.equal(feedLib.isOn(answered), true);
});

const src = p => readFileSync(new URL(p, import.meta.url), 'utf8');
test('화면: 처음 설정 끝은 미리 고르지 않고 묻는다, 설정에 스위치(기본 끔), 행사 칸에서 한 번 묻기, 선물함 소식은 30일 목록', () => {
  const ob = src('../../screens/onboarding.js');
  assert.match(ob, /function feedAsk\(\)/);
  assert.match(ob, /'aria-checked': String\(picked\(\) === on\)/);   // 답이 없으면(undefined) 둘 다 꺼진 채
  assert.match(ob, /feedAsk\(\),\s*\n\s*\];/);                      // 헬스 커넥트(권한 안내) 화면 끝
  const st = src('../../screens/settings.js');
  assert.match(st, /settingSwitch\('eventFeed', FEED\.setting, false,/);
  const ct = src('../../screens/contests.js');
  assert.match(ct, /shouldAskInContests\(store\)/);
  assert.match(ct, /eventFeedAskedAt/);
  const ib = src('../../screens/inbox.js');
  assert.match(ib, /eventFeed\.newsList\(/);
  assert.match(ib, /refresh\(\{ reason: 'open' \}\)/);
  const app = src('../app.js');
  assert.match(app, /if \(on\) pull\(\{ force: true \}\); else feed\.stop\(\);/);
  assert.match(app, /visibilitychange/);
});

test('문구: 묻기 문장은 A16 3-2 그대로, 의학 표현·재촉·상점 말 없음', async () => {
  const { FEED } = await import('../../copy/inbox.js');
  assert.equal(FEED.askTitle, '행사와 점검 소식을 받을까요?');
  assert.equal(FEED.askBody, '앱을 열 때 모두에게 같은 목록 파일을 받아요. 이때 폰의 인터넷 주소가 해외 저장소(Cloudflare)에 남을 수 있어요.');
  assert.deepEqual([FEED.yes, FEED.no], ['받기', '받지 않기']);
  const all = Object.values(FEED).join(' ');
  for (const bad of ['측정', '부상', '근력', '구매', '결제', '할인', '놓치', '서두르']) assert.ok(!all.includes(bad), bad);
});

test('저장소 차림: events.json 원본은 검사 통과(행사 0, 공지는 모두 받아들임·고맙다 공지는 list), _headers에 Date 노출·60초, 올리기 전 검사', async () => {
  const json = JSON.parse(src('../../../mobile/pages-src/v1/events.json'));
  const feed = ev.checkFeed(json);
  assert.ok(feed);
  assert.equal(feed.events.length, 0);
  assert.equal(feed.notices.length, json.notices.length);
  assert.equal(feed.notices.find(n => n.id === 'thanks-closed-test-2026')?.level, 'list');
  assert.equal(feed.dropped.length, 0);
  const stage = src('../../../mobile/scripts/stage-pages.mjs');
  assert.match(stage, /'\/v1\/events\.json',\s*\n\s*'  Access-Control-Expose-Headers: Date',\s*\n\s*'  Cache-Control: public, max-age=60',/);
  assert.match(stage, /tools', 'events', 'check\.mjs'/);
  assert.ok(stage.indexOf('check.mjs') < stage.indexOf('rmSync(out'), '검사가 폴더를 지우기 전에 돈다');
});
