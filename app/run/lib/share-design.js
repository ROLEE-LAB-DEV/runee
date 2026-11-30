import { SHARE } from '../../copy/share.js';
import { routeSegments } from './geo.js';
import { drawScene, fitView, project } from './mapdraw.js';
import { frameAt } from './sprite.js';
import { runPose, AMP } from '../../character/run-motion.js';

const sans = '"runee Sans", "Noto Sans KR", "Malgun Gothic", sans-serif';
const serif = '"runee Serif", "Noto Serif KR", "Batang", serif';
const sprites = new WeakMap();
const mapPictures = new WeakMap();
const photoSamples = new WeakMap();
const labelSize = 30;
const labelGap = 14;
let paperGrain;

function surface(w, h) {
  w = Math.ceil(w);
  h = Math.ceil(h);
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

export { surface as shareCanvas };

function dimensions(image) {
  return [image.naturalWidth ?? image.width, image.naturalHeight ?? image.height];
}

function grainPattern() {
  if (!paperGrain) {
    paperGrain = surface(95, 114);
    const ctx = paperGrain.getContext('2d');
    ctx.fillStyle = '#5d4b3a0a';
    for (let y = 0; y < paperGrain.height; y += 6) {
      for (let x = (37 * y) % 19; x < paperGrain.width; x += 19) {
        ctx.fillRect(x, y + (x * 7 % 5), 1 + x % 3, 1);
      }
    }
  }
  return paperGrain;
}

function colorBackground(ctx, bg, w, h) {
  const colors = bg.colors;
  ctx.fillStyle = colors[0];
  if (colors.length > 1) {
    const angle = (bg.angle ?? 90) * Math.PI / 180;
    const x = Math.cos(angle), y = Math.sin(angle);
    const reach = (w * Math.abs(x) + h * Math.abs(y)) / 2;
    const gradient = ctx.createLinearGradient(w / 2 - x * reach, h / 2 - y * reach, w / 2 + x * reach, h / 2 + y * reach);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    ctx.fillStyle = gradient;
  }
  ctx.fillRect(0, 0, w, h);
  if (bg.lowerColor) {
    const start = h * (1050 / 1920);
    const lower = ctx.createLinearGradient(0, start, 0, h);
    const stops = [
      [0, '00'], [.10, '14'], [.20, '47'], [.32, '99'],
      [.46, 'd6'], [.62, 'f2'], [.80, 'fc'], [1, 'ff'],
    ];
    for (const [offset, alpha] of stops) lower.addColorStop(offset, bg.lowerColor + alpha);
    ctx.fillStyle = lower;
    ctx.fillRect(0, start, w, h - start);
  }
  if (bg.grain) {
    ctx.fillStyle = ctx.createPattern(grainPattern(), 'repeat');
    ctx.fillRect(0, 0, w, h);
  }
}

function coverCrop(image, w, h) {
  const [iw, ih] = dimensions(image);
  const scale = Math.max(w / iw, h / ih);
  return [(iw - w / scale) / 2, (ih - h / scale) / 2, w / scale, h / scale];
}

function coverPhoto(ctx, { image, radius = 0, zoom = 1 }, w, h) {
  if (radius) {
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, radius);
    ctx.clip();
  }
  const [x, y, cw, ch] = coverCrop(image, w, h);
  const inset = (1 - 1 / zoom) / 2;
  ctx.drawImage(image, x + cw * inset, y + ch * inset, cw / zoom, ch / zoom, 0, 0, w, h);
}

export function samplePhoto(image, height) {
  if (!usableImage(image) || (typeof OffscreenCanvas !== 'function' && typeof document === 'undefined')) return null;
  let sizes = photoSamples.get(image);
  if (!sizes) photoSamples.set(image, sizes = new Map());
  const h = Math.round(height * 96 / 1080);
  if (!sizes.has(h)) {
    const ctx = surface(96, h).getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, ...coverCrop(image, 1080, height), 0, 0, 96, h);
    sizes.set(h, { width: 96, height: h, data: ctx.getImageData(0, 0, 96, h).data });
  }
  return sizes.get(h);
}

