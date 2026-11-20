// 완주 선물의 화면 문구는 여기 한 곳에만 둔다(개발 5차 라, 이름은 design/A5-다섯쟁점.md 3-8 사용자 결정).
// 지킬 것: 다시 굴리기·광고·구매·선물하기·거래 안내를 두지 않는다. "다 받았어요" 화면에 상점 안내를 두지 않는다(원칙 5·9-1).
import { GIFT_NAME, QUALITY, RARITY, GEAR_SLOT, VARIANT, GIFT_CATEGORY, STATS } from '../copy/terms.js';
import { GIFT } from '../copy/ko.js';
// 이름·문장은 app/copy/에 있다. 다른 방이 부르던 이름 그대로 다시 내보낸다.
export const NAME = GIFT_NAME;
export { QUALITY, RARITY, VARIANT };
export const SLOT = GEAR_SLOT;
export const STAT = Object.fromEntries(Object.entries(STATS).map(([k, v]) => [k, v.name]));
export const TEXT = GIFT;
export const CATEGORY = GIFT_CATEGORY;

/** 보장까지 남은 횟수 문장(engine.giftOdds().left). left가 0이면 바로 다음이 보장이라 +1 해서 "N개 안에"로 쓴다 */
export const guaranteeLines = left => GIFT.guarantee(left);
export const pct = x => `${Math.round(x * 1000) / 10}%`;
