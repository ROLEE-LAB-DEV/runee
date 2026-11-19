// 아이템·대회·상점의 견본 목록(앱에 들어 있는 고정 자료). 이용자가 가진 것은 store 'inventory'에 있다.
// 수치(bonus)는 캐릭터 대결에서만 반영된다. 상한은 게임 방의 engine.gearBonus가 정한다.
// art: app/assets/ 아래 경로(캐릭터 방이 채움). proto: 시제품 그림 이름(임시 대체, 없으면 글자 자리표시).
const ART = Object.fromEntries(['shoes-1','shoes-2','shoes-3','shoes-4','top-1','top-2','top-3','top-4','acc-headband','acc-sunglasses','acc-cap','acc-watch','medal-5k','medal-10k','medal-win','medal-100days','tattoo-wing','tattoo-wave','tattoo-mountain','tattoo-bolt','pet-dog','pet-cat','pet-bird'].map(i => [i, i])); // 그림 이름은 캐릭터 모듈(character.itemSrc)이 정한다. 그림체가 바뀌면 이 표만 본다
const it = (id, slot, name, grade, bonus, proto, how, extra = {}) =>
  ({ id, slot, name, grade, bonus, art: ART[id] ? `items/${ART[id]}.png` : null, proto, how, source: extra.source || 'run', paid: false, ...extra });

