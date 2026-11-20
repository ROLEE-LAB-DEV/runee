// 7차 펫(2026-11-20 밤): 여러 마리 구조, 옛 자료 옮기기, 만날 차례 대기열, 펫별 땀방울, 거리 주간 한도.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import * as pet from '../pet.js';
import { stampDates, longestWeekStreak, shareDays } from '../badges.js';
import * as medals from '../medals.js';

function fakeStore(init = {}) {
  let values = structuredClone(init);
  const read = (k, fb = null) => (values[k] === undefined || values[k] === null ? fb : structuredClone(values[k]));
  return { get: read, set(k, v) { if (v === undefined) delete values[k]; else values[k] = structuredClone(v); return v; }, keys: () => Object.keys(values), dump: () => structuredClone(values) };
}
const deps = { stampDates, longestWeekStreak, shareDays, earnedMedals: medals.earned, badgeCount: medals.badgeCount };
const run = (n, extra = {}) => ({ id: 'r' + n, startedAt: `2026-11-${String(n).padStart(2, '0')}T07:00:00+09:00`, durationSec: 1800, distanceM: 5000, source: 'health', applied: true, ...extra });
const NOW = new Date('2026-11-20T12:00:00+09:00');

test('1. 옛 한 마리 자료는 v2로 바뀌고 이름·역할·함께한 땀방울이 그대로이며, 작은 새는 믹스견이 된다', () => {
  const old = { current: 'pet-dog', since: '2026-11-01T00:00:00Z', kind: 'pet-dog', name: '콩이', role: 'hill', roleChangedAt: null, companionSince: '2026-11-01T00:00:00Z', togetherSweat: 140, history: [] };
  const p = pet.normalize(old);
  assert.equal(p.v, 2);
  assert.equal(p.active, 'pet-dog');
  assert.deepEqual([p.owned['pet-dog'].name, p.owned['pet-dog'].role, p.owned['pet-dog'].sweat], ['콩이', 'hill', 140]);
  assert.equal(pet.normalize({ ...old, kind: 'pet-bird', current: 'pet-bird' }).active, 'pet-dog');
  assert.equal(pet.normalize({ current: null, since: null, history: [] }).active, null);
  assert.equal(pet.normalize(null).active, null);
  const s = fakeStore({ pets: old });
  pet.persist(s);
  assert.equal(s.get('pets').v, 2);
});

test('2. 둘째로 달린 날 첫 만남이 대기열에 들어가고, 그림이 없는 펫은 열지 않으며, 한 번 만난 펫은 두 번 만나지 않는다', () => {
  const s = fakeStore({ runs: [run(10)], profile: { joinedAt: '2026-11-18T00:00:00Z' } });
  let r = pet.sync(s, engine, deps, { now: NOW });
  assert.equal(r.queue.length, 0, '도장 날이 하루뿐이고 가입 7일 전이면 아직');
  s.set('runs', [run(10), run(12)]);
  r = pet.sync(s, engine, deps, { now: NOW });
  assert.deepEqual(r.queue.map(e => e.kind), ['basic']);
  assert.equal(pet.sync(s, engine, deps, { now: NOW }).added.length, 0, '여러 번 불러도 같은 결과');
  // 그림이 있는 기본 펫이 없으면(isOpen 거짓) 대기열에 넣지 않는다
  const closed = fakeStore({ runs: [run(10), run(12)] });
  assert.equal(pet.sync(closed, engine, deps, { now: NOW, isOpen: () => false }).queue.length, 0);
  // 만난다 → 대기열이 비고, 같은 펫은 다시 만나지 않는다
  assert.equal(pet.meet(s, { id: 'pet-corgi', name: '보리', role: 'cheer', basic: true, now: NOW }), true);
  assert.equal(pet.read(s).queue.length, 0);
  assert.equal(pet.read(s).active, 'pet-corgi');
  assert.equal(pet.meet(s, { id: 'pet-corgi', name: '또', basic: true }), false);
  assert.equal(pet.read(s).owned['pet-corgi'].role, 'cheer');
});

