// 겉모습 두 겹과 "내 모습 고정" (B3 1-1, 6-5).
// store 'appearance' = { lockStage: null | 1~9(2026-12-09부터, 옛 1~5는 저장 3판 옮기기가 바꾼다), skin: { shoes: 겉모습 id | null, accessory: 겉모습 id | null } }
//  - 겉모습(능력치 0)은 칸에 붙는다. 의류는 character.outfit(옷 세트), 신발·액세서리는 색 바꾸기(skin-* 아이템). 성능 장비를 바꿔도 겉모습은 남는다.
//  - lockStage: 성장·외형 단계·단계 이름은 그대로 오르고, 그림만 고른 단계 모습으로 고정한다(null이면 "자라는 대로").
//  - lockStage === 1이면 settings.bodyChangeVisible을 false로 맞춰 둔다(이 값만 읽는 다른 방 화면이 1단계 그림을 쓰도록). 2~9 고정은
//    ctx.shownCharacter(character)를 쓰는 화면에서만 반영된다.
import { ITEMS } from './catalog.js';
import { petsPhase2 } from './features.js';
import { STAGE_COUNT } from './stage9.js';

export const SKIN_SLOTS = [['shoes', '신발', 'skinShoes'], ['accessory', '액세서리', 'skinAccessory'], ['socks', '양말', 'skinSocks']];
// 머리 소품(2026-11-26 코디): skin.head = skinHead 아이템 id. 그림에는 아이템의 look(소품 덧그림 이름)으로 넘긴다
export const HEAD_SLOT = 'skinHead';

export function read(store) {
  const a = store.get('appearance') || {};
  return { lockStage: Number.isInteger(a.lockStage) && a.lockStage >= 1 && a.lockStage <= STAGE_COUNT ? a.lockStage : null, skin: { shoes: null, accessory: null, socks: null, head: null, ...(a.skin || {}) }, petWear: a.petWear ?? null, bib: a.bib === true, patch: typeof a.patch === 'string' ? a.patch : null };
}
export function write(store, next) { store.set('appearance', next); return next; }

/** 이용자가 고정한 단계로 그림을 그린다. 고정이 없으면 실제 단계. 화면이 캐릭터를 그릴 때 이 값을 쓴다. */
export function shownCharacter(store, character) {
  if (!character) return character;
  const { lockStage, skin } = read(store);
  const owned = new Set((store.get('inventory', []) || []).map(item => item.id));
  const skinColors = Object.fromEntries(SKIN_SLOTS.map(([slot, , itemSlot]) =>
    [slot, owned.has(skin[slot]) ? ITEMS.find(item => item.id === skin[slot] && item.slot === itemSlot)?.color ?? null : null]));
  // 2차 한정 겉모습(새벽빛 러닝 캡·새해 머리띠)은 머리 덧그림 이름(look)을 넘긴다. 옛 조립 그림이 쓰던 값이다(전신 그림에는 아직 머리 덧그림이 없어 지금은 그리지 않는다, 2026-11-23).
  const accessoryItem = petsPhase2(store) && owned.has(skin.accessory) ? ITEMS.find(item => item.id === skin.accessory && item.look) : null;
  // 완주 선물 장비(gift-…)는 그림을 바탕 장비(from)로 그린다(캐릭터 모듈은 카탈로그 id만 안다)
  const inv = store.get('inventory', []) || [];
  const equipped = character.equipped ? Object.fromEntries(Object.entries(character.equipped).map(([slot, id]) => [slot, inv.find(e => e.id === id && e.from)?.from ?? id])) : character.equipped;
  const chest = read(store);
  const patch = chest.patch && owned.has(chest.patch) ? chest.patch : null;   // 가슴 패치(2026-11-24): 가진 것만, 번호표와 한 자리에 하나만
  const bib = !patch && chest.bib ? bibNumber(character) : null;   // 가슴 번호표(2026-11-23 시범): 켜면 러너마다 정해진 네 자리 번호
  const headItem = owned.has(skin.head) ? ITEMS.find(item => item.id === skin.head && item.slot === HEAD_SLOT) : null;
  return { ...character, equipped, ...(lockStage ? { stage: lockStage } : {}), bodyChangeVisible: true, skinColors, ...(headItem ? { head: headItem.look } : {}), ...(bib ? { bib } : {}), ...(patch ? { patch } : {}), ...(accessoryItem ? { accessoryLook: accessoryItem.look } : {}) };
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

/**
 * 한 벌(코디) 단위로 입기(2026-11-26): 옷을 고르면 신발·양말 색은 그 옷에 맞춘 코디로 돌아가고(고른 신발·양말 겉모습을 비운다),
 * 그 옷의 세트 머리 소품을 가지고 있으면 함께 쓴다. 코디가 없는 옷(기본 반팔·배색 등)은 신발·양말·소품을 그대로 둔다.
 * item: 카탈로그 outfit 아이템. coordi: character/coordi.js의 그 옷 코디(없으면 null). 돌려주는 값: 새 character.outfit 값
 */
export function wearOutfit(store, item, coordi = null) {
  if (coordi) {
    const a = read(store);
    const owned = new Set((store.get('inventory', []) || []).map(entry => entry.id));
    const headId = coordi.head ? ITEMS.find(entry => entry.slot === HEAD_SLOT && entry.look === coordi.head)?.id : null;
    write(store, { ...a, skin: { ...a.skin, shoes: null, socks: null, ...(headId && owned.has(headId) ? { head: headId } : {}) } });
  }
  return item ? item.key : 'basic';
}

/** 펫 꾸미기(반다나). 고른 것이 가진 것일 때만 그림에 쓴다. 그림 이름은 캐릭터 방의 wear 값(bandana-red·bandana-yellow)과 같다. */
export function petWearOf(store) {
  const id = read(store).petWear;
  const owned = new Set((store.get('inventory', []) || []).map(i => i.id));
  const item = id && owned.has(id) ? ITEMS.find(i => i.id === id) : null;
  return item?.wear ?? null;
}
export function setPetWear(store, id) { write(store, { ...read(store), petWear: id || null }); }

/** 가슴 번호표 달기(겉모습, 능력치 0). 번호는 러너 이름에서 정해지는 네 자리(1000~9999) */
export function setBib(store, on) { write(store, { ...read(store), bib: !!on, ...(on ? { patch: null } : {}) }); }
/** 가슴 패치 달기(번호표와 같은 자리라 패치를 달면 번호표는 꺼진다). id가 없으면 뗀다. */
export function setPatch(store, id) { write(store, { ...read(store), patch: id || null, ...(id ? { bib: false } : {}) }); }
export function bibNumber(character) {
  const s = String(character?.name || character?.id || 'runee');
  let x = 7; for (const ch of s) x = (x * 31 + ch.codePointAt(0)) % 9000;
  return 1000 + x;
}
