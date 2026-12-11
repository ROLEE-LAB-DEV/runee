// 펫 첫 주 만남 다듬기(2026-12-11, briefs/개발-펫-첫주만남-다듬기.md): 만남 장면의 말(meetCopy), 옛 펫을 첫 만남으로 치기.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as pet from '../pet.js';
import { stampDates, longestWeekStreak, shareDays } from '../badges.js';
import * as medals from '../medals.js';
import { meetCopy } from '../../screens/pet-meet.js';

function fakeStore(init = {}) {
  let values = structuredClone(init);
  const read = (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k]));
  return { get: read, set(k, v) { if (v === undefined) delete values[k]; else values[k] = structuredClone(v); return v; } };
}
const deps = { stampDates, longestWeekStreak, shareDays, earnedMedals: medals.earned, badgeCount: medals.badgeCount };
const NAMES = Object.fromEntries(engine.PETS.map(p => [p.id, { id: p.id, name: p.name }]));
const ctxOf = (store, isOpen = () => true) => ({ store, engine, pet, catalog: { itemById: id => NAMES[id] ?? null }, pets: { isOpen } });
const run = (n) => ({ id: 'r' + n, startedAt: `2026-12-${String(n).padStart(2, '0')}T07:00:00+09:00`, durationSec: 1800, distanceM: 5000, source: 'health', applied: true });
const NOW = new Date('2026-12-11T12:00:00+09:00');

test('첫 만남: 세 친구가 기다리고, 남은 친구는 다음 만남(주간 목표)에 만난다고 알린다', () => {
  const s = fakeStore();
  const copy = meetCopy(ctxOf(s), { key: 'basic-0', kind: 'basic' });
  assert.equal(copy.title, '돌아오는 길에 친구들이 기다려요');
  assert.deepEqual(copy.ids, ['pet-dog', 'pet-corgi', 'pet-cat']);
  assert.equal(copy.which, 'first');
  assert.equal(copy.next, '주간 목표를 처음 채운 주');
  assert.doesNotMatch(copy.title + copy.sub, /획득|뽑기|오늘까지|서둘러|놓치/);
});

test('둘째·셋째 만남은 까닭을 한 줄로, 셋째는 남은 한 친구만', () => {
  const s = fakeStore();
  pet.meet(s, { id: 'pet-corgi', name: '보리', basic: true, now: NOW });
  const second = meetCopy(ctxOf(s), { key: 'basic-1', kind: 'basic' });
  assert.equal(second.title, '새 친구가 기다려요');
  assert.equal(second.which, 'second');
  assert.match(second.sub, /주간 목표/);
  pet.meet(s, { id: 'pet-dog', name: '콩이', basic: true, now: NOW });
  const third = meetCopy(ctxOf(s), { key: 'basic-2', kind: 'basic' });
  assert.equal(third.which, 'third');
  assert.match(third.sub, /인증을 사흘/);
  assert.deepEqual(third.ids, ['pet-cat']);
  assert.equal(third.next, null);
});

test('그림이 닫힌 기본 펫은 기다리는 친구에 넣지 않는다', () => {
  const copy = meetCopy(ctxOf(fakeStore(), id => id !== 'pet-cat'), { key: 'basic-0', kind: 'basic' });
  assert.deepEqual(copy.ids, ['pet-dog', 'pet-corgi']);
});

test('특별 펫은 이름과 채운 조건을 사실로 보인다', () => {
  const copy = meetCopy(ctxOf(fakeStore()), { key: 'pet-maltese', kind: 'pet', id: 'pet-maltese' });
  assert.equal(copy.title, '말티즈가 기다려요');
  assert.equal(copy.sub, '조건을 채웠어요 · 공식 대결에 열 번 나가요');
  assert.deepEqual(copy.ids, ['pet-maltese']);
});

test('옛 한 마리 자료의 펫은 첫 만남으로 친다: 둘째 달린 날에 기본 만남이 또 생기지 않고, 다음 말은 둘째 만남', () => {
  const s = fakeStore({ pets: { kind: 'pet-dog', current: 'pet-dog', name: '콩이', role: 'hill', companionSince: '2026-11-01T00:00:00Z', togetherSweat: 300 }, runs: [run(9), run(10)], profile: { joinedAt: '2026-12-08T00:00:00Z' } });
  pet.persist(s);
  const r = pet.sync(s, engine, deps, { now: NOW });
  assert.equal(r.queue.length, 0);
  assert.deepEqual([pet.read(s).owned['pet-dog'].name, pet.read(s).owned['pet-dog'].role, pet.read(s).owned['pet-dog'].sweat], ['콩이', 'hill', 300]);
  assert.equal(meetCopy(ctxOf(s), { key: 'basic-1', kind: 'basic' }).which, 'second');
});

test('건너뛴 만남은 대기열에 남고(여러 번 맞춰도 하나), 만나면 사라진다', () => {
  const s = fakeStore({ runs: [run(9), run(10)], profile: { joinedAt: '2026-12-08T00:00:00Z' } });
  pet.sync(s, engine, deps, { now: NOW });
  pet.sync(s, engine, deps, { now: NOW });
  assert.equal(pet.read(s).queue.length, 1, '나중에를 눌러도 홈에 남는다');
  pet.meet(s, { id: 'pet-cat', name: '모찌', basic: true, now: NOW });
  assert.equal(pet.read(s).queue.length, 0);
  assert.equal(pet.sync(s, engine, deps, { now: NOW }).queue.length, 0, '다시 맞춰도 생기지 않는다');
});
