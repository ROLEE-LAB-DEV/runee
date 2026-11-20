// 2차 펫 스위치(core/features.js)와 2차 숨은 배지·보상·꾸미기 (2026-11-20)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as features from '../features.js';
import * as catalog from '../catalog.js';
import * as badges from '../badges.js';
import * as pet from '../pet.js';
import { shownCharacter } from '../appearance.js';
import { visibleSkins, resolveSkins } from '../../run/lib/skins.js';
import { catEndImages } from '../../run/index.js';

const memory = (values = {}) => ({
  get: (key, fallback) => structuredClone(values[key] ?? fallback),
  set: (key, value) => { values[key] = structuredClone(value); },
  has: key => key in values,
  values,
});
// 한국 시간 아침 8시 기록(여름·겨울 모두 일출 뒤)
const kst = (md, hh = 8, mm = 0) => `2026-${md}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+09:00`;
const run = (id, startedAt, durationSec = 1800) => ({ id, startedAt, durationSec, distanceM: 5000, applied: true, source: 'health' });

test('스위치는 기본 꺼짐이고 주소의 ?phase=2 로 켜고 ?phase=1 로 끈다', () => {
  const s = memory();
  assert.equal(features.petsPhase2(s), false);
  assert.equal(features.applyUrlFlags(s, '', '#/home'), false);
  assert.equal(features.applyUrlFlags(s, '?phase=2', '#/home'), true);
  assert.equal(features.petsPhase2(s), true);
  assert.equal(features.applyUrlFlags(s, '', '#/home?phase=1'), true);
  assert.equal(features.petsPhase2(s), false);
  assert.equal(features.applyUrlFlags(s, '?phase=9', ''), false);
  assert.equal(features.showDevPanel(s, '', '#/settings'), false);
  assert.equal(features.showDevPanel(s, '?dev=1', ''), true);
});

test('스위치 꺼짐: 새 펫·2차 상품·보상 아이템이 목록에 보이지 않는다', () => {
  assert.deepEqual(catalog.petChoices(false), ['pet-dog']);
  assert.deepEqual(catalog.petChoices(true), ['pet-dog', 'pet-corgi', 'pet-cat']);
  const phase2Items = catalog.ITEMS.filter(i => i.phase === 2);
  assert.ok(phase2Items.length >= 7);
  for (const item of phase2Items) assert.equal(catalog.visibleItem(item, false, true), false, item.id);
  // 켜짐: 보상(secret)은 가졌을 때만, 상점 상품(vest)은 바로
  assert.equal(catalog.visibleItem(catalog.itemById('pet-vest'), true, false), true);
  assert.equal(catalog.visibleItem(catalog.itemById('acc-dawn-cap'), true, false), false);
  assert.equal(catalog.visibleItem(catalog.itemById('acc-dawn-cap'), true, true), true);
  assert.equal(catalog.petLabel(catalog.itemById('pet-cat'), true), '코리안 숏헤어');
  assert.equal(catalog.petLabel(catalog.itemById('pet-cat'), false), '고양이');
});

test('스위치 꺼짐: 배지 목록은 1차 10개 그대로, 켜짐: 2차 숨은 배지 4개가 더해진다', () => {
  const s = memory({ runs: [] });
  assert.equal(badges.evaluate(s).length, 10);
  assert.ok(!badges.evaluate(s).some(b => b.id === 'hidden-morning'));
  features.setPetsPhase2(s, true);
  const ids = badges.evaluate(s).map(b => b.id);
  assert.equal(ids.length, 14);
  for (const id of ['hidden-morning', 'hidden-pet-30', 'hidden-share-10', 'hidden-new-year']) assert.ok(ids.includes(id));
});

test('일출 근사식: 하지 무렵 5시 안팎, 동지 무렵 7시 반 넘어서', () => {
  const summer = badges.sunriseMinutes(172), winter = badges.sunriseMinutes(356);
  assert.ok(summer > 5 * 60 && summer < 5 * 60 + 40, String(summer));
  assert.ok(winter > 7 * 60 + 30 && winter < 8 * 60 + 10, String(winter));
});

test('숨은 배지 보상: 스위치 꺼짐에서는 주지 않고, 켜면 한 번만 준다', () => {
  const runs = [run('a', kst('01-02', 9, 30)), run('b', kst('06-10', 7, 0))];
  const off = memory({ runs, pets: null, certs: [] });
  badges.sync(off);
  assert.equal((off.values.inventory ?? []).length, 0);
  assert.ok(!off.values.badges?.earned?.['hidden-morning']);
  const on = memory({ runs, pets: null, certs: [] });
  features.setPetsPhase2(on, true);
  badges.sync(on);
  const owned = (on.values.inventory ?? []).map(i => i.id);
  assert.ok(owned.includes('acc-dawn-cap'), '해가 뜬 뒤의 길(6/10 7시, 일출 5:1x 뒤) → 새벽빛 러닝 캡');
  assert.ok(owned.includes('acc-newyear-band'), '1/2 달리기 → 새해 머리띠');
  badges.sync(on);
  assert.equal((on.values.inventory ?? []).filter(i => i.id === 'acc-dawn-cap').length, 1);
  assert.ok(badges.pendingReveals(on).some(b => b.id === 'hidden-morning'));
});

