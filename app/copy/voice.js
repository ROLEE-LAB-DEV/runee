// 화면 스타일별 말투(design/D1-말투기준.md 2판 8장, 2026-11-22).
// 기본 문구는 하나(성인·간결)이고, 인사·축하·빈 화면·공유 한 줄처럼 눈에 띄는 몇 줄만 스타일에 따라 다르게 쓴다.
//   베이직(기본, 내부 값 sport): 기록 앱 결. 숫자·명사로 짧게, 느낌표 없음.
//   포근: 같이 달리는 친구 결. 해요체 한 문장, 축하에만 느낌표 한 번.
// 스타일은 <html data-style>(core/ui-style.js)를 읽는다. 문서가 없으면(node 시험) 기본값 베이직(sport).
// 줄을 더할 때는 두 스타일 모두 같은 키를 채운다(시험이 본다).

export const VOICE = {
  sport: {
    firstWait: '첫 기록을 기다려요',
    // 달린 날 홈 인사(2026-12-12 3달째 이후): 90일 동안 같은 한 줄이 수십 번 나와서 날짜로 돌린다
    ranToday: (n = 0) => ['오늘 러닝 완료', '오늘 달린 만큼 쌓였어요', '오늘 기록 저장 완료', '개운한 하루 마무리', '오늘도 한 칸 채웠어요'][Math.abs(n) % 5],
    backSoon: '다시 만나서 반가워요',
    backLong: '오랜만이에요. 천천히 시작해요',
    stageUpLine: n => `${n}단계로 성장`,
    goalDoneStamp: '이번 주 목표 달성',
    goalDoneToast: sweat => `지난주 목표 달성 · 땀방울 +${sweat}`,
    // 늦게 들어온 기록으로 채운 주(2026-12-14): weeks 몇 주, sweat 받은 땀방울, lastWeek 그 한 주가 지난주인가
    lateGoalToast: (weeks, sweat, lastWeek) => lastWeek ? `늦게 들어온 기록 반영 · 지난주 목표 달성 · 땀방울 +${sweat}` : `늦게 들어온 기록 반영 · 목표 달성 ${weeks}주 더 · 땀방울 +${sweat}`,
    emptyRuns: '아직 기록이 없어요',
    emptyToday: '오늘 기록 없음',
    emptyChanges: '아직 변화가 없어요',
    emptyMedals: '아직 메달이 없어요',
    shareCaption: km => `${km}km 러닝 #runee`,
    shareDone: '인증을 공유했어요',
    applied: '성장에 반영했어요',
    promotion: '승급',
  },
  cozy: {
    firstWait: '첫 기록을 기다리고 있어요',
    ranToday: (n = 0) => ['오늘도 함께 달렸어요!', '오늘 달린 길, 잘 남겨 뒀어요', '개운하죠? 오늘 수고했어요', '오늘도 한 칸 채웠어요', '같이 달려서 좋았어요'][Math.abs(n) % 5],
    backSoon: '다시 만나서 반가워요',
    backLong: '기다리고 있었어요. 천천히 시작해요',
    stageUpLine: n => `${n}단계로 성장했어요!`,
    goalDoneStamp: '이번 주 목표를 달성했어요',
    goalDoneToast: sweat => `지난주 목표를 달성했어요! 땀방울 +${sweat}`,
    lateGoalToast: (weeks, sweat, lastWeek) => lastWeek ? `늦게 들어온 기록까지 세 보니 지난주 목표도 채웠어요. 땀방울 +${sweat}` : `늦게 들어온 기록까지 세 보니 목표를 채운 주가 ${weeks}주 늘었어요. 땀방울 +${sweat}`,
    emptyRuns: '첫 기록을 기다리고 있어요',
    emptyToday: '오늘 달린 기록이 아직 없어요',
    emptyChanges: '달린 날마다 여기에 변화가 남아요',
    emptyMedals: '공식 경기에 나가면 메달이 여기에 남아요',
    shareCaption: km => `오늘 달린 길 ${km}km #runee`,
    shareDone: '인증을 공유했어요. 수고했어요',
    applied: '달리기를 성장에 반영했어요',
    promotion: '승급했어요',
  },
};

/** 지금 화면 스타일('sport' | 'cozy'). */
export const GOAL_HISTORY = {
  empty: '아직 지난주 기록이 없어요.',
  average: (weeks, value, unit) => `지난 ${weeks}주 평균 주 ${value}${unit}`,
};

export function voiceStyle(doc = globalThis.document) {
  return doc?.documentElement?.dataset?.style === 'cozy' ? 'cozy' : 'sport';
}

/** 스타일에 맞는 한 줄. 함수 줄이면 args를 넘긴다. */
export function voice(key, ...args) {
  const line = VOICE[voiceStyle()][key] ?? VOICE.sport[key];
  return typeof line === 'function' ? line(...args) : line;
}
