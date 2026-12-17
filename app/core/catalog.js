import { MEDALS as ENGINE_MEDALS, MEDAL_SLOT as ENGINE_MEDAL_SLOT, COURSE_MASTER_WINS } from '../../engine/lib/medal.js';
import { PETS as ENGINE_PETS } from '../../engine/lib/pet.js';
import { LADDER_FRAMES } from '../copy/economy.js';
// 아이템·대회·상점의 견본 목록(앱에 들어 있는 고정 자료). 이용자가 가진 것은 store 'inventory'에 있다.
// 수치(bonus)는 캐릭터 대결에서만 반영된다. 상한은 게임 방의 engine.gearBonus가 정한다.
// art: app/assets/ 아래 경로(캐릭터 방이 채움). proto: 시제품 그림 이름(임시 대체, 없으면 글자 자리표시).
const ART = Object.fromEntries(['shoes-1','shoes-2','shoes-3','shoes-4','top-1','top-2','top-3','top-4','acc-headband','acc-sunglasses','acc-cap','acc-watch','medal-5k','medal-10k','medal-win','medal-100days','tattoo-wing','tattoo-wave','tattoo-mountain','tattoo-bolt','pet-dog','pet-cat','pet-bird'].map(i => [i, i])); // 그림 이름은 캐릭터 모듈(character.itemSrc)이 정한다. 그림체가 바뀌면 이 표만 본다
const it = (id, slot, name, grade, bonus, proto, how, extra = {}) =>
  ({ id, slot, name, grade, bonus, art: extra.art ?? (ART[id] ? `items/${ART[id]}.png` : null), proto, how, source: extra.source || 'run', paid: false, ...extra });

// 메달 아이템(엔진의 메달 표에서 만든다). art는 배지·메달 그림 폴더.
const COURSE_NAME = { 'river-5k': '강변 5km', 'hill-5k': '언덕 5km', 'final-hill-10k': '막판 언덕 10km' };
const medalItem = (id, name, bonus, how, art, extra = {}) => ({ id, slot: ENGINE_MEDAL_SLOT, name, grade: 0, bonus: { ...bonus }, art: `badges/${art}-s.webp`, proto: null, how, source: 'medal', paid: false, medal: true, contestMedal: true, ...extra });
export const MEDAL_ITEMS = [
  medalItem('medal-podium', ENGINE_MEDALS.podium.name, ENGINE_MEDALS.podium.bonus, '공식 경기에서 처음 3위 안', 'medal-first-podium', { kind: 'podium' }),
  medalItem('medal-win', ENGINE_MEDALS.win.name, ENGINE_MEDALS.win.bonus, '공식 경기에서 처음 1위', 'medal-first-win', { kind: 'win' }),
  ...Object.entries(ENGINE_MEDALS.course).map(([course, m]) => medalItem('medal-course-' + course, m.name, m.bonus, `${COURSE_NAME[course] ?? course} 공식 경기 1위 ${COURSE_MASTER_WINS}번`, 'medal-course-' + course, { kind: 'course', course })),
];

// 펫 아이템(엔진 표에서 만든다). tier = basic | special | rare, how = 만나는 조건(엔진 문장)
export const PET_ITEMS = ENGINE_PETS.map(entry => ({ id: entry.id, slot: 'pet', name: entry.name, grade: 1, bonus: {}, art: ART[entry.id] ? `items/${ART[entry.id]}.png` : null,
  proto: entry.kind === 'cat' ? 'pet-cat' : 'pet-dog', how: entry.how, source: 'pet', paid: false, pet: true, tier: entry.tier, kind: entry.kind }));

