// 한 벌 코디 (2026-11-26, art/전신/공장/코디/코디꼴.md): 옷 그림 + 신발 색 + 밑창 색 + 양말 색 + 머리 소품 덧그림.
//   옷을 고르면 그 옷에 맞춘 신발·밑창·양말 색이 함께 입혀진다. 머리 소품은 가진 것만 쓴다(세트를 사면 함께 들어온다).
//   색은 그림 방 명세(art/전신/공장/명세/<키>.json)의 base_colors·outfit 칸에서 옮겼다. 그림이 바뀌어도 이 표는 그대로 둔다.
//   칠하기 지도: 신발 = cloth B, 밑창 = zone B, 양말 = mask B (지도가 비어 있는 옷은 그 칸이 칠해지지 않는다: 긴 바지가 양말을 덮는 그림 등)
//   그리는 순서: 옷 → 신발·밑창·양말 칠하기 → 안경 → 머리 소품(모자가 안경 테 위로)
import { assetUrl } from './asset-url.js';

// shoes: 신발 갑피 색, sole: 밑창 색(null이면 흰 밑창 그대로), socks: 양말 색(null이면 흰 양말 그대로), head: 세트에 들어 있는 머리 소품
export const COORDI = {
  'winter-ivory': { shoes: '#3f4768', sole: null, socks: '#252b49', head: 'beanie-ivory' },   // 남색 러닝화·흰 밑창, 남색 양말, 아이보리 비니
  'all-black': { shoes: '#323034', sole: null, socks: '#262528', head: 'cap-black' },          // 검정 러닝화·흰 밑창, 검정 양말, 검정 6패널 캡
  'charcoal-sage': { shoes: '#535156', sole: '#749066', socks: '#4c4a4c', head: null },        // 차콜 러닝화·세이지 밑창, 차콜 양말 (선글라스는 다시 그리기 전까지 넣지 않는다)
};
export const coordiOf = outfit => COORDI[outfit] || null;

// 머리 소품 덧그림: assets/character/headwear/<그림 id>-<소품>.webp (기본 전신 그림과 같은 틀, 투명 바탕, (0,0)에 겹친다)
//   머리 자리는 모든 옷에서 같아서 옷마다 따로 만들지 않는다. 장갑·팔토시·선글라스는 넣지 않는다(본기지 2026-11-25·26).
export const HEADS = ['beanie-ivory', 'cap-black', 'cap-cream'];
export const isHead = key => HEADS.includes(key);
export const headSrc = (baseId, key) => assetUrl(`headwear/${baseId}-${key}.webp`);
