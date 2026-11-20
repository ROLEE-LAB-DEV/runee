import { MEDALS as ENGINE_MEDALS, MEDAL_SLOT as ENGINE_MEDAL_SLOT, COURSE_MASTER_WINS } from '../../engine/lib/medal.js';
// 아이템·대회·상점의 견본 목록(앱에 들어 있는 고정 자료). 이용자가 가진 것은 store 'inventory'에 있다.
// 수치(bonus)는 캐릭터 대결에서만 반영된다. 상한은 게임 방의 engine.gearBonus가 정한다.
// art: app/assets/ 아래 경로(캐릭터 방이 채움). proto: 시제품 그림 이름(임시 대체, 없으면 글자 자리표시).
const ART_OF = { 'badge-steady-1': 'medal-5k', 'badge-steady-2': 'medal-10k', 'badge-steady-3': 'medal-100days', 'badge-volume-1': 'tattoo-wave', 'badge-volume-2': 'tattoo-wing', 'badge-volume-3': 'tattoo-mountain' };
const ART = Object.fromEntries(['shoes-1','shoes-2','shoes-3','shoes-4','top-1','top-2','top-3','top-4','acc-headband','acc-sunglasses','acc-cap','acc-watch','medal-5k','medal-10k','medal-win','medal-100days','tattoo-wing','tattoo-wave','tattoo-mountain','tattoo-bolt','pet-dog','pet-cat','pet-bird'].map(i => [i, i])); Object.assign(ART, ART_OF); // 그림 이름은 캐릭터 모듈(character.itemSrc)이 정한다. 그림체가 바뀌면 이 표만 본다
const it = (id, slot, name, grade, bonus, proto, how, extra = {}) =>
  ({ id, slot, name, grade, bonus, art: ART[id] ? `items/${ART[id]}.png` : null, proto, how, source: extra.source || 'run', paid: false, ...extra });

// 메달 아이템(엔진의 메달 표에서 만든다). art는 배지·메달 그림 폴더.
const COURSE_NAME = { 'river-5k': '강변 5km', 'hill-5k': '언덕 5km', 'final-hill-10k': '막판 언덕 10km' };
const medalItem = (id, name, bonus, how, art, extra = {}) => ({ id, slot: ENGINE_MEDAL_SLOT, name, grade: 0, bonus: { ...bonus }, art: `badges/${art}-s.webp`, proto: null, how, source: 'medal', paid: false, medal: true, contestMedal: true, ...extra });
export const MEDAL_ITEMS = [
  medalItem('medal-podium', ENGINE_MEDALS.podium.name, ENGINE_MEDALS.podium.bonus, '공식 경기에서 처음 3위 안', 'medal-first-podium', { kind: 'podium' }),
  medalItem('medal-win', ENGINE_MEDALS.win.name, ENGINE_MEDALS.win.bonus, '공식 경기에서 처음 1위', 'medal-first-win', { kind: 'win' }),
  ...Object.entries(ENGINE_MEDALS.course).map(([course, m]) => medalItem('medal-course-' + course, m.name, m.bonus, `${COURSE_NAME[course] ?? course} 공식 경기 1위 ${COURSE_MASTER_WINS}번`, 'medal-course-' + course, { kind: 'course', course })),
];

