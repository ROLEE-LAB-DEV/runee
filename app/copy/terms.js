// 용어표(design/D1-말투기준.md 5장): 화면에 보이는 이름. 뜻 하나에 이름 하나.
// 코드 id는 그대로 두고 화면 이름만 여기서 바꾼다. core/labels.js·core/gift-copy.js가 이 값을 다시 내보낸다.

export const STATS = {
  cardio:    { name: '심폐력', desc: '빠르게 달려도 덜 지쳐요' },
  tempo:     { name: '지속력', desc: '기본으로 달리는 속도' },
  endurance: { name: '지구력', desc: '후반에 덜 지쳐요' },
  sprint:    { name: '스퍼트', desc: '막판에 속도를 내요' },
  legs:      { name: '각력',   desc: '오르막에서 버텨요' },
};

// 체형에는 화면 이름을 붙이지 않는다(사용자 결정). 아래는 화면 읽어 주기용 중립 이름이다.
export const BODY_TYPES = {
  round: { name: '체형 선택 1', hint: '그림으로 골라요' },
  slim:  { name: '체형 선택 2', hint: '그림으로 골라요' },
};

// 성장 단계 9개(오를 때 "N단계로 성장했어요"). 2026-12-09 9단계: 옛 다섯 이름은 같은 문턱의 1·3·5·7·9단계에 그대로 두고 사이 넷을 더했다.
export const STAGES = [
  { n: 1, name: '끈 묶은 러너',      note: '신발 끈을 묶었어요' },
  { n: 2, name: '첫 발 뗀 러너',     note: '첫 달리기를 마쳤어요' },
  { n: 3, name: '동네 한 바퀴 러너', note: '동네 한 바퀴가 익숙해졌어요' },
  { n: 4, name: '퇴근길 러너',       note: '달리고 나면 개운해요' },
  { n: 5, name: '강변 단골 러너',    note: '자주 가는 길이 생겼어요' },
  { n: 6, name: '리듬 찾은 러너',    note: '내 속도가 생겼어요' },
  { n: 7, name: '주말 대회 러너',    note: '주말 아침이 기다려져요' },
  { n: 8, name: '먼 길 러너',        note: '긴 길도 편해졌어요' },
  { n: 9, name: '어디든 러너',      note: '어디서든 달릴 수 있어요' },
];

// 장착 자리 이름. medal=꾸준함 배지, tattoo=훈련량 배지, charm=메달(B3 3-4), outfit=러닝복
export const SLOTS = {
  shoes: '신발', top: '의류', accessory: '액세서리',
  medal: '꾸준함 배지', tattoo: '훈련량 배지', charm: '메달', pet: '펫', outfit: '러닝복', patch: '가슴 패치',
};
// 장비 등급 0~3, 4(한정)는 스킨 전용
export const GRADES = ['입문', '데일리', '템포', '레이스', '한정'];

export const ROUTES = {
  onboarding: '처음 설정', home: '홈', run: '오늘의 훈련', share: '인증', growth: '성장',
  wardrobe: '꾸미기', goals: '주간 목표', battle: '캐릭터 대결', friends: '친구 러너 친선전', contests: '대회', event: '기록 대회',
  shop: '상점', records: '내 기록', settings: '설정', more: '더보기', inbox: '선물함', face: '나를 닮은 러너',
};

// 리그 이름 8개(A4 3장). 맨 위는 "정상 리그"
export const LEAGUE_NAMES = ['산책로', '동네', '공원', '강변', '도심', '하프', '마라톤', '울트라'];
export const SUMMIT = '정상 리그';

// 펫 성장 모습
export const PET_FORMS = ['아기', '어린', '어른'];

// 완주 선물 이름(A5 3-8 사용자 결정)
export const GIFT_NAME = { daily: '오늘의 완주 선물', weekly: '주간 완주 선물', collection: '배지 수집 선물' };
export const QUALITY = { plain: '일반', fine: '우수', select: '특선' };
export const RARITY = { basic: '기본', rare: '희귀' };
export const GEAR_SLOT = { shoes: '신발', top: '의류', accessory: '액세서리' };
/** 장비 종류 이름: 올리는 능력치 + 형 */
export const VARIANT = { tempo: '지속력형', sprint: '스퍼트형', endurance: '지구력형', cardio: '심폐력형', legs: '각력형' };
export const GIFT_CATEGORY = { gear: '장비', look: '스킨', sweat: '땀방울' };
