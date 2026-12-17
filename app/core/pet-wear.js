// 펫 꾸미기(반다나·러닝 조끼) 그림이 있는 펫(2026-12-17 대표 결정 ㉲).
// 기본 펫 셋(믹스견·웰시코기·고등어 고양이)만 꾸미기 그림이 있다. 나머지 품종(말티즈부터)은 하네스 그림 한 벌뿐이라,
// 함께 달리는 펫이 이 품종이면 상점에서 꾸미기를 가리고 꾸미기 카드를 두지 않는다. 그림이 생기면 여기에 더한다.
// 그림 목록은 app/character/index.js PET_SET의 wears와 같아야 한다(test/decisions-1217.test.js가 확인).
import * as pet from './pet.js';

export const PETS_WITH_WEAR = Object.freeze(['pet-dog', 'pet-corgi', 'pet-cat']);

/** 이 펫에게 꾸미기 그림이 있는가. 펫이 없으면(아직 못 만남) 처음 만나는 기본 펫에 맞춰 true */
export const petCanWear = petId => !petId || PETS_WITH_WEAR.includes(petId);

/** 지금 함께 달리는 펫에게 꾸미기 그림이 있는가 */
export function activePetCanWear(store) {
  try { return petCanWear(pet.active(store)?.id); } catch { return true; }
}
