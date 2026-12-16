// 화면 문장 묶음(design/D1-말투기준.md). 같은 순간에는 모든 화면이 여기 있는 같은 문장을 쓴다.
// 고칠 때는 D1의 용어표(5장)와 상황별 톤(6장)을 먼저 본다. 이름표(능력치·단계·리그 등)는 terms.js.
import { josa } from './josa.js';

// ── 성장 한도(6장 "한도" 표준 문장). 한도 화면에는 상점·결제 안내를 두지 않는다(원칙 9-1). ──
export const SAVED = '달린 기록과 인증은 그대로 저장돼요.';
export const LIMITS = {
  day: `오늘 성장은 여기까지예요. ${SAVED} 성장 여유는 내일 다시 채워져요.`,
  week: `이번 주 성장은 여기까지예요. ${SAVED} 다음 주 월요일부터 다시 성장해요.`,
  stat: statName => `오늘 ${statName} 성장은 여기까지예요.`,
  manual: '직접 입력한 기록은 성장에 반영하지 않아요.',
};

// ── 성장 반영·단계 오름·능력치 오름 ──
export const HOME_GROWTH = {
  viewGrowth: '성장 자세히 보기',
  shareToday: '오늘 인증 만들기',
  nextLook: points => `다음 모습까지 기본기 ${points.toFixed(1)}점`,
  topLook: '가장 높은 단계예요',
  /** 첫 달리기 전(반영한 기록 0개, 2026-12-11): 첫 기록이 들어오면 바로 2단계가 된다 */
  firstLook: '첫 기록이 들어오면 다음 모습으로 바뀌어요',
  beforeFirst: '리그와 대결, 성장 여유는 첫 기록을 넣은 뒤에 보여요.',
  room: percent => `오늘 성장 여유 ${Math.round(percent)}%`,
  roomHint: '오늘 달린 기록을 반영하면 여유가 줄어요.',
  roomAfterRun: '오늘 달린 만큼 성장했어요. 여유는 아직 넉넉해요.',
  roomTitle: '오늘 성장 여유',
  roomInfo: ['오늘 달린 기록을 반영하면 여유가 줄어요.', '하루에 더해지는 성장에는 한도가 있어요.', '한도에 닿아도 달린 기록은 저장돼요.'],
  roomChange: (before, after) => `성장 여유가 ${Math.round(before)}%에서 ${Math.round(after)}%가 됐어요`,
  promotion: seconds => `강변 5km 캐릭터 기록을 약 ${Math.max(1, Math.round(seconds))}초 줄이면 승급해요`,
  promotionClose: '다음 승급이 가까워요',
};

