// 엔진 문장을 이유 코드로 바꿔 읽는 얇은 층(D1 본기지 결정 5).
// 엔진(engine/)은 아직 {code, text, values}를 돌려준다. 앱은 code로 이 파일의 문장을 고르고,
// 모르는 code(엔진이 새로 더한 것)는 엔진 text를 그대로 쓴다. 엔진이 code만 돌려주게 바뀌어도 이 층은 그대로 쓴다.
import { LIMITS, SAVED } from './ko.js';
import { josa } from './josa.js';

const STAT_NAMES = { cardio: '심폐력', tempo: '지속력', endurance: '지구력', sprint: '스퍼트', legs: '각력' };
const REST_OK = '쉬어 가도 괜찮아요.';
const fix1 = x => (Number.isFinite(x) ? x.toFixed(1) : '');
const fix0 = x => (Number.isFinite(x) ? x.toFixed(0) : '');

// 알림(engine growthNotices / checkRun). level 2·3의 꼬리말은 지시하지 않고 허락하는 말로.
const NOTICE = {
  'check-record': () => '기록을 확인해 주세요. 속도가 너무 빠르게 잡혀서 성장에 넣지 않았어요.',
  'first-record': () => '첫 기록을 저장하고 성장에 반영했어요.',
  'welcome-back': () => '오랜만의 달리기를 저장하고 성장에 반영했어요.',
  daily_time_soft: () => `오늘 성장은 충분히 붙었어요. 이 뒤로는 조금씩만 더해져요. ${SAVED}`,
  'stat-cap': v => `${LIMITS.stat(STAT_NAMES[v?.stat] ?? '이 능력치')} ${SAVED}`,
  'day-cap': () => LIMITS.day,
  time_spike: v => `평소보다 오래 달렸어요(평소 ${fix0(v?.usualMinutes)}분 → 오늘 ${fix0(v?.todayMinutes)}분). ${REST_OK}`,
  distance_spike: v => `평소보다 길게 달렸어요(최근 가장 긴 거리 ${fix1(v?.longestDistanceM / 1000)}km → 오늘 ${fix1(v?.todayDistanceM / 1000)}km). ${REST_OK}`,
  estimated_z5: () => `평소보다 빠르게 오래 달렸어요. ${REST_OK}`,
  weekly_load_spike: v => `최근 일주일 동안 평소보다 ${fix1(v?.ratio)}배 많이 달렸어요. 이번 주 성장에는 주간 한도가 적용돼요. 오늘은 충분히 달렸어요. ${REST_OK}`,
  daily_time_spike: v => `오늘은 평소 시간의 ${fix1(v?.ratio)}배를 달렸어요. 이 뒤로는 성장이 조금씩만 더해져요. 오늘은 충분히 달렸어요. ${REST_OK}`,
};
// 엔진의 code와 key가 다른 알림(key로 찾을 때)
const NOTICE_KEY = { 'growth-enough': 'daily_time_soft', 'over-usual': 'time_spike', 'distance-over': 'distance_spike',
  'fast-for-long': 'estimated_z5', 'week-over': 'weekly_load_spike', 'day-over': 'daily_time_spike' };

// 성장 이유(engine growthReasons)
const REASON = {
  'empty-duration': '기록 시간이 비어 있어서 반영하지 않았어요.',
  manual: LIMITS.manual,
  overlap: '겹치는 기록 가운데 더 긴 달리기를 반영했어요.',
  duplicate: '이미 들어 있는 달리기라 한 번만 반영했어요.',
  'outside-date': '이번 계산 날짜에 들어오는 달리기가 없어요.',
  'check-record': NOTICE['check-record'](),
  'no-running-growth': '이번 기록에는 성장에 들어가는 달리기 구간이 없어요.',
  'early-cardio': '앞부분에서 심폐력이 올랐어요.',
  'middle-tempo': '가운데 구간에서 지속력이 올랐어요.',
  endurance: '편하게 달린 구간에서 지구력이 올랐어요.',
  sprint: '빠르게 달린 구간에서 스퍼트가 올랐어요.',
  climb: '오르막에서 각력이 올랐어요.',
  cardio: '달린 강도에 따라 심폐력이 올랐어요.',
  tempo: '달린 강도에 따라 지속력이 올랐어요.',
  'late-endurance': '뒷부분을 버텨서 지구력이 올랐어요.',
  'late-sprint': '뒷부분의 빠른 달리기로 스퍼트가 올랐어요.',
  'daily-curve': '평소 시간을 넘긴 뒤로는 성장이 조금씩만 더해졌어요.',
  'day-cap': LIMITS.day,
  'week-cap': '이번 주 성장 한도에 맞춰 달리기마다 같은 비율로 나눠 반영했어요.',
  run: '달린 시간과 강도를 성장에 반영했어요.',
};

/** 알림 하나({level, code, key, text, values}) → 화면 문장 */
export function noticeText(notice) {
  if (!notice || typeof notice !== 'object') return typeof notice === 'string' ? notice : '';
  const pick = NOTICE[notice.code] ?? NOTICE[NOTICE_KEY[notice.key]] ?? NOTICE[notice.key];
  try { return pick ? pick(notice.values ?? {}) : notice.text ?? ''; } catch { return notice.text ?? ''; }
}
/** 성장 이유 하나({code, text}) → 화면 문장 */
export function reasonText(reason) {
  if (!reason || typeof reason !== 'object') return typeof reason === 'string' ? reason : '';
  return REASON[reason.code] ?? reason.text ?? '';
}
/** 알림 목록의 text를 앱 문장으로 바꾼 새 목록(나머지 값은 그대로) */
export const withNoticeText = list => (Array.isArray(list) ? list.map(n => (n && typeof n === 'object' ? { ...n, text: noticeText(n) } : n)) : list);
export const withReasonText = list => (Array.isArray(list) ? list.map(r => (r && typeof r === 'object' ? { ...r, text: reasonText(r) } : r)) : list);

// 엔진이 돌려주는 기념 이름(engine/lib/describe.js)의 "훈장"은 B3에서 배지·메달로 나뉘었다
export const memorialName = name => String(name ?? '').replace(/기념 훈장$/, '메달').replace(/훈장/g, '메달');
export { josa };