export const ITEMS = [
  // 성능 장비(B3 1-2, 3-2). 이름에는 등급 말을 넣지 않고 grade(0 입문·1 데일리·2 템포·3 레이스)를 따로 둔다. 코드 id는 그림 이름과 같아 그대로 둔다.
  // 아이템 하나는 능력치 하나만 올린다. 칸 몫 = 신발 0.5 · 의류 0.4 · 액세서리 0.3. 돈으로 파는 성능 장비는 없다.
  it('shoes-1', 'shoes', '기본 러닝화', 0, { tempo: 0.2 }, 'item-shoe-1', '처음 지급', { source: 'start' }),
  it('shoes-2', 'shoes', '쿠션 러닝화', 1, { tempo: 0.3 }, 'item-shoe-2', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('shoes-3', 'shoes', '반발 러닝화', 2, { sprint: 0.4 }, 'item-shoe-3', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('shoes-4', 'shoes', '안정 러닝화', 2, { tempo: 0.4 }, 'item-shoe-4', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('top-1', 'top', '기본 러닝 티', 0, { endurance: 0.1 }, 'item-top-1', '처음 지급', { source: 'start' }),
  it('top-2', 'top', '통풍 러닝 티', 1, { endurance: 0.2 }, 'item-top-2', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('top-3', 'top', '러닝 싱글렛', 2, { tempo: 0.3 }, 'item-top-3', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('top-4', 'top', '롱런 싱글렛', 2, { endurance: 0.3 }, 'item-top-4', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('acc-headband', 'accessory', '헤어밴드', 0, { cardio: 0.1 }, 'item-acc-band', '처음 지급', { source: 'start' }),
  it('acc-cap', 'accessory', '러닝 캡', 1, { cardio: 0.15 }, 'item-acc-visor', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('acc-sunglasses', 'accessory', '스포츠 선글라스', 1, { cardio: 0.15 }, 'item-acc-glasses', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('acc-watch', 'accessory', '러닝 시계', 2, { cardio: 0.2 }, 'item-acc-watch', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  // 배지(B3 4-2): 꾸준함 배지 칸(slot medal)·훈련량 배지 칸(slot tattoo). 성능은 늘 기록 전체로 다시 센 값을 따른다(core/badges.js).
  // 예전 id(medal-steady-*, medal-100days, tattoo-wave/wing/mountain)는 core/app.js migrateIds가 새 id로 옮긴다.
  it('badge-steady-1', 'medal', '꾸준함 배지 Ⅰ', 0, { tempo: 0.1 }, 'medal-5k', '달린 날 누적 12일', { source: 'badge', badge: true, unlock: { stampDays: 12 } }),
  it('badge-steady-2', 'medal', '꾸준함 배지 Ⅱ', 1, { tempo: 0.15 }, 'medal-10k', '달린 날 누적 40일', { source: 'badge', badge: true, unlock: { stampDays: 40 } }),
  it('badge-steady-3', 'medal', '100일 배지', 2, { tempo: 0.2 }, 'medal-100days', '달린 날 누적 100일', { source: 'badge', badge: true, unlock: { stampDays: 100 } }),
  it('badge-volume-1', 'tattoo', '훈련량 배지 Ⅰ', 0, { endurance: 0.1 }, 'tattoo-wave', '달리기 땀방울 누적 360', { source: 'badge', badge: true, hideable: true, unlock: { runSweat: 360 } }),
  it('badge-volume-2', 'tattoo', '훈련량 배지 Ⅱ', 1, { sprint: 0.15 }, 'tattoo-wing', '달리기 땀방울 누적 1,100', { source: 'badge', badge: true, hideable: true, unlock: { runSweat: 1100 } }),
  it('badge-volume-3', 'tattoo', '훈련량 배지 Ⅲ', 2, { legs: 0.2 }, 'tattoo-mountain', '달리기 땀방울 누적 3,000', { source: 'badge', badge: true, hideable: true, unlock: { runSweat: 3000 } }),
  // 기록 기념 표시(성능 0, B3 4-2): 첫 5km·10km는 배지 목록에 넣지 않고 그 기록에 붙는 기념으로만 남긴다
  it('medal-5k', 'medal', '첫 5km 기록 기념', 0, {}, 'medal-5k', '한 번에 5km 이상 달림', { source: 'keepsake', keepsake: true }),
  it('medal-10k', 'medal', '첫 10km 기록 기념', 0, {}, 'medal-10k', '한 번에 10km 이상 달림', { source: 'keepsake', keepsake: true }),
  // 메달(대회, 6차): 메달 칸(charm)에 하나만 낀다. 능력치는 엔진(engine/lib/medal.js)이 정한 값을 그대로 읽는다(여기에 숫자를 쓰지 않는다).
  // 얻는 것은 core/medals.js가 공식 경기 기록장에서 다시 센다(보관함에 넣지 않는다). 그림은 assets/badges/.
  ...MEDAL_ITEMS,
  // 펫(B3 5): 1차는 믹스견 하나. 능력치는 이용자가 고른 역할이 정하고(core/pet.js) 모습 단계(아기·어린·다 큰)에서 0.1 / 0.15 / 0.2.
  it('pet-dog', 'pet', '믹스견', 1, { tempo: 0.1 }, 'pet-dog', '처음 설정에서 만나요', { source: 'start', bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 220, 1000] }),
  // 고양이·새는 1차 목록에서 숨긴다(이미 고른 사람은 한 번 다시 고르게 한다). 그림은 그대로 둔다.
  it('pet-cat', 'pet', '고양이', 1, { sprint: 0.1 }, 'pet-cat', '(2차에서 코리안 숏헤어로)', { source: 'start', hidden: true, bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 220, 1000] }),
  // 2차 펫(기능 스위치 core/features.js petsPhase2가 켜졌을 때만 보인다). 코리안 숏헤어는 pet-cat id를 그대로 쓴다(이름은 petLabel).
  it('pet-corgi', 'pet', '웰시코기', 1, { tempo: 0.1 }, 'pet-dog', '처음 설정에서 만나요', { source: 'start', phase: 2, bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 220, 1000] }),
  it('pet-bird', 'pet', '작은 새', 1, { cardio: 0.1 }, 'pet-bird', '(보관)', { source: 'start', hidden: true, bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 220, 1000] }),
  // 겉모습(수치 0, B3 1-4): 의류 세트는 outfit 슬롯, 신발·액세서리는 색 바꾸기(코드). 고른 값은 store 'appearance'.skin
  it('outfit-basic', 'outfit', '기본 러닝복', 0, {}, 'item-top-1', '처음 지급', { source: 'start', color: '#6bb7ff', key: 'basic' }),
  it('outfit-dawn', 'outfit', '새벽 러닝복 세트', 0, {}, 'item-top-2', '땀방울 400 또는 상점(4,400원)', { source: 'shop', color: '#5fd3b0', price: 4400, sweat: 400, key: 'dawn' }),
  it('outfit-sunset', 'outfit', '노을 러닝복 세트', 0, {}, 'item-jacket', '땀방울 400 또는 상점(6,600원)', { source: 'shop', color: '#ff7a59', price: 6600, sweat: 400, key: 'sunset' }),
  it('outfit-winter', 'outfit', '겨울 러닝복 세트', 0, {}, 'item-top-4', '땀방울 400 또는 상점(9,900원)', { source: 'shop', color: '#4a6fd8', price: 9900, sweat: 400, key: 'winter' }),
  it('skin-shoes-white', 'skinShoes', '흰 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#f4f4f4', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-neon', 'skinShoes', '형광 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#c6ff3d', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-black', 'skinShoes', '검정 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#2b2b33', sweat: 150, lookSlot: 'shoes' }),
  it('skin-acc-red', 'skinAccessory', '빨강 액세서리', 0, {}, 'item-acc-visor', '땀방울 100', { source: 'shop', color: '#e8453c', sweat: 100, lookSlot: 'accessory' }),
  it('pet-bandana-red', 'petWear', '빨간 반다나', 0, {}, 'pet-dog', '땀방울 100', { source: 'shop', sweat: 100, wear: 'bandana-red', color: '#e8453c' }),
  it('pet-bandana-yellow', 'petWear', '노란 반다나', 0, {}, 'pet-dog', '땀방울 100', { source: 'shop', sweat: 100, wear: 'bandana-yellow', color: '#f5c518' }),
  // 2차 펫 꾸미기: 러닝 조끼(땀방울 150), 단짝 반다나(숨은 배지 hidden-pet-30 보상, 한정). 둘 다 능력치 0
  it('pet-vest', 'petWear', '러닝 조끼', 0, {}, 'pet-dog', '땀방울 150', { source: 'shop', sweat: 150, wear: 'vest', phase: 2 }),
  it('pet-bandana-buddy', 'petWear', '단짝 반다나', 0, {}, 'pet-dog', '숨은 배지 보상(한정)', { source: 'badge', wear: 'bandana-buddy', phase: 2, secret: true, color: '#8e6bd8' }),
  // 2차 한정 겉모습(숨은 배지 보상, 능력치 0, 팔지 않는다). look = 머리 덧그림 이름(character/assemble.js). 손목 밴드는 몸에 그리지 않고 기념 목록에만 둔다.
  it('acc-dawn-cap', 'skinAccessory', '새벽빛 러닝 캡', 0, {}, 'item-acc-visor', '숨은 배지 "해가 뜬 뒤의 길" 보상(한정)', { source: 'badge', lookSlot: 'accessory', look: 'cap-dawn', phase: 2, secret: true }),
  it('acc-newyear-band', 'skinAccessory', '새해 머리띠', 0, {}, 'item-acc-band', '숨은 배지 "새해 첫 발" 보상(한정)', { source: 'badge', lookSlot: 'accessory', look: 'headband-newyear', phase: 2, secret: true }),
  it('acc-seven-band', 'keepsake', '일곱 요일 손목 밴드', 0, {}, 'item-acc-watch', '숨은 배지 "일주일을 한 바퀴" 보상(한정)', { source: 'badge', keepsake: true, phase: 2, secret: true }),
  it('frame-dawn', 'frame', '새벽빛 인증 틀', 0, {}, null, '숨은 배지 "열 장의 길" 보상(한정)', { source: 'badge', phase: 2, secret: true }),
  it('skin-acc-blue', 'skinAccessory', '파랑 액세서리', 0, {}, 'item-acc-visor', '땀방울 100', { source: 'shop', color: '#3b82f6', sweat: 100, lookSlot: 'accessory' }),
  // 완주 선물의 겉모습 조각(개발 5차 라, A5 3-1). 능력치 0, 팔지 않는다(상점 목록에 없음). rarity: 'basic' 80% · 'rare' 20%(엔진이 정함).
  // 어떤 조각인지는 core/gift-grant.js가 이용자 번호·날짜로 정한다(가지지 않은 것 가운데서).
  it('gift-shoes-sky', 'skinShoes', '하늘색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#8fd3ff', lookSlot: 'shoes' }),
  it('gift-shoes-coral', 'skinShoes', '산호색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#ff8f7a', lookSlot: 'shoes' }),
  it('gift-shoes-sand', 'skinShoes', '모래색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#e3c99a', lookSlot: 'shoes' }),
  it('gift-acc-mint', 'skinAccessory', '민트 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#5fd3b0', lookSlot: 'accessory' }),
  it('gift-acc-lemon', 'skinAccessory', '레몬 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#f5d94a', lookSlot: 'accessory' }),
  it('gift-acc-plum', 'skinAccessory', '자두색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#9b5fc0', lookSlot: 'accessory' }),
  it('gift-shoes-dawn', 'skinShoes', '새벽노을 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#ff9e6b', lookSlot: 'shoes' }),
  it('gift-shoes-night', 'skinShoes', '밤하늘 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#2c3e8f', lookSlot: 'shoes' }),
  it('gift-acc-gold', 'skinAccessory', '금빛 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#d4a62a', lookSlot: 'accessory' }),
  it('gift-acc-aurora', 'skinAccessory', '오로라 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#3fc9c0', lookSlot: 'accessory' }),
];
/** 완주 선물로만 얻는 겉모습 조각 */
export const GIFT_LOOKS = ITEMS.filter(i => i.source === 'gift');
/** 완주 선물 장비의 그림·이름 바탕: 같은 칸·같은 등급에서 같은 능력치의 장비 → 같은 칸·등급 → 같은 칸의 입문 장비 */
export function giftGearTemplate(slot, grade, stat) {
  const gear = ITEMS.filter(i => i.slot === slot && !i.badge && !i.keepsake && i.source !== 'gift');
  return gear.find(i => i.grade === grade && i.bonus?.[stat] !== undefined) || gear.find(i => i.grade === grade) || gear.find(i => i.grade === 0) || null;
}
export const itemById = id => ITEMS.find(i => i.id === id);

