import { startedBeforeJoin } from '../../core/past-runs.js';
import { isPastRun, isSampleRun } from '../../core/run-eligibility.js';
import { haversineM, routeSegments } from './geo.js';

export const SAFE = Object.freeze({ top: .14, bottom: .65, left: .07, right: .93 });
export const ACCENT = '#1F948C';
export const INK = '#1C1F24';
export const PAPER_TEXT = '#FAF8F3';
export const RUNNER_SIZES = Object.freeze({ large: .34, medium: .14, small: .09, none: 0 });
export const STICKER_COLORS = Object.freeze({ white: PAPER_TEXT, ink: INK });
export const STICKER_EDGE = 1200;
export const SHARE_PAPER = '#F1ECE2';
export const SHARE_PANELS = Object.freeze(['passing', 'route', 'week', 'month', 'then-now']);
const addressBoards = Object.freeze({ passing: 'passing', route: 'route', week: 'week', month: 'month', stack: 'then-now' });

export function panelForBoard(board, available) {
  const panel = Object.hasOwn(addressBoards, board) ? addressBoards[board] : null;
  return available.includes(panel) ? panel : null;
}

export function sharePanels({ route, photo, weekSummary, monthSummary, stack }) {
  return [
    ...(photo ? ['photo'] : []),
    ...SHARE_PANELS.filter(panel => panel === 'route' ? routePanelAvailable(route)
      : panel === 'week' ? weekSummary?.count > 0
      : panel === 'month' ? monthSummary?.count > 0
      : panel === 'then-now' ? stack?.count >= 2 : true),
  ];
}

export function routePanelAvailable(route) {
  const parts = routeSegments(route).filter(part => part.length > 1);
  if (!parts.length) return false;
  if (Number.isFinite(route.totalM)) return route.totalM - (route.hiddenM ?? 0) >= 300;
  // 예전 견본처럼 누적 거리가 없는 길은 조각 안의 거리만 더한다.
  let length = 0;
  for (const part of parts) {
    for (let i = 1; i < part.length; i++) length += haversineM(part[i - 1], part[i]);
  }
  return length >= 300;
}

export function stickerTone(value) {
  return Object.hasOwn(STICKER_COLORS, value) ? value : 'white';
}

// 가입 경계는 성장과 같이 "가입한 날 0시(한국 시간)"다(2026-12-02 사용자 결정, core/past-runs.js의 joinDayStart).
export function countsForShare(run, { includePast = false, joinedAt } = {}) {
  const time = Date.parse(run?.startedAt);
  return Number.isFinite(time) && !isSampleRun(run)
    && (includePast || (!isPastRun(run) && !startedBeforeJoin(run, joinedAt)));
}

export function orderedShareRuns(runs, options) {
  return (runs ?? []).filter(run => countsForShare(run, options))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export function runOrdinal(runs, id, joinedAt) {
  return id == null ? null : orderedShareRuns(runs, { joinedAt }).findIndex(run => run.id === id) + 1 || null;
}

export function shareRunLook(looks, id, current) {
  return looks && Object.hasOwn(looks, id) ? looks[id] : current();
}
