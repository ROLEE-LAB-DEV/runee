// runee 캐릭터 선택지 목록 (캐릭터 방). 처음 설정·꾸미기 화면이 이 목록으로 고르는 칸을 만든다.
// 코드 안의 이름(id)은 영어, 화면에 보이는 이름(name)은 한국어.
// 판: v1 (2026-11-18). 그림이 늘면 목록이 늘어난다. id는 바꾸지 않고 덧붙이기만 한다.

// 헤어스타일. 2026-12-05 사용자 결정: 체격마다 그 체격에 어울리는 머리 8종(체격 'a' = sex 'm' 8종, 'b' = sex 'f' 8종).
//   머리는 러너(인물) 그림으로 고르므로, 고른 체격의 머리만 나온다(whole.js runnersOf). 체격을 바꾸면 짝 머리로 옮긴다(whole.js HAIR_PAIR).
export const hair = [
  { id: 'short-up',      name: '짧은 올림머리', sex: 'm' },
  { id: 'side-part',     name: '단정한 가르마', sex: 'm' },
  { id: 'short-curly',   name: '짧은 곱슬',     sex: 'm' },
  { id: 'buzz',          name: '아주 짧은 머리', sex: 'm' },
  { id: 'dandy',         name: '내린 머리',     sex: 'm' },
  { id: 'two-block',     name: '투블럭',        sex: 'm' },
  { id: 'as-perm',       name: '가르마펌',      sex: 'm' },
  { id: 'half-bun',      name: '반묶음 장발',   sex: 'm' },
  { id: 'ponytail',      name: '높은 포니테일', sex: 'f' },
  { id: 'bob',           name: '단발',          sex: 'f' },
  { id: 'long-straight', name: '긴 생머리',     sex: 'f' },
  { id: 'wavy-short',    name: '짧은 웨이브',   sex: 'f' },
  { id: 'pixie',         name: '숏컷',          sex: 'f' },
  { id: 'hippie-perm',   name: '히피펌',        sex: 'f' },
  { id: 'top-bun',       name: '똥머리',        sex: 'f' },
  { id: 'braid',         name: '땋은 머리',     sex: 'f' },
];
// 체격 → 그 체격의 머리 sex 값
export const hairSexOfBuild = { a: 'm', b: 'f' };

// 머리색. hex는 고르는 칸의 동그라미 색, 그림의 색은 코드가 바꾼다(그림을 다시 그리지 않는다).
export const hairColor = [
  { id: 'black',  name: '검정',     hex: '#1f1b1a' },
  { id: 'brown',  name: '갈색',     hex: '#6b4430' },
  { id: 'ash',    name: '애쉬 브라운', hex: '#7a6a5e' },
  { id: 'gray',   name: '희끗희끗', hex: '#9a9590' },
];

// 얼굴(인상). 헤어스타일 8종 모두 세 얼굴이 있다.
export const face = [
  { id: 'f1', name: '활짝 웃는 얼굴' },
  { id: 'f2', name: '눈웃음 얼굴' },
  { id: 'f3', name: '또렷한 얼굴' },
];

// 몸 모양. 헤어스타일과 자유롭게 섞을 수 있다. 화면에는 이름을 붙이지 않고 그림을 보고 고르게 한다(사용자 결정).
// name은 화면 읽어 주기(접근성)용 이름이다. 화면에 글자로 표시하지 않는다.
// (기획 참고: 'a' = 어깨가 넓고 곧은 몸, 'b' = 어깨가 좁고 선이 부드러운 몸)
export const build = [
  { id: 'a', name: '몸 모양 1' },
  { id: 'b', name: '몸 모양 2' },
];

// 피부색. 그림의 피부를 코드로 조금 밝게·어둡게 바꾼다.
export const skin = [
  { id: 's1', name: '밝은 피부',   hex: '#f6d3bd' },
  { id: 's2', name: '보통 피부',   hex: '#e9b896' },
  { id: 's3', name: '구릿빛 피부', hex: '#c98e68' },
];

export const eyewear = [
  { id: null,      name: '없음' },
  { id: 'glasses', name: '안경' },
];
// 선글라스(액세서리)를 끼면 안경은 그리지 않는다.

export const beard = [
  { id: null,      name: '없음' },
  { id: 'stubble', name: '짧은 수염' },
];
// 수염 그림이 있는 헤어. 다른 헤어에서는 수염 칸을 숨기거나 흐리게 한다(그려도 수염이 안 보인다).
export const beardHair = ['short-up', 'side-part', 'short-curly', 'buzz'];

// 체형(시작 몸매). 처음 설정에서 고른다. 화면에 이름을 붙이지 않고 그림(1단계 모습)을 보고 고르게 한다(사용자 결정).
// name은 화면 읽어 주기(접근성)용 중립 이름이다. 화면에 글자로 표시하지 않는다. 코드 값 round·slim은 그대로.
export const bodyType = [
  { id: 'round', name: '체형 선택 1' },
  { id: 'slim',  name: '체형 선택 2' },
];

