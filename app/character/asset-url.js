// 캐릭터·펫 그림 주소를 만드는 한 곳 (개발 방향점검 고침, 2026-11-23).
//   그림 파일의 경로는 여기서만 만든다. 상품 id(예: pet-dog, outfit-winter)와 그림 파일 경로를 따로 둔다.
//   "인물 묶음"(bundle) 단위로 읽는다: 지금은 모든 묶음이 앱 안(assets/character/)에 있다(서버 없음, 오프라인 인증 보장).
//   나중에 모양 옷·사진 캐릭터를 팔 때 BUNDLE_ROOTS에 원격 주소를 더하면 된다(기본 인물·인증용 그림은 늘 기기 안).
//   2026-11-28: 기본 반팔 밖의 옷 6벌·머리 소품은 "내 인물 꾸러미"(packs.js)로 받을 수 있다. 받은 꾸러미의 그림이면 기기 안 주소를 준다.
//   저장소 주소(pack-config.js)가 비어 있으면 packs.urlOfFile은 늘 null = 모든 그림이 앱 안(지금과 같음).
import { urlOfFile } from './packs.js';

const LOCAL_ROOT = new URL('../assets/character/', import.meta.url);

// 묶음 이름 → 그림 폴더 주소. 'base'(기본 32명·옷 배색·펫)는 앱 안.
export const BUNDLE_ROOTS = { base: LOCAL_ROOT };

// 그림 하나의 주소. rel은 묶음 폴더 안의 경로(예: 'whole/m-L1-stand.webp'). bundle을 모르면 'base'.
export function assetUrl(rel, bundle = 'base') {
  const pack = bundle === 'base' ? urlOfFile(rel) : null;
  if (pack) return pack;
  return new URL(rel, BUNDLE_ROOTS[bundle] || LOCAL_ROOT).href;
}

// 인물 id → 묶음 이름. 지금은 모두 'base'.
export const bundleOf = _person => 'base';

// 전신 인물 그림 한 장 (whole/<파일>). 인물 id를 알면 그 인물의 묶음에서 읽는다.
export const wholeAsset = (person, file) => assetUrl(`whole/${file}`, bundleOf(person));
// 펫 그림 한 장 (pet/<파일>)
export const petAsset = file => assetUrl(`pet/${file}`);
