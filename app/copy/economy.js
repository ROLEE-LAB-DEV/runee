// 경제 정리 1차(2026-12-12 사용자 결정, briefs/결정-2026-12-12-경제.md)의 화면 문구.
// 겹친 선물 장비는 가장 좋은 하나만 남기고 나머지는 땀방울 5로 바꾼다. 얻은 쪽을 앞에 말한다.
import { josa } from './josa.js';

export const ECONOMY = {
  // 선물 열기: 새 장비가 더 좋아서 앞의 것을 바꿈
  gearSwapped: name => `더 좋은 ${josa(name, '으로/로')} 바꿔 꼈어요. 전에 쓰던 건 땀방울 5가 됐어요.`,
  gearUpgraded: (name, count = 1) => `더 좋은 ${josa(name, '이/가')} 들어왔어요. 전에 있던 ${count > 1 ? count + '개는' : '건'} ${josa('땀방울 ' + 5 * count, '이/가')} 됐어요.`,
  // 선물 열기: 이미 같거나 더 좋은 것이 있어서 땀방울로 받음
  gearConverted: name => `이미 같거나 더 좋은 ${josa(name, '이/가')} 있어서 땀방울로 받았어요.`,
  gearConvertedShort: '이미 있는 장비라 땀방울로 받았어요.',
  // 옷장: 끼지 않은 장비를 지금 낀 것 대신 낄 때의 차이(강변 5km 예상)
  ifSwapped: '지금 장비 대신 끼면 강변 5km 예상 ',
  // 확률 보기
  oddsSlot: '장비가 나올 때 칸',
  oddsBoth: '장비와 스킨을 하나씩 받아요.',
  oddsSweat: ([min, max]) => `땀방울이 나오면 ${min}~${max}개 중 각 수량의 확률은 같아요.`,
  oddsVariants: '같은 칸에서 각 능력치가 나올 확률은 같아요.',
  oddsSkin: '같은 희귀도에서 아직 없는 스킨을 골라요. 다 모았다면 땀방울 5로 바꿔요.',
  oddsCollection: '배지 수집 선물은 다음 보장 횟수에 세지 않아요.',
  oddsDupe: '같은 장비가 또 나오면 더 좋은 하나만 남기고 나머지는 땀방울 5로 바꿔요. 처음 받은 장비와 주간 목표로 고른 장비는 그대로 둬요.',
  // 업데이트 뒤 한 번: 쌓여 있던 선물 장비를 정리함
  bagTidied: (count, sweat) => `가방에 겹쳐 있던 선물 장비 ${count}개를 정리했어요. 같은 장비는 가장 좋은 것만 남기고, 나머지는 ${josa('땀방울 ' + sweat, '으로/로')} 바꿨어요.`,
  bagTidyClose: '알겠어요',
};

// 상점 칸 접기(2026-12-13 경제 정리 2차). 칸 이름 옆 짧은 말은 하나만 보인다: 새로 들어온 것 → 지금 살 수 있는 것 → 가진 것 → 개수
export const SHOP_FOLD = {
  outfit: '러닝복', shoes: '신발 색', frame: '인증 카드 테두리', map: '훈련 지도', head: '머리 소품', patch: '패치', pet: '펫 꾸미기',
  hint: ({ fresh, buyable, owned, total }) => fresh ? `새로 들어온 게 ${fresh}개 있어요`
    : buyable ? `지금 살 수 있는 게 ${buyable}개 있어요`
    : owned && owned === total ? '다 가지고 있어요'
    : owned ? `${total}개 중 ${owned}개 있어요` : `${total}개`,
  notSold: '능력치와 뽑기는 팔지 않아요',
};

// 주간 목표 12·16·20번째 달성(2026-12-12 사용자 결정 "8주 뒤 확정 품질 고르기", 2026-12-13 경제 정리 2차). 무작위가 없다는 것을 앞에 둔다.
const LADDER_WHAT = { 12: '템포 신발', 16: '템포 의류', 20: '템포 장비' };
const QUALITY_WORD = { fine: '우수', select: '특선' };
export const LADDER_TEXT = {
  reward: (no, quality) => `${no}번째 달성 · ${josa(LADDER_WHAT[no] ?? '템포 장비', '을/를')} ${QUALITY_WORD[quality] ?? ''} 품질로 골라요`,
  next: (no, quality, left) => `다음 ${QUALITY_WORD[quality] ?? ''} ${LADDER_WHAT[no] ?? '템포 장비'}까지 주간 목표 달성 ${left}번`,
  hint: '뽑기가 아니에요. 고른 장비를 그대로 받아요.',
  ownedSub: quality => `이미 ${QUALITY_WORD[quality]} 이상이 있어요. 고르면 기념 틀을 받아요.`,
  confirm: (name, quality) => `${josa(name, '을/를')} ${QUALITY_WORD[quality]} 품질로 받을까요?`,
  confirmKeepsake: frame => `이 종류는 이미 있어서 대신 ${josa(frame, '을/를')} 받아요. 고를까요?`,
  got: name => `${josa(name, '을/를')} 받았어요!`,
  gotKeepsake: frame => `${josa(frame, '을/를')} 받았어요. 인증 만들기에서 고를 수 있어요.`,
  pickSub: (no, quality) => `${no}번째 · 템포 · ${QUALITY_WORD[quality] ?? ''}`,
  keepsakeSub: no => `${no}번째 · 기념 틀`,
  fixed: '고른 그대로 받은 장비라 바꾸지 않아요.',
};

// 함께 달린 신발(2026-12-12 사용자 결정, 2026-12-13 경제 정리 2차). 성능과 상관없는 기념 표시라는 것을 분명히 한다.
export const SHOE_KM = {
  together: km => `함께 달린 거리 ${km.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}km`,
  mark: mark => `${mark}km 함께 달린 신발`,
  markShort: mark => `${mark}km 기념`,
  shelfTitle: '은퇴 선반',
  shelfLead: '500km를 함께 달린 신발을 올려 둘 수 있어요. 다시 신고 싶으면 언제든 꺼내 신어요.',
  shelve: '선반에 올리기',
  shelveWorn: '지금 신은 신발은 다른 신발로 바꾼 뒤에 올릴 수 있어요.',
  shelved: name => `${josa(name, '을/를')} 은퇴 선반에 올렸어요.`,
  wearAgain: '다시 신기',
  info: '함께 달린 거리는 기념으로만 남아요. 능력치는 그대로예요.',
};

// 주간 목표 사다리 기념 틀 이름·받는 법·카드 띠 글(catalog.js와 run/lib/skins.js가 읽는다)
export const LADDER_FRAMES = Object.fromEntries([12, 16, 20].map(no => [`frame-goal-${no}`,
  { name: `주간 목표 ${no}번 틀`, how: `주간 목표 ${no}번째 달성 기념`, band: `runee · 주간 목표 ${no}번` }]));
LADDER_TEXT.frameFallback = '기념 틀';
LADDER_TEXT.missing = '장비 이름을 찾을 수 없어요';
SHOE_KM.label = '함께 달린 거리';
SHOE_KM.value = km => `${km.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}km`;
// 상점 목록(catalog.js SHOP.sweat)의 갈래 이름. 칸 접기가 이 이름으로 상품을 나눈다
SHOP_FOLD.cat = { skin: '스킨', decor: '꾸미기', head: '소품', patch: '패치', pet: '펫 꾸미기' };
