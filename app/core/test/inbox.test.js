// 선물함 (2026-12-08, design/A16 1장·2-4·7-1): 한 건 넣기(같은 id 한 번), 받기 트랜잭션, 받을 때 허용 목록 다시 검사, 모두 받기,
// 백업 왕복·옛 백업의 highWater, 화면 문구(재촉·상점 없음), 홈 선물 단추 점(숫자 없음).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as inbox from '../inbox.js';
import * as ev from '../events.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { EMPTY_STATE } from '../sample.js';
import { store } from '../store.js';
import { INBOX, EVENTS } from '../../copy/inbox.js';
// copy-scan.test.js의 금지어 가운데 이 화면에 걸릴 만한 것(그 파일을 불러오면 그 시험이 한 번 더 돌아서 옮겨 적음)
const BANNED = [['의학 표현', /측정|부상s*위험|근력|과훈련/], ['벌처럼', /벌칙|패널티|페널티|실패한 날/], ['끊김', /놓쳤|끊겼|끊어졌|무너[졌집]/]];

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const entry = over => ({ id: 'event:t1', from: 'event', ref: 't1', items: ['outfit-cherry-pink'], title: '벚꽃 분홍 배색 러닝복', note: '「시험」 행사', reason: '네 번 달렸어요', ...over });
const reset = data => { store.clearAll(); for (const [k, v] of Object.entries(data ?? {})) store.set(k, v); };

test('add: 같은 id는 한 번만, 모양이 틀린 줄(출처·아이템 없음)은 넣지 않는다', t => {
  t.after(() => store.clearAll());
  reset({ inventory: [] });
  assert.equal(inbox.add(store, entry()), true);
  assert.equal(inbox.add(store, entry({ title: '문구만 바뀜' })), false);
  assert.equal(inbox.add(store, entry({ id: 'x', from: 'server' })), false, '서버 우편은 아직 없다');
  assert.equal(inbox.add(store, entry({ id: 'y', items: [] })), false);
  assert.equal(inbox.pending(store).length, 1);
  assert.equal(inbox.pending(store)[0].claimedAt, null);
});

test('claim: 보관함 넣기와 받은 표시를 한 트랜잭션으로, 두 번 받지 않는다. 이미 가진 옷은 겹쳐 넣지 않는다', t => {
  t.after(() => store.clearAll());
  reset({ inventory: [{ id: 'outfit-forest', got: '2027-01-01T00:00:00Z', paid: false, source: 'event' }] });
  inbox.add(store, entry());
  inbox.add(store, entry({ id: 'event:t2', items: ['outfit-forest'] }));
  const now = new Date('2027-03-10T12:00:00+09:00');
  const r = inbox.claim(store, 'event:t1', { now });
  assert.deepEqual([r.ok, r.items, r.patch], [true, ['outfit-cherry-pink'], null]);
  const inv = store.get('inventory');
  assert.deepEqual(inv.at(-1), { id: 'outfit-cherry-pink', got: now.toISOString(), paid: false, source: 'event' });
  assert.equal(inbox.claimed(store)[0].claimedAt, now.toISOString());
  assert.equal(inbox.claim(store, 'event:t1').why, 'claimed');
  assert.equal(inbox.claim(store, 'nope').why, 'missing');
  inbox.claim(store, 'event:t2', { now });
  assert.equal(store.get('inventory').filter(i => i.id === 'outfit-forest').length, 1);
  inbox.add(store, entry({ id: 'event:t3', items: ['outfit-dawn-slate', 'outfit-dawn-slate'] }));
  assert.deepEqual(inbox.claim(store, 'event:t3', { now }).fresh, ['outfit-dawn-slate']);
  assert.equal(store.get('inventory').filter(i => i.id === 'outfit-dawn-slate').length, 1, '한 줄 안 겹친 아이템도 한 벌');
});

