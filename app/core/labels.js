// 화면에 보이는 이름 모음. 이름을 바꿀 때는 이 파일 한 곳만 고친다.
export const STAT_KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];

// 능력치 막대의 끝(모든 화면이 같은 기준을 쓴다). 시작값 10이면 막대의 25%쯤 찬다.
export const STAT_BAR_MAX = 40;

export const STATS = {
  cardio:    { name: '심폐력', desc: '빠르게 달려도 덜 지쳐요' },
  tempo:     { name: '지속력', desc: '기본으로 달리는 속도' },
  endurance: { name: '지구력', desc: '후반에 덜 지쳐요' },
  sprint:    { name: '스퍼트', desc: '막판에 속도를 내요' },
  legs:      { name: '각력',   desc: '오르막에서 버텨요' },
};

// 체형에는 화면에 보이는 이름을 붙이지 않는다(사용자 결정). 아래는 화면 읽어 주기용 중립 이름이다.
export const BODY_TYPES = {
  round: { name: '체형 선택 1', hint: '그림으로 골라요' },
  slim:  { name: '체형 선택 2', hint: '그림으로 골라요' },
};

// 외형 5단계. 줄지 않는 "숙련 평균"이 아래 문턱을 넘으면 오른다.
export const STAGE_THRESHOLDS = [4, 10, 20, 30];
export const STAGES = [
  { n: 1, name: '끈 묶은 러너',      note: '신발 끈을 묶었어요' },
  { n: 2, name: '동네 한 바퀴 러너', note: '동네 한 바퀴가 익숙해졌어요' },
  { n: 3, name: '강변 단골 러너',    note: '자주 가는 길이 생겼어요' },
  { n: 4, name: '주말 대회 러너',    note: '주말 아침이 기다려져요' },
  { n: 5, name: '어디든 러너',      note: '어디서든 달릴 수 있어요' },
];

// 칸 이름(화면). 코드 id는 그대로 두고 화면 이름만 B3(3-4)대로 바꿨다: medal=꾸준함 배지 칸, tattoo=훈련량 배지 칸, charm=완주 장신구 칸
export const SLOTS = {
  shoes: '신발', top: '의류', accessory: '액세서리',
  medal: '꾸준함 배지', tattoo: '훈련량 배지', charm: '완주 장신구', pet: '펫', outfit: '겉모습',
};
export const GEAR_SLOTS = ['shoes', 'top', 'accessory'];
export const HISTORY_SLOTS = ['medal', 'tattoo', 'charm'];
// 등급 표지(B3 3-1 안 A). 숫자 grade 0~3은 성능 장비, 4(한정)는 겉모습 전용. 이름에는 등급 말을 넣지 않고 표지로 따로 보여 준다.
export const GRADES = ['입문', '데일리', '템포', '레이스', '한정'];

export const ROUTES = {
  onboarding: '처음 설정', home: '홈', run: '오늘의 훈련', share: '인증', growth: '성장',
  wardrobe: '꾸미기', goals: '주간 목표', battle: '캐릭터 대결', contests: '대회', event: '기록 대회',
  shop: '상점', records: '기록', settings: '설정', more: '더보기',
};

export const won = n => n.toLocaleString('ko-KR') + '원';
export const km = m => (m / 1000).toFixed(1) + 'km';
export function dur(sec) {
  const m = Math.round(sec / 60);
  if (m >= 60) return Math.floor(m / 60) + '시간 ' + (m % 60 ? (m % 60) + '분' : '');
  return m + '분';
}
export function clock(sec) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function pace(sec, meters) {
  if (!meters) return '-';
  const p = sec / (meters / 1000);
  return `${Math.floor(p / 60)}'${String(Math.round(p % 60)).padStart(2, '0')}"`;
}
export function dateKo(iso) {
  const d = new Date(iso);
  const w = '일월화수목금토'[d.getDay()];
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${w})`;
}
export function isToday(iso) {
  const d = new Date(iso), n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

/** 이어 달리기(주 단위): 그 주(월~일)에 한 번이라도 달리면 이어진다. 이번 주에 아직 안 달렸어도 지난주까지 이어졌으면 끊지 않는다. */
export function weeksStreak(runs, now = new Date()) {
  const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  const weeks = new Set((runs || []).filter(r => r.source !== 'manual').map(r => monday(r.startedAt)));
  const WEEK = 7 * 86400000;
  let w = monday(now);
  if (!weeks.has(w)) w -= WEEK; // 이번 주는 아직 끝나지 않았다
  let n = 0;
  while (weeks.has(w)) { n++; w -= WEEK; }
  return n;
}
