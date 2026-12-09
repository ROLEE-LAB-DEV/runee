// 첫 모양 옷 "높은 깃 러닝 재킷"(2026-11-23): 그림 고르기·상품·상점 숨김·장착/저장·그림 없는 id 대비
// 그림 방의 whole-jacket.js가 없어도 돌도록 같은 형식의 작은 가짜 자료(setJacketData)로 시험한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import * as character from '../../character/index.js';
import { setJacketData, jacketReady } from '../../character/jacket.js';
import { shownCharacter } from '../appearance.js';
import { readFileSync } from 'node:fs';
import { ITEMS, SHOP, STARTER_IDS } from '../catalog.js';
import { dressed, isWearable } from '../../screens/look-preview.js';
import { assetUrl } from '../../character/asset-url.js';

const PEOPLE = character.WHOLE_PEOPLE;
const person = Object.keys(PEOPLE)[0];
const baseCh = (extra = {}, stage = 1) => ({ look: { person }, bodyType: PEOPLE[person].bodyType, stage, ...extra });
const idOf = (p, stage, pose) => `${p}-L${stage}-${pose}`;   // 9단계 그림 이름(2026-12-09)
const lab = [[70, 5, -3], [75, 5, -3], [20, 8, -20], [22, 9, -22], [74, 7, -1]];
const fake = (ids, extra = {}) => ({
  JACKET_IDS: ids,
  JACKET_STATS: Object.fromEntries(ids.map(id => [id, [15, 6, 5]])),
  JACKET_CLOTH_STATS: Object.fromEntries(ids.map(id => [id, lab])),
  JACKET_BIB: Object.fromEntries(ids.map(id => [id, [200, 500, 130]])),
  JACKET_GLASSES: {}, ...extra,
});
const allIds = () => Object.keys(PEOPLE).flatMap(p => [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(s => ['stand', 'run'].map(pose => idOf(p, s, pose))));

test.afterEach(() => setJacketData({}));

// 이 시험은 옷 그림이 앱 안에 실린 꼴(꾸러미 끔)을 본다. 저장소 주소 설정(pack-config.js)에 따라 흔들리지 않게 끈다.
globalThis.RUNEE_PACK_BASE = '';

test('재킷 그림 자료가 없으면 재킷 옷도 기본 옷 그림으로 그려지고 깨지지 않는다', () => {
  setJacketData({});
  for (const pose of ['stand', 'run']) {
    const r = character.resolve(baseCh({ outfit: 'jacket' }), pose);
    assert.equal(r.jacket, false);
    assert.equal(r.outfit, 'basic');
    assert.ok(!r.src.includes('-jacket'));
    assert.equal(r.id, idOf(person, 1, pose));
  }
  assert.equal(character.figureSrc(baseCh({ outfit: 'jacket' }), 'stand').includes('-jacket'), false);
  assert.equal(jacketReady(), false);
});

test('재킷 그림이 있는 id는 <id>-jacket 그림·작은 그림·지도를 쓰고, 없는 id(다른 단계)는 기본 옷으로 돌아간다', () => {
  setJacketData(fake([idOf(person, 1, 'stand'), idOf(person, 1, 'run')]));
  const r = character.resolve(baseCh({ outfit: 'jacket' }), 'stand');
  assert.equal(r.jacket, true);
  assert.equal(r.outfit, 'jacket');
  assert.equal(r.id, idOf(person, 1, 'stand') + '-jacket');
  assert.ok(r.src.endsWith(`${r.id}.webp`));
  assert.equal(r.srcSmall, r.src);   // 2026-11-26 작은 그림 빼기: 작은 크기도 본그림을 줄여 쓴다
  assert.equal(r.baseSrc, character.resolve(baseCh(), 'stand').src);   // 재킷 그림이 안 불러와질 때 돌아갈 그림
  const r2 = character.resolve(baseCh({ outfit: 'jacket' }, 2), 'stand');   // 단계 2는 재킷 그림이 없다
  assert.equal(r2.jacket, false);
  assert.ok(!r2.src.includes('-jacket'));
  assert.equal(character.resolve(baseCh({ outfit: 'basic' }), 'stand').jacket, false);
  assert.equal(character.resolve(baseCh({ outfit: 'winter' }), 'stand').outfit, 'winter');
  setJacketData({ JACKET_IDS: [idOf(person, 1, 'stand')] });   // 칠하기 자료(머리 값)가 빠진 id는 반쪽 그림이라 쓰지 않는다
  assert.equal(character.resolve(baseCh({ outfit: 'jacket' }), 'stand').jacket, false);
});

test('자료 키가 "<id>-jacket" 형식이어도 같게 읽는다', () => {
  setJacketData(fake([idOf(person, 1, 'stand') + '-jacket']));
  assert.equal(character.resolve(baseCh({ outfit: 'jacket' }), 'stand').jacket, true);
});

test('figureSrc(성장 장면·결과 화면)도 같은 재킷 그림을 가리킨다', () => {
  setJacketData(fake([idOf(person, 1, 'stand')]));
  const r = character.resolve(baseCh({ outfit: 'jacket' }), 'stand');
  assert.equal(character.figureSrc(baseCh({ outfit: 'jacket' }), 'stand'), r.src);
  assert.equal(character.figureSrc(baseCh({ outfit: 'jacket' }), 'stand', true), r.srcSmall);
});

test('안경: 따로 만든 재킷 안경이 있으면 그것, 없으면 기존 안경 덧그림을 쓴다', async () => {
  const { GLASSES } = await import('../../character/whole-data.js');
  const gid = Object.keys(GLASSES).find(k => k.endsWith('-stand'));
  assert.ok(gid, '기존 안경 덧그림이 있는 그림');
  const parts = gid.split('-'), p = parts.slice(0, -2).join('-'), stage = Number(parts.at(-2));
  const ch = { look: { person: p, eyewear: 'glasses' }, bodyType: PEOPLE[p].bodyType, stage, outfit: 'jacket' };
  setJacketData(fake([gid]));
  assert.equal(character.resolve(ch, 'stand').glasses, true);
  const { glassesSrc, glassesBox } = await import('../../character/whole.js');
  assert.equal(glassesSrc(gid + '-jacket'), assetUrl(`whole/${gid}-glasses.webp`));
  assert.deepEqual(glassesBox(gid + '-jacket'), GLASSES[gid]);
  setJacketData(fake([gid], { JACKET_GLASSES: { [gid]: [1, 2, 3, 4] } }));
  assert.equal(glassesSrc(gid + '-jacket'), assetUrl(`whole/${gid}-jacket-glasses.webp`));
  assert.deepEqual(glassesBox(gid + '-jacket'), [1, 2, 3, 4]);
});

test('번호표·신발 색: 재킷 그림 기준 자료를 쓴다', () => {
  setJacketData(fake([idOf(person, 1, 'stand')]));
  const r = character.resolve(baseCh({ outfit: 'jacket', bib: '1234', skinColors: { shoes: '#ffffff' } }), 'stand');
  assert.equal(r.bib, '1234');
  assert.equal(r.shoeHex, '#ffffff');
  assert.equal(character.resolve(baseCh({ outfit: 'jacket', bib: '1234' }, 3), 'stand').jacket, false);
});

test('상품: 능력치 0, 배색 러닝복과 같은 칸(옷), 첫날 무료 선물이고 상점에서 팔지 않는다', () => {
  const item = ITEMS.find(i => i.id === 'outfit-jacket');
  assert.ok(item);
  assert.equal(item.slot, 'outfit');
  assert.equal(item.key, 'jacket');
  assert.deepEqual(item.bonus, {});
  assert.equal(item.name, '높은 깃 러닝 재킷');
  assert.equal(item.source, 'start');
  assert.ok(!item.price && !item.sweat);
  assert.ok(STARTER_IDS.includes('outfit-jacket'));
  assert.ok(![...SHOP.money, ...SHOP.sweat].some(p => p.id === 'outfit-jacket'));
  assert.equal(ITEMS.filter(i => i.slot === 'outfit' && i.key === 'jacket').length, 1);
  assert.ok(isWearable(item));
  assert.ok(!/가리|커버|체형/.test(item.name + item.how));
});

test('기존 이용자 이사: app.js가 재킷이 없는 옛 보관함에 한 번 더해 주는 함수를 부른다(중복 없음)', () => {
  const src = readFileSync(fileURLToPath(new URL('../app.js', import.meta.url)), 'utf8');
  assert.match(src, /function migrateJacketGift/);
  assert.ok(src.includes("inv.some(i => i?.id === 'outfit-jacket')"));
  assert.ok(src.lastIndexOf('migrateJacketGift()') > src.indexOf('migrateIds();', src.indexOf('function ensureInitialState')));
});

test('장착·해제와 저장: outfit 값 하나로 입고 벗고, 저장했다 불러와도 같은 그림이며, 내 모습 고정에도 남는다', () => {
  setJacketData(fake(allIds()));
  const data = new Map();
  const store = { get: (k, f = null) => (data.has(k) ? structuredClone(data.get(k)) : f), has: k => data.has(k), set: (k, v) => data.set(k, structuredClone(v)) };
  store.set('inventory', [{ id: 'outfit-jacket' }]);
  store.set('character', baseCh({ outfit: 'jacket' }, 3));
  const worn = shownCharacter(store, store.get('character'));
  assert.equal(worn.outfit, 'jacket');
  const r = character.resolve(worn, 'run');
  assert.equal(r.jacket, true);
  assert.ok(r.src.endsWith(`${person}-L3-run-jacket.webp`));
  store.set('appearance', { lockStage: 2, skin: { shoes: null, accessory: null } });
  assert.ok(character.resolve(shownCharacter(store, store.get('character')), 'stand').src.endsWith(`${person}-L2-stand-jacket.webp`));
  store.set('character', { ...store.get('character'), outfit: 'basic' });
  assert.equal(character.resolve(shownCharacter(store, store.get('character')), 'stand').jacket, false);
});

test('상점 "내 러너로 보기": 재킷을 입힌 내 러너(서기·달리기)를 만든다', () => {
  setJacketData(fake(allIds()));
  const item = ITEMS.find(i => i.id === 'outfit-jacket');
  const data = new Map([['character', baseCh({ outfit: 'basic' }, 6)]]);
  const ctx = { store: { get: (k, f = null) => data.get(k) ?? f }, shownCharacter: ch => ch };
  const look = dressed(ctx, item);
  assert.equal(look.outfit, 'jacket');
  for (const pose of ['stand', 'run']) assert.ok(character.resolve(look, pose).src.includes(`-L6-${pose}-jacket.webp`));
});

test('재킷 그림 주소는 그림 주소 한 함수(assetUrl)를 거친다', () => {
  setJacketData(fake([idOf(person, 1, 'stand')]));
  const r = character.resolve(baseCh({ outfit: 'jacket' }), 'stand');
  assert.equal(r.src, assetUrl(`whole/${person}-L1-stand-jacket.webp`));
  assert.ok(fileURLToPath(r.src).replace(/\\/g, '/').includes('/assets/character/whole/'));
});

test('재킷 배색 준비(상품으로는 안 냄): jacket-forest 등은 재킷 그림에 칠하고, 모르는 이름은 기본 남색, 재킷 그림이 없으면 기본 옷', async () => {
  const { OUTFIT_PALETTES } = await import('../../character/tint.js');
  for (const k of ['jacket-forest', 'jacket-charcoal', 'jacket-wine']) assert.equal(OUTFIT_PALETTES[k].length, 5, k);
  setJacketData(fake([idOf(person, 1, 'stand')]));
  const r = character.resolve(baseCh({ outfit: 'jacket-forest' }), 'stand');
  assert.equal(r.jacket, true);
  assert.equal(r.outfit, 'jacket-forest');
  assert.equal(character.resolve(baseCh({ outfit: 'jacket-없는이름' }), 'stand').outfit, 'jacket');
  const none = character.resolve(baseCh({ outfit: 'jacket-forest' }, 2), 'stand');   // 재킷 그림 없는 단계
  assert.equal(none.jacket, false);
  assert.equal(none.outfit, 'basic');   // 재킷 배색이 기본 옷 셔츠를 칠하지 않는다
  assert.ok(!ITEMS.some(i => /^jacket-/.test(i.key || '')));   // 아직 상품 없음
});