export const ITEMS = [
  // 성능 장비(B3 1-2, 3-2). 이름에는 등급 말을 넣지 않고 grade(0 입문·1 데일리·2 템포·3 레이스)를 따로 둔다. 코드 id는 그림 이름과 같아 그대로 둔다.
  // 아이템 하나는 능력치 하나만 올린다. 칸 몫 = 신발 0.5 · 의류 0.4 · 액세서리 0.3. 돈으로 파는 성능 장비는 없다.
  it('shoes-1', 'shoes', '기본 러닝화', 0, { tempo: 0.2 }, 'item-shoe-1', '처음 설정 선물', { source: 'start' }),
  it('shoes-2', 'shoes', '쿠션 러닝화', 1, { tempo: 0.3 }, 'item-shoe-2', '주간 목표 1·2·3번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('shoes-3', 'shoes', '반발 러닝화', 2, { sprint: 0.4 }, 'item-shoe-3', '주간 목표 4·6·8번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('shoes-4', 'shoes', '안정 러닝화', 2, { tempo: 0.4 }, 'item-shoe-4', '주간 목표 4·6·8번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('top-1', 'top', '기본 러닝 티', 0, { endurance: 0.1 }, 'item-top-1', '처음 설정 선물', { source: 'start' }),
  it('top-2', 'top', '통풍 러닝 티', 1, { endurance: 0.2 }, 'item-top-2', '주간 목표 1·2·3번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('top-3', 'top', '러닝 싱글렛', 2, { tempo: 0.3 }, 'item-top-3', '주간 목표 4·6·8번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('top-4', 'top', '롱런 싱글렛', 2, { endurance: 0.3 }, 'item-top-4', '주간 목표 4·6·8번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('acc-headband', 'accessory', '헤어밴드', 0, { cardio: 0.1 }, 'item-acc-band', '처음 설정 선물', { source: 'start' }),
  it('acc-cap', 'accessory', '러닝 캡', 1, { cardio: 0.15 }, 'item-acc-visor', '주간 목표 1·2·3번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('acc-sunglasses', 'accessory', '스포츠 선글라스', 1, { cardio: 0.15 }, 'item-acc-glasses', '주간 목표 1·2·3번째 달성 때 고르기', { source: 'weekly-goal' }),
  it('acc-watch', 'accessory', '러닝 시계', 2, { cardio: 0.2 }, 'item-acc-watch', '주간 목표 4·6·8번째 달성 때 고르기', { source: 'weekly-goal' }),
  // 배지(B3 4-2): 꾸준함 배지 칸(slot medal)·훈련량 배지 칸(slot tattoo). 성능은 늘 기록 전체로 다시 센 값을 따른다(core/badges.js).
  // 예전 id(medal-steady-*, medal-100days, tattoo-wave/wing/mountain)는 core/app.js migrateIds가 새 id로 옮긴다.
  it('badge-steady-1', 'medal', '꾸준함 배지 Ⅰ', 0, { tempo: 0.1 }, 'medal-5k', '달린 날 누적 12일', { source: 'badge', art: 'badges/badge-steady-1-s.webp', badge: true, unlock: { stampDays: 12 } }),
  it('badge-steady-2', 'medal', '꾸준함 배지 Ⅱ', 1, { tempo: 0.15 }, 'medal-10k', '달린 날 누적 40일', { source: 'badge', art: 'badges/badge-steady-2-s.webp', badge: true, unlock: { stampDays: 40 } }),
  it('badge-steady-3', 'medal', '100일 배지', 2, { tempo: 0.2 }, 'medal-100days', '달린 날 누적 100일', { source: 'badge', art: 'badges/badge-steady-3-s.webp', badge: true, unlock: { stampDays: 100 } }),
  it('badge-volume-1', 'tattoo', '훈련량 배지 Ⅰ', 0, { endurance: 0.1 }, 'tattoo-wave', '달려서 모은 땀방울 360', { source: 'badge', art: 'badges/badge-volume-1-s.webp', badge: true, hideable: true, unlock: { runSweat: 360 } }),
  it('badge-volume-2', 'tattoo', '훈련량 배지 Ⅱ', 1, { sprint: 0.15 }, 'tattoo-wing', '달려서 모은 땀방울 1,100', { source: 'badge', art: 'badges/badge-volume-2-s.webp', badge: true, hideable: true, unlock: { runSweat: 1100 } }),
  it('badge-volume-3', 'tattoo', '훈련량 배지 Ⅲ', 2, { legs: 0.2 }, 'tattoo-mountain', '달려서 모은 땀방울 3,000', { source: 'badge', art: 'badges/badge-volume-3-s.webp', badge: true, hideable: true, unlock: { runSweat: 3000 } }),
  // 기록 기념 표시(성능 0, B3 4-2): 첫 5km·10km는 배지 목록에 넣지 않고 그 기록에 붙는 기념으로만 남긴다
  it('medal-5k', 'medal', '첫 5km 기록 기념', 0, {}, 'medal-5k', '한 번에 5km 이상 달림', { source: 'keepsake', keepsake: true }),
  it('medal-10k', 'medal', '첫 10km 기록 기념', 0, {}, 'medal-10k', '한 번에 10km 이상 달림', { source: 'keepsake', keepsake: true }),
  // 메달(대회, 6차): 메달 칸(charm)에 하나만 낀다. 능력치는 엔진(engine/lib/medal.js)이 정한 값을 그대로 읽는다(여기에 숫자를 쓰지 않는다).
  // 얻는 것은 core/medals.js가 공식 경기 기록장에서 다시 센다(보관함에 넣지 않는다). 그림은 assets/badges/.
  ...MEDAL_ITEMS,
  // 펫(7차, A7): 엔진 PETS(기본 3·특별 6·희귀 4). 능력치는 core/app.js petItems가 엔진 petItem(등급·친해지는 단계·역할)으로 정한다. 그림은 character.petImageSrc.
  ...PET_ITEMS,
  it('pet-bird', 'pet', '작은 새', 1, {}, 'pet-bird', '(보관)', { source: 'start', hidden: true }),
  // 겉모습(수치 0, B3 1-4): 의류 세트는 outfit 슬롯, 신발·액세서리는 색 바꾸기(코드). 고른 값은 store 'appearance'.skin
  it('outfit-basic', 'outfit', '기본 러닝복', 0, {}, 'item-top-1', '처음 설정 선물', { source: 'start', color: '#6bb7ff', key: 'basic' }),
  it('outfit-dawn', 'outfit', '새벽 배색 러닝복', 0, {}, 'item-top-2', '땀방울 250', { source: 'shop', color: '#9cc3ee', sweat: 250, key: 'dawn' }),
  it('outfit-sunset', 'outfit', '노을 배색 러닝복', 0, {}, 'item-jacket', '땀방울 250', { source: 'shop', color: '#ee8a66', sweat: 250, key: 'sunset' }),
  it('outfit-winter', 'outfit', '밤길 배색 러닝복', 0, {}, 'item-top-4', '땀방울 250', { source: 'shop', color: '#2c3b66', sweat: 250, key: 'winter' }),
  it('outfit-river-mint', 'outfit', '강변 민트 배색 러닝복', 0, {}, null, '땀방울 250', { source: 'shop', color: '#8fd6c3', sweat: 250, key: 'river-mint' }),
  it('outfit-cherry-pink', 'outfit', '벚꽃 분홍 배색 러닝복', 0, {}, null, '기록 행사 보상(행사로만 받아요)', { source: 'event', secret: true, color: '#f3b9c4', key: 'cherry-pink' }),
  it('outfit-maple', 'outfit', '단풍 주황 배색 러닝복', 0, {}, null, '땀방울 250', { source: 'shop', color: '#e07b3c', sweat: 250, key: 'maple' }),
  it('outfit-dawn-slate', 'outfit', '새벽 회청 배색 러닝복', 0, {}, null, '기록 행사 보상(행사로만 받아요)', { source: 'event', secret: true, color: '#7d93a8', key: 'dawn-slate' }),
  it('outfit-forest', 'outfit', '숲길 초록 배색 러닝복', 0, {}, null, '기록 행사 보상(행사로만 받아요)', { source: 'event', secret: true, color: '#4f7a5a', key: 'forest' }),
  // ↑ 2026-12-08 design/A16 사용자 결정 3: 벚꽃 분홍·새벽 회청·숲길 초록 세 벌은 기록 행사 전용(source 'event'). 상점 목록에서 뺐다(A11 "한 옷에는 한 길").
  //   선물함(core/inbox.js)으로만 들어오고, 가졌을 때만 보인다(secret). 원격 행사 목록이 줄 수 있는 것은 source 'event'인 아이템뿐이다(eventRewardOk).
  it('outfit-city-mono', 'outfit', '도심 흑백 배색 러닝복', 0, {}, null, '땀방울 250', { source: 'shop', color: '#2b2b2e', sweat: 250, key: 'city-mono' }),
  // 첫 모양 옷(2026-11-24 사용자 결정, research/52 7장): 그림이 따로 있는 기본 남색 한 벌을 첫날 무료로 준다(처음 설정 선물 STARTER_IDS, 기존 이용자는 core/app.js migrateJacketGift가 다음 실행 때 준다).
  //   같은 칸(옷)이라 배색 러닝복과 둘 중 하나만 입는다. 팔지 않는다(상점 값 없음). 다른 배색은 재킷 옷 지도가 오면 상품으로 더한다(tint.js OUTFIT_PALETTES.jacket).
  it('outfit-jacket', 'outfit', '높은 깃 러닝 재킷', 0, {}, null, '처음 설정 선물', { source: 'start', color: '#27324f', key: 'jacket', shape: true }),
  // 달려서 받는 한 벌 옷 둘(2026-11-24 5차, 사용자 결정). 능력치 0, 팔지 않는다(상점 값 없음). 같은 칸(옷)이라 배색 러닝복·재킷과 둘 중 하나만 입는다.
  //   레이스 킷: 4단계에 처음 닿으면 받는다(이미 4단계 이상이면 다음 실행 때, core/milestones.js). 하프집: 첫 주간 목표를 채우면 받는다(정해서 줌, 무작위 아님).
  it('outfit-race', 'outfit', '레이스 킷', 0, {}, null, '7단계에 처음 오르면 받아요', { source: 'milestone', color: '#2a55c4', key: 'race', shape: true, unlock: { stage: 7 } }),
  // 레이스 킷 기념색(2026-12-14 사용자 결정): 8단계에 처음 오르면 받는다(7단계 레이스 킷 → 8단계 기념색 → 9단계 레이스 패치). 팔지 않는다, 능력치 0.
  //   그림을 따로 두지 않고 레이스 킷 그림을 금빛으로 칠한다(tint.js OUTFIT_PALETTES['race-gold']). 옷 카드에서는 레이스 킷 카드의 두 번째 색으로 보인다(group).
  //   이미 8단계 이상인 이용자는 다음 실행 때 받는다(core/app.js settleOnStart → milestones.grant).
  it('tint-race-gold', 'outfit', '금빛 레이스 킷', 0, {}, null, '8단계에 처음 오르면 받아요', { source: 'milestone', color: '#d4a62a', key: 'race-gold', group: 'race', shape: true, iconBase: 'outfit-race', unlock: { stage: 8 } }),
  it('outfit-halfzip', 'outfit', '넥워머 하프집', 0, {}, null, '첫 주간 목표를 채우면 받아요', { source: 'milestone', color: '#7a2a3a', key: 'halfzip', shape: true, unlock: { weekGoal: 1 } }),
  // 출시 새 옷 3벌(2026-11-26 사용자 결정, design/A11 "한 옷에는 한 길"). 능력치 0. 옷 하나에 얻는 길은 하나뿐이다.
  //   겨울 아이보리·올블랙: 돈으로만 사는 완성 코디 세트(옷 + 맞춘 신발·밑창·양말 색 + 머리 소품, SETS). 결제는 아직 없다(값표를 누르면 "곧 열려요", core/trial-stats.js가 센다).
  //   차콜 세이지: 땀방울 400으로만. 신발·밑창·양말 색은 옷에 맞춘 코디로 함께 입혀진다(character/coordi.js).
  it('outfit-winter-ivory', 'outfit', '겨울 아이보리', 0, {}, null, '완성 코디 세트로만 열려요', { source: 'set', set: 'set-winter-ivory', color: '#f0d9c3', key: 'winter-ivory', shape: true }),
  it('outfit-all-black', 'outfit', '올블랙', 0, {}, null, '완성 코디 세트로만 열려요', { source: 'set', set: 'set-all-black', color: '#2a292c', key: 'all-black', shape: true }),
  it('outfit-charcoal-sage', 'outfit', '차콜 세이지', 0, {}, null, '땀방울 400', { source: 'shop', color: '#4c4a4c', key: 'charcoal-sage', shape: true, sweat: 400 }),
  // 머리 소품(2026-11-26 코디, 덧그림 assets/character/headwear/). slot 'skinHead', look = 덧그림 이름. 비니·검정 캡은 세트에만 들어 있고, 크림 캡은 땀방울 200.
  it('head-beanie-ivory', 'skinHead', '아이보리 러닝 비니', 0, {}, null, '겨울 아이보리 세트에 들어 있어요', { source: 'set', set: 'set-winter-ivory', look: 'beanie-ivory', lookSlot: 'head', color: '#efe6d6' }),
  it('head-cap-black', 'skinHead', '검정 러닝 캡', 0, {}, null, '올블랙 세트에 들어 있어요', { source: 'set', set: 'set-all-black', look: 'cap-black', lookSlot: 'head', color: '#2b2b2e' }),
  it('head-cap-cream', 'skinHead', '크림 러닝 캡', 0, {}, null, '땀방울 200', { source: 'shop', look: 'cap-cream', lookSlot: 'head', color: '#efe3c8', sweat: 200 }),
  // 양말 색(2026-11-26 코디, 땀방울 100). 양말 지도가 있는 옷에서만 보인다(긴 바지가 덮으면 안 보임, 옛 옷 4벌은 아직 지도가 없다).
  it('socks-navy', 'skinSocks', '남색 양말', 0, {}, null, '땀방울 100', { source: 'shop', color: '#2b3463', sweat: 100, lookSlot: 'socks' }),
  it('socks-charcoal', 'skinSocks', '차콜 양말', 0, {}, null, '땀방울 100', { source: 'shop', color: '#4c4a4c', sweat: 100, lookSlot: 'socks' }),
  it('socks-sage', 'skinSocks', '세이지 양말', 0, {}, null, '땀방울 100', { source: 'shop', color: '#7d9870', sweat: 100, lookSlot: 'socks' }),
  // 가슴 패치 7종(2026-11-24 밤샘 그림, 겉모습·능력치 0). 번호표와 가슴의 같은 자리에 하나만 단다(appearance.patch / bib). slot 'patch'.
  //   완주 패치 3: 한 번에 5km·10km·하프 이상 달린 기록이 있으면 받는다(B3 4-2 기록 기념과 같은 규칙, core/milestones.js). 달리기로만 얻고 팔지 않는다.
  //   크루 패치 3: 땀방울 상점(소품 값 150). 레이스 패치(옛 이름 레이스 기념 패치, 2026-12-14 줄임. id 그대로): 5단계 첫 달성 때 영구로 받는다(research/52 4장, 팔지 않는다).
  it('patch-finish-5k', 'patch', '5km 완주 패치', 0, {}, null, '한 번에 5km 이상 달림', { source: 'milestone', patch: true, unlock: { longestM: 5000 } }),
  it('patch-finish-10k', 'patch', '10km 완주 패치', 0, {}, null, '한 번에 10km 이상 달림', { source: 'milestone', patch: true, unlock: { longestM: 10000 } }),
  it('patch-finish-half', 'patch', '하프 완주 패치', 0, {}, null, '한 번에 21.1km 이상 달림', { source: 'milestone', patch: true, unlock: { longestM: 21097 } }),
  it('patch-race-day', 'patch', '레이스 패치', 0, {}, null, '9단계에 처음 오르면 받아요', { source: 'milestone', patch: true, unlock: { stage: 9 } }),
  it('patch-crew-wave', 'patch', '물결 크루 패치', 0, {}, null, '땀방울 150', { source: 'shop', patch: true, sweat: 150 }),
  it('patch-crew-mountain', 'patch', '산길 크루 패치', 0, {}, null, '땀방울 150', { source: 'shop', patch: true, sweat: 150 }),
  it('patch-crew-bolt', 'patch', '러닝화 크루 패치', 0, {}, null, '땀방울 150', { source: 'shop', patch: true, sweat: 150 }),
  // 테스터 기념 패치(2026-12-07, core/tester.js): 비공개 시험 판을 열면 받는다. 능력치 0, 팔지 않는다, 배지 수집에 세지 않는다. 가졌을 때만 보인다(secret)
  it('patch-first-test', 'patch', '첫 시험 패치', 0, {}, null, '비공개 시험에 함께한 기념', { source: 'tester', patch: true, secret: true }),
  it('skin-shoes-white', 'skinShoes', '흰 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#f4f4f4', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-neon', 'skinShoes', '형광 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#c6ff3d', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-black', 'skinShoes', '검정 신발', 0, {}, 'item-shoe-1', '땀방울 150', { source: 'shop', color: '#2b2b33', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-lavender', 'skinShoes', '라벤더 신발', 0, {}, null, '땀방울 150', { source: 'shop', color: '#b9a7d9', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-olive', 'skinShoes', '올리브 신발', 0, {}, null, '땀방울 150', { source: 'shop', color: '#7b8a5a', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-clay', 'skinShoes', '클레이 신발', 0, {}, null, '땀방울 150', { source: 'shop', color: '#c4553a', sweat: 150, lookSlot: 'shoes' }),
  it('skin-shoes-stone', 'skinShoes', '돌빛 신발', 0, {}, null, '땀방울 150', { source: 'shop', color: '#8a98a8', sweat: 150, lookSlot: 'shoes' }),
  it('skin-acc-red', 'skinAccessory', '빨강 액세서리', 0, {}, 'item-acc-visor', '땀방울 100', { source: 'shop', color: '#e8453c', sweat: 100, lookSlot: 'accessory' }),
  it('pet-bandana-red', 'petWear', '빨간 반다나', 0, {}, 'pet-dog', '땀방울 100', { source: 'shop', sweat: 100, wear: 'bandana-red', color: '#e8453c' }),
  it('pet-bandana-yellow', 'petWear', '노란 반다나', 0, {}, 'pet-dog', '땀방울 100', { source: 'shop', sweat: 100, wear: 'bandana-yellow', color: '#f5c518' }),
  // 2차 펫 꾸미기: 러닝 조끼(땀방울 150), 단짝 반다나(숨은 배지 hidden-pet-30 보상, 한정). 둘 다 능력치 0
  it('pet-vest', 'petWear', '러닝 조끼', 0, {}, 'pet-dog', '땀방울 150', { source: 'shop', sweat: 150, wear: 'vest', phase: 2 }),
  it('pet-bandana-buddy', 'petWear', '단짝 반다나', 0, {}, 'pet-dog', '숨은 배지 보상(한정)', { source: 'badge', wear: 'bandana-buddy', phase: 2, secret: true, color: '#8e6bd8' }),
  // 2차 한정 겉모습(숨은 배지 보상, 능력치 0, 팔지 않는다). look = 머리 덧그림 이름(옛 조립 그림 값, 지금은 그리지 않음). 손목 밴드는 몸에 그리지 않고 기념 목록에만 둔다.
  it('acc-dawn-cap', 'skinAccessory', '새벽빛 러닝 캡', 0, {}, 'item-acc-visor', '숨은 배지 "해가 뜬 뒤의 길" 보상(한정)', { source: 'badge', lookSlot: 'accessory', look: 'cap-dawn', phase: 2, secret: true }),
  it('acc-newyear-band', 'skinAccessory', '새해 머리띠', 0, {}, 'item-acc-band', '숨은 배지 "새해 첫 발" 보상(한정)', { source: 'badge', lookSlot: 'accessory', look: 'headband-newyear', phase: 2, secret: true }),
  it('acc-seven-band', 'keepsake', '일곱 요일 손목 밴드', 0, {}, 'item-acc-watch', '숨은 배지 "일주일을 한 바퀴" 보상(한정)', { source: 'badge', keepsake: true, phase: 2, secret: true }),
  it('frame-dawn', 'frame', '새벽빛 인증 틀', 0, {}, null, '숨은 배지 "열 장의 길" 보상(한정)', { source: 'badge', phase: 2, secret: true }),
  // 테스터 기념(2026-12-07, core/tester.js): 서로 다른 날 인증 2번 저장(12-08 5번→2번). 능력치 0, 팔지 않는다, 배지 수집에 세지 않는다. 시험용 판에서만 새로 준다
  it('frame-first-test', 'frame', '첫 시험 틀', 0, {}, null, '테스터 기념: 서로 다른 날 인증 2번 저장(도심 흑백 배색 러닝복과 함께)', { source: 'tester', secret: true }),
  // 점검 사과 등 "모두에게 드리는 선물"용 고마움 틀(2026-12-08, A16 본기지 판단 4): 행사 전용, 능력치 0. 그림 파일 없이 코드로 그린다(run/lib/skins.js)
  it('frame-thanks', 'frame', '고마움 틀', 0, {}, null, '모두에게 드리는 선물(행사로만 받아요)', { source: 'event', secret: true }),
  // 주간 목표 사다리 기념 틀(2026-12-13 경제 정리 2차): 12·16·20번째 달성에서 고른 종류를 이미 그 품질 이상으로 가졌을 때 장비 대신 받는다.
  //   능력치 0, 팔지 않는다, 가졌을 때만 보인다(secret). 그림 파일 없이 코드로 그린다(run/lib/skins.js)
  it('frame-goal-12', 'frame', LADDER_FRAMES['frame-goal-12'].name, 0, {}, null, LADDER_FRAMES['frame-goal-12'].how, { source: 'goal-ladder', secret: true }),
  it('frame-goal-16', 'frame', LADDER_FRAMES['frame-goal-16'].name, 0, {}, null, LADDER_FRAMES['frame-goal-16'].how, { source: 'goal-ladder', secret: true }),
  it('frame-goal-20', 'frame', LADDER_FRAMES['frame-goal-20'].name, 0, {}, null, LADDER_FRAMES['frame-goal-20'].how, { source: 'goal-ladder', secret: true }),
  it('skin-acc-blue', 'skinAccessory', '파랑 액세서리', 0, {}, 'item-acc-visor', '땀방울 100', { source: 'shop', color: '#3b82f6', sweat: 100, lookSlot: 'accessory' }),
  // 완주 선물의 겉모습 조각(개발 5차 라, A5 3-1). 능력치 0, 팔지 않는다(상점 목록에 없음). rarity: 'basic' 80% · 'rare' 20%(엔진이 정함).
  // 어떤 조각인지는 core/gift-grant.js가 이용자 번호·날짜로 정한다(가지지 않은 것 가운데서).
  it('gift-shoes-sky', 'skinShoes', '하늘색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#8fd3ff', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-coral', 'skinShoes', '산호색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#ff8f7a', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-sand', 'skinShoes', '모래색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#e3c99a', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-acc-mint', 'skinAccessory', '민트 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#5fd3b0', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-lemon', 'skinAccessory', '레몬 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#f5d94a', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-plum', 'skinAccessory', '자두색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#9b5fc0', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-shoes-dawn', 'skinShoes', '새벽노을 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#ff9e6b', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-night', 'skinShoes', '밤하늘 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#2c3e8f', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-acc-gold', 'skinAccessory', '금빛 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#d4a62a', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-aurora', 'skinAccessory', '오로라 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#3fc9c0', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  // 2026-12-12 경제 정리 1차: 겹친 장비가 땀방울로 바뀌는 일이 잦아져 조각을 10개에서 24개로 늘렸다(색 값만, 새 그림 없음). 실제 브랜드의 대표 배색은 피했다(원칙 12).
  it('gift-shoes-lime', 'skinShoes', '연두색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#a8d672', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-mist', 'skinShoes', '안개색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#c9d3db', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-peach', 'skinShoes', '복숭아색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#ffc2a1', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-sea', 'skinShoes', '바다색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#3a8fb7', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-mustard', 'skinShoes', '겨자색 신발', 0, {}, 'item-shoe-1', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#d6a73a', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-acc-sky', 'skinAccessory', '하늘색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#7ec8f0', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-coral', 'skinAccessory', '산호색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#ff8f7a', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-forest', 'skinAccessory', '숲색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#3f8f5a', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-mist', 'skinAccessory', '안개색 액세서리', 0, {}, 'item-acc-visor', '완주 선물', { source: 'gift', secret: true, rarity: 'basic', color: '#b8c2cc', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-shoes-petal', 'skinShoes', '꽃잎 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#f6b6c8', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-silver', 'skinShoes', '은빛 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#c0c7d0', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-shoes-maple', 'skinShoes', '단풍 신발', 0, {}, 'item-shoe-1', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#d9542b', lookSlot: 'shoes', iconBase: 'skin-shoes-white' }),
  it('gift-acc-starlight', 'skinAccessory', '별빛 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#4a5bd1', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
  it('gift-acc-sunset', 'skinAccessory', '노을 액세서리', 0, {}, 'item-acc-visor', '완주 선물(희귀)', { source: 'gift', secret: true, rarity: 'rare', color: '#ff9e6b', lookSlot: 'accessory', iconBase: 'skin-acc-red' }),
];
/** 완주 선물로 새로 나오는 겉모습 조각.
 * 액세서리 조각(gift-acc-*)은 입어도 캐릭터 그림에 색이 안 나와서(액세서리 색을 그리는 그림이 없다) 그림이 생길 때까지 목록에서 뺀다
 * (2026-12-17 대표 결정 ㉲). 이미 받은 조각은 보관함에 그대로 남는다. 그림이 생기면 이 거르기만 지운다. */
export const GIFT_LOOK_SLOTS_DRAWN = Object.freeze(['shoes']);
export const GIFT_LOOKS = ITEMS.filter(i => i.source === 'gift' && GIFT_LOOK_SLOTS_DRAWN.includes(i.lookSlot));
/** 캐릭터 그림이 색을 그려 주는 겉모습 칸(신발·양말은 색 칠하기, 머리 소품은 `look` 그림).
 * 액세서리 칸은 아직 그림이 없다. 그림이 생기면 여기에 'accessory'를 더하면 상점에 다시 나온다(2026-12-17 후속). */
export const LOOK_SLOTS_DRAWN = Object.freeze(['shoes', 'socks', 'head']);
/** 입었을 때 캐릭터 그림에 보이는가. 겉모습 칸이 없는 상품(인증 틀·펫 꾸미기 등)은 늘 참 */
export function lookDrawn(id) {
  const item = ITEMS.find(i => i.id === id);
  return !item?.lookSlot || LOOK_SLOTS_DRAWN.includes(item.lookSlot) || Boolean(item.look);
}
/** 완주 선물 장비의 그림·이름 바탕: 같은 칸·같은 등급에서 같은 능력치의 장비 → 같은 칸·등급 → 같은 칸의 입문 장비 */
export function giftGearTemplate(slot, grade, stat) {
  const gear = ITEMS.filter(i => i.slot === slot && !i.badge && !i.keepsake && i.source !== 'gift');
  return gear.find(i => i.grade === grade && i.bonus?.[stat] !== undefined) || gear.find(i => i.grade === grade) || gear.find(i => i.grade === 0) || null;
}
export const itemById = id => ITEMS.find(i => i.id === id);

// 처음 설정 직후 받는 것(시작 지급)
export const STARTER_IDS = ['shoes-1', 'top-1', 'acc-headband', 'outfit-basic', 'outfit-jacket']; // 펫은 처음 설정이 아니라 첫 주 만남에서 고른다(7차)
/** 펫 이름(품종): 엔진 표의 이름 그대로 */
export const petLabel = item => item?.name ?? '펫';
/** 2차 전용(phase: 2)이거나 숨겨진 보상(secret)을 목록에서 걸러 낸다: 2차가 꺼져 있으면 2차 것은 안 보이고, 보상은 가졌을 때만 보인다 */
export const visibleItem = (item, phase2, owned = false) => !(item.phase === 2 && !phase2) && !(item.secret && !owned);

/**
 * 완성 코디 세트(2026-11-26): 돈으로만 산다. items = 받는 아이템(옷 + 머리 소품). 신발·밑창·양말 색은 옷에 맞춘 코디로 함께 입혀진다(character/coordi.js).
 * price는 가설(6,600원, A11 2장). soon: 결제가 아직 없다(값표를 누르면 "곧 열려요"). 구성품이 어떤 인물·단계·자세에서 빠지면 팔지 않는다(A11 규칙 6).
 */
export const SETS = [
  { id: 'set-winter-ivory', name: '겨울 아이보리 세트', outfit: 'outfit-winter-ivory', items: ['outfit-winter-ivory', 'head-beanie-ivory'], price: 6600, soon: true },
  { id: 'set-all-black', name: '올블랙 세트', outfit: 'outfit-all-black', items: ['outfit-all-black', 'head-cap-black'], price: 6600, soon: true },
];
export const setById = id => SETS.find(set => set.id === id);
function SETS_LIST() { return SETS.map(set => ({ id: set.id, name: set.name, price: set.price, cat: '세트', set: true, later: set.soon })); }

// 상점. 돈으로 사는 것은 외형 중심이고 확정 상품이다. 결제는 아직 "준비 중"이다. 땀방울(달려서 모음)로 사는 것도 있다.
export const SHOP = {
  notSold: ['능력치', '성장 속도', '성장 한도 늘리기', '능력치가 붙은 장비(모든 등급)', '배지·펫의 능력치', '땀방울·재료', '한정 스킨', '뽑기 상품', '대결 횟수·결과'],
  // 새 배색 6종 가운데 처음 상점에 여는 것은 강변 민트·도심 흑백·단풍 주황 3종(2026-11-24 사용자 결정). 벚꽃 분홍은 벚꽃 주간 보상으로 남겨 두고(이벤트 기능 전까지 닫음), 새벽 회청·숲길 초록은 다음 차례(hidden: true = 상점 목록에서 감춤, 카탈로그에는 남김). 2026-12-08: 세 벌은 행사 전용으로 옮기고 이 목록에서 뺐다(A16).
  // 돈으로 사는 것은 완성 코디 세트뿐이다(2026-11-26 사용자 결정, A11 2장). 한 번 사면 계속 가진다. 결제는 아직 없어 값표를 누르면 "곧 열려요"만 보인다.
  //   능력치가 붙은 장비·색만 바꾼 옷(배색)·땀방울로 파는 것은 돈으로 팔지 않는다(한 아이템에 값은 하나).
  money: SETS_LIST(),
  // 땀방울 상점(B2 4-2, 2026-11-26 A11 값): 낱개 옷 400, 배색 250, 머리 소품 200, 신발 색 150, 양말 색 100, 인증 틀 100, 지도 테마 200. 보유 상한 1,500(2026-12-12, 옛 800)
  sweat: [
    { id: 'outfit-dawn', name: '새벽 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-sunset', name: '노을 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-winter', name: '밤길 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-river-mint', name: '강변 민트 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-maple', name: '단풍 주황 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-city-mono', name: '도심 흑백 배색 러닝복', price: 250, cat: '러닝복' },
    { id: 'outfit-charcoal-sage', name: '차콜 세이지', price: 400, cat: '러닝복' },
    { id: 'head-cap-cream', name: '크림 러닝 캡', price: 200, cat: '소품' },
    // 양말 색 3종은 감춘다(2026-11-26 본기지: 양말이 보이는 그림이 적어 사도 안 보일 수 있다. 카탈로그에는 남김)
    { id: 'socks-navy', name: '남색 양말', price: 100, cat: '소품', hidden: true },
    { id: 'socks-charcoal', name: '차콜 양말', price: 100, cat: '소품', hidden: true },
    { id: 'socks-sage', name: '세이지 양말', price: 100, cat: '소품', hidden: true },
    { id: 'frame-cloud', name: '인증 카드 테두리 · 구름', price: 100, cat: '꾸미기' },
    { id: 'frame-cherry-s', name: '인증 카드 테두리 · 벚꽃', price: 100, cat: '꾸미기' },
    { id: 'frame-night-river', name: '인증 카드 테두리 · 강변 야경', price: 100, cat: '꾸미기' },
    { id: 'frame-first-snow', name: '인증 카드 테두리 · 첫눈', price: 100, cat: '꾸미기' },
    { id: 'frame-autumn-leaves', name: '인증 카드 테두리 · 단풍', price: 100, cat: '꾸미기' },
    { id: 'frame-night-s', name: '훈련 지도 · 야경', price: 200, cat: '꾸미기' },
    { id: 'frame-map-dawn', name: '훈련 지도 · 새벽', price: 200, cat: '꾸미기' },
    { id: 'frame-map-sunset', name: '훈련 지도 · 노을', price: 200, cat: '꾸미기' },
    { id: 'frame-map-snow', name: '훈련 지도 · 눈길', price: 200, cat: '꾸미기' },
    { id: 'frame-map-diorama', name: '훈련 지도 · 미니어처 마을', price: 200, cat: '꾸미기' },   // 2026-12-11 사용자 결정: 지도 그림 방식 '미니어처 마을'(겉모습만, 능력치 0, 돈으로 팔지 않음). 앱 기본 지도는 그대로
    { id: 'patch-crew-wave', name: '물결 크루 패치', price: 150, cat: '패치' },
    { id: 'patch-crew-mountain', name: '산길 크루 패치', price: 150, cat: '패치' },
    { id: 'patch-crew-bolt', name: '러닝화 크루 패치', price: 150, cat: '패치' },
    { id: 'skin-shoes-white', name: '흰 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-neon', name: '형광 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-black', name: '검정 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-lavender', name: '라벤더 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-olive', name: '올리브 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-clay', name: '클레이 신발', price: 150, cat: '스킨' },
    { id: 'skin-shoes-stone', name: '돌빛 신발', price: 150, cat: '스킨' },
    { id: 'skin-acc-red', name: '빨강 액세서리', price: 100, cat: '스킨', later: true },   // 2026-11-23: 전신 그림에 머리 액세서리가 아직 안 보여 '입는 상품'에서 잠시 내림(research/50)
    { id: 'skin-acc-blue', name: '파랑 액세서리', price: 100, cat: '스킨', later: true },
    { id: 'pet-bandana-red', name: '펫 빨간 반다나', price: 100, cat: '펫 꾸미기' },
    { id: 'pet-bandana-yellow', name: '펫 노란 반다나', price: 100, cat: '펫 꾸미기' },
    { id: 'pet-vest', name: '펫 러닝 조끼', price: 150, cat: '펫 꾸미기', phase: 2 },
  ],
  performance: { name: '장비', note: '능력치가 붙은 장비는 달리기로만 받아요.' },
  later: ['펫 러닝 조끼', '시즌 패스', '편의 기능'],
};

/** 아직 없는 아이템을 어떻게 얻는지(2026-11-24 6차, 11-26 set 더함): set 완성 코디 세트로만 · shop 상점에서 산다 · soon 상점에 곧 열린다 · closed 지금 얻을 길이 없다(목록에서 감춘다) · earn 달려서 받는다(how를 보여 준다) */
export function acquireOf(item) {
  if (item.source === 'event') return { kind: 'event', how: item.how };   // 기록 행사·모두에게 선물로만(선물함). 상점 길이 없다(2026-12-08 A16)
  if (item.set) { const set = setById(item.set); return { kind: 'set', set, how: item.how }; }   // 완성 코디 세트로만(돈, 결제 준비 중)
  const products = [...SHOP.money, ...SHOP.sweat].filter(p => p.id === item.id);
  if (products.length || item.source === 'shop') {
    if (!products.length || products.every(p => p.hidden)) return { kind: 'closed' };
    if (!lookDrawn(item.id)) return { kind: 'closed' };   // 입어도 그림에 안 보이는 겉모습(액세서리 색)은 그림이 생길 때까지 감춘다(2026-12-17 후속)
    if (products.every(p => p.later || p.hidden)) return { kind: 'soon' };
    return { kind: 'shop' };
  }
  return { kind: 'earn', how: item.how };
}

/**
 * 원격·앱 안 행사가 보상으로 줄 수 있는 아이템인가(design/A16 3-3의 3·4). 받을 때(core/inbox.js claim)에도 다시 본다.
 * 카탈로그에 있고 성능 0이라는 것만으로는 부족하다: source 'event'(행사 전용 허용 목록)이고, 돈·상점·세트 목록 어디에도 없어야 한다.
 */
export function eventRewardOk(id) {
  const item = itemById(id);
  if (!item || item.source !== 'event' || item.paid || item.set) return false;
  if (item.bonus && Object.keys(item.bonus).length) return false;
  if ([...SHOP.money, ...SHOP.sweat].some(p => p.id === id)) return false;
  return !SETS.some(set => set.items.includes(id));
}
/** 행사 보상 허용 목록(앱에 그림이 들어 있는 성능 0 행사 전용 아이템) */
export const EVENT_REWARDS = () => ITEMS.filter(item => eventRewardOk(item.id)).map(item => item.id);

// 대회: 두 종류만 있다. battle = 캐릭터 대결, record = 기록 대회. 합산 대회는 없다.
// status: open 지금 가능 / soon 곧 열림 / later 나중에 열 예정
// reviewing: 실물·쿠폰·상금은 "검토 중" 표시만 한다(확정 아님).
const c = (o) => ({ status: 'soon', reviewing: [], rewards: [], gear: false, ...o });
export const CONTESTS = [
  c({ id: 'daily', kind: 'battle', name: '오늘의 대결', when: '언제든 · 하루 공식 경기 3번', status: 'open',
      desc: '매일 열려요. 능력치와 장비로 겨뤄요.', rewards: ['한 주 첫 공식 대결 세 판에 땀방울 5씩'], who: '누구나' }),   // 보상 글: 2026-12-12 경제 정리 1차(주 15). 예전 "1위 10 · 2위 8…"은 안 쓴다
  c({ id: 'rookie', kind: 'battle', name: '신인전', when: '언제든', status: 'soon',
      desc: '시작 8주 안의 러너끼리 겨뤄요.', rewards: ['신인 칭호(기념)'], who: '시작 8주 이내' }),
  c({ id: 'start-cup', kind: 'battle', name: '스타트 컵', when: '다음 업데이트', status: 'soon',
      desc: '처음 나가기 좋은 컵이에요. ' + '능력치와 장비로 겨뤄요.', rewards: ['메달(첫 우승)', '칭호'], who: '누구나' }),
  c({ id: 'weekly-league', kind: 'battle', name: '주간 리그', when: '매주', status: 'soon',
      desc: '한 주 동안 같은 리그 러너들과 겨뤄요.', rewards: ['리그 칭호'], who: '누구나' }),
  c({ id: 'hill-cup', kind: 'battle', name: '언덕왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '오르막이 많은 가상 코스예요. 각력이 빛나요.', rewards: ['언덕 메달'], who: '누구나' }),
  c({ id: 'long-cup', kind: 'battle', name: '장거리왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '긴 가상 코스예요. 지구력이 빛나요.', rewards: ['장거리 메달'], who: '누구나' }),
  c({ id: 'comeback', kind: 'battle', name: '복귀전', when: '언제든', status: 'soon',
      desc: '오랜만에 돌아온 러너끼리 겨뤄요.', rewards: ['복귀 칭호(기념)'], who: '오랜만에 돌아온 러너' }),
  c({ id: 'pet-cup', kind: 'battle', name: '펫 동행 대회', when: '5월', status: 'later', gear: true,
      desc: '펫과 함께 나가는 대결이에요.', rewards: ['펫 꾸미기 아이템'], who: '누구나' }),
  c({ id: 'friend', kind: 'battle', name: '친구 러너 친선전', when: '언제든', status: 'open',
      desc: '친구의 러너 코드를 받아 내 폰에서 연습으로 겨뤄요. 보상은 없어요.', rewards: [], who: '친구' }),
  // 기록 대회: 실제로 달린 기록으로 참가한다. 직접 입력한 기록은 쓰지 않는다.
  c({ id: 'grandprix', kind: 'record', name: '월간 그랑프리 5km·10km', status: 'soon', period: '매월 마지막 주말', distance: '5km 또는 10km',
      desc: '주말 안에 각자 달려서 기록을 내요. 나이·성별 보정표를 공개해요.',
      how: '앱에서 참가 신청 → 기간 안에 직접 달리기 → 달린 기록이 자동으로 올라가요',
      rewards: ['완주 메달', '순위 칭호'], reviewing: ['순위 상품'] }),
  c({ id: 'town', kind: 'record', name: '동네 대회', status: 'later', period: '4주 누적', distance: '구 안에서 달린 거리',
      desc: '내가 사는 구에서 달린 거리를 모아요. 구는 달린 길로 확인해요.', how: '달린 길로 구를 확인해요(달린 길은 이 기기에만 있어요)',
      rewards: ['동네 메달'], reviewing: ['동네 가게 쿠폰'] }),
  c({ id: 'base', kind: 'record', name: '거점 대회', status: 'later', period: '수시', distance: '거점 주변 코스',
      desc: '러닝숍·카페 같은 거점 주변을 달려요. 달린 길 없이도 참가할 수 있어요.', how: '거점에서 받은 QR로 참가',
      rewards: ['거점 메달'], reviewing: ['가게 혜택'] }),
  c({ id: 'sunrise', kind: 'record', name: '해맞이 첫 달리기', status: 'later', period: '1월 1~3일', distance: '한 번 달리면 완주',
      desc: '새해 첫 달리기를 인증해요.', how: '기간 안에 한 번 달리기', rewards: ['해맞이 메달'] }),
  c({ id: 'cherry', kind: 'record', name: '벚꽃 완주', status: 'later', period: '4월 2주', distance: '정한 거리 완주',
      desc: '봄에 열리는 완주 행사예요.', how: '기간 안에 정한 거리 달리기', rewards: ['벚꽃 장신구'] }),
  c({ id: 'minimap', kind: 'record', name: '미니맵 그림 대회', status: 'later', period: '10월', distance: '자유',
      desc: '달린 길로 그림을 그려요. 출발·도착 가리기는 항상 켜져요.', how: '인증 이미지를 올려 참가', rewards: ['인증 틀'] }),
  c({ id: 'brand-cup', kind: 'record', name: '브랜드 컵', status: 'later', period: '나중에 열릴 예정', distance: '미정',
      desc: '협찬사 이름이 붙는 대회예요(가상).', how: '열리면 이곳에서 알려요', rewards: ['브랜드 메달'], reviewing: ['실물·쿠폰'] }),
];
export const contestById = id => CONTESTS.find(x => x.id === id);

// 처음 설정 소개 장면
export { INTRO } from '../copy/ko.js'; // 소개 3장 문장은 app/copy/ko.js