// 처음 설정 직후 받는 것(시작 지급)
export const STARTER_IDS = ['shoes-1', 'top-1', 'acc-headband', 'outfit-basic']; // 펫은 처음 설정에서 셋 중 하나를 고른다(PET_CHOICES)
export const PET_CHOICES = ['pet-dog']; // 1차: 믹스견 하나(B3 5-6). 고양이·새는 hidden
export const PET_CHOICES_P2 = ['pet-dog', 'pet-corgi', 'pet-cat']; // 2차(기능 스위치 petsPhase2): 믹스견·웰시코기·코리안 숏헤어
export const petChoices = phase2 => (phase2 ? PET_CHOICES_P2 : PET_CHOICES);
/** 2차에서 보이는 이름: 고양이는 코리안 숏헤어, 코리안 숏헤어·웰시코기 같은 실제 품종 이름 */
export const petLabel = (item, phase2) => (phase2 && item?.id === 'pet-cat' ? '코리안 숏헤어' : item?.name ?? '펫');
/** 2차 전용(phase: 2)이거나 숨겨진 보상(secret)을 목록에서 걸러 낸다: 2차가 꺼져 있으면 2차 것은 안 보이고, 보상은 가졌을 때만 보인다 */
export const visibleItem = (item, phase2, owned = false) => !(item.phase === 2 && !phase2) && !(item.secret && !owned);

