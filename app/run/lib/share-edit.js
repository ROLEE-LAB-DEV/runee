import { RUNNER_SIZES, SHARE_PANELS, STICKER_COLORS } from './share-rules.js';

const defaults = Object.freeze({
  runnerX: 0, runnerY: 0, runnerHeight: null, runnerHidden: false, runnerSize: null, flip: false,
  petHidden: false, silhouette: false, layout: 'large', lettering: 'auto', photoPlace: 0, lockupX: null, lockupY: null,
});

const sizeKeys = {
  passing: 'passingRunnerSize', photo: 'photoRunnerSize', sticker: 'stickerRunnerSize',
  route: 'routeRunnerSize', month: 'monthRunnerSize', 'then-now': 'stackRunnerSize',
};
const compactSizes = ['none', 'small'];
const routeSizes = ['none', 'small', 'medium'];

export function shareEditDefaults(template, style = {}) {
  if (template === 'sticker') {
    const sticker = stickerEdit(style, false);
    return { ...defaults, ...sticker, runnerHidden: sticker.runnerSize === 'none' };
  }
  if (template === 'proof') return { ...defaults, runnerSize: 'none', runnerHidden: true, petHidden: true };
  if (template === 'week') return { ...defaults, runnerSize: 'large', petHidden: style.petHidden ?? false };
  if (template === 'route') {
    const size = routeSizes.includes(style.routeRunnerSize) ? style.routeRunnerSize : 'medium';
    return { ...defaults, runnerSize: size, runnerHidden: size === 'none', petHidden: style.petHidden ?? false,
      silhouette: style.silhouette === true };
  }
  const remembered = sizeKeys[template] ? style[sizeKeys[template]] : style.runnerSize;
  const size = template === 'photo' ? (remembered ?? style.runnerSize) === 'none' ? 'none' : 'small'
    : Object.hasOwn(RUNNER_SIZES, remembered) ? remembered : sizeKeys[template] ? 'large' : null;
  return { ...defaults, runnerSize: size, runnerHidden: size === 'none',
    petHidden: style.petHidden ?? template === 'photo', silhouette: style.silhouette === true,
    lettering: style.lettering ?? defaults.lettering };
}

export function rememberShareStyle(style, patch, panel) {
  const next = { ...style };
  if (SHARE_PANELS.includes(patch.template)) next.template = patch.template;
  const sizeKey = sizeKeys[panel];
  const sizes = panel === 'route' ? routeSizes : ['photo', 'sticker'].includes(panel) ? compactSizes : Object.keys(RUNNER_SIZES);
  if (sizeKey && sizes.includes(patch.runnerSize)) next[sizeKey] = patch.runnerSize;
  if (typeof patch.pace === 'boolean') next.pace = patch.pace;
  if (typeof patch.proofPace === 'boolean') next.proofPace = patch.proofPace;
  if (['auto', 'white', 'ink'].includes(patch.lettering)) next.lettering = patch.lettering;
  if (Object.hasOwn(STICKER_COLORS, patch.stickerTone)) next.stickerTone = patch.stickerTone;
  if (typeof patch.petHidden === 'boolean') next.petHidden = patch.petHidden;
  if (typeof patch.silhouette === 'boolean') next.silhouette = patch.silhouette;
  return next;
}

export function runnerSizePatch(size) {
  return { runnerSize: size, runnerHidden: size === 'none', runnerHeight: null };
}

export function passingTap({ runnerSize, runnerHidden }, { elapsed, moved, multiple, largeOnly = false }) {
  if (moved || multiple || elapsed > 350) return null;
  return runnerSizePatch(runnerHidden || runnerSize === 'none' ? 'large' : largeOnly || runnerSize === 'small' ? 'none' : 'small');
}

export function stickerEdit(style, flip) {
  const runnerSize = (style.stickerRunnerSize ?? style.runnerSize) === 'none' ? 'none' : 'small';
  return { runnerSize, petHidden: style.petHidden ?? true, flip };
}

export function editFor(panels, template, style) {
  return panels[template] ?? { value: shareEditDefaults(template, style), past: [] };
}

export function reduceShareEdit(panels, template, action, style) {
  const { value, past } = editFor(panels, template, style);
  if (action.type === 'undo') {
    return past.length ? { ...panels, [template]: { value: past.at(-1), past: past.slice(0, -1) } } : panels;
  }
  const next = action.type === 'reset' ? shareEditDefaults(template, style)
    : action.type === 'home' ? { ...value, runnerX: 0, runnerY: 0, runnerHeight: null,
      photoPlace: 0, lockupX: null, lockupY: null }
      : { ...value, ...action.patch };
  if (Object.keys(defaults).every(key => Object.is(next[key], value[key]))) return panels;
  return { ...panels, [template]: { value: next, past: [...past.slice(-9), value] } };
}

export function lockupMove(choice, delta, height) {
  return { lockupX: choice.x + delta.x / 1080, lockupY: choice.y + delta.y / height };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function limitRunnerHeight(height, defaultHeight) {
  return clamp(height, defaultHeight * .6, defaultHeight * 1.8);
}

export function hitBox(box, { x, y }) {
  return Boolean(box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
}

export function canvasPoint(client, rect, area) {
  return {
    x: ((client.clientX - rect.left) / rect.width * area.width - area.x) / area.scale,
    y: ((client.clientY - rect.top) / rect.height * area.height - area.y) / area.scale,
  };
}

export function moveBox(box, { x, y }, width, height) {
  return {
    x: clamp(x, -box.left, width - box.right),
    y: clamp(y, -box.top, height - box.bottom),
  };
}

export function snapRunner(box, delta, { left, right, h }, threshold = 8) {
  const width = left + right;
  const center = width / 2;
  const moved = moveBox(box, delta, width, h);
  const choices = [[center, (box.left + box.right) / 2], [left, box.left], [right, box.right]];
  let guide = null;
  let gap = threshold;
  for (const [line, anchor] of choices) {
    const distance = Math.abs(anchor + moved.x - line);
    if (distance > gap || (distance === gap && guide !== null)) continue;
    if (box.left + line - anchor < 0 || box.right + line - anchor > width) continue;
    guide = line;
    gap = distance;
  }
  if (guide === null) return { ...moved, guide };
  const anchor = choices.find(([line]) => line === guide)[1];
  return { x: guide - anchor, y: moved.y, guide };
}
