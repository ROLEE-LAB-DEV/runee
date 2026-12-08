// 2026-12-07 비공개 시험 첫 업데이트: 테스터 기념 번호표·칭호, 인증 5일 틀, 결제 없는 수요 신청(briefs/개발-첫업데이트-테스터보상.md)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as tester from '../tester.js';
import { TESTER_EDITION, TESTER_UNTIL } from '../tester-edition.js';
import { badgeCount } from '../medals.js';
import { ITEMS } from '../catalog.js';
import * as trial from '../trial-stats.js';
import { FRAMES, visibleSkins, resolveSkins } from '../../run/lib/skins.js';
import * as appearance from '../appearance.js';
import { manifest } from '../../character/manifest.js';
import { TESTER, WISH } from '../../copy/tester.js';
import * as inbox from '../inbox.js';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const NOW = new Date('2026-12-10T09:00:00+09:00');
function mem(initial = {}) {
  const m = new Map(Object.entries(initial));
  const s = { get: (k, d = null) => (m.has(k) ? structuredClone(m.get(k)) : d), set: (k, v) => (v === undefined ? m.delete(k) : m.set(k, structuredClone(v))), keys: () => [...m.keys()], has: k => m.has(k) };
  s.transaction = fn => fn(s);
  return s;
}
const cert = (day, n = 0) => ({ id: `c${day}-${n}`, runId: 'r' + day, at: `2026-12-${String(day).padStart(2, '0')}T08:0${n}:00+09:00`, utcOffsetMinutes: 540, kind: '이미지' });

test('시험용 판 스위치: 켜져 있고 안전장치 날짜 전에만 새로 준다', () => {
  assert.equal(TESTER_EDITION, true, '비공개 시험 판은 켜 둔다(정식 판 빌드 전에 본기지가 끈다)');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(TESTER_UNTIL));
  assert.equal(tester.editionOpen({ now: NOW }), true);
  assert.equal(tester.editionOpen({ now: NOW, edition: false }), false);
  assert.equal(tester.editionOpen({ now: new Date(TESTER_UNTIL + 'T00:00:00+09:00') }), false, '안전장치 날짜 0시(한국)부터는 주지 않는다');
});