// 외형 단계. 숫자는 engine.stageOf(body)가 정한다.
// 외형 9단계(2026-12-09). 화면의 단계 이름은 app/copy/terms.js STAGES가 기준이고, 이것은 캐릭터 모듈 안 짧은 이름이다.
export const stage = [
  { id: 1, name: '첫걸음' },
  { id: 2, name: '첫 달리기' },
  { id: 3, name: '몸풀기' },
  { id: 4, name: '가벼운 발' },
  { id: 5, name: '리듬' },
  { id: 6, name: '꾸준함' },
  { id: 7, name: '탄탄' },
  { id: 8, name: '단단함' },
  { id: 9, name: '건강한 러너' },
];

// 겉모습 옷(수치 없음).
export const outfit = [
  { id: 'basic', name: '기본 러닝복' },
];

// 자세
export const pose = [
  { id: 'stand',    name: '서 있기' },
  { id: 'run',      name: '달리기' },
  { id: 'portrait', name: '상반신' },
  { id: 'rest',     name: '쉬는 날' },   // 달리지 않은 날 홈에서. 물병을 들고 편히 선 밝은 모습
];

// 몸에 입혀 보여 주는 칸과 아이콘으로만 보여 주는 칸 (design/G-캐릭터-제작방식.md 5장)
// body: 몸의 색이 바뀜, head: 머리에 얹음, chest: 가슴에 걺, beside: 옆에 섬, icon: 아이콘만
export const slotShow = {
  shoes: 'body', top: 'body', accessory: 'head',   // 액세서리 중 모자·헤어밴드·선글라스만 머리에. 시계·벨트는 아이콘
  medal: 'chest', tattoo: 'icon', charm: 'icon', pet: 'beside', outfit: 'body',
};
export const headAccessories = ['acc-cap', 'acc-headband', 'acc-sunglasses'];

// 완성 캐릭터(프리셋). 처음 설정에서 "이 모습으로 시작하기"로 고를 수 있다. 고른 뒤 하나씩 바꿀 수 있다.
export const presets = [
  { id: 'p01', name: '포니테일',   look: { hair: 'ponytail',      hairColor: 'black', face: 'f1', skin: 's1', eyewear: null,      beard: null, build: 'b' },      bodyType: 'slim' },
  { id: 'p02', name: '올림머리',   look: { hair: 'short-up',      hairColor: 'black', face: 'f3', skin: 's2', eyewear: null,      beard: 'stubble', build: 'a' }, bodyType: 'round' },
  { id: 'p03', name: '단발 안경',  look: { hair: 'bob',           hairColor: 'brown', face: 'f2', skin: 's1', eyewear: 'glasses', beard: null, build: 'b' },      bodyType: 'round' },
  { id: 'p04', name: '가르마',     look: { hair: 'side-part',     hairColor: 'gray',  face: 'f2', skin: 's2', eyewear: null,      beard: null, build: 'a' },      bodyType: 'round' },
  { id: 'p05', name: '웨이브',     look: { hair: 'wavy-short',    hairColor: 'ash',   face: 'f1', skin: 's2', eyewear: null,      beard: null, build: 'b' },      bodyType: 'slim' },
  { id: 'p06', name: '곱슬',       look: { hair: 'short-curly',   hairColor: 'black', face: 'f3', skin: 's3', eyewear: null,      beard: null, build: 'a' },      bodyType: 'slim' },
  { id: 'p07', name: '긴 생머리',  look: { hair: 'long-straight', hairColor: 'brown', face: 'f2', skin: 's2', eyewear: null,      beard: null, build: 'b' },      bodyType: 'round' },
  { id: 'p08', name: '짧은 머리',  look: { hair: 'buzz',          hairColor: 'black', face: 'f1', skin: 's3', eyewear: null,      beard: null, build: 'a' },      bodyType: 'round' },
];

// 키(겉모습만, 능력치와 무관). 그림 전체의 세로 배율. 6차(2026-11-20 사용자 결정): 큰 편·보통·작은 편.
export const height = [
  { id: 'tall', name: '큰 편' },
  { id: 'mid', name: '보통' },
  { id: 'short', name: '작은 편' },
];
// 2026-11-29 사용자 결정: 105·95는 나란히 놓아도 차이가 약해 108·92로 벌렸다(110·90은 작은 편이 아이처럼 보여 쓰지 않는다. 시안 briefs/개발-체격먼저-결과-그림/키-*.png).
export const HEIGHT_SCALE = { tall: 1.08, mid: 1, short: 0.92 };
export const heightScale = ch => HEIGHT_SCALE[ch?.height] ?? 1;

export const defaultCharacter = {
  id: 'me', name: '새벽바람', height: 'mid',
  look: { hair: 'short-up', hairColor: 'black', face: 'f1', skin: 's2', eyewear: null, beard: null, build: 'a' },
  bodyType: 'round', stage: 1, outfit: 'basic',
  equipped: { shoes: null, top: null, accessory: null, medal: null, tattoo: null, charm: null, pet: null },
};

// 처음 설정 화면이 묻는 순서
export const onboardingOrder = ['hair', 'hairColor', 'face', 'skin', 'eyewear', 'beard', 'build', 'height', 'bodyType'];
