// 완주 선물의 화면 문구는 여기 한 곳에만 둔다(개발 5차 라, 이름은 design/A5-다섯쟁점.md 3-8 사용자 결정).
// 지킬 것: 다시 굴리기·광고·구매·선물하기·거래 안내를 두지 않는다. "다 받았어요" 화면에 상점 안내를 두지 않는다(원칙 5·9-1).
export const NAME = { daily: '오늘의 완주 선물', weekly: '주간 완주 선물', collection: '배지 수집 선물' };
export const QUALITY = { plain: '일반', fine: '우수', select: '특선' };
export const RARITY = { basic: '기본', rare: '희귀' };
export const SLOT = { shoes: '신발', top: '의류', accessory: '액세서리' };
/** 장비 종류 이름: 칸 + 올리는 능력치 */
export const VARIANT = { tempo: '지속력형', sprint: '스퍼트형', endurance: '지구력형', cardio: '심폐형', legs: '각력형' };
export const STAT = { cardio: '심폐력', tempo: '지속력', endurance: '지구력', sprint: '스퍼트', legs: '각력' };

export const TEXT = {
  handOver: '선물을 건네받았어요',
  tapToOpen: '눌러서 열어 보세요',
  open: '열어 보기',
  next: '다음 선물',
  done: '확인',
  first: '처음',
  later: '나중에 볼게요',
  saved: '받은 것은 이미 보관함과 지갑에 들어 있어요.',
  wearHint: '꾸미기에서 바로 입혀 볼 수 있어요.',
  gearHint: '꾸미기 > 장비에서 같은 칸의 장비와 바꿔 낄 수 있어요.',
  converted: '이 색은 모두 모아서 땀방울로 바꿨어요.',
  walletFull: '지갑이 가득 차서 일부만 들어갔어요.',
  oddsButton: '확률 보기',
  oddsTitle: '확률 보기',
  oddsFirstLine: '달려서 받는 무료 선물이에요. 내용은 무작위예요.',
  oddsThisGift: '이 선물을 열 때의 확률',
  oddsCategory: '무엇이 나올까',
  oddsQuality: '장비의 품질',
  oddsLook: '겉모습 조각',
  oddsGuarantee: '다음 선물까지의 보장',
  oddsRule: '같은 날의 선물은 한 번만 받고, 결과는 정해져 있어 다시 열어도 같아요.',
  weekFull: '이번 주 선물은 다 받았어요. 달린 기록과 성장은 그대로 저장돼요.',
  howDaily: '10분 넘게 달린 날, 한 주에 세 번까지 받아요.',
  howWeekly: '주간 목표를 채운 주에 하나 더 받아요.',
  pending: n => `건네받을 선물이 ${n}개 있어요`,
  receive: '선물 건네받기',
};
export const CATEGORY = { gear: '장비', look: '겉모습 조각', sweat: '땀방울' };

/** 보장까지 남은 횟수 문장(engine.giftOdds().left). left가 0이면 바로 다음이 보장이라 +1 해서 "N개 안에"로 쓴다 */
export function guaranteeLines(left) {
  return [
    `장비: 오늘의 완주 선물 ${left.gear + 1}개 안에 반드시 나와요`,
    `특선 장비: 장비 ${left.select + 1}개 안에 반드시 나와요`,
    `희귀 겉모습: 겉모습 조각 ${left.rare + 1}개 안에 반드시 나와요`,
  ];
}
export const pct = x => `${Math.round(x * 1000) / 10}%`;