test('3. 가입 7일이 지난 사람은 첫 달린 날에 만나고, 공식 경기 10번이면 말티즈가 대기열에 든다(그림이 열렸을 때만)', () => {
  const s = fakeStore({ runs: [run(5)], profile: { joinedAt: '2026-11-01T00:00:00Z' } });
  assert.equal(pet.sync(s, engine, deps, { now: NOW }).queue.length, 1);
  const log = Array.from({ length: 10 }, (_, i) => ({ raceId: 'x' + i, rewardEligible: true, rank: 4, endedAt: `2026-11-1${i % 9}T20:00:00+09:00`, courseId: 'river-5k' }));
  const t = fakeStore({ runs: [], contestLog: log });
  assert.equal(pet.sync(t, engine, deps, { now: NOW, isOpen: id => id !== 'pet-maltese' }).queue.length, 0, '말티즈 그림이 없으면 열지 않는다');
  const opened = pet.sync(t, engine, deps, { now: NOW });
  assert.deepEqual(opened.queue.map(e => e.id), ['pet-maltese']);
  pet.meet(t, { id: 'pet-maltese', name: '몽이', bring: false, now: NOW });
  assert.equal(pet.read(t).active, null, '집에서 기다리게 할 수도 있다');
  assert.equal(pet.read(t).queue.length, 0);
});

test('4. 땀방울은 달리기가 시작될 때 데리고 있던 펫에게만 쌓이고, 펫을 바꿔도 다른 펫의 값은 줄지 않는다', () => {
  const a = run(9, { id: 'a' });
  const b = run(17, { id: 'b' });
  const s = fakeStore({ runs: [a, b] });
  pet.meet(s, { id: 'pet-dog', name: '콩이', basic: true, now: new Date('2026-11-01T00:00:00+09:00') });
  pet.addTogether(s, a, 10, engine);
  const first = pet.read(s).owned['pet-dog'].sweat;
  assert.ok(first > 0);
  pet.meet(s, { id: 'pet-corgi', name: '보리', basic: true, now: new Date('2026-11-12T00:00:00+09:00') });   // 지금부터 보리와 달린다
  assert.equal(pet.read(s).active, 'pet-corgi');
  pet.addTogether(s, b, 12, engine);
  const after = pet.read(s);
  assert.equal(after.owned['pet-dog'].sweat, first, '믹스견의 값은 그대로');
  assert.ok(after.owned['pet-corgi'].sweat > 0);
  assert.equal(pet.petAt(after, a.startedAt), 'pet-dog');
  assert.equal(pet.petAt(after, b.startedAt), 'pet-corgi');
  // 다시 믹스견으로 바꾸면 믹스견 값이 이어서 쌓인다(횟수 제한 없음)
  assert.equal(pet.setActive(s, 'pet-dog', new Date('2026-11-18T00:00:00+09:00')), true);
  assert.equal(pet.read(s).active, 'pet-dog');
});

test('5. 달린 거리 누적은 주에 30km까지만 센다', () => {
  const week = [10, 11, 12].map(n => run(n, { distanceM: 20000 }));   // 11/10~12는 한 주(화~목): 60km → 30km
  const s = fakeStore({ runs: [...week, run(17, { distanceM: 10000 })] });
  const p = pet.progressOf(s, engine, deps, NOW);
  assert.equal(p.totalKm, 40);
  assert.equal(p.stampDays, 4);
});

test('6. 엔진 petItem: 등급·친해지는 단계·역할이 능력치를 정한다(앱은 값을 새로 정하지 않는다)', () => {
  assert.deepEqual(engine.petItem({ petId: 'pet-dog', sweat: 0, role: 'cheer' }).bonus, { sprint: 0.1 });
  assert.equal(engine.petItem({ petId: 'pet-dog', sweat: 1000, role: 'pace' }).bonus.tempo, 0.2);
  assert.equal(engine.petBond(250).label, '친한 친구');
  assert.equal(pet.formOf(300, 'basic').n, 2);
  assert.equal(pet.formOf(0, 'rare').n, 3);
});
