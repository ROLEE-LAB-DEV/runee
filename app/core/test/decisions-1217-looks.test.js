// 2026-12-17 대표 결정 ㉲: 그림 없는 완주 선물 액세서리 겉모습은 선물 목록에서 빼고, 꾸미기 그림이 없는 펫(말티즈 등)에게는 상점에서 펫 꾸미기를 가린다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as engine from '../../../engine/index.js';
import { GIFT_LOOKS, ITEMS } from '../catalog.js';
import { pickLook } from '../gift-grant.js';
import { activePetCanWear, petCanWear, PETS_WITH_WEAR } from '../pet-wear.js';
import { petImageSrc } from '../../character/index.js';

const storeOf = values => ({ get: (k, fb = null) => values[k] ?? fb, set: (k, v) => { values[k] = v; return v; } });

test('㉲ 완주 선물에서 새로 나오는 겉모습에 액세서리 조각이 없다(희귀도마다 1,000가지 열쇠)', () => {
  assert.ok(GIFT_LOOKS.length > 0);
  assert.ok(GIFT_LOOKS.every(item => item.lookSlot === 'shoes'));
  for (const rarity of ['basic', 'rare']) {
    assert.ok(GIFT_LOOKS.some(item => item.rarity === rarity), rarity + ' 조각이 남아 있다');
    for (let i = 0; i < 1000; i++) {
      const look = pickLook(rarity, new Set(), 'u|daily|2026-12-' + i + '|look|0');
      assert.equal(look.lookSlot, 'shoes');
      assert.equal(look.rarity, rarity);
    }
  }
  // 이미 받은 액세서리 조각은 카탈로그에 그대로 있어 보관함에서 보인다
  assert.ok(ITEMS.some(item => item.id === 'gift-acc-gold' && item.source === 'gift'));
});

test('㉲ 신발 조각을 다 가지면 겉모습 선물은 땀방울로 바뀐다(액세서리 조각으로 넘어가지 않음)', () => {
  const shoes = new Set(GIFT_LOOKS.filter(item => item.rarity === 'rare').map(item => item.id));
  assert.equal(pickLook('rare', shoes, 'x'), null);
});

test('㉲ 꾸미기 그림이 있는 펫 목록이 캐릭터 그림(PET_SET)과 같다', () => {
  for (const { id } of engine.PETS) {
    const drawn = petImageSrc(id, { wear: 'bandana-red' })?.includes('bandana-red') ?? false;
    assert.equal(petCanWear(id), drawn, id);
  }
  assert.deepEqual([...PETS_WITH_WEAR].sort(), engine.PETS.filter(p => petCanWear(p.id)).map(p => p.id).sort());
  assert.equal(petCanWear('pet-maltese'), false);
});

test('㉲ 함께 달리는 펫이 말티즈면 펫 꾸미기를 가린다. 펫이 없거나 기본 펫이면 보인다', () => {
  assert.equal(activePetCanWear(storeOf({})), true);
  assert.equal(activePetCanWear(storeOf({ pets: { v: 2, active: 'pet-corgi', owned: { 'pet-corgi': { name: '보리' } }, queue: [], log: [] } })), true);
  assert.equal(activePetCanWear(storeOf({ pets: { v: 2, active: 'pet-maltese', owned: { 'pet-maltese': { name: '콩이' } }, queue: [], log: [] } })), false);
  // 상점은 산 적 없는 펫 꾸미기만 가리고, 꾸미기 가방은 카드를 두지 않는다
  const shop = readFileSync(new URL('../../screens/shop.js', import.meta.url), 'utf8');
  assert.match(shop, /petWearHidden && product\.cat === CAT\.pet && !isOwned\(product\)/);
  const wardrobe = readFileSync(new URL('../../screens/wardrobe.js', import.meta.url), 'utf8');
  assert.match(wardrobe, /!petCanWear\(state\.active\) \? null : card\(/);
});

test('후속: 그림 없는 액세서리 색(skin-acc-red·blue)은 상점·옷장의 얻는 길에서 감추고, 그림이 있는 겉모습은 그대로', async () => {
  const { lookDrawn, acquireOf, LOOK_SLOTS_DRAWN, SHOP } = await import('../catalog.js');
  const get = id => ITEMS.find(i => i.id === id);
  for (const id of ['skin-acc-red', 'skin-acc-blue']) {
    assert.equal(lookDrawn(id), false, id);
    assert.equal(acquireOf(get(id)).kind, 'closed', id);
  }
  assert.ok(!LOOK_SLOTS_DRAWN.includes('accessory'));
  // 그림이 있는 칸(신발·양말·머리 소품)과 겉모습 칸이 없는 상품은 그대로 판다
  for (const id of ['skin-shoes-neon', 'socks-navy', 'head-cap-cream', 'pet-bandana-red', 'frame-cloud']) {
    if (!get(id)) continue;
    assert.equal(lookDrawn(id), true, id);
  }
  for (const p of SHOP.sweat.filter(p => !p.hidden && !p.later && get(p.id))) assert.equal(lookDrawn(p.id), true, p.id);
  // 그림이 없는 칸의 상점 상품은 이 둘뿐이다(다른 상품을 모르게 가리지 않는다)
  const undrawn = [...SHOP.money, ...SHOP.sweat].filter(p => get(p.id) && !lookDrawn(p.id)).map(p => p.id).sort();
  assert.deepEqual(undrawn, ['skin-acc-blue', 'skin-acc-red']);
});

test('후속: 판정은 "그 칸에 그림이 있는가"로 한다. 이미 산 사람은 상점·옷장에서 그대로 본다', () => {
  const catalogSrc = readFileSync(new URL('../catalog.js', import.meta.url), 'utf8');
  assert.match(catalogSrc, /export function lookDrawn\(id\)[\s\S]*?LOOK_SLOTS_DRAWN\.includes\(item\.lookSlot\)/);
  const shop = readFileSync(new URL('../../screens/shop.js', import.meta.url), 'utf8');
  assert.match(shop, /const undrawn = product => !isOwned\(product\) && !product\.ids\.every\(id => catalog\.lookDrawn\(id\)\)/);
  assert.ok(shop.includes('!isComing(product) && !undrawn(product)'));
  assert.ok(shop.includes('isComing(product) && !undrawn(product)'));
  // 옷장: 가진 것은 얻는 길이 닫혀도 보인다
  const wardrobe = readFileSync(new URL('../../screens/wardrobe.js', import.meta.url), 'utf8');
  assert.ok(wardrobe.includes("owned.has(item.id) || ctx.catalog.acquireOf(item).kind !== 'closed'"));
});
