// 러너 코드 친선전 1차 (2026-11-24, design/A8 2-5): 코드 만들기·읽기, 친구 사본 저장, 만 14세 확인, 연습 전적, 보상 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as code from '../runner-code.js';
import * as book from '../friends.js';
import { friends as T } from '../../copy/friends.js';
import { CONTESTS } from '../catalog.js';
import * as engine from '../../../engine/index.js';

const APP = fileURLToPath(new URL('../../', import.meta.url));
const memory = (seed = {}) => {
  const data = new Map(Object.entries(seed));
  return { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), has: k => data.has(k), set: (k, v) => (v === undefined ? data.delete(k) : data.set(k, structuredClone(v))), keys: () => [...data.keys()] };
};
const input = (over = {}) => ({ kind: 'd', name: '민수', look: { person: 'm', hairColor: 'brown', eyewear: 'glasses' }, outfit: 'jacket', bodyType: 'round', stage: 3,
  stats: { cardio: 23.44, tempo: 20, endurance: 15.5, sprint: 30, legs: 12 }, gear: { cardio: 0.5, tempo: 0.9, endurance: 0.4, sprint: 0, legs: 0 }, ...over });
const NOW = new Date('2026-11-24T09:00:00Z');
const bodyOf = text => JSON.parse(Buffer.from(text.split('-')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('러너 코드: 만들고 읽으면 같은 값이 나오고(소수 한 자리), 길이는 150~300자, 카톡 글 속에서도 찾는다', () => {
  const text = code.makeCode(input(), NOW);
  assert.match(text, /^RC1-[A-Za-z0-9_-]+-[0-9a-z]{6}$/);
  assert.ok(text.length >= 150 && text.length <= 300, String(text.length));
  const read = code.parseCode(code.shareText(text));
  assert.ok(read.ok);
  assert.equal(read.data.name, '민수'); assert.equal(read.data.kind, 'd'); assert.equal(read.data.stage, 3);
  assert.equal(read.data.stats.cardio, 23.4); assert.equal(read.data.eyewear, 'glasses'); assert.equal(read.data.outfit, 'jacket');
  assert.equal(read.data.week, '2026-W48');
});

test('러너 코드에는 달린 기록·경로·거리·시각·키·사진·리그가 없다: 들어가는 항목은 정해진 열세 칸뿐, 겉모습 코드에는 능력치도 없다', () => {
  const raw = code.makeCode(input({ runs: [1], route: [[1, 2]], distanceM: 5000, startedAt: 'x', height: 'tall', photo: 'p', league: 4 }), NOW);
  assert.deepEqual(Object.keys(bodyOf(raw)).sort(), ['b', 'e', 'g', 'h', 'k', 'l', 'n', 'o', 'p', 'r', 's', 'v', 'w']);   // l: 외형 9단계(2026-12-09)
  const look = bodyOf(code.makeCode(input({ kind: 'l' }), NOW));
  assert.ok(!('s' in look) && !('r' in look));
  assert.ok(code.CONTENT_FIELDS.l.length < code.CONTENT_FIELDS.d.length);
});

test('코드가 깨졌거나 손으로 고쳤거나 버전이 다르면 친절하게 거절한다', () => {
  const text = code.makeCode(input(), NOW);
  assert.equal(code.parseCode('').reason, 'empty');
  assert.equal(code.parseCode('안녕 오늘 저녁에 뛰자').reason, 'format');
  assert.equal(code.parseCode(text.slice(0, -2)).reason, 'format');
  assert.equal(code.parseCode(text.replace(/^RC1-./, 'RC1-Z')).reason, 'broken');
  assert.equal(code.parseCode(text.replace('RC1-', 'RC2-')).reason, 'version');
  for (const reason of Object.keys(code.REASONS)) assert.ok(code.REASONS[reason].endsWith('.') && !/오류|실패|잘못/.test(code.REASONS[reason]), reason);
});

test('능력치·장비 값을 손으로 키워도 엔진 상한(능력치 하나 +1, 합 +2) 안으로 다시 맞춘다', () => {
  const text = code.makeCode(input({ gear: { cardio: 5, tempo: 5, endurance: 5, sprint: 5, legs: 5 }, stats: { cardio: 500, tempo: -3, endurance: 20, sprint: 20, legs: 20 } }), NOW);
  const { data } = code.parseCode(text);
  const total = Object.values(data.gear).reduce((a, b) => a + b, 0);
  assert.ok(total <= 2 + 1e-9 && Object.values(data.gear).every(v => v <= 1));
  assert.equal(data.stats.cardio, 100); assert.equal(data.stats.tempo, 0);
});

test('주 계산: 만든 주와 몇 주 전인지', () => {
  assert.equal(code.weekKey(new Date('2026-11-24T00:00:00Z')), '2026-W48');
  assert.equal(code.weeksOld('2026-W48', NOW), 0);
  assert.equal(code.weeksOld('2026-W45', NOW), 3);
  assert.equal(code.weeksOld(null, NOW), null);
});

test('만 14세 확인: 생일 전이면 한 살 덜, 미래 날짜·없는 날짜는 거절, 생년월일이 없으면 먼저 묻는다', () => {
  const now = new Date(2026, 10, 24);
  assert.equal(book.ageOn('2012-11-24', now), 14);
  assert.equal(book.ageOn('2012-11-25', now), 13);
  assert.equal(book.ageOn('2027-01-01', now), null);
  assert.equal(book.ageOn('2012-02-30', now), null);
  assert.equal(book.ageOn('', now), null);
  assert.equal(book.gate({}, now), 'ask');
  assert.equal(book.gate({ birthDate: '2012-11-25' }, now), 'under');
  assert.equal(book.gate({ birthDate: '1994-05-05' }, now), 'ok');
  const store = memory({ profile: { joinedAt: 'x' } });
  assert.equal(book.saveBirthDate(store, '2099-01-01', now), false);
  assert.ok(book.saveBirthDate(store, '1994-05-05', now));
  assert.equal(store.get('profile').joinedAt, 'x'); assert.equal(store.get('profile').birthDate, '1994-05-05');
});

test('친구 사본: 저장·중복·10명 한도·이름 바꾸기·지우기, 겉모습 코드는 사본으로 안 받는다', () => {
  const store = memory();
  const parsed = code.parseCode(code.makeCode(input(), NOW));
  const first = book.add(store, parsed.data, { name: '  민수형 ', sum: parsed.sum, now: NOW });
  assert.ok(first.ok); assert.equal(first.entry.name, '민수형');
  assert.equal(book.add(store, parsed.data, { sum: parsed.sum, now: NOW }).reason, 'dup');
  assert.equal(book.add(store, code.parseCode(code.makeCode(input({ kind: 'l' }), NOW)).data, { now: NOW }).reason, 'kind');
  assert.ok(book.rename(store, first.entry.id, '민수')); assert.equal(book.read(store).list[0].name, '민수');
  assert.equal(book.rename(store, first.entry.id, '   '), false);
  for (let i = 1; i < 10; i++) assert.ok(book.add(store, { ...parsed.data, name: 'f' + i }, { sum: 'x' + i, now: new Date(NOW.getTime() + i) }).ok);
  assert.equal(book.add(store, parsed.data, { sum: 'over', now: NOW }).reason, 'full');
  book.remove(store, first.entry.id);
  assert.equal(book.read(store).list.length, 9);
});

test('연습 전적: 사본마다 승·패·무를 세고, 지우면 사라진다. 땀방울·몸·대결 기록에는 손대지 않는다', () => {
  const store = memory({ wallet: { sweat: 5 }, body: { a: 1 }, battles: [], runs: [], inventory: [] });
  const parsed = code.parseCode(code.makeCode(input(), NOW));
  const { entry } = book.add(store, parsed.data, { sum: parsed.sum, now: NOW });
  book.recordMatch(store, entry.id, 'win'); book.recordMatch(store, entry.id, 'win'); book.recordMatch(store, entry.id, 'loss');
  const record = book.read(store).record[entry.id];
  assert.deepEqual([record.win, record.loss, record.draw], [2, 1, 0]);
  assert.equal(T.record(record), '내 폰의 연습 기록 2승 1패');
  assert.equal(book.recordMatch(store, 'nobody', 'win'), null);
  assert.deepEqual(store.get('wallet'), { sweat: 5 }); assert.deepEqual(store.get('body'), { a: 1 }); assert.deepEqual(store.get('battles'), []);
  book.clearRecord(store, entry.id);
  assert.deepEqual(book.read(store).record, {}); assert.equal(book.read(store).list.length, 1);
  book.recordMatch(store, entry.id, 'draw'); book.remove(store, entry.id);
  assert.deepEqual(book.read(store), { list: [], record: {} });
  book.add(store, parsed.data, { sum: 'q', now: NOW }); book.clearAll(store);
  assert.equal(store.has('friends'), false);
});

test('친선전: 친구 사본(능력치·장비 합)과 기존 대결 엔진으로 두 사람이 겨루고, 같은 씨앗이면 같은 결과다', () => {
  const store = memory();
  const parsed = code.parseCode(code.makeCode(input(), NOW));
  const { entry } = book.add(store, parsed.data, { sum: parsed.sum, now: NOW });
  const course = engine.COURSES[0];
  const me = { id: 'me', name: '나', stats: { cardio: 20, tempo: 20, endurance: 20, sprint: 20, legs: 20 }, gear: [], strategy: 'even', isMe: true };
  const friend = { id: 'friend-' + entry.id, name: entry.name, stats: { ...entry.stats }, gear: [{ slot: 'shoes', bonus: { ...entry.gear } }], strategy: engine.describeStrategy(entry.stats, course).suggested, isMe: false };
  const a = engine.battle({ entrants: [me, friend], course, seed: 7 }), b = engine.battle({ entrants: [me, friend], course, seed: 7 });
  assert.equal(a.places.length, 2);
  assert.deepEqual(a.places.map(p => p.timeSec), b.places.map(p => p.timeSec));
  assert.ok(a.places.every(p => Number.isFinite(p.timeSec)));
});

test('길 안내: 친구 러너 친선전은 열려 있고, 화면 길·처음 설정 생년월일 칸이 이어져 있다. 보상 저장소를 쓰지 않는다', () => {
  const friend = CONTESTS.find(c => c.id === 'friend');
  assert.equal(friend.status, 'open'); assert.deepEqual(friend.rewards, []);
  const read = f => readFileSync(join(APP, f), 'utf8');
  assert.match(read('core/app.js'), /friends: 'friends'/);
  assert.match(read('core/app.js'), /routes: \['contests', 'event', 'battle', 'friends'\]/);
  assert.match(read('screens/contests.js'), /navigate\('friends'\)/);
  assert.match(read('screens/onboarding.js'), /birthDate/);
  const screen = read('screens/friends.js');
  for (const banned of ['wallet', 'earnBattle', "'battles'", 'recordBattle', 'applyRun', "'body'"]) assert.ok(!screen.includes(banned), banned);
  assert.ok(T.rule.includes('내 폰에서 친구 러너 사본과 한 연습'));
  assert.ok(T.sendRetract.includes('한 번 보낸 코드는 거둘 수 없어요'));
  assert.doesNotMatch(JSON.stringify(T.contents), /기록|경로|거리|심박/);
});

// ───── 2차: 생년월일 필수·만 14세 미만 처리 (2026-11-24, A8 10장 지적 7) ─────
test('생년월일 고르기 검사: 비어 있으면 empty, 없는 날짜·미래는 bad, 알맞으면 ok', async () => {
  const { check } = await import('../birth-picker.js');
  const now = new Date(2026, 10, 24);
  assert.equal(check('', now), 'empty');
  assert.equal(check('2026-02-31', now), 'bad');
  assert.equal(check('2030-01-01', now), 'bad');
  assert.equal(check('1990-12-31', now), 'ok');
});

test('기존 이용자 질문은 처음 설정을 끝낸 사람이 아직 답도 질문도 없을 때만 한 번 나온다', async () => {
  const { askOnce } = await import('../birth-picker.js');
  const now = new Date(2026, 10, 24);
  const fresh = { store: memory({ app: { onboarded: false } }) };          // 처음 설정 전: 처음 설정에서 묻는다
  assert.equal(askOnce(fresh, now), false);
  const answered = { store: memory({ app: { onboarded: true }, profile: { birthDate: '1994-05-05' } }) };
  assert.equal(askOnce(answered, now), false);
  const asked = { store: memory({ app: { onboarded: true }, profile: { birthAsked: '2026-11-23T00:00:00Z' } }) };
  assert.equal(askOnce(asked, now), false);                                   // 이미 한 번 물었다
});

test('나이 확인이 헬스 커넥트 권한 앞에 있다: 14세 미만은 건너뛰고, 안 적었으면 먼저 적게 하고, 처음 설정은 짧은 마무리로 끝낸다', () => {
  const read = f => readFileSync(join(APP, f), 'utf8');
  const perm = read('core/permissions.js');
  assert.ok(perm.indexOf("key === 'health'") < perm.indexOf('if (before) return true;'));   // 이미 허용한 기록 확인보다 먼저
  assert.ok(perm.includes("age === 'under'") && perm.includes("age === 'ask' && !before"));
  assert.match(read('core/health-ui.js'), /=== 'under'\) return \[/);
  const onboarding = read('screens/onboarding.js');
  assert.ok(onboarding.includes('!entry.health && !entry.importStep') && onboarding.includes('endStep'));
  assert.ok(onboarding.includes("state === 'empty'"));    // 생년월일은 필수
  assert.ok(!onboarding.includes("type: 'date'"));         // 연·월·일 목록으로 고른다
  assert.ok(T.birthHint.includes('앱 이용 나이') && !/친구|러너 코드/.test(T.birthHint + T.askBody + T.underEnd));   // 친구 기능이 숨겨져 있어 나이 문구에 친구 말이 없다
  assert.match(read('core/app.js'), /askBirthOnce\(ctx\)/);
  assert.ok(!read('screens/friends.js').includes('ageChange'));   // 14세 미만 화면에서 되돌리는 단추 없음
});

test('점검에서 나온 고침: 처음 설정에서 고른 생년월일은 바로 저장돼 헬스 권한 확인에 읽힌다, 나이 고르는 칸은 앱 공용 모양(rn-select)을 쓴다', () => {
  const read = f => readFileSync(join(APP, f), 'utf8');
  assert.match(read('screens/onboarding.js'), /store\.set\('profile', \{ \.\.\.\(store\.get\('profile'\) \?\? \{\}\), birthDate \}\);\s*applyAge\(\);/);
  assert.equal((read('core/birth-picker.js').match(/class: 'rn-select'/g) ?? []).length, 3);
  assert.ok(read('design/components.css').includes('.rn-select {'));
  assert.ok(read('../tools/smoke/flow-native.mjs').includes('rn-friends__birth-row select'));   // 점검 도구도 생년월일을 고른다
});

// ───── 친구 코드 기능 숨기기 (2026-11-24 사용자 결정): 기능 스위치 하나, 기본 꺼짐 ─────
test('친구 코드 기능 스위치: 기본 꺼짐, ?friends=1로 켜고 ?friends=0으로 끈다, 저장은 store dev', async () => {
  const features = await import('../features.js');
  const store = memory();
  assert.equal(features.friendsCode(store), false);
  assert.equal(features.applyFriendsFlag(store, '', '#/home'), false);
  assert.equal(features.applyFriendsFlag(store, '?friends=1', ''), true);
  assert.equal(features.friendsCode(store), true);
  assert.equal(features.applyFriendsFlag(store, '?friends=1', ''), false);   // 이미 켜짐
  assert.equal(features.applyFriendsFlag(store, '', '#/home?friends=0'), true);
  assert.equal(features.friendsCode(store), false);
  assert.equal(store.get('dev').petsPhase2, undefined);                      // 다른 스위치를 건드리지 않는다
});

test('스위치가 꺼져 있으면 친선전으로 가는 길이 모두 닫힌다: 대회 목록 줄, 길(friends), 심사자용 견본 친구, 친구 말이 든 안내', () => {
  const read = f => readFileSync(join(APP, f), 'utf8');
  assert.ok(read('screens/contests.js').includes("(contest.id !== 'friend' || friendsCode(store))"));
  assert.ok(read('core/app.js').includes("route === 'friends' && !features.friendsCode(store)"));
  assert.ok(read('screens/settings.js').includes('friendsCode(store) ? button(REL.reviewFriend'));
  for (const text of [T.birthHint, T.askBody, T.ageBody, T.underEnd]) assert.doesNotMatch(text, /친구|러너 코드|친선전/);
  // 기능 코드는 지우지 않았다
  for (const f of ['screens/friends.js', 'core/runner-code.js', 'core/friends.js', 'screens/challenge-card.js']) assert.ok(read(f).length > 500, f);
});