test('claim은 중간에 실패하면 아무것도 저장하지 않는다(보관함과 받은 표시가 어긋나지 않음)', t => {
  t.after(() => store.clearAll());
  reset({ inventory: [] });
  inbox.add(store, entry());
  const original = store.transaction;
  // 보관함을 쓴 뒤 받은 표시를 쓰기 전에 앱이 꺼진 것처럼: transaction 안에서 inbox를 쓸 때 던진다
  store.transaction = fn => original.call(store, draft => fn({ get: draft.get, set: (k, v) => { if (k === 'inbox') throw new Error('꺼짐'); return draft.set(k, v); } }));
  try { assert.throws(() => inbox.claim(store, 'event:t1'), /꺼짐/); } finally { store.transaction = original; }
  assert.deepEqual(store.get('inventory'), []);
  assert.equal(inbox.pending(store).length, 1);
});

test('받을 때 허용 목록을 다시 본다: 행사 줄에 상점·세트·테스터·성능 아이템이 들어 있으면 받지 않는다. 테스터 줄의 흑백 러닝복은 받는다', t => {
  t.after(() => store.clearAll());
  reset({ inventory: [] });
  for (const [id, items] of [['event:shop', ['outfit-city-mono']], ['event:set', ['head-beanie-ivory']], ['all:perf', ['shoes-2']], ['event:tester', ['patch-first-test']]]) {
    inbox.add(store, entry({ id, from: id.startsWith('all') ? 'all' : 'event', items }));
    assert.equal(inbox.claim(store, id).why, 'blocked', id);
  }
  assert.deepEqual(store.get('inventory'), []);
  inbox.add(store, entry({ id: 'tester:share5', from: 'tester', items: ['frame-first-test', 'outfit-city-mono'] }));
  assert.equal(inbox.claim(store, 'tester:share5').ok, true);
  assert.deepEqual(store.get('inventory').map(i => [i.id, i.source]), [['frame-first-test', 'tester'], ['outfit-city-mono', 'tester']]);
  inbox.add(store, entry({ id: 'tester:bad', from: 'tester', items: ['outfit-cherry-pink'] }));
  assert.equal(inbox.claim(store, 'tester:bad').why, 'blocked', '테스터 줄로 행사 옷을 주지 못한다');
});

test('claimAll: 받을 수 있는 것을 한 번에, 걸린 것은 남긴다. 패치가 있으면 알려 준다', t => {
  t.after(() => store.clearAll());
  reset({ inventory: [] });
  inbox.add(store, entry());
  inbox.add(store, entry({ id: 'all:thanks', from: 'all', items: ['frame-thanks'] }));
  inbox.add(store, entry({ id: 'tester:patch', from: 'tester', items: ['patch-first-test'] }));
  inbox.add(store, entry({ id: 'event:bad', items: ['outfit-city-mono'] }));
  const r = inbox.claimAll(store);
  assert.equal(r.count, 3);
  assert.equal(r.patch, 'patch-first-test');
  assert.deepEqual(inbox.pending(store).map(e => e.id), ['event:bad']);
  assert.equal(inbox.claimAll(store).count, 0);
});