function bottomShade(ctx, w, h, opacity, start, stops = []) {
  const shade = ctx.createLinearGradient(0, h * start, 0, h);
  shade.addColorStop(0, 'transparent');
  for (const [at, alpha] of stops) {
    shade.addColorStop((at - start) / (1 - start), `rgba(0,0,0,${alpha})`);
  }
  shade.addColorStop(1, `rgba(0,0,0,${opacity})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * start, w, h * (1 - start));
}

function mapPicture(ctx, { map, view, theme, showPlace = false, paper = false, radius = 0 }, w, h) {
  if (!view) return;
  if (paper) {
    ctx.save();
    windowClip(ctx, w, h, radius);
    colorBackground(ctx, { colors: ['#eee8dc'], grain: true }, w, h);
    ctx.restore();
  }
  if (!map) {
    ctx.save();
    windowClip(ctx, w, h, radius);
    ctx.strokeStyle = '#60514216';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = w / 2 % 48; x < w; x += 48) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = h / 2 % 48; y < h; y += 48) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  let pictures = mapPictures.get(map);
  if (!pictures) mapPictures.set(map, pictures = new Map());
  const key = [w, h, view.lat, view.lon, view.mpp, view.turn, theme, showPlace, radius].join('/');
  if (!pictures.has(key)) {
    const image = surface(w, h);
    const mapContext = image.getContext('2d');
    if (view.turn) {
      mapContext.translate(w, h);
      mapContext.rotate(Math.PI);
      // 지도와 길을 돌려도 장소 이름은 바로 읽을 수 있게 그린다.
      if (showPlace) for (const name of ['fillText', 'strokeText']) {
        const draw = mapContext[name].bind(mapContext);
        mapContext[name] = (value, x, y, ...args) => {
          mapContext.save();
          try {
            mapContext.translate(x, y);
            mapContext.rotate(Math.PI);
            draw(value, 0, 0, ...args);
          } finally {
            mapContext.restore();
          }
        };
      }
    }
    drawScene(mapContext, { w, h, view, map, theme, options: {
      frame: false, frameRadius: radius, compass: false, scaleBar: false, credit: false, names: showPlace,
    } });
    if (pictures.size >= 8) pictures.delete(pictures.keys().next().value);
    pictures.set(key, image);
  }
  ctx.drawImage(pictures.get(key), 0, 0);
  if (paper && theme === 'light') {
    ctx.save();
    windowClip(ctx, w, h, radius);
    ctx.fillStyle = ctx.createPattern(grainPattern(), 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function windowClip(ctx, w, h, radius, x = 0, y = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
}

function trimSprite(image) {
  const [w, h] = dimensions(image);
  const canvas = surface(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const bounds = alphaBounds(pixels, w, h, 24);
  return { ...(bounds ?? { x: 0, y: 0, w: 0, h: 0 }), foot: lowestFoot(pixels, w, h), outlines: new Map() };
}

// 가장 아래에서 만나는 불투명한 덩어리 중 가장 넓은 쪽이 땅을 딛는 발이다.
export function lowestFoot(pixels, w, h) {
  for (let y = h - 1; y >= 0; y--) {
    let width = 0, middle = 0, start = 0;
    for (let x = 0; x <= w; x++) {
      if (x < w && pixels[(y * w + x) * 4 + 3] >= 128) continue;
      if (x - start > width) {
        width = x - start;
        middle = (start + x) / 2;
      }
      start = x + 1;
    }
    if (width) return { x: middle, y: y + 1 };
  }
  return null;
}

export function supportFoot(image) {
  return usableImage(image) ? sprite(image).foot : null;
}

export function alphaBounds(pixels, w, h, threshold = 0) {
  let left = w, top = h, right = 0, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] <= threshold) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return left === w ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

export function cropTransparent(canvas, createCanvas = surface, margin = 0) {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const bounds = alphaBounds(pixels, width, height);
  if (!bounds) throw new Error(SHARE.emptySticker);
  const { x, y, w, h } = bounds;
  const padX = Math.ceil(w * margin), padY = Math.ceil(h * margin);
  const result = createCanvas(w + 2 * padX, h + 2 * padY);
  result.getContext('2d').drawImage(canvas, x, y, w, h, padX, padY, w, h);
  return result;
}

function sprite(image) {
  if (!sprites.has(image)) sprites.set(image, trimSprite(image));
  return sprites.get(image);
}

function outlinedSprite(image, crop, radius) {
  if (crop.outlines.has(radius)) return crop.outlines.get(radius);
  const pad = radius * 3;
  const canvas = surface(crop.w + 2 * pad, crop.h + 2 * pad);
  const mask = surface(canvas.width, canvas.height);
  const maskCtx = mask.getContext('2d');
  // 투명 윤곽을 여러 방향으로 넓혀 흰 테두리를 한 번 만든다.
  for (const ring of [.5, 1]) {
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12;
      maskCtx.drawImage(image, crop.x, crop.y, crop.w, crop.h,
        pad + Math.cos(angle) * radius * ring, pad + Math.sin(angle) * radius * ring, crop.w, crop.h);
    }
  }
  maskCtx.globalCompositeOperation = 'source-in';
  maskCtx.fillStyle = '#fff';
  maskCtx.fillRect(0, 0, mask.width, mask.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(mask, 0, 0);
  ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, pad, pad, crop.w, crop.h);
  const finished = { canvas, pad };
  if (crop.outlines.size >= 8) crop.outlines.delete(crop.outlines.keys().next().value);
  crop.outlines.set(radius, finished);
  return finished;
}

function paintSprite(ctx, image, crop, left, height, outline, bottom = 0) {
  const k = height / crop.h;
  if (!outline) return ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, left, bottom - height, crop.w * k, height);
  const { canvas, pad } = outlinedSprite(image, crop, Math.max(1, Math.round(outline / k)));
  ctx.drawImage(canvas, left - pad * k, bottom - height - pad * k, canvas.width * k, canvas.height * k);
}

export function characterPlacement(layer, runnerAspect, petAspect = 0) {
  const gap = petAspect ? layer.petGap : 0;
  const height = Math.min(layer.height, ((layer.maxWidth ?? Infinity) - gap) / (runnerAspect + petAspect * layer.petScale));
  const width = height * runnerAspect;
  const petHeight = petAspect ? height * layer.petScale : 0;
  const petWidth = petHeight * petAspect;
  const total = width + gap + petWidth;
  const left = layer.align === 'feet' ? -width / 2 : layer.align === 'right' ? -total : -total / 2;
  return { left, total, height, petLeft: left + width + gap, petHeight };
}

export function runnerPlacement(layer, assets = {}) {
  const images = layer.image ?? assets.character;
  const image = images?.[layer.pose] ?? images?.stand ?? images?.run;
  if (!usableImage(image)) return null;
  const crop = sprite(image);
  if (!(crop.w > 0 && crop.h > 0)) return null;
  const pet = layer.pet === true ? assets.pet : layer.pet;
  const petCrop = usableImage(pet) ? sprite(pet) : null;
  const anchor = layer.petAnchor && usableImage(layer.petAnchor) ? sprite(layer.petAnchor) : petCrop;
  const aspect = crop.w / crop.h;
  if (layer.align === 'foot') {
    const foot = supportFoot(image) ?? { x: crop.x + crop.w / 2, y: crop.y + crop.h };
    const height = layer.height;
    const k = height / crop.h;
    // 뒤집는 축을 지지발에 두면 뒤집은 뒤에도 같은 점을 딛는다.
    const left = (crop.x - foot.x) * k;
    const bottom = (crop.y + crop.h - foot.y) * k;
    const petHeight = anchor?.h > 0 ? layer.petHeight ?? height * layer.petScale : 0;
    const petLeft = left - (petHeight ? layer.petGap + petHeight * anchor.w / anchor.h : 0);
    return { left, total: crop.w * k, bottom, height, petHeight, petLeft, image, crop, pet, petCrop,
      flipCenter: 0, runnerCenter: 0 };
  }
  const placement = characterPlacement(layer, aspect, anchor?.h > 0 ? anchor.w / anchor.h : 0);
  const runnerCenter = placement.left + placement.height * aspect / 2;
  const flipCenter = layer.align === 'feet' ? 0 : placement.left + placement.total / 2;
  return { ...placement, image, crop, pet, petCrop, flipCenter,
    runnerCenter: layer.flip ? 2 * flipCenter - runnerCenter : runnerCenter };
}

export function runnerBox(layer) {
  const place = layer && runnerPlacement(layer);
  if (!place) return null;
  const { left, total, height, petHeight, flipCenter, bottom = 0 } = place;
  const start = layer.align === 'foot' ? place.petLeft : left;
  const end = left + total;
  return { left: layer.x + (layer.flip ? 2 * flipCenter - end : start),
    right: layer.x + (layer.flip ? 2 * flipCenter - start : end),
    top: layer.y - Math.max(height - bottom, petHeight), bottom: layer.y + bottom };
}

export function layerBounds(boxes) {
  if (!boxes.length) return null;
  return {
    left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)),
    top: Math.min(...boxes.map(box => box.top)), bottom: Math.max(...boxes.map(box => box.bottom)),
  };
}

export function lockupBounds(layers) {
  return layerBounds(layers.filter(layer => layer.record).flatMap(layer => {
    if (layer.kind === 'character') return runnerBox(layer) ?? [];
    if (['badge', 'route', 'image'].includes(layer.kind)) {
      return [{ left: layer.x, right: layer.x + (layer.w ?? layer.size), top: layer.y, bottom: layer.y + (layer.h ?? layer.size) }];
    }
    return textBounds(layer);
  }));
}

export function usableImage(image) {
  return image && image.complete !== false && dimensions(image).every(value => value > 0);
}

function character(ctx, layer, assets) {
  const place = runnerPlacement(layer, assets);
  if (!place) return;
  if (layer.clip) {
    const { x, y, w, h, radius } = layer.clip;
    windowClip(ctx, w, h, radius, x - layer.x, y - layer.y);
  }
  const { left, height, petHeight, petLeft, image, crop, pet, petCrop, bottom } = place;
  if (layer.footShadow) {
    const x = layer.align === 'foot' ? 0 : place.runnerCenter;
    ctx.beginPath();
    ctx.moveTo(x - height * .08, 1);
    ctx.lineTo(x + height * .08, 1);
    ctx.strokeStyle = 'rgba(0,0,0,.18)';
    ctx.lineWidth = Math.max(1, height * .01);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  if (layer.shadow) shadow(ctx, layer.shadow);
  if (layer.flip) {
    ctx.translate(2 * place.flipCenter, 0);
    ctx.scale(-1, 1);
  }
  paintSprite(ctx, image, crop, left, height, layer.outline, bottom);
  if (petHeight && petCrop?.h > 0) paintSprite(ctx, pet, petCrop, petLeft, petHeight, layer.outline);
}

function running(ctx, layer) {
  if (layer.clip) {
    const { x, y, w, h, radius } = layer.clip;
    windowClip(ctx, w, h, radius, x - layer.x, y - layer.y);
  }
  const image = frameAt(layer.image, layer.phase);
  if (!usableImage(image)) return;
  const crop = layer.trimFeet && sprite(image);
  const [w, h] = crop?.h ? [crop.w, crop.h] : dimensions(image);
  const height = layer.height;
  const width = height * w / h;
  // 지도에서처럼 컷을 고른다. 한 장만 있으면 발을 축으로 뛰는 움직임을 준다.
  const pose = !layer.clip && !layer.image.frames?.length && layer.phase ? runPose(layer.phase) : null;
  const stride = layer.stride ?? 1;
  if (pose) ctx.translate(0, -pose.lift * AMP * height * stride);
  if (layer.flip) ctx.scale(-1, 1);
  if (pose) ctx.rotate(pose.tilt * Math.PI / 180 * stride);
  if (crop?.h) {
    const foot = supportFoot(image) ?? { x: crop.x + w / 2, y: crop.y + h };
    ctx.drawImage(image, crop.x, crop.y, w, h, (crop.x - foot.x) * height / h,
      (crop.y - foot.y) * height / h, width, height);
  }
  else ctx.drawImage(image, -width / 2, -height, width, height);
}

function shadow(ctx, { color, blur, offset }) {
  const matrix = ctx.getTransform?.();
  const scale = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * scale;
  ctx.shadowOffsetY = offset * scale;
}

export function projectSharePoint(view, w, h, { lat, lon }) {
  const point = project(view, w, h, lat, lon);
  return view.turn ? { x: w - point.x, y: h - point.y } : point;
}

export function projectTrail(layer) {
  const segments = routeSegments(layer.route).filter(segment => segment.length > 1);
  if (!segments.length) return [];
  const { w, h } = layer;
  const inset = layer.inset ?? layer.width / 2 + 4;
  const view = layer.view ?? fitView(segments.flat(), w, h, inset);
  return segments.map(part => part.map(pt => projectSharePoint(view, w, h, pt)));
}

function path(ctx, layer) {
  const { w, h } = layer;
  const segments = layer.projected ?? projectTrail(layer);
  if (!segments.length) return;
  let dx = 0, dy = 0;
  if (layer.sticker) {
    let left = Infinity, bottom = -Infinity;
    for (const part of segments) for (const point of part) {
      left = Math.min(left, point.x);
      bottom = Math.max(bottom, point.y);
    }
    const inset = layer.inset ?? layer.width / 2 + 4;
    dx = inset - left;
    dy = h - inset - bottom;
  }
  if (!layer.record) windowClip(ctx, w, h, layer.radius ?? 0);
  ctx.beginPath();
  let tip;
  const { tip: partial } = layer;
  const last = partial?.part ?? segments.length - 1;
  for (let part = 0; part <= last; part++) {
    const segment = segments[part];
    const stop = partial && part === last ? partial.leg : segment.length - 1;
    for (let i = 0; i <= stop; i++) {
      tip = segment[i];
      if (i === 0) ctx.moveTo(tip.x + dx, tip.y + dy);
      else ctx.lineTo(tip.x + dx, tip.y + dy);
    }
    if (partial && part === last) ctx.lineTo(partial.x + dx, partial.y + dy);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha *= layer.opacity ?? 1;
  if (layer.shadow) shadow(ctx, layer.shadow);
  if (layer.glow) shadow(ctx, { color: layer.color, blur: layer.glow, offset: 0 });
  ctx.strokeStyle = layer.color;
  ctx.lineWidth = layer.width;
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  if (layer.core) {
    ctx.strokeStyle = layer.core;
    ctx.lineWidth = layer.width * .42;
    ctx.stroke();
  }
  if (layer.dot && tip) {
    ctx.beginPath();
    if (layer.sticker && layer.shadow) shadow(ctx, layer.shadow);
    ctx.arc(tip.x + dx, tip.y + dy, layer.width * (layer.sticker ? .79 : .62), 0, 2 * Math.PI);
    ctx.fillStyle = layer.core ?? layer.color;
    ctx.fill();
  }
  if (layer.arrival && tip) {
    ctx.beginPath();
    ctx.arc(tip.x + dx, tip.y + dy, layer.arrival.radius, 0, 2 * Math.PI);
    ctx.fillStyle = layer.arrival.color;
    ctx.fill();
  }
}

function font(ctx, size, weight, family = 'sans', tracking = 0) {
  ctx.font = `${weight} ${size}px ${family === 'serif' ? serif : sans}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking * size}px`;
}

function wrapped(measure, value, width, maxLines) {
  if (!width || !maxLines) return [value];
  const lines = [''];
  for (const line of value.split('\n')) {
    if (lines.at(-1)) lines.push('');
    for (const word of line.trim().split(/\s+/)) {
      const last = lines.at(-1);
      const joined = last ? `${last} ${word}` : word;
      if (last && measure(joined) > width) lines.push(word);
      else lines[lines.length - 1] = joined;
    }
  }
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(' ')];
}

function text(ctx, layer) {
  ctx.fillStyle = layer.color;
  ctx.textAlign = layer.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  if (layer.shadow) shadow(ctx, layer.shadow);
  font(ctx, layer.size, layer.weight ?? 700, layer.family, layer.tracking);
  const measure = line => layer.tabular ? tabularNumber(line, glyph => ctx.measureText(glyph).width).width : ctx.measureText(line).width;
  const lines = wrapped(measure, layer.text, layer.maxWidth, layer.maxLines);
  let nominalSize = layer.size;
  if (layer.inkHeight) {
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(lines[0]);
    const ink = actualBoundingBoxAscent + actualBoundingBoxDescent;
    if (ink > 0) nominalSize *= layer.inkHeight / ink;
    font(ctx, nominalSize, layer.weight ?? 700, layer.family, layer.tracking);
  }
  const longest = Math.max(...lines.map(measure));
  const size = longest > layer.maxWidth ? nominalSize * layer.maxWidth / longest : nominalSize;
  font(ctx, size, layer.weight ?? 700, layer.family, layer.tracking);
  const first = ctx.measureText(lines[0]);
  const ascent = first.actualBoundingBoxAscent;
  const baseline = layer.topAligned ? ascent : 0;
  if (layer.chip) {
    const { fill, padding: [vertical, horizontal] } = layer.chip;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(0, baseline - ascent - vertical, first.width + horizontal * 2,
      ascent + first.actualBoundingBoxDescent + vertical * 2, 5);
    ctx.fill();
    ctx.fillStyle = layer.color;
  }
  lines.forEach((line, i) => {
    const y = baseline + i * size * (layer.lineHeight ?? 1.12);
    if (layer.tabular) {
      for (const glyph of tabularNumber(line, char => ctx.measureText(char).width).glyphs) ctx.fillText(glyph.char, glyph.x, y);
    } else ctx.fillText(line, layer.chip?.padding[1] ?? 0, y);
  });
}

export function tabularNumber(value, measure) {
  const digitWidth = Math.max(...Array.from('0123456789', measure));
  let width = 0;
  const glyphs = Array.from(value, char => {
    const inkWidth = measure(char);
    const slot = /[0-9]/.test(char) ? digitWidth : /[.:]/.test(char) ? Math.min(inkWidth, digitWidth * .65) : inkWidth;
    const x = width + (slot - inkWidth) / 2;
    width += slot;
    return { char, x, width: slot };
  });
  return { width, glyphs };
}

function metric(ctx, layer) {
  const weight = layer.typeface === 'record' ? 900 : 700;
  let size = layer.size;
  let unit = layer.unitSize;
  const gap = layer.unitGap ?? (layer.unit ? 10 : 0);
  const tracking = layer.tabular ? 0 : -.02;
  if (layer.inkHeight) {
    font(ctx, size, weight);
    const digits = ctx.measureText('0123456789');
    const ink = digits.actualBoundingBoxAscent + digits.actualBoundingBoxDescent;
    if (ink) size *= layer.inkHeight / ink;
  }
  if (layer.unit && layer.unitInkHeight) {
    font(ctx, unit, 700);
    const glyph = ctx.measureText(layer.unit);
    const ink = glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent;
    if (ink) unit *= layer.unitInkHeight / ink;
  }
  const measure = (value = layer.value) => {
    font(ctx, size, weight, 'sans', tracking);
    const measured = ctx.measureText(value);
    const number = layer.tabular ? tabularNumber(value, char => ctx.measureText(char).width) : measured;
    const digit = layer.unit && !layer.unitInkHeight && ctx.measureText('0123456789');
    font(ctx, unit, 700);
    if (digit) {
      const glyph = ctx.measureText(layer.unit);
      const ink = glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent;
      if (ink > 0) unit *= (digit.actualBoundingBoxAscent + digit.actualBoundingBoxDescent) * .38 / ink;
      font(ctx, unit, 700);
    }
    return { number, total: number.width + gap + ctx.measureText(layer.unit).width, ascent: measured.actualBoundingBoxAscent };
  };
  let { number, total, ascent } = measure();
  const limitWidth = Math.max(total, layer.reserveValue ? measure(layer.reserveValue).total : 0);
  if (limitWidth > layer.maxWidth) {
    const k = (layer.maxWidth - gap) / (limitWidth - gap);
    size *= k;
    unit *= k;
    ({ number, total, ascent } = measure());
  }
  const x = layer.align === 'right' ? -total : layer.align === 'center' ? -total / 2 : 0;
  const baseline = layer.topAligned ? ascent : 0;
  ctx.fillStyle = layer.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (layer.shadow) shadow(ctx, layer.shadow);
  font(ctx, size, weight, 'sans', tracking);
  if (layer.tabular) {
    for (const glyph of number.glyphs) ctx.fillText(glyph.char, x + glyph.x, baseline);
  } else {
    ctx.fillText(layer.value, x, baseline);
  }
  font(ctx, unit, 700);
  if (layer.unit) ctx.fillText(layer.unit, x + number.width + gap, baseline);
  if (layer.label) {
    ctx.fillStyle = layer.labelColor ?? layer.color;
    font(ctx, labelSize, 600);
    ctx.fillText(layer.label, x + 2, baseline + (layer.labelOffset ?? -size * .8 - labelSize * .22 - labelGap));
  }
}

// Canvas 없이 기본 배치를 비교할 때 쓰는 글자 폭과 잉크 높이의 근삿값.
function approximateWidth(value, size) {
  let em = 0;
  for (const char of value) {
    if (char.codePointAt(0) > 127 && char !== '©' && char !== '–') em += 1;
    else if (/[ .:'"il]/.test(char)) em += .32;
    else em += .64;
  }
  return em * size;
}

export function textBounds(layer) {
  if (!layer.visible) return [];
  const { id, x, y, scale, align, maxWidth = Infinity } = layer;
  const box = (part, width, top, bottom, inset = 0, alignedWidth = width) => {
    const shift = align === 'right' ? alignedWidth : align === 'center' ? alignedWidth / 2 : 0;
    const left = x + (inset - shift) * scale;
    return { id, part, left, right: left + width * scale, top: y + top * scale, bottom: y + bottom * scale };
  };
  if (layer.kind === 'metric') {
    const valueWidth = layer.tabular ? tabularNumber(layer.value, char => approximateWidth(char, layer.size)).width
      : approximateWidth(layer.value, layer.size) - Array.from(layer.value).length * layer.size * .02;
    const gap = layer.unitGap ?? (layer.unit ? 10 : 0);
    const width = valueWidth + approximateWidth(layer.unit, layer.unitSize) + gap;
    const drawnWidth = Math.min(width, maxWidth);
    const size = layer.size * (drawnWidth - gap) / (width - gap);
    const top = -(layer.inkHeight ?? size * .82);
    const baseline = layer.topAligned ? -top : 0;
    const boxes = [box('value', drawnWidth, baseline + top, baseline + (layer.inkHeight ? 0 : size * .13))];
    if (layer.label) {
      const labelBaseline = baseline + (layer.labelOffset ?? -size * .8 - labelSize * .22 - labelGap);
      boxes.push(box('label', approximateWidth(layer.label, labelSize), labelBaseline - labelSize * .88,
        labelBaseline + labelSize * .22, 2, drawnWidth));
    }
    return boxes;
  }
  if (!['text', 'brand', 'credit'].includes(layer.kind)) return [];
  const measure = line => approximateWidth(line, layer.size) + Array.from(line).length * layer.size * (layer.tracking ?? 0);
  const lines = wrapped(measure, layer.text, layer.maxWidth, layer.maxLines);
  const shrink = Math.min(1, maxWidth / Math.max(1, ...lines.map(measure)));
  const size = layer.size * shrink;
  return lines.map((line, i) => {
    const baseline = (layer.topAligned ? size * .88 : 0) + i * size * (layer.lineHeight ?? 1.12);
    const bottom = layer.inkHeight && layer.topAligned ? layer.inkHeight : baseline + size * .22;
    return box('text', measure(line) * shrink, baseline - size * .88, bottom, layer.chip?.padding[1]);
  });
}

function badge(ctx, layer) {
  ctx.fillStyle = layer.fill;
  ctx.beginPath();
  const inset = layer.stroke ? .5 : 0;
  ctx.roundRect(inset, inset, layer.w - 2 * inset, layer.h - 2 * inset, layer.radius ?? 0);
  ctx.fill();
  if (layer.stroke) {
    ctx.strokeStyle = layer.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

const painters = {
  route: path, character, running, metric, text, credit: text, brand: text, badge,
  'map-window': (ctx, layer) => mapPicture(ctx, layer, layer.w, layer.h),
  'photo-window': (ctx, layer) => coverPhoto(ctx, layer, layer.w, layer.h),
  image: (ctx, layer) => {
    const [w, h] = dimensions(layer.image);
    if (w > 0 && h > 0) {
      const k = layer.size / Math.max(w, h);
      ctx.drawImage(layer.image, (layer.size - w * k) / 2, (layer.size - h * k) / 2, w * k, h * k);
    }
  },
};

// 바탕 → 큰 숫자 → 길 선 → 러너와 반려동물 → 제목과 보조 줄 → 서명과 출처.
export function shareLayerOrder(layer) {
  if (layer.kind === 'badge' || layer.kind.endsWith('-window')) return 0;
  if (layer.id === 'distance') return 1;
  if (layer.kind === 'route') return 2;
  if (layer.kind === 'character' || layer.kind === 'running') return 3;
  if (layer.kind === 'brand' || layer.kind === 'credit') return 5;
  return 4;
}

export function renderDesign(ctx, { size: [width, height], background, layers, clear = true }, assets = {}) {
  const k = width / 1080;
  const h = height / k;
  ctx.save();
  try {
    if (clear) ctx.clearRect(0, 0, width, height);
    ctx.scale(k, k);
    if (background.kind === 'color') colorBackground(ctx, background, 1080, h);
    if (background.kind === 'photo') {
      ctx.fillStyle = '#252422';
      ctx.fillRect(0, 0, 1080, h);
      coverPhoto(ctx, background, 1080, h);
    }
    if (background.kind === 'map') {
      mapPicture(ctx, { map: assets.map, ...background }, 1080, h);
      if (background.shade) bottomShade(ctx, 1080, h, background.shade, .65);
    }
    for (const layer of [...layers].sort((a, b) => shareLayerOrder(a) - shareLayerOrder(b))) {
      if (!layer.visible) continue;
      ctx.save();
      try {
        ctx.translate(layer.x, layer.y);
        ctx.rotate(layer.rotation);
        ctx.scale(layer.scale, layer.scale);
        ctx.globalAlpha *= layer.alpha ?? 1;
        painters[layer.kind]?.(ctx, layer, assets);
      } finally {
        ctx.restore();
      }
    }
  } finally {
    ctx.restore();
  }
}
