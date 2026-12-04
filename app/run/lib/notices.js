import { GROWTH } from '../../copy/ko.js';
import { noticeText } from '../../copy/engine-text.js';
import { engineOptions, growthInputs, runHistoryForGrowth } from '../../core/growth-profile.js';
import { startedBeforeJoin } from '../../core/past-runs.js';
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

export function growthFeedback(result, preview, settings) {
  const items = Array.isArray(result.notices) && result.notices.length ? result.notices : preview?.notices;
  const all = selectNotices(items);
  const notices = levelOneEnabled(settings) ? all : all.filter(({ level }) => level !== 1);
  const cap = all.find(({ code, key }) => CAP_CODES.includes(code) || CAP_CODES.includes(key));
  const dayCap = notices.find(({ code, key }) => code === 'day-cap' || key === 'day-cap');
  const battery = preview?.curve?.battery;
  let batteryLine = '';
  if (Number.isFinite(battery?.before) && Number.isFinite(battery?.after)) {
    const before = Math.round(battery.before);
    const after = Math.round(battery.after);
    batteryLine = dayCap?.text ?? GROWTH.battery(before, after);
  }
  const capSaved = cap && ![batteryLine, ...notices.map(({ text }) => text)].some(text => text.includes(SAVED))
    ? `${SAVED}.` : '';
  return { notices: notices.map(({ level, code, text }) => ({ level, code, text })),
    batteryLine, capSaved, hasCap: Boolean(cap) };
}