test('해가 뜨기 전·너무 짧은 달리기는 해가 뜬 뒤의 길이 아니다', () => {
  assert.equal(badges.morningRuns([run('x', kst('06-10', 4, 30))]), 0);   // 일출 전
  assert.equal(badges.morningRuns([run('y', kst('06-10', 7, 0), 300)]), 0); // 5분
  assert.equal(badges.morningRuns([run('z', kst('06-10', 10, 30))]), 0);  // 10시 뒤
  assert.equal(badges.morningRuns([run('w', kst('12-20', 7, 20))]), 0);   // 겨울 일출(7:4x) 전
  assert.equal(badges.morningRuns([run('v', kst('12-20', 8, 30))]), 1);
});

test('일곱 요일은 2차에서 손목 밴드를 주고, 단짝 반다나·인증 틀도 조건이 맞으면 준다', () => {
  // 월~일 서로 다른 요일 7개(2026-11-16 월 ~ 11-22 일)
  const days = ['16', '17', '18', '19', '20', '21', '22'].map((d, i) => run('d' + i, `2026-11-${d}T08:30:00+09:00`));
  const s = memory({ runs: days, certs: Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, at: `2026-11-${String(10 + i).padStart(2, '0')}T12:00:00+09:00` })),
    pets: { companionSince: '2026-11-01T00:00:00+09:00', kind: 'pet-dog' } });
  features.setPetsPhase2(s, true);
  const fresh = badges.sync(s).map(b => b.id);
  const owned = new Set((s.values.inventory ?? []).map(i => i.id));
  assert.ok(fresh.includes('hidden-seven-days') && owned.has('acc-seven-band'));
  assert.ok(owned.has('frame-dawn'), '인증 10번(서로 다른 날) → 새벽빛 틀');
  assert.ok(!owned.has('pet-bandana-buddy'), '함께한 도장 날 7일뿐이라 아직 아니다');
  s.set('runs', Array.from({ length: 30 }, (_, i) => run('p' + i, new Date(Date.UTC(2026, 10, 2 + i, 11, 0)).toISOString())));
  badges.sync(s);
  assert.ok(new Set((s.values.inventory ?? []).map(i => i.id)).has('pet-bandana-buddy'));
});

test('펫 종류 다시 고르기: 2차에서만, 처음 7일 안 한 번', () => {
  const now = new Date('2026-11-20T00:00:00+09:00');
  const dog = { kind: 'pet-dog', companionSince: '2026-11-15T00:00:00+09:00' };
  assert.equal(pet.canRepickKind(dog, now), true);
  assert.equal(pet.canRepickKind({ ...dog, companionSince: '2026-11-01T00:00:00+09:00' }, now), false);
  assert.equal(pet.canRepickKind({ ...dog, kindRepicked: true }, now), false);
  assert.equal(pet.needsRepick({ kind: 'pet-cat' }, false), true);
  assert.equal(pet.needsRepick({ kind: 'pet-cat' }, true), false);
  const s = memory({ pets: { ...dog, current: 'pet-dog', history: [], name: '콩이', role: 'pace', togetherSweat: 50 }, character: { equipped: { pet: 'pet-dog' } }, inventory: [] });
  pet.repick(s, 'pet-corgi', { once: true });
  assert.equal(s.values.pets.kind, 'pet-corgi');
  assert.equal(s.values.pets.name, '콩이');
  assert.equal(s.values.pets.togetherSweat, 50);
  assert.equal(s.values.character.equipped.pet, 'pet-corgi');
  assert.equal(pet.canRepickKind(s.values.pets, now), false);
});

test('한정 겉모습은 2차가 켜졌고 가졌을 때만 머리 덧그림 이름을 넘긴다', () => {
  const s = memory({ appearance: { skin: { accessory: 'acc-dawn-cap' } }, inventory: [{ id: 'acc-dawn-cap' }] });
  assert.equal(shownCharacter(s, { equipped: {} }).accessoryLook, undefined);
  features.setPetsPhase2(s, true);
  assert.equal(shownCharacter(s, { equipped: {} }).accessoryLook, 'cap-dawn');
  s.set('inventory', []);
  assert.equal(shownCharacter(s, { equipped: {} }).accessoryLook, undefined);
});

test('인증 틀 새벽빛 틀은 가졌을 때만 목록에 나오고, 못 가지면 고를 수 없다', () => {
  const frames = [{ id: 'none', owned: true }, { id: 'frame-dawn', reward: true }];
  assert.deepEqual(visibleSkins(frames, new Set()).map(f => f.id), ['none']);
  assert.deepEqual(visibleSkins(frames, new Set(['frame-dawn'])).map(f => f.id), ['none', 'frame-dawn']);
  assert.equal(resolveSkins({ frame: 'frame-dawn' }, []).frame, 'none');
  assert.equal(resolveSkins({ frame: 'frame-dawn' }, [{ id: 'frame-dawn' }]).frame, 'frame-dawn');
});

test('고양이 마중 그림은 스위치가 꺼져 있거나 고양이가 아니면 없다', async () => {
  const mk = (on, kind) => ({ store: memory({ pets: { kind } }), petsPhase2: () => on, character: { petImageSrc: () => 'x' } });
  assert.equal(await catEndImages(mk(false, 'pet-cat')), null);
  assert.equal(await catEndImages(mk(true, 'pet-dog')), null);
});