export const GROWTH = {
  pastTitle: '내 평소 달리기를 알려 준 기록',
  pastBaseline: '이 기록은 내 평소 달리기를 아는 데 썼어요. 다음 달리기부터 캐릭터가 자라요.',
  applied: '달리기를 성장에 반영했어요',
  runTitle: (km, firstRecord) => `${firstRecord ? '첫 기록 ' : ''}${km}km, 잘 달렸어요`,
  biggestGain: (statName, value) => `${josa(statName, '이/가')} ${josa(`+${value.toFixed(1)}`, '으로/로')} 가장 많이 올랐어요`,
  stageUp: (n, name) => (name ? `${n}단계로 성장했어요. 이제 ${josa(name, '이에요/예요')}` : `${n}단계로 성장했어요`),
  stageUpCheer: n => `${n}단계로 성장했어요!`,
  /** 쉬어서 내려갔던 모습이 다시 오른 때(2026-12-09) */
  stageBack: n => `${n}단계 모습으로 돌아왔어요`,
  stageBackCheer: n => `${n}단계 모습으로 돌아왔어요!`,
  statUp: (statName, value) => `${josa(statName, '이/가')} ${Number(value).toFixed(1)} 올랐어요`,
  gearBonus: value => `장비 +${value.toFixed(1)}`,
  /** 달린 시간이 보상으로 들어간 것을 한 줄로(결과 화면). 달리라고 권하지 않고 받은 것만 말한다. */
  // 땀방울은 화면의 "땀방울 +N" 칸에 따로 있어서 여기서는 빼고 한 번만 보인다("+28" 중복 표시, 2026-11-24)
  timeReward: (minutes, sweat, growth) => (Number(growth) > 0 ? `${minutes}분 달렸고, 능력치는 다 합쳐 ${growth} 올랐어요` : `${minutes}분 달렸어요`),
  battery: (before, after) => {
    if (before !== after) return `성장 여유가 ${before}%에서 ${after}%가 됐어요`;
    return after === 100 ? '성장 여유는 100%, 아직 넉넉해요' : `성장 여유는 ${after}%예요`;
  },
  /** 이 달리기로 이번 주 목표를 채운 때 결과 장면의 한 줄(2026-12-12). 보상·기한 말 없이 채운 것만 */
  goalMet: label => `이번 주 목표 ${josa(label, '을/를')} 채웠어요.`,
  /** 홈에서 기록 여럿을 한꺼번에 반영한 결과 장면의 제목(2026-12-12) */
  batchTitle: n => `달린 기록 ${n}개, 잘 달렸어요`,
  /** 묶음 반영으로 리그가 오른 때의 큰 줄(예전 한 장 요약과 같은 말, 2026-12-12 후속) */
  leagueUp: (from, to) => `${from}에서 ${josa(to, '으로/로')} 올라갔어요`,
  /** 승급 큰 줄 아래 한 줄(2026-12-12 2~4주차): 무엇으로 오르는지, 내려가지 않는다는 것 */
  leagueWhy: '달려서 능력치가 오르면 리그가 올라요. 한번 오른 리그는 내려가지 않아요.',
  sweatFull: '땀방울이 가득 찼어요. 쓰면 다시 모여요.',
  /** 8단계 첫 달성 기념색(2026-12-14): 다른 기록 기념과 따로 한 줄 */
  raceGold: '8단계 기념으로 금빛 레이스 킷을 받았어요. 옷장에서 갈아입을 수 있어요.',
  /** 7·9단계에 처음 올라 받은 것(2026-12-14): 8단계 금빛 레이스 킷 줄과 같은 말투. 진짜 기록 기념(첫 5km 등)은 newItems */
  stageItem: (stage, name, wear) => `${stage}단계 기념으로 ${josa(name, '을/를')} 받았어요.${wear ? ' ' + wear : ''}`,
  stageItemWear: { outfit: '옷장에서 갈아입을 수 있어요.', patch: '옷장에서 달 수 있어요.' },
  // 이름에 이미 "기념"이 들어 있으면(첫 5km 기록 기념) 앞의 "기록 기념으로"를 뺀다: "기록 기념으로 첫 5km 기록 기념, …"이 겹쳐 읽혔다(2026-12-14). 둘이면 "A과 B"
  newItems: names => {
    if (!names.length) return '기록 기념을 받았어요';
    const list = names.length === 2 ? `${josa(names[0], '과/와')} ${names[1]}` : names.join(', ');
    return `${names.some(name => name.includes('기념')) ? '' : '기록 기념으로 '}${josa(list, '을/를')} 받았어요`;
  },
};

/** 캐릭터 탭 첫 주 접기(2026-12-12): 내 모습·다음 모습·능력치 말고는 "더 보기" 안에 */
export const GROWTH_MORE = {
  summary: '더 보기',
  hint: '내 리그·성장 곡선·내 모습 고정·지난 변화·배지·메달',
  laterHint: '성장 곡선·내 모습 고정·배지·메달',
  history: '지난 변화 더 보기',
};

/** 달리기 탭 첫 화면(2026-12-12): 가입 뒤 기록이 없으면 가입 전 기록을 크게 열지 않고 한 줄만 */
export const PAST_ON_RUN = {
  line: n => `가입 전 기록 ${n}개는 평소 달리기 수준을 알아보는 데만 썼어요.`,
  button: '내 기록에서 보기',
};

export const BADGE_BOARD = {
  progress: (now, goal, unit) => {
    const current = Math.min(now, goal).toLocaleString('ko-KR');
    const target = goal.toLocaleString('ko-KR');
    return unit === '땀방울' ? `땀방울 ${current} / ${target}` : `${current}${unit} / ${target}${unit}`;
  },
};

// ── 쉼·복귀(6장 "쉼·복귀"). 쉰 날수를 숫자로 쓰지 않는다. ──
export const REST = {
  rule: '폼은 최근 6주 달리기로 오르내려요. 28일 넘게 쉬면 기본기가 조금 줄지만 80%는 남아요.',
  week3: '쉬어 가는 중이에요. 리그·배지는 그대로예요.',
  formBack: '폼이 다시 올라오고 있어요.',
  // "1.7 중"이 어색해서(2026-12-12 2달째): 다 되찾았으면 그렇게, 아니면 남은 몫도 돌아온다고
  regained: (total, got) => got >= total - 0.05 ? `쉬기 전 기본기를 다 되찾았어요. 이번에 ${got.toFixed(1)} 돌아왔어요`
    : `기본기를 ${got.toFixed(1)} 되찾았어요. 남은 ${(total - got).toFixed(1)}도 곧 돌아와요`,
  welcomeBack: league => `다시 만나서 반가워요 · 내 리그 ${league}`,
  toRegain: total => `되찾을 기본기 ${total.toFixed(1)} · 다시 달리면 3배 빨리 돌아와요`,
};

