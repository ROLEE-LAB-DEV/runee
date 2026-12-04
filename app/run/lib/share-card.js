import { SHARE } from '../../copy/share.js';
import { AMP, runPose } from '../../character/run-motion.js';
import { cardSize } from './card-layout.js';
import { cropTransparent, projectTrail, layerBounds, lockupBounds, renderDesign, runnerBox, shareCanvas, shareLayerOrder, runnerPlacement, trailMotion, usableImage } from './share-design.js';
import { monthMarkBounds, runnerLockup, safeArea, TEMPLATES } from './share-templates.js';
import { drawFrameSkin, frameSafe } from './skins.js';
import { frameAt } from './sprite.js';
import { limitRunnerHeight, moveBox } from './share-edit.js';
import { INK, routePanelAvailable, RUNNER_SIZES, sharePanels, STICKER_COLORS, STICKER_EDGE, stickerTone } from './share-rules.js';

const templates = new Map(TEMPLATES.map(template => [template.id, template]));
let fontsReady;
let fontVersion = 0;
const transparent = { kind: 'none' };
const prepareUntil = .3;
const stillFrom = 6.4;
export const SHARE_SECONDS = 8;

export function loadShareFonts() {
  if (!fontsReady) {
    fontsReady = Promise.resolve().then(async () => {
      const sans = new URL('../../assets/fonts/NotoSansKR-runee.ttf', import.meta.url);
      const serif = new URL('../../assets/fonts/NotoSerifKR-600-runee.ttf', import.meta.url);
      const faces = await Promise.all([
        new FontFace('runee Sans', `url(${JSON.stringify(sans.href)})`, { weight: '400 900' }).load(),
        new FontFace('runee Serif', `url(${JSON.stringify(serif.href)})`, { weight: '600' }).load(),
      ]);
      for (const face of faces) document.fonts.add(face);
      fontVersion++;
    }).catch(() => {
      fontsReady = undefined;
      throw new Error(SHARE.fontError);
    });
  }
  return fontsReady;
}

export function pickTemplate({ route, photo, remembered, weekSummary, monthSummary, stack }) {
  if (photo) return 'photo';
  const panel = remembered === 'diary' ? 'route' : remembered;
  return sharePanels({ route, weekSummary, monthSummary, stack }).includes(panel) ? panel : 'passing';
}

export function buildShareData(spec) {
  const { character, photo } = spec;
  const petEnd = character?.petEnd;
  const template = templates.has(spec.template) && (spec.template !== 'photo' || photo)
    && (spec.template !== 'route' || routePanelAvailable(spec.route))
    && (spec.template !== 'month' || spec.monthSummary?.count)
    ? spec.template : pickTemplate(spec);
  return {
    ...spec, template,
    theme: !spec.theme || spec.theme === 'default' ? 'light' : spec.theme,
    character: { run: (template === 'photo' || spec.edit?.petHidden || spec.edit?.silhouette) ? character?.solo ?? character?.img : character?.img,
      stand: character?.stand },
    runnerHidden: spec.edit?.runnerHidden || spec.edit?.runnerSize === 'none',
    pet: petEnd?.stand ?? petEnd?.greet ?? petEnd?.sit ?? null,
    petRun: petEnd?.run || null,
    // 다 자란 코기(.48)는 러너 키의 36%로 보인다.
    petScale: (petEnd?.scale ?? .52) * .75,
    showPlace: spec.showPlace ?? spec.options?.showPlace ?? false,
  };
}

export function shareDesign(data, size) {
  const design = templates.get(data.template).make(data, size);
  const edit = data.edit ?? {};
  const { h } = safeArea(size);
  if (data.template === 'photo') {
    return { ...design, lockupBox: lockupBounds(design.layers) };
  }
  if (['passing', 'proof', 'route', 'week', 'month', 'then-now'].includes(data.template)) return design;
  let runnerOffset;
  const layers = design.layers.filter(layer => layer.id !== 'runner' || !data.runnerHidden).map(layer => {
    if (layer.id !== 'runner') return layer;
    const strength = RUNNER_SIZES[edit.runnerSize];
    const height = strength ? h * strength : layer.height;
    let runner = { ...layer, height, flip: Boolean(layer.flip) !== Boolean(edit.flip), pet: edit.petHidden ? null : layer.pet };
    const defaultHeight = runnerPlacement(runner)?.height ?? height;
    runner.defaultHeight = defaultHeight;
    if (edit.runnerHeight != null) {
      runner = { ...runner, height: limitRunnerHeight(edit.runnerHeight, defaultHeight), maxWidth: 1080 };
    }
    const delta = { x: edit.runnerX ?? 0, y: edit.runnerY ?? 0 };
    const box = runnerBox(runner);
    runnerOffset = box ? moveBox(box, delta, 1080, h) : delta;
    const { x, y } = runnerOffset;
    return { ...runner, x: runner.x + x, y: runner.y + y };
  });
  return { ...design, layers, runnerOffset };
}