// 상점. 돈으로 사는 것은 외형 중심이고 확정 상품이다. 결제는 아직 "준비 중"이다. 땀방울(달려서 모음)로 사는 것도 있다.
export const SHOP = {
  notSold: ['몸 능력치', '성장 속도', '하루·주간 한도 풀기', '능력치가 붙은 장비(모든 등급)', '배지·펫의 능력치', '땀방울·재료', '한정 겉모습', '확률 상품', '대결 판 수·결과'],
  money: [  // 돈으로 사는 것은 겉모습·인증 틀·지도 모습·펫 꾸미기뿐이다(B3 2장). 능력치가 붙은 장비는 어떤 등급도 팔지 않는다.
    { id: 'outfit-dawn', name: '새벽 러닝복 세트', price: 4400, cat: '겉모습' },
    { id: 'outfit-sunset', name: '노을 러닝복 세트', price: 6600, cat: '겉모습' },
    { id: 'outfit-winter', name: '겨울 러닝복 세트', price: 9900, cat: '겉모습' },
    { id: 'frame-night', name: '야경 미니맵 테마', price: 2200, cat: '꾸미기', later: true },
    { id: 'frame-cherry', name: '벚꽃 인증 틀', price: 1200, cat: '꾸미기', later: true },
  ],
  // 땀방울 상점(B2 4-2): 겉모습 3벌 각 400, 인증 틀 2개 각 100, 미니맵 테마 1개 200. 보유 상한 800
  sweat: [
    { id: 'outfit-dawn', name: '새벽 러닝복 세트', price: 400, cat: '겉모습' },
    { id: 'outfit-sunset', name: '노을 러닝복 세트', price: 400, cat: '겉모습' },
    { id: 'outfit-winter', name: '겨울 러닝복 세트', price: 400, cat: '겉모습' },
    { id: 'frame-cloud', name: '구름 인증 틀', price: 100, cat: '꾸미기' },
    { id: 'frame-cherry-s', name: '벚꽃 인증 틀', price: 100, cat: '꾸미기' },
    { id: 'frame-night-s', name: '야경 미니맵 테마', price: 200, cat: '꾸미기' },
    { id: 'skin-shoes-white', name: '흰 신발', price: 150, cat: '겉모습' },
    { id: 'skin-shoes-neon', name: '형광 신발', price: 150, cat: '겉모습' },
    { id: 'skin-shoes-black', name: '검정 신발', price: 150, cat: '겉모습' },
    { id: 'skin-acc-red', name: '빨강 액세서리', price: 100, cat: '겉모습' },
    { id: 'skin-acc-blue', name: '파랑 액세서리', price: 100, cat: '겉모습' },
    { id: 'pet-bandana-red', name: '펫 빨간 반다나', price: 100, cat: '펫 꾸미기' },
    { id: 'pet-bandana-yellow', name: '펫 노란 반다나', price: 100, cat: '펫 꾸미기' },
    { id: 'pet-vest', name: '펫 러닝 조끼', price: 150, cat: '펫 꾸미기', phase: 2 },
  ],
  performance: { name: '성능 장비', note: '성능 장비는 달려서만 얻어요. 돈으로는 팔지 않아요.' },
  later: ['펫 러닝 조끼', '시즌 패스(보류)', '편의 기능'],
};