test('첫 시험 패치·칭호는 시험용 판을 열면 한 번만 받고, 정식 판에서는 새로 주지 않되 받은 것은 남는다', () => {
  const store = mem({ inventory: [], badges: { earned: {} } });
  assert.deepEqual(tester.sync(store, { now: NOW }), { patch: true, frame: false });
  assert.deepEqual(tester.sync(store, { now: NOW }), { patch: false, frame: false });
  assert.equal(tester.hasPatch(store), true);
  // 2026-12-08 선물함(A16 1-4): 보관함에 바로 넣지 않고 선물함을 거친다. 패치는 묻지 않고 달지 않는다
  assert.deepEqual(store.get('inventory').map(i => i.id), []);
  assert.deepEqual(inbox.pending(store).map(e => [e.id, e.from, e.items]), [['tester:patch', 'tester', [tester.PATCH_ID]]]);
  assert.equal(appearance.read(store).patch, null, '받을 때 묻는다(screens/inbox.js)');
  const r = inbox.claim(store, 'tester:patch', { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.patch, tester.PATCH_ID, '패치라서 화면이 "달까요?"를 묻는다');
  assert.deepEqual(store.get('inventory').map(i => [i.id, i.source]), [[tester.PATCH_ID, 'tester']]);
  assert.equal(badgeCount(store), 0);
  const fresh = mem();
  assert.deepEqual(tester.sync(fresh, { now: NOW, edition: false }), { patch: false, frame: false });
  assert.equal(tester.hasPatch(fresh), false, '정식 판을 처음 깐 사람은 받지 않는다');
  tester.sync(store, { now: NOW, edition: false });
  assert.equal(tester.hasPatch(store), true, '정식 판으로 올려도 받은 패치는 그대로');
});

test('다른 패치나 번호표를 달고 있으면 첫 시험 패치를 억지로 바꿔 달지 않는다', () => {
  const withBib = mem({ inventory: [], appearance: { bib: true } });
  tester.sync(withBib, { now: NOW });
  assert.equal(appearance.read(withBib).bib, true);
  assert.equal(appearance.read(withBib).patch, null);
  const withPatch = mem({ inventory: [{ id: 'patch-crew-wave' }], appearance: { patch: 'patch-crew-wave' } });
  tester.sync(withPatch, { now: NOW });
  assert.equal(appearance.read(withPatch).patch, 'patch-crew-wave');
});

test('첫 시험 패치는 가슴 패치 칸의 능력치 0 아이템이고 그림이 있다', () => {
  const item = ITEMS.find(i => i.id === tester.PATCH_ID);
  assert.equal(item.slot, 'patch');
  assert.equal(item.patch, true);
  assert.equal(item.source, 'tester');
  assert.deepEqual(item.bonus, {});
  assert.equal(item.secret, true, '가진 사람에게만 보인다');
  assert.ok(manifest.items[tester.PATCH_ID]);
  for (const s of ['', '-s', '-stand', '-run']) assert.ok(readFileSync(new URL(`../../assets/items/${tester.PATCH_ID}${s}.webp`, import.meta.url)).length > 1000);
  assert.match(read('screens/wardrobe.js'), /item\.patch && \(!item\.secret \|\| owned\.has\(item\.id\)\)/);
});

test('서로 다른 날 인증 5번 저장하면 첫 시험 틀 + 도심 흑백 배색 러닝복(능력치 0, 배지 수에 안 셈)', () => {
  const store = mem({ certs: [cert(1), cert(1, 1), cert(2), cert(3), cert(4)], runs: [], badges: { earned: {} } });
  tester.sync(store, { now: NOW });
  assert.equal(tester.progress(store, { now: NOW }).now, 4, '같은 날 두 번은 하루로 센다');
  assert.equal(tester.hasFrame(store), false);
  store.set('certs', [...store.get('certs'), cert(5)]);
  assert.deepEqual(tester.sync(store, { now: NOW }), { patch: false, frame: true });
  assert.ok(!(store.get('inventory') ?? []).some(i => i.id === tester.FRAME_ID), '선물함을 거친다');
  assert.equal(inbox.claim(store, 'tester:share5', { now: NOW }).ok, true);
  for (const id of [tester.FRAME_ID, tester.OUTFIT_ID]) {
    const owned = store.get('inventory').filter(i => i.id === id);
    assert.equal(owned.length, 1, id);
    assert.equal(owned[0].paid, false);
    assert.deepEqual(ITEMS.find(i => i.id === id).bonus, {}, id + ' 능력치 0');
  }
  const outfit = ITEMS.find(i => i.id === tester.OUTFIT_ID);
  assert.equal(outfit.slot, 'outfit', '겉모습 옷');
  assert.ok(!outfit.shape, '배색 러닝복: 앱에 든 기본 그림을 칠해 그려서 받을 그림이 없다');
  assert.notEqual(outfit.source, 'set', '6,600원 코디 세트 물건이 아니다(수요 조사를 깎지 않게)');
  assert.match(TESTER.frameHow, /흑백 러닝복/);
  assert.match(TESTER.frameName, /도심 흑백 배색 러닝복/);
  assert.match(TESTER.frameProgress(2, 5), /받을 것: 흑백 러닝복/);
  assert.match(TESTER.frameProgress(2, 5), /2 \/ 5/);
  assert.equal(badgeCount(store), 0, '배지 수집 집계에 들어가지 않는다');
  const item = ITEMS.find(i => i.id === tester.FRAME_ID);
  assert.deepEqual(item.bonus, {});
  assert.equal(item.grade, 0);
  // 인증 틀 목록: 가졌을 때만 보이고 고를 수 있다
  assert.ok(FRAMES.some(f => f.id === tester.FRAME_ID && f.reward));
  assert.ok(!visibleSkins(FRAMES, new Set()).some(f => f.id === tester.FRAME_ID));
  assert.equal(resolveSkins({ frame: tester.FRAME_ID }, store.get('inventory')).frame, tester.FRAME_ID);
  assert.equal(resolveSkins({ frame: tester.FRAME_ID }, []).frame, 'none');
});

test('시험이 끝난 정식 판에서는 5번을 채워도 틀을 새로 주지 않는다. 선물함 전에 받은 사람은 한 번만 "받은 선물"로 옮겨 적고, 그 뒤로는 다시 채우지 않는다', () => {
  const certs = [1, 2, 3, 4, 5].map(d => cert(d));
  const late = mem({ certs, runs: [], tester: { patchAt: NOW.toISOString() } });
  assert.deepEqual(tester.sync(late, { now: NOW, edition: false }), { patch: false, frame: false });
  const earlier = '2026-12-07T10:00:00.000Z';
  const kept = mem({ certs, runs: [], inventory: [], tester: { patchAt: earlier, frameAt: earlier } });
  tester.sync(kept, { now: NOW, edition: false });
  for (const id of [tester.PATCH_ID, tester.FRAME_ID, tester.OUTFIT_ID]) assert.ok(kept.get('inventory').some(i => i.id === id), id);
  assert.deepEqual(inbox.claimed(kept).map(e => [e.id, e.claimedAt]).sort(), [['tester:patch', earlier], ['tester:share5', earlier]], '받은 날짜 그대로 받은 선물로');
  assert.equal(inbox.pending(kept).length, 0, '다시 받기 없음');
  assert.equal(kept.get('tester').inboxAt, NOW.toISOString());
  kept.set('inventory', []);
  tester.sync(kept, { now: NOW, edition: false });
  tester.sync(kept, { now: NOW });
  assert.deepEqual(kept.get('inventory'), [], '옮긴 뒤에는 다시 채우지 않는다');
  assert.equal(inbox.read(kept).entries.length, 2, '여러 번 불러도 한 번만');
});

test('기념품은 백업에 들어가고(store 전체), 백업 검사가 tester 칸을 안다', () => {
  const src = read('core/backup.js');
  assert.match(src, /store\.keys\(\)\.map/);
  assert.match(src, /'tester', 'inbox'\]/);
});