function contentArea([width, height], safe) {
  const k = safe ? Math.min(safe.w / width, safe.h / height) : 1;
  return { width, height, scale: k * width / 1080,
    x: safe ? safe.x + (safe.w - width * k) / 2 : 0,
    y: safe ? safe.y + (safe.h - height * k) / 2 : 0 };
}

export function sharePreviewArea({ size, frame }) {
  return contentArea(size, frame && frameSafe(frame, ...size));
}

export function renderShareStill(ctx, spec) {
  const data = buildShareData(spec);
  const size = spec.size ?? cardSize(data.template === 'proof' ? 'feed' : 'story');
  const design = shareDesign(data, size);
  const frame = spec.frame && spec.frame !== 'none' ? spec.frame : null;
  const safe = frame && frameSafe(frame, ...size);
  drawStill(ctx, design, size, frame, safe);
  return design;
}

function drawStill(ctx, design, size, frame, safe) {
  drawInCard(ctx, { ...design, size }, safe, { outside: design.background.colors?.[0] ?? '#252422' });
  if (frame) drawFrameSkin(ctx, frame, ...size);
}

function drawInCard(ctx, design, safe, { outside } = {}) {
  const [w, h] = design.size;
  if (safe) {
    ctx.save();
    try {
      if (outside) {
        ctx.fillStyle = outside;
        ctx.fillRect(0, 0, w, h);
      }
      const area = contentArea(design.size, safe);
      ctx.translate(area.x, area.y);
      ctx.scale(area.scale * 1080 / w, area.scale * 1080 / w);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      renderDesign(ctx, { ...design, clear: false });
    } finally {
      ctx.restore();
    }
  } else {
    renderDesign(ctx, { ...design, clear: false });
  }
}

export function shareStickerDesign(data, size, kind) {
  const tone = stickerTone(kind);
  if (data.template === 'month') return shareDesign({ ...data, sticker: tone }, size);
  const color = STICKER_COLORS[tone];
  const shadow = tone === 'white' ? { color: 'rgba(0,0,0,.35)', blur: 8, offset: 2 } : undefined;
  const strength = RUNNER_SIZES[data.edit?.runnerSize] ?? RUNNER_SIZES.small;
  const lockup = runnerLockup({ ...data, medalMark: null }, size, { x: 0, y: 0, color, shadow, strength });
  const outline = { width: 1.25, color: tone === 'white' ? '#00000073' : '#ffffffa6' };
  const smallShadow = tone === 'white' ? { color: '#00000033', blur: 4, offset: 1 } : undefined;
  return { ...lockup, layers: lockup.layers.map(layer => ['date', 'brand'].includes(layer.id)
    ? { ...layer, outline, shadow: smallShadow } : layer) };
}

export function renderShareSticker(spec, kind, { longEdge = STICKER_EDGE, createCanvas = shareCanvas } = {}) {
  const character = spec.character && { ...spec.character, img: spec.character.solo ?? spec.character.img };
  const data = buildShareData({ ...spec, character });
  const monthly = data.template === 'month';
  const [w, h] = (monthly && spec.size) || cardSize('story');
  const design = shareStickerDesign(data, [w, h], kind);
  const { left, right, top, bottom } = monthly ? layerBounds(design.layers.flatMap(layer => layer.kind === 'character'
    ? [runnerBox(layer)].filter(Boolean) : monthMarkBounds(layer))) : lockupBounds(design.layers);
  const margin = .03;
  const k = longEdge / ((1 + 2 * margin) * Math.max(right - left, bottom - top));
  // 그림자와 글자 끝을 넉넉히 그린 뒤 실제로 색이 있는 픽셀까지 잘라 낸다.
  const spare = 24;
  const source = createCanvas(Math.ceil((right - left + 2 * spare) * k), Math.ceil((bottom - top + 2 * spare) * k));
  const ctx = source.getContext('2d', { willReadFrequently: true });
  ctx.translate((spare - left) * k, (spare - top) * k);
  const layers = design.layers.map(layer => layer.outline
    ? { ...layer, outline: { ...layer.outline, width: layer.outline.width / k } } : layer);
  renderDesign(ctx, { ...design, layers, size: [w * k, h * k], clear: false });
  return cropTransparent(source, createCanvas, margin);
}

