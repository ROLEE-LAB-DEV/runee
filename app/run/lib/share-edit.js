import { RUNNER_SIZES, STICKER_COLORS } from './share-rules.js';

const defaults = Object.freeze({
  runnerX: 0, runnerY: 0, runnerHeight: null, runnerHidden: false, runnerSize: null, flip: false,
  petHidden: false, layout: 'large', lettering: 'auto', photoPlace: 0, lockupX: null, lockupY: null,
});

export function shareEditDefaults(template, style = {}) {
  const runnerSize = Object.hasOwn(RUNNER_SIZES, style.runnerSize) ? style.runnerSize : null;
  return { ...defaults, runnerSize, runnerHidden: runnerSize === 'none',
    petHidden: style.petHidden ?? template === 'photo', lettering: style.lettering ?? defaults.lettering };
}

export function rememberShareStyle(style, patch) {
  const next = { ...style };
  if (['poster', 'diary'].includes(patch.template)) next.template = patch.template;
  if (Object.hasOwn(RUNNER_SIZES, patch.runnerSize)) next.runnerSize = patch.runnerSize;
  if (patch.runnerSize === null) delete next.runnerSize;
  if (typeof patch.pace === 'boolean') next.pace = patch.pace;
  if (['auto', 'white', 'ink'].includes(patch.lettering)) next.lettering = patch.lettering;
  if (Object.hasOwn(STICKER_COLORS, patch.stickerTone)) next.stickerTone = patch.stickerTone;
  if (typeof patch.petHidden === 'boolean') next.petHidden = patch.petHidden;
  return next;
}

export function stickerEdit(style, flip) {
  const runnerSize = Object.hasOwn(RUNNER_SIZES, style.runnerSize) ? style.runnerSize : 'small';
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
