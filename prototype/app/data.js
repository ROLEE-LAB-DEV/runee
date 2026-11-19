window.RUNEE_DATA = {
  raceLink: '../race/index.html',
  certs: {
    route: [
      [0.18,0.87], [0.2,0.84], [0.23,0.8], [0.27,0.76], [0.31,0.72],
      [0.34,0.68], [0.37,0.64], [0.39,0.6], [0.41,0.56], [0.44,0.52],
      [0.48,0.48], [0.53,0.45], [0.58,0.43], [0.63,0.41], [0.68,0.38],
      [0.72,0.34], [0.75,0.3], [0.78,0.26], [0.79,0.22], [0.77,0.2],
      [0.74,0.21], [0.72,0.25], [0.69,0.29], [0.65,0.33], [0.6,0.36],
      [0.55,0.38], [0.5,0.4], [0.45,0.43], [0.41,0.46], [0.37,0.5],
      [0.34,0.54], [0.32,0.58], [0.3,0.62], [0.27,0.66], [0.24,0.7],
      [0.21,0.74], [0.17,0.78], [0.14,0.82], [0.13,0.86], [0.16,0.89]
    ],
    km: 5.2, time: '32:10', pace: "6'11\"", date: '2026.11.18', gain: '지속력 +0.8'
  },
  races: [
    { id: 'r01', no: 1, name: "오늘의 경주", kind: 'char', scale: 'nation', scaleLabel: "전체, 체급별 8명", bare: true,
      when: "매일 오후 8시 자동", concept: "매일 자동으로 열리는 경주", shines: "", digital: ["땀방울"], review: [], note: "" },
    { id: 'r02', no: 2, name: "그림자 경주", kind: 'rec', scale: 'solo', scaleLabel: "나 혼자", bare: true,
      when: "상시", concept: "지난달의 나와 같은 거리를 비교", shines: "", digital: ["문신 이정표"], review: [], note: "" },
    { id: 'r03', no: 3, name: "신인전", kind: 'char', scale: 'nation', scaleLabel: "가입 8주 이내", bare: true,
      when: "상시 리그", concept: "처음 시작한 러너끼리", shines: "", digital: ["신인 훈장"], review: [], note: "" },
    { id: 'r04', no: 4, name: "맨몸 컵", kind: 'char', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "이번 토요일 오후 8시", concept: "장비 없이 능력치만으로 겨뤄요", shines: "", digital: ["순위 훈장(금·은·동)","칭호","땀방울"], review: [], note: "" },
    { id: 'r05', no: 5, name: "월간 그랑프리 5km·10km", kind: 'rec', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "매월 마지막 주말", concept: "주말 안에 각자 달려 기록을 내요. 나이·성별 보정표 공개", shines: "", digital: ["완주 훈장","순위 칭호"], review: ["순위 상품"], note: "" },
    { id: 'r06', no: 6, name: "주간 리그(승강)", kind: 'char', scale: 'nation', scaleLabel: "조별", bare: true,
      when: "매주", concept: "한 주 점수로 조가 오르내려요", shines: "", digital: ["리그 칭호"], review: [], note: "" },
    { id: 'r07', no: 7, name: "오픈 컵", kind: 'char', scale: 'nation', scaleLabel: "장비 점수 구간별", bare: false,
      when: "매월 주말", concept: "장비까지 쓰는 컵. 장비 점수가 비슷한 사람끼리", shines: "", digital: ["순위 훈장","재료 상자"], review: [], note: "" },
    { id: 'r08', no: 8, name: "언덕왕 컵", kind: 'char', scale: 'nation', scaleLabel: "시·전국", bare: false,
      when: "다음 달", concept: "오르막이 많은 가상 코스", shines: "각력", digital: ["언덕 훈장"], review: [], note: "" },
    { id: 'r09', no: 9, name: "장거리왕 컵", kind: 'char', scale: 'nation', scaleLabel: "시·전국", bare: false,
      when: "다음 달", concept: "긴 가상 코스", shines: "지구력", digital: ["장거리 훈장"], review: [], note: "" },
    { id: 'r10', no: 10, name: "성장 그랑프리", kind: 'sum', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "4주 단위", concept: "4주 동안의 개인 향상 폭 + 능력치", shines: "", digital: ["성장 칭호"], review: [], note: "" },
    { id: 'r11', no: 11, name: "친구 1:1 겨루기", kind: 'char', scale: 'solo', scaleLabel: "친구", bare: false,
      when: "상시", concept: "친구와 한 판. 자랑용, 보상 없음", shines: "", digital: ["없음"], review: [], note: "" },
    { id: 'r12', no: 12, name: "크루 안 리그", kind: 'char', scale: 'crew', scaleLabel: "크루", bare: false,
      when: "상시", concept: "우리 크루 안에서", shines: "", digital: ["크루 칭호"], review: [], note: "" },
    { id: 'r13', no: 13, name: "크루 대항전", kind: 'sum', scale: 'crew', scaleLabel: "크루", bare: true,
      when: "4주", concept: "크루끼리. 참여율 × 평균 노력", shines: "", digital: ["크루 깃발"], review: ["크루 단체 상품"], note: "" },
    { id: 'r14', no: 14, name: "복귀전", kind: 'char', scale: 'nation', scaleLabel: "4주 이상 쉬고 돌아온 사람", bare: true,
      when: "상시", concept: "돌아온 사람끼리", shines: "", digital: ["복귀 문신"], review: [], note: "" },
    { id: 'r15', no: 15, name: "시즌 챔피언십", kind: 'char', scale: 'nation', scaleLabel: "시즌 상위", bare: false,
      when: "시즌 끝", concept: "시즌 상위 출전", shines: "", digital: ["최고 등급 장비","전설 훈장"], review: [], note: "" },
    { id: 'r16', no: 16, name: "동네 대회(구 단위)", kind: 'rec', scale: 'town', scaleLabel: "동네(구)", bare: true,
      when: "4주 누적", concept: "그 구 안에서 달린 기록", shines: "", digital: ["동네 훈장"], review: ["동네 가게 쿠폰"], note: "경로 동의자만" },
    { id: 'r17', no: 17, name: "거점 대회", kind: 'rec', scale: 'sponsor', scaleLabel: "거점: 러닝숍·카페", bare: true,
      when: "수시", concept: "거점 주변 코스", shines: "", digital: ["거점 훈장"], review: ["가게 혜택"], note: "" },
    { id: 'r18', no: 18, name: "시 대항전", kind: 'rec', scale: 'nation', scaleLabel: "시·도", bare: true,
      when: "시즌", concept: "시즌 누적 노력", shines: "", digital: ["시 깃발"], review: [], note: "" },
    { id: 'r19', no: 19, name: "해맞이 첫 달리기", kind: 'rec', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "1월 1~3일", concept: "한 번 달리면 완주(완주형)", shines: "", digital: ["해맞이 문신"], review: [], note: "" },
    { id: 'r20', no: 20, name: "벚꽃 완주", kind: 'rec', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "4월 2주", concept: "정한 거리 완주(완주형)", shines: "", digital: ["벚꽃 장신구"], review: [], note: "" },
    { id: 'r21', no: 21, name: "8.15 광복 달리기", kind: 'rec', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "8월 15일 전후", concept: "8.15km 완주(완주형)", shines: "", digital: ["태극 훈장"], review: ["기부 연계"], note: "" },
    { id: 'r22', no: 22, name: "펫 동행 대회", kind: 'char', scale: 'nation', scaleLabel: "시·전국", bare: false,
      when: "5월", concept: "펫 친밀도가 높은 순", shines: "", digital: ["펫 외형"], review: [], note: "펫 보정 포함" },
    { id: 'r23', no: 23, name: "브랜드 컵", kind: 'char', scale: 'sponsor', scaleLabel: "협찬", bare: false,
      when: "나중에 열릴 예정", concept: "협찬사 이름이 붙는 컵(가상 협찬사 \"가상브랜드\")", shines: "", digital: ["브랜드 훈장·외형"], review: ["실물·쿠폰"], note: "" },
    { id: 'r24', no: 24, name: "회복 주간", kind: 'rec', scale: 'sponsor', scaleLabel: "협찬", bare: true,
      when: "나중에 열릴 예정", concept: "완주한 사람 전원에게 협찬 이용권", shines: "", digital: ["회복 훈장"], review: ["이용권"], note: "" },
    { id: 'r25', no: 25, name: "미니맵 그림 대회", kind: 'rec', scale: 'nation', scaleLabel: "시·전국", bare: true,
      when: "10월", concept: "달린 길로 그림 그리기. 전원 참가 보상. 출발·도착 가리기 강제", shines: "", digital: ["인증 틀"], review: ["순위 상품"], note: "" }
  ],
  gear: { shoe: 'g-shoe-1', outfit: 'g-outfit-1', acc: null,
    medal: 'h-med-1', tattoo: 'h-tat-1', charm: null, pet: 'p-dog' },
  items: [
    { id: 'g-shoe-1', slot: '신발', name: '새벽 러닝화', grade: '좋음', img: 'assets/item-shoe.png', effects: [{ stat: '지속력', v: +1.0 }, { stat: '스퍼트', v: +0.3 }], how: '주간 목표 달성(좋음 등급 확정)', random: '부 능력치 무작위(획득 때 정해짐)', enh: 0, enhMax: 3, got: '2026-10-27' },
    { id: 'g-outfit-1', slot: '의류', name: '통풍 바람막이', grade: '보통', img: 'assets/item-jacket.png', effects: [{ stat: '지구력', v: +0.8 }], how: '처음 지급', random: '확정 수치', enh: 1, enhMax: 3, got: '2026-10-01' },
    { id: 'g-shoe-brand', slot: '신발', name: '가상브랜드 러너 샘플', grade: '뛰어남', img: 'assets/item-shoe-logo.png', brand: true, effects: [{ stat: '스퍼트', v: +1.4 }, { stat: '각력', v: +0.4 }], how: '가상브랜드가 발급한 1회용 코드로 받음', random: '확정 수치(같은 칸 유료 장비와 같음)', enh: 0, enhMax: 3, owned: false },
    { id: 'g-acc-1', slot: '액세서리', name: '바람 가르는 바이저', grade: '뛰어남', effects: [{ stat: '심폐력', v: +0.6 }], how: '주간 목표 4주 누적(뛰어남 확정)', random: '확정 수치', owned: false },
    { id: 'h-med-1', slot: '훈장', name: '신인전 완주 훈장', grade: '흔함', effects: [{ stat: '지속력', v: +0.2 }], how: '신인전 완주', got: '2026-11-02', rarity: '이 훈장을 가진 사람 41%', random: '무작위 수치(흔함 폭 안)' },
    { id: 'h-med-2', slot: '훈장', name: '맨몸 컵 동메달', grade: '드묾', effects: [{ stat: '스퍼트', v: +0.3 }], how: '맨몸 컵 3위', got: '2026-11-09', rarity: '이 훈장을 가진 사람 9%', random: '순위 훈장은 확정 수치' },
    { id: 'h-tat-1', slot: '문신', name: '첫 5km 문양', grade: '흔함', effects: [{ stat: '심폐력', v: +0.2 }], how: '첫 5km 달성', got: '2026-10-12', rarity: '이 문신을 가진 사람 63%', random: '무작위 수치(흔함 폭 안)', hideable: true },
    { id: 'h-tat-2', slot: '문신', name: '누적 10시간 문양', grade: '드묾', effects: [{ stat: '지구력', v: +0.3 }], how: '누적 10시간 달성', got: '2026-11-12', rarity: '이 문신을 가진 사람 27%', random: '무작위 수치(드묾 폭 안)', hideable: true },
    { id: 'h-charm-1', slot: '기념 장신구', name: '벚꽃 팔찌', grade: '희귀', effects: [{ stat: '각력', v: +0.4 }], how: '벚꽃 완주 이벤트', rarity: '이 장신구를 가진 사람 4%', random: '무작위 수치(희귀 폭 안)', owned: false, note: '이번에는 아직 없어요(이벤트 때 얻어요)' }
  ],
  pets: [
    { id: 'p-dog', name: '콩이(강아지)', stat: '지속력', bonus: +0.3, bondStage: 2, bondMax: 5, owned: true },
    { id: 'p-cat', name: '모찌(고양이)', stat: '스퍼트', bonus: +0.3, owned: false, how: '계절 이벤트 · 대회 완주' },
    { id: 'p-bird', name: '휘리(새)', stat: '심폐력', bonus: +0.3, owned: false, how: '누적 시간 이정표' }
  ],
  forgeSpare: { name: '여분 연습화', grade: '보통', material: '밑창 조각' },
  shop: {
    excluded: ['몸 능력치', '땀방울·재료', '이력 아이템 성능', '펫 성능', '최고 등급 장비', '확률 상품', '재도전권', '경주 결과 바꾸기', '성장 속도 올리기'],
    categories: [
      { name: '외형', products: [
        { name: '새벽 러닝복 세트', price: 4400, mark: '옷', tone: 'mint' },
        { name: '노을 재킷 세트', price: 6600, mark: '옷', tone: 'coral' },
        { name: '겨울 방한 세트', price: 9900, mark: '옷', tone: 'blue' }
      ] },
      { name: '꾸미기', products: [
        { name: '야경 미니맵 테마', price: 2200, mark: '길', tone: 'blue' },
        { name: '벚꽃 인증 틀', price: 1200, mark: '꽃', tone: 'coral' },
        { name: '완주 포즈', price: 3300, mark: '짝', tone: 'gold' }
      ] },
      { name: '펫 겉모습', products: [
        { name: '한복 입은 강아지', price: 3300, mark: '펫', tone: 'mint' }
      ] }
    ],
    performance: { itemId: 'g-acc-1', price: '3,300~12,000원', goal: 4, done: 3 },
    later: ['시즌 패스 · 5,500~9,900원', 'runee 플러스 · 월 3,900~5,900원', '편의 기능'],
    sweat: [
      { name: '벚꽃 인증 틀', price: 120, mark: '꽃', tone: 'coral' },
      { name: '구름 인증 틀', price: 90, mark: '틀', tone: 'blue' },
      { name: '산책 모자 외형', price: 160, mark: '모', tone: 'mint' }
    ]
  },
  runs: [
    { date: '11-18', km: 5.2, time: '32:10', pace: "6'11\"", gain: '지속력 +0.8', cert: false, today: true },
    { date: '11-16', km: 3.2, time: '21:40', pace: "6'46\"", gain: '지속력 +0.4', cert: true },
    { date: '11-14', km: 6.0, time: '38:20', pace: "6'23\"", gain: '지구력 +0.6', cert: true },
    { date: '11-12', km: 4.1, time: '26:05', pace: "6'22\"", gain: '지속력 +0.5', cert: false },
    { date: '11-10', km: 3.0, time: '20:15', pace: "6'45\"", gain: '심폐력 +0.3', cert: false },
    { date: '11-08', km: 5.5, time: '35:30', pace: "6'27\"", gain: '지구력 +0.6', cert: true },
    { date: '11-06', km: 3.4, time: '22:40', pace: "6'40\"", gain: '지속력 +0.3', cert: false },
    { date: '11-04', km: 4.8, time: '30:50', pace: "6'25\"", gain: '지속력 +0.6', cert: false },
    { date: '11-02', km: 5.0, time: '32:05', pace: "6'25\"", gain: '지구력 +0.5', cert: true },
    { date: '10-31', km: 2.6, time: '17:50', pace: "6'51\"", gain: '심폐력 +0.2', cert: false }
  ],
  weeklyKm: [18.2, 22.5, 12.0, 20.1, 15.4, 19.8, 14.6, 8.4],
  totals: { month: 41.6, runsMonth: 9, km: 218.4, time: '24시간 10분' },
  me: {
    nickname: '새벽바람', title: '동네 달리기꾼', stage: 3, stageMax: 5,
    stageName: '단단해진 러너',
    stageImgs: { 1: 'assets/char-stage1.png', 3: 'assets/char-stage3.png', 5: 'assets/char-stage5.png' },
    mastery: 12.6, nextStageAt: 13, sweat: 318,
    materials: { '밑창 조각': 6, '원단': 4, '금속 장식': 2 },
    streakWeeks: 3, freezeTickets: 1
  },
  stats: [
    { key: 'cardio', name: '심폐력', value: 28, gear: 0.6, desc: '빠르게 달려도 덜 지쳐요' },
    { key: 'pace', name: '지속력', value: 31, gear: 1.1, desc: '기본으로 달리는 속도' },
    { key: 'endure', name: '지구력', value: 24, gear: 0.8, desc: '후반에 덜 지쳐요' },
    { key: 'sprint', name: '스퍼트', value: 19, gear: 0.9, desc: '막판 가속' },
    { key: 'legs', name: '각력', value: 26, gear: 0.4, desc: '오르막에서 버티는 힘' }
  ],
  condition: { value: 62, label: '좋아요', note: '컨디션은 그날 상태예요. 성장값이 아니라서 쉬어도 벌을 받지 않아요.' },
  gearCap: { total: 8, perStat: 4, used: 3.8 },
  week: [
    { d: '월', km: 3.2 }, { d: '화', km: 0 }, { d: '수', km: 5.2, today: true },
    { d: '목', km: 0 }, { d: '금', km: 0 }, { d: '토', km: 0 }, { d: '일', km: 0 }
  ],
  weekGoal: { type: '회', target: 3, done: 2 },
  nextRace: { id: 'r04', name: '맨몸 컵', kind: '캐릭터 대회', when: '토요일 오후 8시', dday: 3 },
  newRun: {
    id: 'run-1118', date: '2026-11-18', km: 5.2, time: '32:10', pace: "6'11\"",
    route: '강변 왕복(만든 경로)', source: '건강 데이터 저장소에서 읽음',
    effortLabel: '보통', effortNote: '오늘 달린 시간과 나에게 힘든 정도를 합쳐서 계산했어요',
    gains: [
      { stat: '지속력', delta: 0.8, why: '오래 일정하게 달린 만큼 올랐어요' },
      { stat: '심폐력', delta: 0.5, why: '중간에 숨이 찬 구간이 있었어요' },
      { stat: '지구력', delta: 0.4, why: '30분 넘게 이어서 달렸어요' }
    ],
    rewards: { sweat: 24, materials: { '밑창 조각': 1, '원단': 1 } },
    daily: { used: 68, cap: 100, note: '하루 성장 한도 중 68%를 썼어요. 더 달려도 한도를 넘으면 쌓이지 않아요.' },
    mastery: { from: 12.6, to: 13.2 }, stageUp: { from: 2, to: 3 }
  }
};