function animation(spec, data, size, frame, safe, createCanvas) {
  const still = shareDesign(data, size);
  const { background, layers } = still;
  const runner = layers.find(layer => layer.id === 'runner');
  const inPlace = ['passing', 'week', 'then-now'].includes(data.template);
  const fullMap = data.template === 'route';
  const route = layers.find(layer => layer.id === 'route' && (fullMap || data.template === 'diary'));
  const photo = background.kind === 'photo';
  const motion = !(spec.reducedMotion ?? spec.options?.reducedMotion);
  const trail = motion && route && trailMotion(route.projected ?? projectTrail(route));
  const place = motion && runner && usableImage(data.character.run) && runnerPlacement(runner);
  const walking = inPlace && layers.some(layer => layer.kind === 'character');
  const active = motion && (walking || photo || trail || (place && data.template === 'poster'));
  const [w, h] = size;
  const end = route ? 5.4 : 4.5;
  const stepEnd = end + .35;
  const moved = trail && (still.runnerOffset?.x || still.runnerOffset?.y);
  const petStart = stepEnd + (moved ? .3 : 0);
  const goal = place && { x: runner.x + place.runnerCenter, y: runner.y };
  const tip = trail && trail.at(1);
  const arrival = trail ? { x: route.x + tip.x, y: route.y + tip.y } : goal;
  const height = place && (fullMap ? Math.min(place.height * .65, h * RUNNER_SIZES.small * 1080 / w)
    : trail ? Math.max(route.h * .16, place.height / 2.1) : place.height);
  const mix = (a, b, p) => a + (b - a) * p;
  const pet = data.edit?.petHidden || data.edit?.silhouette ? null : spec.character?.petEnd;
  const petFallback = runner?.pet;
  const pets = [pet?.sit, pet?.rise ?? pet?.sit, pet?.greet]
    .map(image => usableImage(image) ? image : petFallback);
  const before = layers.filter(layer => shareLayerOrder(layer) < (walking ? 3 : 2));
  const after = layers.filter(layer => shareLayerOrder(layer) > 3);
  const bright = trail && { ...route, projected: trail.projected,
    runnerCutout: route.tangled ? runnerBox(runner) : null };
  const faint = trail && { ...bright, id: 'faint-route', opacity: .30, arrival: false };
  let base, dim, foreground, border, finish;

  function paint(ctx, items, bg = transparent, outside) {
    drawInCard(ctx, { size, background: bg, layers: items }, safe, { outside });
  }

  function picture(draw) {
    const canvas = createCanvas(w, h);
    draw(canvas.getContext('2d'));
    return canvas;
  }

  function prepare() {
    if (finish) return;
    finish = picture(ctx => drawStill(ctx, still, size, frame, safe));
    if (!active) return;
    base = picture(ctx => photo ? paint(ctx, layers) : paint(ctx, before, background, background.colors?.[0] ?? INK));
    if (faint) dim = picture(ctx => paint(ctx, [faint]));
    if (!photo && after.length) foreground = picture(ctx => paint(ctx, after));
    if (frame) border = picture(ctx => drawFrameSkin(ctx, frame, w, h));
  }

  function frameKey(t) {
    const seconds = t * SHARE_SECONDS;
    if (!active || seconds >= stillFrom || (trail && !place && seconds >= end)) return 'still';
    if (!walking && !photo && seconds < prepareUntil) return 'ready';
    return t;
  }

  function runAt(seconds) {
    const p = Math.max(0, (seconds - prepareUntil) / (end - prepareUntil));
    const phase = Math.max(0, seconds - prepareUntil) * 1.6 % 1;
    const leg = place && { ...runner, kind: 'running', image: data.character.run, phase, height,
      trimFeet: true, stride: Math.min(1, (end - seconds) / .2), pet: null };
    if (trail) {
      const progress = p <= .92 ? p : 1 - (1 - p) ** 2 / .08;
      const point = trail.at(progress);
      return [
        progress > 0 && { ...bright, arrival: false, tip: point },
        leg && { ...leg, x: route.x + point.x, y: route.y + point.y, flip: point.flip, clip: fullMap ? null : route },
      ].filter(Boolean);
    }
    if (!leg || seconds < prepareUntil) return [];
    const margin = place.total / 2 + 32;
    return [{ ...leg, x: mix(-margin, goal.x, 1 - (1 - p) ** 2), flip: runner.flip }];
  }

  function afterRun(seconds) {
    if (!place) return [bright].filter(Boolean);
    const p = Math.min(1, (seconds - end) / (stepEnd - end));
    if (fullMap) return [bright, { ...runner, height: mix(height, place.height, p) }];
    const slide = moved ? Math.min(1, Math.max(0, (seconds - stepEnd) / (petStart - stepEnd))) : 1;
    const step = seconds >= petStart ? Math.min(2, Math.floor(3 * (seconds - petStart) / (stillFrom - petStart))) : -1;
    const petImage = step < 0 ? null : pets[step];
    return [bright, { ...runner, height: mix(height, place.height, p),
      x: mix(arrival.x, goal.x, slide) - place.runnerCenter, y: mix(arrival.y, goal.y, slide),
      pet: petImage, petAnchor: runner.pet }].filter(Boolean);
  }

  function draw(ctx, t) {
    prepare();
    if (frameKey(t) === 'still') {
      ctx.drawImage(finish, 0, 0);
      return still;
    }
    const seconds = t * SHARE_SECONDS;
    if (walking) {
      const phase = seconds * 1.6 % 1;
      const items = layers.map(layer => {
        if (layer.kind !== 'character') return layer;
        const sprite = data.character.run;
        const pose = sprite?.frames?.length > 1 ? 0 : runPose(phase).lift * AMP * layer.height;
        return { ...layer, y: layer.y - pose, image: { ...layer.image, run: frameAt(sprite, phase) } };
      });
      ctx.drawImage(base, 0, 0);
      paint(ctx, items.filter(item => item.kind === 'character'));
      if (foreground) ctx.drawImage(foreground, 0, 0);
      if (border) ctx.drawImage(border, 0, 0);
      return { ...still, layers: items };
    }
    if (photo) {
      const bg = { ...background, zoom: 1 + .03 * (1 - seconds / stillFrom) };
      paint(ctx, [], bg, INK);
      ctx.drawImage(base, 0, 0);
      if (border) ctx.drawImage(border, 0, 0);
      return { ...still, background: bg };
    }
    const running = seconds < end;
    const moving = running ? runAt(seconds) : afterRun(seconds);
    ctx.drawImage(base, 0, 0);
    if (running && dim) ctx.drawImage(dim, 0, 0);
    paint(ctx, moving);
    if (foreground) ctx.drawImage(foreground, 0, 0);
    if (border) ctx.drawImage(border, 0, 0);
    return { background, layers: [...before, ...(running && faint ? [faint] : []), ...moving, ...after] };
  }

  return { draw, frameKey };
}

