export const SAFE = Object.freeze({ top: .14, bottom: .65, left: .07, right: .93 });
export const ACCENT = '#1F948C';
export const INK = '#1C1F24';
export const PAPER_TEXT = '#FAF8F3';
export const RUNNER_SIZES = Object.freeze({ large: .34, medium: .14, small: .09, none: 0 });
export const STICKER_COLORS = Object.freeze({ white: PAPER_TEXT, ink: INK });
export const STICKER_EDGE = 1200;

export function stickerTone(value) {
  return Object.hasOwn(STICKER_COLORS, value) ? value : 'white';
}

export function runOrdinal(runs, id) {
  if (id == null) return null;
  const ordered = (runs ?? []).filter(run => !run.past && Number.isFinite(Date.parse(run.startedAt)))
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  return ordered.findIndex(run => run.id === id) + 1 || null;
}

export function shareRunLook(looks, id, current) {
  return looks && Object.hasOwn(looks, id) ? looks[id] : current();
}