// ── 성장 곡선 그림·ⓘ 설명(옛 core/ui.js INFO). 게임 값이라는 안내는 끝에 한 번만. ──
export const GAME_VALUE = '모두 게임 규칙으로 계산한 값이에요.';
export const CURVE = {
  label: '달리기 한 번의 성장 효율',
  warmTitle: '워밍업', warm: w => `처음 ${w}분 · 천천히 올라요`,
  bestTitle: '최고 효율',
  best: u => (u ? `약 ${u}분까지 · 가장 잘 올라요` : '평소 시간까지 · 가장 잘 올라요'),
  softTitle: '효율 감소', soft: '평소 시간을 넘으면 · 점점 덜 올라요',
};
export const INFO = {
  runnerType: ['가장 높은 능력치 두 개로 정해요.', '어떻게 달려 왔는지 보여 주는 이름이에요.'],
  mastery: ['기본기: 달리며 쌓아 온 능력치. 오래 남아요.',
    '28일 넘게 쉬면 기본기가 조금씩 줄어요. 80%는 남고, 다시 달리면 3배 빨리 되찾아요.',
    '폼: 최근 6주 달리기로 오른 능력치. 쉬면 천천히 내려가고, 다시 달리면 돌아와요.', GAME_VALUE],
  league: ['내 리그는 지금까지 오른 가장 높은 리그예요. 능력치가 오르면 승급해요.',
    '오늘의 상대는 지금 능력치로 정해요. 능력치가 다시 오르면 내 리그 러너와 달려요.', GAME_VALUE],
  curve: ['처음 6분은 천천히 오르고, 그다음부터 가장 잘 올라요.',
    '평소보다 오래 달리면 1분당 성장이 줄어요. 평소의 1.5배면 0.65배, 2배면 0.39배, 3배면 0.19배예요.',
    `하루 성장에는 한도가 있어요. 한도에 닿아도 ${SAVED}`, GAME_VALUE],
  match: ['상대는 장비를 뺀 예상 기록이 비슷한 러너예요.', '장비 효과는 최대 +2, 5km 기록으로 몇 초 정도예요.', '오래 달려 온 러너는 비슷하게 달려 온 러너와 만나요.'],
  goalCount: ['하루 10분 넘게 달린 날이 1회예요. 여러 번 달려도 하루 1회예요.', '직접 입력한 기록은 세지 않아요.', '어떤 목표든 보상은 같아요.'],
  goalMinutes: ['그 주에 달린 시간을 모두 더해요. 나눠 달려도 같아요.', '직접 입력한 기록은 세지 않아요.', '어떤 목표든 보상은 같아요.'],
  shop: ['상점은 꾸미기 전용이에요. 능력치는 달리기로만 올라요.', '돈으로 사는 상품은 내용이 미리 정해져 있어요. 뽑기는 없어요.', '땀방울은 달린 기록, 대결, 주간 목표, 완주 선물로 모여요.'],
};

// ── 몸 모습 9단계(2026-12-09): 첫 달리기 비교, 다음 모습까지, 쉬는 동안. 몸을 평가하는 말·쉰 날수·의학 표현을 쓰지 않는다. ──
export const LOOK = {
  /** 첫 달리기 결과 화면의 "처음 ↔ 지금" 비교 */
  firstLine: '달린 만큼 몸이 바뀌어요',
  /** 첫 달리기가 10분이 안 돼 아직 1단계일 때 결과 창의 한 줄(2026-12-09 본기지 결정, 엔진 3.1: 2단계는 10분 이상 달린 날에만) */
  firstLater: '10분 넘게 달린 날, 처음으로 모습이 바뀌어요',
  before: '처음',
  after: '지금',
  compare: '처음과 지금 견주기',
  compareHint: '가운데 선을 밀어 견줘 보세요',
  /** 단계가 오를 때의 짧은 비교: 앞 단계 이름 */
  stageLabel: n => `${n}단계`,
  nextTitle: '다음 모습까지',
  nextPreview: '다음 모습',
  /** 이번 달리기만큼으로 어림한 횟수 */
  nextRuns: n => `오늘처럼 ${n}번쯤 더 달리면 닿아요`,
  nextPoints: points => `기본기 ${points.toFixed(1)}점 남았어요`,
  top: '가장 높은 단계예요. 달리는 동안 이 모습이 이어져요.',   // 9단계 뒤 "다 컸다"로 끝내지 않게(2026-12-12 3달째 이후)
  /** 보이는 단계가 쌓은 단계보다 낮을 때 성장 화면에 조용히 한 줄 */
  resting: '쉬는 중이에요. 다시 달리면 빨리 돌아와요',
  info: ['단계는 달린 기록으로 쌓은 기본기로 정해요.',
    '28일 넘게 쉬면 캐릭터 모습이 천천히 처음 모습 쪽으로 돌아가요. 다시 달리면 그날 바로 한 단계가 돌아오고, 그 뒤로는 3배 빨리 되찾아요.',
    '받은 배지·메달·기념품은 그대로예요. "내 모습 고정"을 쓰면 고른 모습 그대로예요.', GAME_VALUE],
};

