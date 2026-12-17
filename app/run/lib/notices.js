import { GROWTH } from '../../copy/ko.js';
import { noticeText } from '../../copy/engine-text.js';
import { engineOptions, growthInputs, runHistoryForGrowth } from '../../core/growth-profile.js';
import { startedBeforeJoin } from '../../core/past-runs.js';
import { kstDay, kstMonday } from '../../core/kst.js';
import { growthRun } from '../../core/run-growth-replay.js';
import { hasGrowthGain, isAppliedRun, partIds } from '../../core/run-eligibility.js';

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

// 같은 주(한국 시간 월~일) 안의 "평소보다 많이" 알림(level 2)은 그 주 첫 번만 크게, 그 뒤는 조용한 한 줄(2026-12-12 본기지 결정).
//   반영할 때(core/app.js applyRun) 이 표시(quietRepeat)를 달아 저장하고, 결과 장면·달리기 카드·홈이 같은 표시를 따른다.
//   level 3(더 센 알림)·한도 문구는 그대로. 첫 2주(quietEarly)에는 큰 알림이 없으므로 그 주 첫 번 자리를 쓰지 않는다.
export const spikeWeek = (now = new Date()) => { const day = kstDay(now); return day ? kstMonday(day) : null; };

/** notices에 "그 주 둘째부터" 표시를 달고, 이번 주 첫 큰 알림이면 app 저장값에 주를 적어 돌려준다. → { notices, spikeBigWeek } */
export function markRepeatSpikes(notices, app, joinedAt, now = new Date()) {
  const week = spikeWeek(now);
  if (!Array.isArray(notices) || !week || inEarlyWeeks(joinedAt, now)) return { notices, spikeBigWeek: app?.spikeBigWeek };
  let spikeBigWeek = app?.spikeBigWeek;
  const marked = notices.map(notice => {
    if (notice?.level !== 2 || !isSpikeNotice(notice)) return notice;
    if (spikeBigWeek === week) return { ...notice, quietRepeat: true };
    spikeBigWeek = week;
    return notice;
  });
  return { notices: marked, spikeBigWeek };
}

/** 첫 2주에는 평소보다 많이·주간 한도 알림(level 2·3)을 조용한 한 줄(level 1, quietEarly)로 */
export function softenEarlyNotices(notices, joinedAt, now = new Date()) {
  if (!Array.isArray(notices) || !inEarlyWeeks(joinedAt, now)) return notices;
  return notices.map(notice => notice?.level >= 2 && isSpikeNotice(notice) ? { ...notice, level: 1, quietEarly: true } : notice);
}

/** 같은 주 둘째부터의 평소보다 많이 알림(quietRepeat)을 조용한 한 줄(level 1)로. 첫 2주 규칙과 같은 모양 */
export function softenRepeatNotices(notices) {
  if (!Array.isArray(notices)) return notices;
  return notices.map(notice => notice?.quietRepeat && notice.level === 2 ? { ...notice, level: 1, quietEarly: true } : notice);
}

export function selectNotices(items, settings) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  return items.flatMap(item => {
    const { level = 1, code, key, text } = typeof item === 'string' ? { text: item } : { ...(item ?? {}), text: noticeText(item) };
    if (![1, 2, 3].includes(level) || (level === 1 && !levelOneEnabled(settings)) ||
        typeof text !== 'string' || !text.trim() || BLOCKED_TEXT.test(text)) return [];
    return [{ level, code: code ?? key ?? text, text, ...(key && { key }), ...(item?.quietRepeat && { quietRepeat: true }) }];
  }).sort((a, b) => b.level - a.level).filter(({ code }) => {
    if (seen.has(code)) return false;
    seen.add(code);
    return true;
  });
}

const isFirst = item => item?.code === 'first-record' || item?.key === 'first-record';

// 이번 기록을 넣기 전 내역을 본다. 겹쳐서 엔진에서 빠진 기록과 구간 없는 옛 백업도 여기에 남는다.
export function firstRecordNotices(items, history, recent, run, load, rewardIds) {
  // 나중에 달린 기록도 실제로 자랐을 때만 센다. 옛 삭제 내역에는 첫 단계가 열린 표시만 남는다.
  const earned = Array.isArray(history) && history.some(row => hasGrowthGain(row) || row?.stageUp?.first);
  const deleted = recent.some(r => r.applied && r.deleted && r.credited === true);
  const others = items.filter(item => !isFirst(item));
  if (earned || deleted || load === 0) return others;
  // 내역이 빠진 옛 기록만 지급 번호와 대조한다. 삭제 때에도 지갑에 번호를 적으므로 지운 것은 뺀다.
  if (Array.isArray(rewardIds) && rewardIds.length) {
    const paid = new Set(rewardIds);
    const known = new Set(history?.map(row => row.runId));
    if (recent.some(r => r.id !== run.id && isAppliedRun(r) && !known.has(r.id) &&
      partIds(r).some(id => paid.has(id)))) return others;
  }
  // 미리 보기에는 인정량이 없다. 실제 반영 때만 가입 전 기록 때문에 빠진 알림을 보충한다.
  if (items.some(isFirst)) return items;
  if (load > 0 && recent.some(r => r.past)) {
    return [{ level: 1, code: 'first-record' }, ...others.filter(n => n.code !== 'welcome-back')];
  }
  return items;
}

export function checkRunQuietly(ctx, run, recentRuns, options) {
  try {
    const profile = ctx.store?.get('profile');
    if (run.past || startedBeforeJoin(run, profile?.joinedAt)) return undefined;
    const input = growthInputs(ctx.store ? runHistoryForGrowth(ctx.store, recentRuns) : recentRuns, { ...engineOptions(profile), ...options }, run);
    const preview = ctx.engine?.checkRun?.(growthRun(run), input.runs, input.options);
    if (!Array.isArray(preview?.notices) || !preview.notices.some(isFirst)) return preview;
    return { ...preview, notices: firstRecordNotices(preview.notices, ctx.store?.get('history') ?? [], input.runs, run,
      undefined, ctx.store?.get('wallet')?.runRewardIds) };
  } catch {
    return undefined;
  }
}

export function growthFeedback(result, preview, settings, joinedAt) {
  // 한도 등은 미리 본 값으로 보충해도 첫 기록은 반영 때 확정한 것만 쓴다.
  const items = !Array.isArray(result.notices) ? preview?.notices
    : result.notices.length ? result.notices : preview?.notices?.filter(item => !isFirst(item));
  const all = selectNotices(items);
  // 조용한 한 줄로 낮춘 알림은 "작은 알림 숨기기" 설정과 상관없이 남긴다(알림 자체는 없애지 않음)
  let notices = softenRepeatNotices(softenEarlyNotices(levelOneEnabled(settings) ? all : all.filter(({ level }) => level !== 1), joinedAt));
  const cap = all.find(({ code, key }) => CAP_CODES.includes(code) || CAP_CODES.includes(key));
  const dayCap = notices.find(({ code, key }) => code === 'day-cap' || key === 'day-cap');
  // 하루 한도에 닿았으면 "이제부터는 조금씩 올라요"는 뺀다: "오늘 성장은 여기까지예요"와 반대로 읽힌다(2026-12-17 반박 검사 ⑬)
  if (dayCap) notices = notices.filter(({ code, key }) => ![code, key].some(name => name === 'growth-enough' || name === 'daily_time_soft'));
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
