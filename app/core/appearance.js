// 겉모습 두 겹과 "내 모습 고정" (B3 1-1, 6-5).
// store 'appearance' = { lockStage: null | 1~5, skin: { shoes: 겉모습 id | null, accessory: 겉모습 id | null } }
//  - 겉모습(능력치 0)은 칸에 붙는다. 의류는 character.outfit(옷 세트), 신발·액세서리는 색 바꾸기(skin-* 아이템). 성능 장비를 바꿔도 겉모습은 남는다.
//  - lockStage: 성장·외형 단계·단계 이름은 그대로 오르고, 그림만 고른 단계 모습으로 고정한다(null이면 "자라는 대로").
//  - lockStage === 1이면 settings.bodyChangeVisible을 false로 맞춰 둔다(이 값만 읽는 다른 방 화면이 1단계 그림을 쓰도록). 2~5 고정은
//    ctx.shownCharacter(character)를 쓰는 화면에서만 반영된다.
import { ITEMS } from './catalog.js';
import { petsPhase2 } from './features.js';

export const SKIN_SLOTS = [['shoes', '신발', 'skinShoes'], ['accessory', '액세서리', 'skinAccessory']];

export function read(store) {
  const a = store.get('appearance') || {};
  return { lockStage: Number.isInteger(a.lockStage) && a.lockStage >= 1 && a.lockStage <= 5 ? a.lockStage : null, skin: { shoes: null, accessory: null, ...(a.skin || {}) }, petWear: a.petWear ?? null };
}
export function write(store, next) { store.set('appearance', next); return next; }

/** 이용자가 고정한 단계로 그림을 그린다. 고정이 없으면 실제 단계. 화면이 캐릭터를 그릴 때 이 값을 쓴다. */
export function shownCharacter(store, character) {
  if (!character) return character;
  const { lockStage, skin } = read(store);
  const owned = new Set((store.get('inventory', []) || []).map(item => item.id));
  const skinColors = Object.fromEntries(SKIN_SLOTS.map(([slot, , itemSlot]) =>
    [slot, owned.has(skin[slot]) ? ITEMS.find(item => item.id === skin[slot] && item.slot === itemSlot)?.color ?? null : null]));
  // 2차 한정 겉모습(새벽빛 러닝 캡·새해 머리띠)은 머리 덧그림 이름(look)을 넘긴다. character/assemble.js가 기본 캡·머리띠 대신 이 덧그림을 쓴다.
  const accessoryItem = petsPhase2(store) && owned.has(skin.accessory) ? ITEMS.find(item => item.id === skin.accessory && item.look) : null;
  // 완주 선물 장비(gift-…)는 그림을 바탕 장비(from)로 그린다(캐릭터 모듈은 카탈로그 id만 안다)
  const inv = store.get('inventory', []) || [];
  const equipped = character.equipped ? Object.fromEntries(Object.entries(character.equipped).map(([slot, id]) => [slot, inv.find(e => e.id === id && e.from)?.from ?? id])) : character.equipped;
  return { ...character, equipped, ...(lockStage ? { stage: lockStage } : {}), bodyChangeVisible: true, skinColors, ...(accessoryItem ? { accessoryLook: accessoryItem.look } : {}) };
}

export function setLock(store, stage) {
  const a = read(store);
  write(store, { ...a, lockStage: stage || null });
  // 이 값만 읽는 화면을 위해 1단계 고정은 예전 설정값과 맞춘다
  const settings = store.get('settings') || {};
  const visible = stage !== 1;
  if (settings.bodyChangeVisible !== visible) store.set('settings', { ...settings, bodyChangeVisible: visible });
}

/** 예전 "몸 변화 표현 끄기"(settings.bodyChangeVisible === false)를 1단계 고정으로 옮긴다. 한 번만. */
export function migrate(store) {
  if (store.has('appearance')) return;
  const off = store.get('settings')?.bodyChangeVisible === false;
  write(store, { lockStage: off ? 1 : null, skin: { shoes: null, accessory: null } });
}

/** 칸의 겉모습(없으면 null). 신발·액세서리는 가진 skin-* 아이템만 인정 */
export function skinOf(store, slot) {
  const id = read(store).skin?.[slot];
  const owned = new Set((store.get('inventory', []) || []).map(i => i.id));
  return id && owned.has(id) ? ITEMS.find(i => i.id === id) ?? null : null;
}
export function setSkin(store, slot, id) {
  const a = read(store);
  write(store, { ...a, skin: { ...a.skin, [slot]: id || null } });
}

/** 펫 꾸미기(반다나). 고른 것이 가진 것일 때만 그림에 쓴다. 그림 이름은 캐릭터 방의 wear 값(bandana-red·bandana-yellow)과 같다. */
export function petWearOf(store) {
  const id = read(store).petWear;
  const owned = new Set((store.get('inventory', []) || []).map(i => i.id));
  const item = id && owned.has(id) ? ITEMS.find(i => i.id === id) : null;
  return item?.wear ?? null;
}
export function setPetWear(store, id) { write(store, { ...read(store), petWear: id || null }); }