export const ITEMS = [
  // 장비(B2 3-1): 아이템 하나는 능력치 하나만 올린다. 몫 = 신발 0.5 · 의류 0.4 · 액세서리 0.3
  it('shoes-1', 'shoes', '기본 러닝화', 0, { tempo: 0.2 }, 'item-shoe-1', '처음 지급', { source: 'start' }),
  it('shoes-2', 'shoes', '새벽 러닝화', 1, { tempo: 0.3 }, 'item-shoe-2', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('shoes-3', 'shoes', '노을 러닝화', 2, { sprint: 0.4 }, 'item-shoe-3', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('shoes-4', 'shoes', '물빛 대회화', 2, { tempo: 0.4 }, 'item-shoe-4', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('top-1', 'top', '통풍 러닝 셔츠', 0, { endurance: 0.1 }, 'item-top-1', '처음 지급', { source: 'start' }),
  it('top-2', 'top', '하늘빛 러닝 셔츠', 1, { endurance: 0.2 }, 'item-top-2', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('top-3', 'top', '민트 러닝 싱글렛', 2, { tempo: 0.3 }, 'item-top-3', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('top-4', 'top', '남색 경기 싱글렛', 2, { endurance: 0.3 }, 'item-top-4', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  it('acc-headband', 'accessory', '러닝 헤어밴드', 0, { cardio: 0.1 }, 'item-acc-band', '처음 지급', { source: 'start' }),
  it('acc-cap', 'accessory', '러닝 모자', 1, { cardio: 0.15 }, 'item-acc-visor', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('acc-sunglasses', 'accessory', '러닝 선글라스', 1, { cardio: 0.15 }, 'item-acc-glasses', '주간 목표 달성 고르기(1·2·3번째)', { source: 'weekly-goal' }),
  it('acc-watch', 'accessory', '러닝 시계', 2, { cardio: 0.2 }, 'item-acc-watch', '주간 목표 달성 고르기(4·6·8번째)', { source: 'weekly-goal' }),
  // 이력 아이템(B2 3-2): 성능은 누적 기록에서만. unlock = 얻는 조건(도장 날 / 달리기 땀방울 누적)
  it('medal-steady-1', 'medal', '꾸준함 훈장 Ⅰ', 0, { tempo: 0.1 }, 'medal-5k', '달린 날 누적 12일', { source: 'milestone', unlock: { stampDays: 12 } }),
  it('medal-steady-2', 'medal', '꾸준함 훈장 Ⅱ', 1, { tempo: 0.15 }, 'medal-10k', '달린 날 누적 40일', { source: 'milestone', unlock: { stampDays: 40 } }),
  it('medal-100days', 'medal', '100일 훈장', 2, { tempo: 0.2 }, 'medal-100days', '달린 날 누적 100일', { source: 'milestone', unlock: { stampDays: 100 } }),
  it('tattoo-wave', 'tattoo', '물결 문양', 0, { endurance: 0.1 }, 'tattoo-wave', '달리기 땀방울 누적 360', { source: 'milestone', hideable: true, unlock: { runSweat: 360 } }),
  it('tattoo-wing', 'tattoo', '날개 문양', 1, { sprint: 0.15 }, 'tattoo-wing', '달리기 땀방울 누적 1,100', { source: 'milestone', hideable: true, unlock: { runSweat: 1100 } }),
  it('tattoo-mountain', 'tattoo', '산 문양', 2, { legs: 0.2 }, 'tattoo-mountain', '달리기 땀방울 누적 3,000', { source: 'milestone', hideable: true, unlock: { runSweat: 3000 } }),
  // 기념(성능 0): 한 번의 긴 거리·순위는 기념으로만 남긴다
  it('medal-5k', 'medal', '첫 5km 기념 훈장', 0, {}, 'medal-5k', '한 번에 5km 이상 달림', { source: 'keepsake', keepsake: true }),
  it('medal-10k', 'medal', '첫 10km 기념 훈장', 0, {}, 'medal-10k', '한 번에 10km 이상 달림', { source: 'keepsake', keepsake: true }),
  it('medal-win', 'medal', '첫 우승 기념 훈장', 0, {}, 'medal-win', '캐릭터 대결 공식 판 첫 1위', { source: 'keepsake', keepsake: true }),
  it('tattoo-bolt', 'tattoo', '번개 문양(기념)', 0, {}, 'tattoo-bolt', '같은 코스 공식 판 1위 5번', { source: 'keepsake', keepsake: true, hideable: true }),
  // 펫(B2 3-3): 처음에 셋 중 하나를 고른다. 수치는 친밀도 1·2·3단계에서 0.1 / 0.15 / 0.2
  it('pet-dog', 'pet', '콩이(강아지)', 1, { tempo: 0.1 }, 'pet-dog', '처음 설정에서 셋 중 하나', { source: 'start', bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 70, 220, 550, 1000] }),
  it('pet-cat', 'pet', '모찌(고양이)', 1, { sprint: 0.1 }, 'pet-cat', '처음 설정에서 셋 중 하나', { source: 'start', bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 70, 220, 550, 1000] }),
  it('pet-bird', 'pet', '휘리(작은 새)', 1, { cardio: 0.1 }, 'pet-bird', '처음 설정에서 셋 중 하나', { source: 'start', bondBonus: [0.1, 0.15, 0.2], bondAt: [0, 70, 220, 550, 1000] }),
  // 겉모습(수치 없음)
  it('outfit-basic', 'outfit', '기본 러닝복', 0, {}, 'item-top-1', '처음 지급', { source: 'start', color: '#6bb7ff', key: 'basic' }),
  it('outfit-dawn', 'outfit', '새벽 러닝복 세트', 0, {}, 'item-top-2', '땀방울 400 또는 상점(4,400원)', { source: 'shop', color: '#5fd3b0', price: 4400, sweat: 400, key: 'dawn' }),
  it('outfit-sunset', 'outfit', '노을 러닝복 세트', 0, {}, 'item-jacket', '땀방울 400 또는 상점(6,600원)', { source: 'shop', color: '#ff7a59', price: 6600, sweat: 400, key: 'sunset' }),
  it('outfit-winter', 'outfit', '겨울 러닝복 세트', 0, {}, 'item-top-4', '땀방울 400 또는 상점(9,900원)', { source: 'shop', color: '#4a6fd8', price: 9900, sweat: 400, key: 'winter' }),
];
export const itemById = id => ITEMS.find(i => i.id === id);

// 처음 설정 직후 받는 것(시작 지급)
export const STARTER_IDS = ['shoes-1', 'top-1', 'acc-headband', 'outfit-basic']; // 펫은 처음 설정에서 셋 중 하나를 고른다(PET_CHOICES)
export const PET_CHOICES = ['pet-dog', 'pet-cat', 'pet-bird'];

// 상점. 돈으로 사는 것은 외형 중심이고 확정 상품이다. 결제는 아직 "준비 중"이다. 땀방울(달려서 모음)로 사는 것도 있다.
export const SHOP = {
  notSold: ['몸 능력치', '땀방울·재료', '이력 아이템·펫의 성능', '최고 등급 장비', '성장 한도 풀기', '무작위 수치·희귀 등급', '확률 상품', '대결 결과 바꾸기', '성장 속도 올리기'],
  money: [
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
  ],
  performance: { name: '성능 장비', note: '성능 장비는 달려서 얻어요. 주간 목표 4번째 달성에 "뛰어남" 장비를 무료로 고를 수 있어요. 돈으로 사는 길은 나중에, 조건을 정한 뒤에만 열어요. 가장 강한 것은 돈으로 못 사요.' },
  later: ['시즌 패스(보류)', 'runee 플러스(보류)', '편의 기능'],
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
      desc: '처음 나가기 좋은 컵이에요. ' + '달려서 키운 능력치와 장착 아이템의 수치로 겨뤄요.', rewards: ['기념 훈장(첫 우승)', '칭호'], who: '누구나' }),
  c({ id: 'weekly-league', kind: 'battle', name: '주간 리그', when: '매주', status: 'soon',
      desc: '한 주 동안 겨루고 조가 오르내려요.', rewards: ['리그 칭호'], who: '누구나' }),
  c({ id: 'hill-cup', kind: 'battle', name: '언덕왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '오르막이 많은 가상 코스예요. 각력이 빛나요.', rewards: ['언덕 훈장'], who: '누구나' }),
  c({ id: 'long-cup', kind: 'battle', name: '장거리왕 컵', when: '다음 달', status: 'soon', gear: true,
      desc: '긴 가상 코스예요. 지구력이 빛나요.', rewards: ['장거리 훈장'], who: '누구나' }),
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
      rewards: ['완주 훈장', '순위 칭호'], reviewing: ['순위 상품'] }),
  c({ id: 'town', kind: 'record', name: '동네 대회', status: 'later', period: '4주 누적', distance: '구 안에서 달린 거리',
      desc: '내가 사는 구 안에서 달린 기록을 모아요. 달린 경로로 구를 확인해요. 인증 그림을 공유하지 않아도 같아요.', how: '경로로 구를 확인해요(경로는 이 기기에서 다뤄요)',
      rewards: ['동네 훈장'], reviewing: ['동네 가게 쿠폰'] }),
  c({ id: 'base', kind: 'record', name: '거점 대회', status: 'later', period: '수시', distance: '거점 주변 코스',
      desc: '러닝숍·카페 같은 거점 주변을 달려요. 경로 없이도 참가할 수 있어요.', how: '거점에서 받은 QR로 참가',
      rewards: ['거점 훈장'], reviewing: ['가게 혜택'] }),
  c({ id: 'sunrise', kind: 'record', name: '해맞이 첫 달리기', status: 'later', period: '1월 1~3일', distance: '한 번 달리면 완주',
      desc: '새해 첫 달리기를 인증해요.', how: '기간 안에 한 번 달리기', rewards: ['해맞이 문신'] }),
  c({ id: 'cherry', kind: 'record', name: '벚꽃 완주', status: 'later', period: '4월 2주', distance: '정한 거리 완주',
      desc: '봄에 열리는 완주형 이벤트예요.', how: '기간 안에 정한 거리 달리기', rewards: ['벚꽃 장신구'] }),
  c({ id: 'minimap', kind: 'record', name: '미니맵 그림 대회', status: 'later', period: '10월', distance: '자유',
      desc: '달린 길로 그림을 그려요. 출발·도착 가리기는 항상 켜져요.', how: '인증 그림을 올려 참가', rewards: ['인증 틀'] }),
  c({ id: 'brand-cup', kind: 'record', name: '브랜드 컵', status: 'later', period: '나중에 열릴 예정', distance: '미정',
      desc: '협찬사 이름이 붙는 대회예요(가상 협찬사). 앱 안 신청은 없어요.', how: '준비 중', rewards: ['브랜드 훈장'], reviewing: ['실물·쿠폰'] }),
];
export const contestById = id => CONTESTS.find(x => x.id === id);

// 처음 설정 소개 장면
export const INTRO = [
  { title: '달린 만큼 자라요', body: '실제로 달린 기록으로 내 러너 캐릭터가 자라요. 앱을 열기만 해서는 자라지 않아요.' },
  { title: '오늘 달린 길을 자랑해요', body: '캐릭터가 오늘 달린 길을 지도 위에서 달려요. 그림이나 영상으로 저장해서 바로 공유할 수 있어요.' },
  { title: '키운 캐릭터로 겨뤄요', body: '장비로 꾸미고, 대결과 기록 대회에 나가요. 쉬는 날에도 벌은 없어요.' },
];