// ── 처음 켜면 보이는 소개 3장(옛 core/catalog.js INTRO) ──
export const INTRO_SKIP = '소개 건너뛰기';
export const INTRO = [
  { title: '달린 만큼 캐릭터가 성장해요', body: '실제로 달린 기록만 능력치로 쌓여요.' },
  { title: '오늘 달린 길을 인증해요', body: '캐릭터가 지도 위에서 오늘 길을 달려요. 이미지·영상으로 바로 공유해요.' },
  { title: '캐릭터로 겨뤄요', body: '장비를 갖추고 캐릭터 대결과 기록 대회에 나가요.' },
];

// ── 완주 선물(옛 core/gift-copy.js TEXT). 다시 굴리기·광고·구매 안내를 두지 않는다(원칙 5·9-1). ──
export const GIFT = {
  handOver: '선물이 도착했어요',
  tapToOpen: '눌러서 열기',
  open: '열어 보기',
  next: '다음 선물',
  done: '확인',
  first: '새 종류',
  later: '나중에',
  saved: '받은 선물은 꾸미기에 있어요.',
  wearHint: '꾸미기에서 입어 볼 수 있어요.',
  gearHint: '꾸미기 > 장비에서 장착할 수 있어요.',
  converted: '이미 있는 스킨이라 땀방울로 받았어요.',
  walletFull: '땀방울이 가득 차서 일부만 받았어요.',
  oddsButton: '확률 보기',
  oddsTitle: '확률 보기',
  oddsFirstLine: '달려서 받는 무료 선물이에요. 확률은 아래와 같아요.',
  oddsThisGift: '이 선물을 열 때의 확률',
  oddsCategory: '나오는 종류',
  oddsQuality: '장비 품질',
  oddsLook: '스킨',
  oddsGuarantee: '꼭 나오는 때',
  oddsRule: '선물은 하루에 한 번 받아요. 다시 열어도 결과는 같아요.',
  weekFull: '이번 주 완주 선물을 다 받았어요. 다음 주 월요일부터 다시 받아요.',
  howDaily: '10분 넘게 달린 날, 한 주에 세 번까지 받아요.',
  howWeekly: '주간 목표를 달성한 주에 하나 더 받아요.',
  pending: n => `완주 선물 ${n}개가 와 있어요`,   // 선물함(운영자 선물)의 "받을 선물"과 헷갈리지 않게(2026-12-12 2~4주차)
  receive: '선물 받기',
  // 결과 장면의 한 줄과 단추(2026-12-12): 이번 달리기로 생긴 선물을 바로 건넨다. 상점·결제·땀방울 안내 없음
  arrivedDaily: '오늘의 완주 선물이 왔어요',
  arrivedWeekly: '주간 완주 선물이 왔어요',
  arrivedMany: n => `완주 선물 ${n}개가 왔어요`,
  openOne: '선물 열기',
  openAll: n => `모두 열기 (${n}개)`,
  oneByOne: '하나씩 열기',
  allTitle: n => `선물 ${n}개를 한꺼번에 열었어요.`,
  guarantee: left => [
    `장비: 오늘의 완주 선물 ${left.gear + 1}개 안에 꼭 나와요`,
    `특선 장비: 장비 ${left.select + 1}개 안에 꼭 나와요`,
    `희귀 스킨: 스킨 ${left.rare + 1}개 안에 꼭 나와요`,
  ],
};

// ── 공통 ──
export const COMMON = {
  soon: '준비 중이에요',
  screenSoon: '이 화면은 준비 중이에요.',
  phoneApp: '폰 앱에서 쓸 수 있어요',
  retry: '다시 시도해 주세요.',
  recordKept: '기록은 그대로 있어요.',
};
export const BACKGROUND_MUSIC = {
  label: '배경음악',
  volume: '배경음악 크기',
  info: ['앱을 쓰는 동안 배경음악이 나와요.', '달리기 기록 중에는 꺼져요.'],
};

export const RECORD_SHARE = {
  week: '이번 주 인증 만들기',
  month: '이번 달 인증 만들기',
  copyWeek: '글로 복사',
};
