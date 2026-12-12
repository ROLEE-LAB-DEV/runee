import { GROWTH } from '../../copy/ko.js';
import { noticeText } from '../../copy/engine-text.js';
import { engineOptions, growthInputs, runHistoryForGrowth } from '../../core/growth-profile.js';
import { startedBeforeJoin } from '../../core/past-runs.js';
import { kstDay } from '../../core/kst.js';
import { growthRun } from '../../core/run-growth-replay.js';

const BLOCKED_TEXT = /상점|결제|구매|충전|유료|할인|구독|판매|장바구니|측정|부상\s*위험|근력/;
const CAP_CODES = ['day-cap', 'stat-cap', 'growth-enough'];
const LEVEL_THREE_MS = 3 * 86400000;

export const levelOneEnabled = settings =>
  settings?.loadNotices ?? (settings?.hideLevel1Notices !== true);

export function recentLevelThree(app, now = new Date()) {
  const notice = app?.lastNotice;
  const at = Date.parse(notice?.at);
  const expires = at + LEVEL_THREE_MS;
  const item = selectNotices(notice?.items).find(value => value.level === 3);
  return item && now >= at && now < expires ? { item, at, expires } : null;
}

const SAVED = '달린 기록과 인증은 그대로 저장돼요';

// 가입 뒤 첫 2주(가입한 날 포함 14일, 한국 날짜): "평소보다 많이 달렸어요"·"이번 주 성장은 주간 한도까지예요" 알림을
// 결과 장면 앞의 창 대신 결과 아래 조용한 한 줄로 보인다(2026-12-11 본기지 결정, 원칙 2-1의 알림은 그대로 남김).
// 엔진의 판정·수치·문구는 바꾸지 않고 화면의 단계(level)만 1로 낮춘다. 15일째부터는 예전처럼 창으로.
export const EARLY_QUIET_DAYS = 14;
const SPIKE_CODES = ['time_spike', 'distance_spike', 'estimated_z5', 'weekly_load_spike', 'daily_time_spike',
  'over-usual', 'distance-over', 'fast-for-long', 'week-over', 'day-over'];
export const isSpikeNotice = notice => SPIKE_CODES.includes(notice?.code) || SPIKE_CODES.includes(notice?.key);

/** 가입한 날을 1일째로 셀 때 now가 14일째 안인가 */
export function inEarlyWeeks(joinedAt, now = new Date()) {
  const joined = kstDay(joinedAt);
  const today = kstDay(now);
  if (!joined || !today) return false;
  const days = (Date.parse(today) - Date.parse(joined)) / 86400000;
  return days >= 0 && days < EARLY_QUIET_DAYS;
}

/** 첫 2주에는 평소보다 많이·주간 한도 알림(level 2·3)을 조용한 한 줄(level 1, quietEarly)로 */
export function softenEarlyNotices(notices, joinedAt, now = new Date()) {
  if (!Array.isArray(notices) || !inEarlyWeeks(joinedAt, now)) return notices;
  return notices.map(notice => notice?.level >= 2 && isSpikeNotice(notice) ? { ...notice, level: 1, quietEarly: true } : notice);
}

export function selectNotices(items, settings) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items.flatMap(item => {
    const { level = 1, code, key, text } = typeof item === 'string' ? { text: item } : { ...(item ?? {}), text: noticeText(item) };
    if (![1, 2, 3].includes(level) || (level === 1 && !levelOneEnabled(settings)) ||
        typeof text !== 'string' || !text.trim() || BLOCKED_TEXT.test(text)) return [];
    return [{ level, code: code ?? key ?? text, text, ...(key && { key }) }];
  }).sort((a, b) => b.level - a.level).filter(({ code }) => {
    if (seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

export function checkRunQuietly(ctx, run, recentRuns, options) {
  try {
    const profile = ctx.store?.get('profile');
    if (run.past || startedBeforeJoin(run, profile?.joinedAt)) return undefined;
    const input = growthInputs(ctx.store ? runHistoryForGrowth(ctx.store, recentRuns) : recentRuns, { ...engineOptions(profile), ...options }, run);
    return ctx.engine?.checkRun?.(growthRun(run), input.runs, input.options);
  } catch {
    return undefined;
  }
}

export function growthFeedback(result, preview, settings, joinedAt) {
  const items = Array.isArray(result.notices) && result.notices.length ? result.notices : preview?.notices;
  const all = selectNotices(items);
  // 조용한 한 줄로 낮춘 알림은 "작은 알림 숨기기" 설정과 상관없이 남긴다(알림 자체는 없애지 않음)
  const notices = softenEarlyNotices(levelOneEnabled(settings) ? all : all.filter(({ level }) => level !== 1), joinedAt);
  const cap = all.find(({ code, key }) => CAP_CODES.includes(code) || CAP_CODES.includes(key));
  const dayCap = notices.find(({ code, key }) => code === 'day-cap' || key === 'day-cap');
  const battery = preview?.curve?.battery;
  let batteryLine = '';
  if (Number.isFinite(battery?.before) && Number.isFinite(battery?.after)) {
    const before = Math.round(battery.before);
    const after = Math.round(battery.after);
    batteryLine = dayCap?.text ?? GROWTH.battery(before, after);
  }
  // 주간 한도에 닿은 달리기(2026-12-12 2~4주차): "이번 주 성장은 여기까지예요" 옆에 "성장 여유 100% → 83%"(하루 여유)가 같이 나오면
  //   아직 더 오를 것처럼 읽힌다. 하루 한도 문구가 아니면 여유 줄을 뺀다.
  if (result?.capped?.week && !dayCap) batteryLine = '';
  const capSaved = cap && ![batteryLine, ...notices.map(({ text }) => text)].some(text => text.includes(SAVED))
    ? `${SAVED}.` : '';
  return { notices: notices.map(({ level, code, text, quietEarly }) => ({ level, code, text, ...(quietEarly && { quietEarly }) })),
    batteryLine, capSaved, hasCap: Boolean(cap) };
}
