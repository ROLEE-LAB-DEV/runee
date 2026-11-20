import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASIC_MEETS, GEAR_CAP, PETS, PET_BOND, PET_TIERS, STAT_KEYS, gearBonus, petBond, petItem, petMeets } from '../index.js';

const sum = (bonus) => Math.round(Object.values(bonus).reduce((a, b) => a + b, 0) * 1000) / 1000;

test('펫 목록: 기본 셋·특별 여섯·희귀 넷, 등급이 오를수록 능력치 합이 크고 모두 현실의 개와 고양이다', () => {
  const count = (tier) => PETS.filter((pet) => pet.tier === tier).length;
  assert.deepEqual([count('basic'), count('special'), count('rare')], [3, 6, 4]);
  assert.equal(new Set(PETS.map((pet) => pet.id)).size, PETS.length);
  for (const pet of PETS) {
    assert.ok(['dog', 'cat'].includes(pet.kind));
    if (pet.tier === 'basic') { assert.equal(pet.traits, null); continue; }
    assert.equal(sum(pet.traits), PET_TIERS[pet.tier].full, pet.id);
    assert.ok(Object.keys(pet.traits).every((key) => STAT_KEYS.includes(key)));
    assert.equal(Math.max(...Object.values(pet.traits)), 0.2);            // 가장 큰 능력치는 어느 등급이든 0.2
  }
  assert.deepEqual(Object.values(PET_TIERS).map((tier) => tier.full), [0.2, 0.25, 0.3]);
});

test('친해지는 단계: 함께한 땀방울 220·1000에서 오르고 능력치는 절반 → 4분의 3 → 전부', () => {
  assert.deepEqual(PET_BOND.map((stage) => [stage.at, stage.scale]), [[0, 0.5], [220, 0.75], [1000, 1]]);
  assert.equal(petBond(0).id, 'new');
  assert.deepEqual([petBond(219).id, petBond(219).left], ['new', 1]);
  assert.equal(petBond(220).id, 'close');
  assert.deepEqual([petBond(5000).id, petBond(5000).next, petBond(5000).left], ['buddy', null, 0]);
  assert.throws(() => petBond(-1), RangeError);
});

test('펫 아이템: 기본 펫은 고른 역할이, 특별·희귀 펫은 정해진 성격이 능력치를 정한다', () => {
  assert.deepEqual(petItem({ petId: 'pet-dog' }).bonus, { tempo: 0.1 });
  assert.deepEqual(petItem({ petId: 'pet-cat', role: 'cheer', sweat: 220 }).bonus, { sprint: 0.15 });
  assert.deepEqual(petItem({ petId: 'pet-corgi', role: 'hill', sweat: 1000 }).bonus, { legs: 0.2 });
  assert.deepEqual(petItem({ petId: 'pet-jindo', sweat: 1000 }).bonus, { tempo: 0.2, endurance: 0.05 });
  assert.deepEqual(petItem({ petId: 'pet-greyhound', sweat: 0 }).bonus, { tempo: 0.05, sprint: 0.1 });   // 새로 만난 희귀 펫은 단짝인 기본 펫보다 작다
  assert.ok(sum(petItem({ petId: 'pet-greyhound', sweat: 0 }).bonus) < sum(petItem({ petId: 'pet-dog', sweat: 1000 }).bonus));
  for (const pet of PETS) {
    const item = petItem({ petId: pet.id, sweat: 99_999 });
    assert.equal(item.slot, 'pet');
    assert.equal(sum(item.bonus), PET_TIERS[pet.tier].full);
    assert.ok(gearBonus([item]).sum <= GEAR_CAP.total);
  }
  assert.throws(() => petItem({ petId: 'pet-dragon' }), RangeError);
  assert.throws(() => petItem({ petId: 'pet-dog', role: 'boss' }), RangeError);
});

test('기본 펫: 둘째 도장 날에 첫 만남, 주간 목표·인증으로 하나씩 더. 첫 주를 넘기면 첫 도장 날에도 열린다', () => {
  assert.deepEqual(BASIC_MEETS.map((meet) => meet.id), ['first', 'second', 'third']);
  assert.equal(petMeets({ stampDays: 1 }).basic.picks, 0);
  assert.deepEqual(petMeets({ stampDays: 1 }).basic.next, { id: 'first', how: '둘째로 달린 날', left: 1 });
  const first = petMeets({ stampDays: 2 });
  assert.equal(first.basic.picks, 1);
  assert.deepEqual(first.basic.choices, ['pet-dog', 'pet-corgi', 'pet-cat']);
  assert.equal(petMeets({ stampDays: 1, daysSinceJoin: 7 }).basic.picks, 1);
  assert.equal(petMeets({ stampDays: 0, daysSinceJoin: 30 }).basic.picks, 0);           // 달리지 않으면 만나지 않는다
  assert.equal(petMeets({ stampDays: 2 }, ['pet-corgi']).basic.picks, 0);
  const second = petMeets({ stampDays: 5, goalsMet: 1 }, ['pet-corgi']);
  assert.deepEqual([second.basic.picks, second.basic.choices], [1, ['pet-dog', 'pet-cat']]);
  const all = petMeets({ stampDays: 9, goalsMet: 2, certDays: 3 }, ['pet-corgi', 'pet-dog', 'pet-cat']);
  assert.deepEqual([all.basic.picks, all.basic.next], [0, null]);
  assert.equal(petMeets({ stampDays: 9, goalsMet: 2, certDays: 3 }, ['pet-corgi']).basic.picks, 2);   // 밀린 만남은 쌓인다
});

test('특별·희귀 펫: 펫마다 조건이 다르고, 채우면 준비됨. 진행은 조건을 넘지 않게 보인다', () => {
  const none = petMeets({});
  assert.ok(none.pets.every((pet) => !pet.ready && !pet.owned));
  const meets = petMeets({ stampDays: 41, officialRaces: 10, streakWeeks: 3, badgeCount: 6, peakLeague: 3, totalKm: 250, hillMasters: 1 }, ['pet-dog', 'pet-jindo']);
  const state = Object.fromEntries(meets.pets.map((pet) => [pet.id, pet]));
  assert.deepEqual(['pet-maltese', 'pet-poodle', 'pet-shiba', 'pet-labrador'].map((id) => state[id].ready), [true, true, true, true]);
  assert.deepEqual([state['pet-jindo'].owned, state['pet-jindo'].ready], [true, false]);
  assert.deepEqual([state['pet-cat-cheese'].ready, state['pet-cat-cheese'].have, state['pet-cat-cheese'].need], [false, 3, 4]);
  assert.deepEqual([state['pet-labrador'].have, state['pet-labrador'].need], [100, 100]);
  assert.deepEqual(['pet-collie', 'pet-russian-blue', 'pet-greyhound', 'pet-samoyed'].map((id) => state[id].ready), [false, false, false, false]);
  assert.equal(petMeets({ peakLeague: 6, hillMasters: 2, stampDays: 150, winterEvent: 1 }).pets.filter((pet) => pet.tier === 'rare' && pet.ready).length, 4);
  assert.throws(() => petMeets(null), RangeError);
});