// 대회: 두 종류만 있다. battle = 캐릭터 대결, record = 기록 대회. 합산 대회는 없다.
// status: open 지금 가능 / soon 곧 열림 / later 나중에 열 예정
// reviewing: 실물·쿠폰·상금은 "검토 중" 표시만 한다(확정 아님).
const c = (o) => ({ status: 'soon', reviewing: [], rewards: [], gear: false, ...o });
export const CONTESTS = [
  c({ id: 'daily', kind: 'battle', name: '오늘의 대결', when: '상시 · 하루 공식 3판', status: 'open',
      desc: '매일 한 판 열리는 캐릭터 대결이에요. 달려서 키운 능력치와 장착 아이템의 수치로 겨뤄요.', rewards: ['땀방울(1위 10 · 2위 8 · 3위 6 · 그 밖 4, 세 판을 다 하면 +3)'], who: '누구나' }),
  c({ id: 'rookie', kind: 'battle', name: '신인전', when: '상시', status: 'soon',
      desc: '시작한 지 8주 안의 러너끼리 겨뤄요.', rewards: ['신인 칭호(기념)'], who: '시작 8주 이내' }),
  c({ id: 'start-cup', kind: 'battle', name: '스타트 컵', when: '서버가 열린 뒤', status: 'soon',
      desc: '처음 나가기 좋은 컵이에요. ' + '달려서 키운 능력치와 장착 아이템의 수치로 겨뤄요.', rewards: ['메달(첫 우승)', '칭호'], who: '누구나' }),
  c({ id: 'weekly-league', kind: 'battle', name: '주간 리그', when: '매주', status: 'soon',
      desc: '한 주 동안 겨루고 조가 오르내려요.', rewards: ['리그 칭호'], who: '누구나' }),
  c({ id: 'hill-cup', kind: 'battle', name: '언덕왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '오르막이 많은 가상 코스예요. 각력이 빛나요.', rewards: ['언덕 메달'], who: '누구나' }),
  c({ id: 'long-cup', kind: 'battle', name: '장거리왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '긴 가상 코스예요. 지구력이 빛나요.', rewards: ['장거리 메달'], who: '누구나' }),
  c({ id: 'comeback', kind: 'battle', name: '복귀전', when: '상시', status: 'soon',
      desc: '4주 넘게 쉬다 돌아온 사람끼리 겨뤄요.', rewards: ['복귀 칭호(기념)'], who: '4주 이상 쉬고 돌아온 사람' }),
  c({ id: 'pet-cup', kind: 'battle', name: '펫 동행 대회', when: '5월', status: 'later', gear: true,
      desc: '펫과 함께 나가는 대결이에요.', rewards: ['펫 겉모습'], who: '누구나' }),
  c({ id: 'friend', kind: 'battle', name: '친구 1:1 겨루기', when: '나중', status: 'later',
      desc: '친구와 한 판. 자랑용이고 보상은 없어요.', rewards: [], who: '친구' }),
  // 기록 대회: 실제로 달린 기록으로 참가한다. 직접 입력한 기록은 쓰지 않는다.
  c({ id: 'grandprix', kind: 'record', name: '월간 그랑프리 5km·10km', status: 'soon', period: '매월 마지막 주말', distance: '5km 또는 10km',
      desc: '주말 안에 각자 달려서 기록을 내요. 나이·성별 보정표를 공개해요.',
      how: '앱에서 참가 신청 → 기간 안에 직접 달리기 → 달린 기록이 자동으로 올라가요',
      rewards: ['완주 메달', '순위 칭호'], reviewing: ['순위 상품'] }),
  c({ id: 'town', kind: 'record', name: '동네 대회', status: 'later', period: '4주 누적', distance: '구 안에서 달린 거리',
      desc: '내가 사는 구 안에서 달린 기록을 모아요. 달린 경로로 구를 확인해요. 인증 그림을 공유하지 않아도 같아요.', how: '경로로 구를 확인해요(경로는 이 기기에서 다뤄요)',
      rewards: ['동네 메달'], reviewing: ['동네 가게 쿠폰'] }),
  c({ id: 'base', kind: 'record', name: '거점 대회', status: 'later', period: '수시', distance: '거점 주변 코스',
      desc: '러닝숍·카페 같은 거점 주변을 달려요. 경로 없이도 참가할 수 있어요.', how: '거점에서 받은 QR로 참가',
      rewards: ['거점 메달'], reviewing: ['가게 혜택'] }),
  c({ id: 'sunrise', kind: 'record', name: '해맞이 첫 달리기', status: 'later', period: '1월 1~3일', distance: '한 번 달리면 완주',
      desc: '새해 첫 달리기를 인증해요.', how: '기간 안에 한 번 달리기', rewards: ['해맞이 메달'] }),
  c({ id: 'cherry', kind: 'record', name: '벚꽃 완주', status: 'later', period: '4월 2주', distance: '정한 거리 완주',
      desc: '봄에 열리는 완주형 이벤트예요.', how: '기간 안에 정한 거리 달리기', rewards: ['벚꽃 장신구'] }),
  c({ id: 'minimap', kind: 'record', name: '미니맵 그림 대회', status: 'later', period: '10월', distance: '자유',
      desc: '달린 길로 그림을 그려요. 출발·도착 가리기는 항상 켜져요.', how: '인증 그림을 올려 참가', rewards: ['인증 틀'] }),
  c({ id: 'brand-cup', kind: 'record', name: '브랜드 컵', status: 'later', period: '나중에 열릴 예정', distance: '미정',
      desc: '협찬사 이름이 붙는 대회예요(가상 협찬사). 앱 안 신청은 없어요.', how: '준비 중', rewards: ['브랜드 메달'], reviewing: ['실물·쿠폰'] }),
];
export const contestById = id => CONTESTS.find(x => x.id === id);

// 처음 설정 소개 장면
export const INTRO = [
  { title: '달린 만큼 자라요', body: '실제로 달린 기록으로 내 러너 캐릭터가 자라요. 앱을 열기만 해서는 자라지 않아요.' },
  { title: '오늘 달린 길을 자랑해요', body: '캐릭터가 오늘 달린 길을 지도 위에서 달려요. 그림이나 영상으로 저장해서 바로 공유할 수 있어요.' },
  { title: '키운 캐릭터로 겨뤄요', body: '장비로 꾸미고, 대결과 기록 대회에 나가요. 쉬는 날에도 벌은 없어요.' },
];