test('카드 구석 번호표는 뺐다(패치가 캐릭터와 함께 카드에 나온다)', () => {
  for (const f of ['run/lib/share-card.js', 'run/lib/card.js', 'run/lib/skins.js', 'run/index.js']) assert.doesNotMatch(read(f), /testerBib|drawTesterBib/, f);
  assert.match(read('run/index.js'), /tester\.sync\(ctx\.store\)\.frame/);
});

test('수요 신청: 알아봄·신청함·실제 구매(0)를 따로 세고, 문제 보내기 요약에 실린다', () => {
  const store = mem();
  trial.noteWishSeen(store, 'coordi-set', NOW);
  trial.noteWishSeen(store, 'coordi-set', NOW);
  trial.noteWishSeen(store, 'comfort-pass', NOW);
  trial.noteWishSeen(store, 'paid-stats', NOW);   // 모르는 항목은 세지 않는다
  trial.setWish(store, 'comfort-pass', true, NOW);
  trial.setWish(store, 'coordi-set', true, NOW);
  trial.setWish(store, 'coordi-set', false, NOW);
  const { wish } = trial.summary(store);
  assert.deepEqual(wish.seen, { 'coordi-set': 2, 'comfort-pass': 1 });
  assert.deepEqual(wish.asked, { 'comfort-pass': '2026-12-10' });
  assert.equal(wish.cancels, 1);
  assert.equal(wish.bought, 0);
  assert.equal(trial.wished(store, 'comfort-pass'), true);
});

test('수요 신청 화면에는 결제·구매 버튼이 없고, 편의 패스에 능력치·추첨·다시 굴리기가 없다', () => {
  const shop = read('screens/shop.js');
  const block = shop.slice(shop.indexOf('결제 없는 수요 신청'), shop.indexOf('function section('));
  assert.ok(block.length > 100);
  assert.doesNotMatch(block, /buy|purchase|결제하기|구매하기|PAID_SHOP_OPEN/);
  assert.equal(WISH.items['coordi-set'].price, '6,600원');
  assert.equal(WISH.items['comfort-pass'].price, '월 4,900원');
  const pass = WISH.items['comfort-pass'].lines.join(' ');
  assert.doesNotMatch(pass, /능력치|추첨|다시 굴리|땀방울|선물/);
  assert.match(WISH.items['comfort-pass'].none, /능력치/);
  const words = JSON.stringify({ TESTER, WISH });
  assert.doesNotMatch(words, /보상|경품|당첨/);
  assert.equal(TESTER.title, '첫 길을 함께 뛴 러너');
});
