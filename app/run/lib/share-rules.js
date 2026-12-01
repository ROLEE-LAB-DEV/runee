import { isSampleRun } from '../../core/run-eligibility.js';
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

export function sharePanels({ route, photo, monthSummary, stack }) {
  return [
    ...(photo ? ['photo'] : []),
    ...SHARE_PANELS.filter(panel => panel === 'route' ? routePanelAvailable(route)
      : panel === 'month' ? Boolean(monthSummary?.count)
      : panel === 'then-now' ? Boolean(stack?.count) : true),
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

export function orderedShareRuns(runs) {
  return (runs ?? []).filter(run => !run?.past && !isSampleRun(run) && Number.isFinite(Date.parse(run?.startedAt)))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}

export function runOrdinal(runs, id) {
  return id == null ? null : orderedShareRuns(runs).findIndex(run => run.id === id) + 1 || null;
}

export function shareRunLook(looks, id, current) {
  return looks && Object.hasOwn(looks, id) ? looks[id] : current();
}