export function createShareFrameRenderer(createCanvas = shareCanvas) {
  let key, scene;
  return {
    clear() { key = scene = undefined; },
    forSpec(spec) {
      const data = buildShareData(spec);
      const size = spec.size ?? cardSize(data.template === 'proof' ? 'feed' : 'story');
      const frame = spec.frame && spec.frame !== 'none' ? spec.frame : null;
      const safe = frame && frameSafe(frame, ...size);
      const { run, numbers, words, character, route, map, theme, template } = data;
      const pet = spec.character?.petEnd;
      const edit = data.edit;
      // 지도·길·그림은 준비된 자료를 그대로 받는다. 입력 칸과 표시 설정은 값으로 비교한다.
      const next = [template, ...size, frame, safe, fontVersion, theme, route, map, data.showPlace, data.photo,
        data.title, data.hideTitle, typeof words === 'string' ? words : words?.title, words?.note, data.sky,
        data.dark, data.showRoute, data.sticker, data.weekNth, data.runNth, data.medalMark, data.isSampleRoute,
        run?.startedAt, run?.utcOffsetMinutes, run?.distanceM, run?.durationSec, run?.avgPaceSecPerKm,
        numbers?.date, numbers?.distance, numbers?.time, numbers?.pace, numbers?.week,
        character.run, character.stand, data.pet, data.petRun, data.petScale, pet?.sit, pet?.rise, pet?.greet,
        data.weekSummary, data.weekRun, data.monthSummary, data.stack,
        edit?.runnerX, edit?.runnerY, edit?.runnerHeight, edit?.runnerHidden, edit?.petHidden, edit?.silhouette, edit?.flip,
        edit?.layout, edit?.lettering, edit?.runnerSize, edit?.photoPlace, edit?.lockupX, edit?.lockupY,
        data.reducedMotion ?? data.options?.reducedMotion];
      if (!key || !next.every((value, i) => Object.is(value, key[i]))) {
        scene = animation(spec, data, size, frame, safe, createCanvas);
        key = next;
      }
      return scene;
    },
  };
}