test('백업 왕복: inbox가 함께 가고, 되살릴 때 highWater는 지금 값과 백업 값 가운데 늦은 쪽을 남긴다. 모양이 틀린 inbox는 읽지 않는다', t => {
  t.after(() => store.clearAll());
  const now = new Date('2027-03-10T12:00:00+09:00');
  const data = { ...EMPTY_STATE, app: { ...EMPTY_STATE.app, onboarded: true }, character: { id: 'me', name: '새벽바람', stage: 1, equipped: {} },
    profile: { joinedAt: '2027-01-01T00:00:00+09:00' }, runs: [], inventory: [] };
  reset(data);
  inbox.add(store, entry());
  ev.noteServerTime(store, new Date('2027-03-01T00:00:00Z'), new Date('2027-03-01T00:00:00Z'));
  const old = readBackup(JSON.stringify(makeBackup(store, { now })));
  assert.equal(old.data.inbox.entries.length, 1);
  // 그 뒤 서버 시각이 더 늦게 오르고 선물을 받음 → 옛 백업으로 되살림
  ev.noteServerTime(store, new Date('2027-03-09T00:00:00Z'), new Date('2027-03-09T00:00:00Z'));
  inbox.claim(store, 'event:t1', { now });
  restoreBackup(store, engine, old, { now });
  assert.equal(inbox.read(store).highWater, '2027-03-09T00:00:00.000Z', '시계 기준은 되돌아가지 않는다');
  assert.equal(inbox.pending(store).length, 1, '옛 백업의 선물함(받기 전)으로');
  // 새 백업이 더 늦은 highWater를 갖고 있으면 그 값
  const newer = structuredClone(old); newer.data.inbox.highWater = '2027-04-01T00:00:00.000Z';
  restoreBackup(store, engine, newer, { now });
  assert.equal(inbox.read(store).highWater, '2027-04-01T00:00:00.000Z');
  for (const bad of [{ entries: 'x' }, { entries: [{ id: 1, items: [] }] }, { rules: [] }, { seenNotices: [1] }, { highWater: 'not-a-date' }]) {
    const b = structuredClone(old); b.data.inbox = bad;
    assert.throws(() => readBackup(JSON.stringify(b)), /읽지 못했어요/, JSON.stringify(bad));
  }
});

test('화면 문구: 재촉·벌 같은 말과 상점·결제 안내가 없고, "획득·지급 완료·축하"를 쓰지 않는다', () => {
  const sample = { id: 'x', kind: 'goal', runFrom: '2027-03-01', runTo: '2027-03-14', claimTo: '2027-03-28', goal: { type: 'stampDays', n: 3 }, text: { how: '10분 이상 달린 날 3일', desc: '세 번' } };
  const all = [...Object.values(INBOX).filter(v => typeof v === 'string'), ...Object.values(INBOX.from), INBOX.receivedAll(3), INBOX.claimedLine('행사', '2027-03-10'),
    ...Object.values(EVENTS).filter(v => typeof v === 'string'), ...Object.values(EVENTS.state), ...EVENTS.rules(sample, '옷'), EVENTS.judgingLine(sample), EVENTS.soonLine(sample),
    ...['stampDays', 'totalKm', 'shareDays', 'weeks', 'longest'].map(type => EVENTS.progress({ goal: { type } }, { now: 1, goal: 3, of: 4 }))];
  for (const text of all) {
    for (const [name, re] of BANNED) assert.doesNotMatch(text, re, `${name}: ${text}`);
    assert.doesNotMatch(text, /획득|지급 완료|축하|남았어요|서두르|놓치|상점|결제|구매|할인/, text);
    for (const sentence of text.split(/(?<=[.!?요])\s+/)) assert.ok(sentence.length <= 48, sentence);
  }
  assert.match(EVENTS.rules(sample, '옷').join(' '), /한국 시간/);
  assert.match(EVENTS.rules(sample, '옷').join(' '), /앱을 지우면 함께 사라져요/);
});

test('홈 선물 단추: 늘 있고, 받을 것이 있으면 점만(숫자 없음, 빨강 아님). 선물함 화면 길이 있다', () => {
  const home = read('screens/home.js');
  assert.match(home, /home-gift-dot/);
  assert.match(home, /navigate\('inbox'\)/);
  assert.match(home, /'certs', 'inbox'\]/, '선물함이 바뀌면 점도 바뀐다');
  const css = read('screens/home.css');
  const dot = css.slice(css.indexOf('.home-gift-dot {'), css.indexOf('}', css.indexOf('.home-gift-dot {')));
  assert.match(dot, /var\(--c-accent/);
  assert.doesNotMatch(dot, /danger|red|#e/i);
  assert.match(read('core/app.js'), /inbox: 'inbox'/);
  assert.match(read('copy/terms.js'), /inbox: '선물함'/);
  const screen = read('screens/inbox.js');
  assert.doesNotMatch(screen, /sound\(|giftSound|vibrate\(|confetti|navigate\('shop'\)/, '효과음·진동·폭죽·상점 길 없음');
  assert.match(screen, /patchAskTitle/, '패치는 받을 때 묻는다');
});
