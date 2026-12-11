import { SHARE } from '../../copy/share.js';
import { routeSegments } from './geo.js';
import { drawScene, fitView, project } from './mapdraw.js';
import { getMapStyle } from './mapstyle.js';
import { frameAt } from './sprite.js';
import { themes } from './theme.js';
import { runPose, AMP } from '../../character/run-motion.js';

const sans = '"runee Sans", "Noto Sans KR", "Malgun Gothic", sans-serif';
const serif = '"runee Serif", "Noto Serif KR", "Batang", serif';
const sprites = new WeakMap();
const mapPictures = new WeakMap();
const photoSamples = new WeakMap();
const softBackings = new WeakMap();
const labelSize = 30;
const labelGap = 14;
let paperGrain;
let photoTextContext;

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

function photoBackground(ctx, background, w, h) {
  ctx.fillStyle = '#252422';
  ctx.fillRect(0, 0, w, h);
  coverPhoto(ctx, background, w, h);
}

export function samplePhoto(image, height) {
  if (!usableImage(image) || (typeof OffscreenCanvas !== 'function' && typeof document === 'undefined')) return null;
  let sizes = photoSamples.get(image);
  if (!sizes) photoSamples.set(image, sizes = new Map());
  const width = 1080;
  const h = Math.round(height);
  if (!sizes.has(h)) {
    const ctx = surface(width, h).getContext('2d', { willReadFrequently: true });
    photoBackground(ctx, { image }, width, h);
    sizes.set(h, { width, height: h, data: ctx.getImageData(0, 0, width, h).data });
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

function mapViewport(scene, w, h) {
  const { x = 0, y = 0 } = scene.shift ?? {};
  const side = Math.ceil(Math.abs(x));
  const vertical = Math.ceil(Math.abs(y));
  return { image: mapImage(scene, w + side * 2, h + vertical * 2),
    x: x - side, y: y - vertical };
}

function mapPicture(ctx, scene, w, h) {
  const { map, view, theme, paper = false, radius = 0, shift } = scene;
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
  const viewport = mapViewport(scene, w, h);
  if (shift) {
    ctx.save();
    windowClip(ctx, w, h, radius);
  }
  ctx.drawImage(viewport.image, viewport.x, viewport.y);
  if (shift) ctx.restore();
  if (paper && theme === 'light') {
    ctx.save();
    windowClip(ctx, w, h, radius);
    ctx.fillStyle = ctx.createPattern(grainPattern(), 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

function fadeMapCoverage(ctx, bbox, view, w, h) {
  if (bbox?.length !== 4 || !bbox.every(Number.isFinite)) return;
  const [south, west, north, east] = bbox;
  const a = projectSharePoint(view, w, h, { lat: north, lon: west });
  const b = projectSharePoint(view, w, h, { lat: south, lon: east });
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
  const fade = Math.min(h * .065, (right - left) / 2, (bottom - top) / 2);
  if (!(fade > 0)) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  for (const edge of [[left, 0, left + fade, 0], [right, 0, right - fade, 0],
    [0, top, 0, top + fade], [0, bottom, 0, bottom - fade]]) {
    const mask = ctx.createLinearGradient(...edge);
    mask.addColorStop(0, 'transparent');
    mask.addColorStop(.35, '#00000045');
    mask.addColorStop(.70, '#000000cc');
    mask.addColorStop(1, '#000');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function mapImage({ map, view, theme, showPlace, radius = 0, flatGround, featherCoverage }, w, h) {
  let pictures = mapPictures.get(map);
  if (!pictures) mapPictures.set(map, pictures = new Map());
  const key = [w, h, view.lat, view.lon, view.mpp, view.turn, theme, showPlace, radius, flatGround, featherCoverage, getMapStyle()].join('/');
  if (!pictures.has(key)) {
    const image = surface(w, h);
    const mapContext = image.getContext('2d');
    mapContext.save();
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
    // 지도 자료가 닿지 않는 곳까지 같은 테마의 땅 색을 깐다.
    const colors = themes[theme] ?? themes.game;
    drawScene(mapContext, { w, h, view, map, theme: flatGround ? { ...colors, map_bg2: colors.osm.land } : theme, options: {
      frame: false, frameRadius: radius, compass: false, scaleBar: false, credit: false, names: showPlace,
      grid: flatGround ? false : undefined,
    } });
    mapContext.restore();
    // 자료 경계에서 잘린 도로를 땅 색에 섞어, 화면 위아래가 띠처럼 갈리지 않게 한다.
    if (featherCoverage) fadeMapCoverage(mapContext, map.bbox, view, w, h);
    if (pictures.size >= 8) pictures.delete(pictures.keys().next().value);
    pictures.set(key, image);
  }
  return pictures.get(key);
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

function spriteSilhouette(image, crop, color) {
  crop.silhouettes ??= new Map();
  if (!crop.silhouettes.has(color)) {
    const canvas = surface(crop.w, crop.h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, crop.w, crop.h);
    crop.silhouettes.set(color, canvas);
  }
  return crop.silhouettes.get(color);
}

function paintSprite(ctx, image, crop, left, height, outline, bottom = 0, silhouette) {
  const k = height / crop.h;
  if (silhouette) return ctx.drawImage(spriteSilhouette(image, crop, silhouette), left, bottom - height, crop.w * k, height);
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
  const pet = layer.silhouette ? null : layer.pet === true ? assets.pet : layer.pet;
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
    const total = crop.w * k;
    const petRight = layer.petAtHeel ? Math.min(-layer.petGap, left + total * .18) : left - layer.petGap;
    const petLeft = petHeight ? petRight - petHeight * anchor.w / anchor.h : left;
    return { left, total, bottom, height, petHeight, petLeft, image, crop, pet, petCrop,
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

export function lockupBounds(layers, boundsOfText = textBounds) {
  return layerBounds(layers.filter(layer => layer.record).flatMap(layer => {
    if (layer.kind === 'character') return runnerBox(layer) ?? [];
    if (['badge', 'route', 'image'].includes(layer.kind)) {
      return [{ left: layer.x, right: layer.x + (layer.w ?? layer.size), top: layer.y, bottom: layer.y + (layer.h ?? layer.size) }];
    }
    return boundsOfText(layer);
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
  paintSprite(ctx, image, crop, left, height, layer.outline, bottom, layer.silhouette);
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
    paintSprite(ctx, image, crop, (crop.x - foot.x) * height / h, height, 0,
      (crop.y + h - foot.y) * height / h, layer.silhouette);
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
  const shift = layer.shift;
  return segments.map(part => part.map(pt => {
    const point = projectSharePoint(view, w, h, pt);
    return shift ? { x: point.x + shift.x, y: point.y + shift.y } : point;
  }));
}

// 가려져 끊긴 조각 사이의 거리는 세지 않는다.
export function trailMotion(projected) {
  const legs = [];
  let length = 0;
  for (const [part, points] of projected.entries()) {
    for (let leg = 0; leg < points.length - 1; leg++) {
      const a = points[leg], b = points[leg + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const span = Math.hypot(dx, dy);
      if (!span) continue;
      legs.push({ part, leg, a, dx, dy, span, from: length });
      length += span;
    }
  }
  if (!legs.length) return null;
  return {
    projected,
    at(progress) {
      const distance = progress * length;
      let lo = 0, hi = legs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (distance >= legs[mid + 1].from) lo = mid + 1;
        else hi = mid;
      }
      const { part, leg, a, dx, dy, from, span } = legs[lo];
      const p = Math.min(1, (distance - from) / span);
      return { part, leg, x: a.x + dx * p, y: a.y + dy * p, flip: dx < 0 };
    },
  };
}

function trailDensity(parts) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, length = 0;
  for (const part of parts) {
    let previous;
    for (const point of part) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
      if (previous) length += Math.hypot(point.x - previous.x, point.y - previous.y);
      previous = point;
    }
  }
  const diagonal = Math.hypot(right - left, bottom - top);
  return diagonal > 0 ? length / diagonal : 0;
}

function simplifyTrail(part, tolerance) {
  const last = part.length - 1;
  const keep = new Set([0, last]);
  const ranges = [[0, last]];
  while (ranges.length) {
    const [from, to] = ranges.pop();
    const a = part[from], b = part[to];
    const dx = b.x - a.x, dy = b.y - a.y;
    const span = dx * dx + dy * dy;
    let furthest = -1, distance = tolerance * tolerance;
    for (let i = from + 1; i < to; i++) {
      const x = part[i].x - a.x, y = part[i].y - a.y;
      const t = span ? Math.max(0, Math.min(1, (x * dx + y * dy) / span)) : 0;
      const gap = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (gap <= distance) continue;
      distance = gap;
      furthest = i;
    }
    if (furthest === -1) continue;
    keep.add(furthest);
    ranges.push([from, furthest], [furthest, to]);
  }
  return part.filter((_, i) => keep.has(i));
}

// 그림에 맞춘 좌표에서만 선을 줄인다. 가려진 구간을 건너뛰는 선은 만들지 않는다.
export function tidyTrail(projected, width) {
  const tangled = trailDensity(projected) > 3.2;
  if (!tangled) return { projected, width };
  const simplified = projected.map(part => simplifyTrail(part, width * 1.5));
  const density = trailDensity(simplified);
  if (density > 5) return null;
  return { projected: simplified, width: density > 3.2 ? width * .55 : width, tangled };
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
  ctx.globalAlpha *= layer.opacity ?? 1;
  ctx.save();
  if (layer.runnerCutout) {
    const box = layer.runnerCutout;
    // 엉킨 선은 러너와 반려동물 뒤에서 비우고, 발이 닿는 점은 남긴다.
    ctx.beginPath();
    ctx.rect(-w, -h, 3 * w, 3 * h);
    ctx.rect(box.left - layer.x - 2, box.top - layer.y - 2, box.right - box.left + 4, box.bottom - box.top + 4);
    ctx.clip('evenodd');
  }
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
  if (layer.edge) {
    ctx.strokeStyle = layer.edge.color;
    ctx.lineWidth = layer.width + 2 * layer.edge.width;
    ctx.stroke();
  }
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
  ctx.restore();
  ctx.shadowColor = 'transparent';
  if (layer.dot && tip) {
    ctx.beginPath();
    if (layer.sticker && layer.shadow) shadow(ctx, layer.shadow);
    ctx.arc(tip.x + dx, tip.y + dy, layer.width * (layer.sticker ? .79 : .62), 0, 2 * Math.PI);
    ctx.fillStyle = layer.core ?? layer.color;
    ctx.fill();
  }
  const arrival = layer.arrival?.point ?? tip;
  if (layer.arrival && arrival) {
    ctx.beginPath();
    if (layer.calendar && layer.shadow && layer.arrival.shadow !== false) shadow(ctx, layer.shadow);
    ctx.arc(arrival.x + dx, arrival.y + dy, layer.arrival.radius, 0, 2 * Math.PI);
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

function text(ctx, layer, _assets, write) {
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
  const letter = write ?? ((value, x, y) => {
    if (layer.outline) {
      ctx.strokeStyle = layer.outline.color;
      ctx.lineWidth = layer.outline.width * 2;
      ctx.lineJoin = 'round';
      ctx.strokeText(value, x, y);
    }
    ctx.fillText(value, x, y);
  });
  lines.forEach((line, i) => {
    const y = baseline + i * size * (layer.lineHeight ?? 1.12);
    if (layer.tabular) {
      for (const glyph of tabularNumber(line, char => ctx.measureText(char).width).glyphs) letter(glyph.char, glyph.x, y);
    } else letter(line, layer.chip?.padding[1] ?? 0, y);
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

function metric(ctx, layer, _assets, write = (value, x, y) => ctx.fillText(value, x, y)) {
  const weight = layer.typeface === 'record' ? 900 : 700;
  let size = layer.size;
  const gap = layer.unitGap ?? (layer.unit ? 10 : 0);
  const tracking = layer.tabular ? 0 : -.02;
  font(ctx, size, weight);
  const digits = ctx.measureText('0123456789');
  const digitInk = digits.actualBoundingBoxAscent + digits.actualBoundingBoxDescent;
  if (layer.inkHeight && digitInk) size *= layer.inkHeight / digitInk;
  const unitInk = layer.unitInkHeight ?? (layer.inkHeight ?? digitInk) * .38;
  const unitSize = value => {
    if (!value) return layer.unitSize;
    font(ctx, layer.unitSize, 700);
    const glyph = ctx.measureText(value);
    const ink = glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent;
    return ink > 0 ? layer.unitSize * unitInk / ink : layer.unitSize;
  };
  let unit = unitSize(layer.unit);
  let reserveUnit = layer.reserveValue ? unitSize('km') : 0;
  const measure = (value, suffix, suffixSize) => {
    font(ctx, size, weight, 'sans', tracking);
    const measured = ctx.measureText(value);
    const number = layer.tabular ? tabularNumber(value, char => ctx.measureText(char).width) : measured;
    font(ctx, suffixSize, 700);
    return { number, total: number.width + gap + ctx.measureText(suffix).width, ascent: measured.actualBoundingBoxAscent };
  };
  const actual = () => measure(layer.value, layer.unit, unit);
  const widthFor = total => Math.max(total, layer.reserveValue ? measure(layer.reserveValue, 'km', reserveUnit).total : 0);
  let { number, total, ascent } = actual();
  let limitWidth = widthFor(total);
  for (let attempt = 0; limitWidth > layer.maxWidth && layer.maxWidth > gap && attempt < 3; attempt++) {
    const k = (layer.maxWidth - gap) / (limitWidth - gap);
    size *= k;
    unit *= k;
    reserveUnit *= k;
    ({ number, total, ascent } = actual());
    limitWidth = widthFor(total);
  }
  const x = layer.align === 'right' ? -total : layer.align === 'center' ? -total / 2 : 0;
  const baseline = layer.topAligned ? ascent : 0;
  ctx.fillStyle = layer.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (layer.shadow) shadow(ctx, layer.shadow);
  font(ctx, size, weight, 'sans', tracking);
  if (layer.tabular) {
    for (const glyph of number.glyphs) write(glyph.char, x + glyph.x, baseline);
  } else {
    write(layer.value, x, baseline);
  }
  font(ctx, unit, 700);
  if (layer.unit) write(layer.unit, x + number.width + gap, baseline);
  if (layer.label) {
    ctx.fillStyle = layer.labelColor ?? layer.color;
    font(ctx, labelSize, 600);
    write(layer.label, x + 2, baseline + (layer.labelOffset ?? -size * .8 - labelSize * .22 - labelGap));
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

// 사진 배치의 각 줄은 그릴 때 쓰는 글꼴과 배율로 잰다.
export function photoTextBounds(layer) {
  if (typeof OffscreenCanvas !== 'function' && typeof document === 'undefined') return textBounds(layer);
  const ctx = photoTextContext ??= surface(1, 1).getContext('2d');
  if (!ctx?.measureText) return textBounds(layer);
  const glyphs = [];
  const draw = layer.kind === 'metric' ? metric : text;
  draw(ctx, layer, null, (value, x, y) => {
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right,
      actualBoundingBoxAscent: top, actualBoundingBoxDescent: bottom } = ctx.measureText(value);
    if (left + right > 0 && top + bottom > 0) glyphs.push({
      left: layer.x + (x - left) * layer.scale, right: layer.x + (x + right) * layer.scale,
      top: layer.y + (y - top) * layer.scale, bottom: layer.y + (y + bottom) * layer.scale,
    });
  });
  const box = layerBounds(glyphs);
  return box ? [{ ...box, id: layer.id }] : textBounds(layer);
}

function badge(ctx, layer) {
  if (layer.shadow) shadow(ctx, layer.shadow);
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

function inkStamp(ctx, { radius, innerRadius, value, caption, rim, color, seed, singleRing, shadow: stickerShadow }) {
  const turn = Math.PI * 2;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const alpha = ctx.globalAlpha;
  const ring = (r, width, opacity) => {
    const segments = 52;
    for (let i = 0; i < segments; i++) {
      const pressure = random();
      const start = i / segments * turn;
      ctx.beginPath();
      ctx.arc(0, 0, r * radius, start, start + turn / segments * (pressure < .10 ? .46 : 1.015));
      ctx.lineWidth = width * (.31 + pressure * .69) * radius;
      ctx.globalAlpha = alpha * opacity * (.65 + pressure * .35);
      ctx.stroke();
    }
  };
  ctx.strokeStyle = ctx.fillStyle = color;
  if (stickerShadow) shadow(ctx, stickerShadow);
  ring(.93, singleRing ? .095 : .14, .97);
  ctx.shadowColor = 'transparent';
  if (!singleRing) ring(.803, .043, .82);
  // 눌린 잉크의 옅은 얼룩은 같은 날에 같은 모양으로 남는다.
  ctx.globalAlpha = alpha * .075;
  ctx.beginPath();
  for (let i = 0; i < 84; i++) {
    const angle = random() * turn;
    const r = Math.sqrt(random()) * innerRadius;
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    const size = (.006 + random() * .028) * radius;
    ctx.moveTo(x + size, y);
    ctx.arc(x, y, size, 0, turn);
  }
  ctx.fill();
  if (stickerShadow) shadow(ctx, stickerShadow);
  ctx.globalAlpha = alpha * .96;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const limit = innerRadius * 2 * .8;
  const line = (text, size, weight, y) => {
    font(ctx, size, weight);
    const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = ctx.measureText(text);
    const measured = Math.max(width, (actualBoundingBoxLeft ?? 0) + (actualBoundingBoxRight ?? 0));
    if (measured > limit) font(ctx, size * limit / measured * .99, weight);
    ctx.fillText(text, 0, y);
  };
  line(value, radius * .75, 850, radius * .075);
  line(caption, radius * .27, 700, radius * (rim ? .34 : .45));
  if (!rim) return;

  // 아래쪽 호를 따라 글자 폭만큼씩 돌려 중심을 맞춘다.
  const track = innerRadius * .86;
  const glyphs = Array.from(rim);
  const span = () => glyphs.map(glyph => ctx.measureText(glyph).width);
  const size = radius * .14;
  font(ctx, size, 700);
  const width = span().reduce((sum, advance) => sum + advance, 0);
  if (width > track * 2.08) font(ctx, size * track * 2.08 / width, 700);
  const advances = span().map(advance => advance / track);
  let start = -advances.reduce((sum, advance) => sum + advance, 0) / 2;
  glyphs.forEach((glyph, i) => {
    const angle = start + advances[i] / 2;
    ctx.save();
    ctx.translate(Math.sin(angle) * track, Math.cos(angle) * track);
    ctx.rotate(-angle);
    ctx.fillText(glyph, 0, 0);
    ctx.restore();
    start += advances[i];
  });
}

function softBacking(ctx, layer) {
  const step = 2;
  let image = softBackings.get(layer);
  if (!image) {
    const { x, y, w, h, rows, padding, feather, color: [r, g, b] } = layer;
    image = surface(w / step, h / step);
    const mask = image.getContext('2d');
    const pixels = mask.createImageData(image.width, image.height);
    for (const row of rows) {
      const left = row.left - x - padding, right = row.right - x + padding;
      const top = row.top - y - padding, bottom = row.bottom - y + padding;
      const endX = Math.min(image.width, Math.ceil((right + feather) / step));
      const endY = Math.min(image.height, Math.ceil((bottom + feather) / step));
      for (let py = Math.max(0, Math.floor((top - feather) / step)); py < endY; py++) {
        const cy = (py + .5) * step;
        const dy = Math.max(top - cy, cy - bottom, 0);
        for (let px = Math.max(0, Math.floor((left - feather) / step)); px < endX; px++) {
          const cx = (px + .5) * step;
          const dx = Math.max(left - cx, cx - right, 0);
          const t = Math.max(0, 1 - Math.hypot(dx, dy) / feather);
          const alpha = Math.round(255 * t * t * (3 - 2 * t));
          const at = (py * image.width + px) * 4;
          // 가까운 글줄끼리 겹쳐도 받침의 불투명도는 높아지지 않는다.
          if (alpha > pixels.data[at + 3]) pixels.data.set([r, g, b, alpha], at);
        }
      }
    }
    mask.putImageData(pixels, 0, 0);
    softBackings.set(layer, image);
  }
  ctx.drawImage(image, 0, 0, image.width * step, image.height * step);
}

const painters = {
  route: path, character, running, metric, text, credit: text, brand: text, badge,
  'ink-stamp': inkStamp,
  'soft-backing': softBacking,
  'day-dot': (ctx, layer) => {
    if (layer.shadow) shadow(ctx, layer.shadow);
    ctx.beginPath();
    ctx.arc(0, 0, layer.radius, 0, Math.PI * 2);
    if (layer.filled) {
      ctx.fillStyle = layer.color;
      ctx.fill();
    } else {
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      ctx.stroke();
    }
  },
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
  if (layer.calendar || layer.kind === 'badge' || layer.kind === 'soft-backing' || layer.kind.endsWith('-window')) return 0;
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
    if (background.kind === 'photo') photoBackground(ctx, background, 1080, h);
    if (background.kind === 'map') {
      if (background.flatGround) {
        ctx.fillStyle = background.colors[0];
        ctx.fillRect(0, 0, 1080, h);
      }
      ctx.save();
      ctx.globalAlpha *= background.mapAlpha ?? 1;
      mapPicture(ctx, { map: assets.map, ...background }, 1080, h);
      ctx.restore();
      if (background.shade) bottomShade(ctx, 1080, h, background.shade, .65);
    }
    for (const layer of [...layers].sort((a, b) => shareLayerOrder(a) - shareLayerOrder(b))) {
      if (!layer.visible) continue;
      ctx.save();
      try {
        const cutout = layer.tangled && (layer.runnerCutout ?? runnerBox(layers.find(item => item.id === 'runner' && item.visible)));
        ctx.translate(layer.x, layer.y);
        ctx.rotate(layer.rotation);
        ctx.scale(layer.scale, layer.scale);
        ctx.globalAlpha *= layer.alpha ?? 1;
        painters[layer.kind]?.(ctx, cutout ? { ...layer, runnerCutout: cutout } : layer, assets);
      } finally {
        ctx.restore();
      }
    }
  } finally {
    ctx.restore();
  }
}
