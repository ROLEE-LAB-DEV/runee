// 처음 설정의 설문 5문항과 저장 모양 (B3 6-2, 6-4). 순수 함수만 있어 node에서도 시험할 수 있다.
// 설문 답은 store 'profile'.onboarding 에 모양대로 저장한다. 성향 lean은 시작 몫(profile.growth.start, core/growth-profile.js)에만 쓰고, 땀방울·알림 기준에는 넣지 않는다.
// 몸을 묻지 않는다(체중·키·체형·나이·건강 상태 없음). 문항마다 "잘 모르겠어요"가 있다.
export const QUESTIONS = [
  { key: 'freq', title: '요즘 얼마나 자주 달려요?', options: [['none', '아직 안 달려요'], ['monthly', '한 달에 몇 번'], ['weekly-1-2', '주 1~2번'], ['weekly-3plus', '주 3번 넘게']], use: '주간 목표 추천에만 써요' },
  { key: 'duration', title: '한 번 달리면 보통 얼마나 달려요?', options: [['lt10', '10분 안쪽'], ['20-30', '20~30분'], ['40-60', '40분~1시간'], ['gt60', '1시간 넘게']], use: '주간 목표 추천에만 써요' },
  { key: 'likes', title: '어떤 달리기가 끌려요?', options: [['long', '천천히 오래'], ['fast', '짧고 빠르게'], ['hill', '오르막이 있는 길']], use: '시작 체형 추천에 써요' },
  { key: 'tiresFirst', title: '달리다 보면 어디가 먼저 힘들어요?', options: [['breath', '숨이 먼저 차요'], ['legs', '다리가 먼저 무거워요'], ['late', '뒤로 갈수록 힘이 빠져요']], use: '시작 능력치 배분에 써요' },
  { key: 'aim', title: 'runee에서 가장 해 보고 싶은 것은?', options: [['habit', '꾸준한 습관'], ['character', '캐릭터 성장'], ['contest', '대회 나가 보기'], ['share', '기분 좋은 인증']], use: '홈에서 먼저 보여 줄 것을 정할 때 써요' },
];
export const UNKNOWN = ['unknown', '잘 모르겠어요'];
export const emptyAnswers = () => ({ freq: 'unknown', duration: 'unknown', likes: 'unknown', tiresFirst: 'unknown', aim: 'unknown' });

const KEYS = ['cardio', 'tempo', 'endurance', 'sprint', 'legs'];
const LO = 0.15, HI = 0.3;

/** B3 6-4: 성향 비율 lean. 합 1, 각 칸 0.15~0.3. Q3·Q4만 쓴다(Q1·Q2·Q5는 쓰지 않음). */
export function leanOf(answers = {}) {
  const v = Object.fromEntries(KEYS.map(k => [k, 0.2]));
  const add = (keys, n) => keys.forEach(k => { v[k] += n; });
  switch (answers.likes) {
    case 'long': add(['endurance', 'tempo'], 0.05); break;
    case 'fast': add(['sprint', 'cardio'], 0.05); break;
    case 'hill': add(['legs'], 0.1); break;
    default: break;
  }
  // 먼저 힘들다고 답한 쪽이 아니라 그 반대쪽을 강점으로 본다(약점으로 낮추지 않는다)
  switch (answers.tiresFirst) {
    case 'breath': add(['legs', 'endurance'], 0.05); break;
    case 'legs': add(['cardio', 'tempo'], 0.05); break;
    case 'late': add(['sprint', 'cardio'], 0.05); break;
    default: break;
  }
  let total = KEYS.reduce((s, k) => s + v[k], 0);
  KEYS.forEach(k => { v[k] /= total; });
  // 합 1과 범위 0.15~0.3을 함께 지킨다: 넘는 칸을 끝값으로 자르고 자른 몫을 나머지에 지금 비율대로 나눈다. 되풀이.
  for (let i = 0; i < 20; i++) {
    const fixed = new Set();
    KEYS.forEach(k => { if (v[k] > HI) { v[k] = HI; fixed.add(k); } else if (v[k] < LO) { v[k] = LO; fixed.add(k); } });
    const free = KEYS.filter(k => !fixed.has(k));
    const rest = 1 - KEYS.reduce((s, k) => s + (fixed.has(k) ? v[k] : 0), 0);
    const base = free.reduce((s, k) => s + v[k], 0);
    if (!free.length) break;
    free.forEach(k => { v[k] = base > 0 ? v[k] / base * rest : rest / free.length; });
    if (KEYS.every(k => v[k] >= LO - 1e-9 && v[k] <= HI + 1e-9)) break;
  }
  return Object.fromEntries(KEYS.map(k => [k, Math.round(v[k] * 10000) / 10000]));
}

/** 시작 모습 추천: Q3(끌리는 달리기) 하나만. 천천히 오래·오르막 → round, 짧고 빠르게 → slim, 모르겠어요 → null */
export function bodyRecommended(answers = {}) {
  if (answers.likes === 'long' || answers.likes === 'hill') return 'round';
  if (answers.likes === 'fast') return 'slim';
  return null;
}

/** 주간 목표 추천(Q1·Q2만): { type, n } 또는 null */
export function goalHint(answers = {}) {
  const f = answers.freq, d = answers.duration;
  if (f === 'unknown' && d === 'unknown') return null;
  const times = f === 'weekly-3plus' ? 4 : f === 'weekly-1-2' ? 3 : f === 'monthly' || f === 'none' ? 2 : null;
  const mins = d === 'gt60' ? 120 : d === '40-60' ? 90 : d === '20-30' || d === 'lt10' ? 60 : null;
  if (times && !mins) return { type: 'days', n: times };
  if (mins && !times) return { type: 'minutes', n: mins };
  return { type: 'days', n: times };
}

/** store 'profile'.onboarding 한 벌(6-4 모양) */
export function buildProfile({ answers, bodyPick, now = new Date(), previous = null }) {
  const iso = now.toISOString();
  return {
    version: 1,
    completedAt: previous?.completedAt ?? iso,
    answeredAt: iso,
    answers: { ...emptyAnswers(), ...answers },
    lean: leanOf(answers),
    bodyRecommended: bodyRecommended(answers),
    bodyPick: bodyPick || 'round',
    redoUsed: previous ? true : false,
  };
}
