const BACKGROUND_TOLERANCE = 34;

function canvasOf(width, height) {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function clearBackground(data, width, height) {
  const bottom = (height - 1) * width;
  const corners = [0, width - 1, bottom, bottom + width - 1]
    .map(pixel => data.subarray(pixel * 4, pixel * 4 + 3));
  const queue = new Uint32Array(width * height);
  const seen = new Uint8Array(queue.length);
  let head = 0;
  let tail = 0;

  function visit(pixel) {
    if (seen[pixel]) return;
    seen[pixel] = 1;
    const offset = pixel * 4;
    for (const [r, g, b] of corners) {
      const dr = r - data[offset];
      const dg = g - data[offset + 1];
      const db = b - data[offset + 2];
      if (dr * dr + dg * dg + db * db <= BACKGROUND_TOLERANCE ** 2) {
        data[offset + 3] = 0;
        queue[tail++] = pixel;
        return;
      }
    }
  }

  for (let x = 0; x < width; x++) {
    visit(x);
    visit(bottom + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const pixel = queue[head++];
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < bottom) visit(pixel + width);
  }
}

function alphaBounds(data, width, height) {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function drawOutline(ctx, foreground, radius) {
  const { width, height } = foreground;
  const { data } = foreground.getContext("2d").getImageData(0, 0, width, height);
  const outline = ctx.createImageData(width, height);
  const spans = Array.from({ length: radius + 1 }, (_, y) => Math.floor(Math.sqrt(radius ** 2 - y ** 2)));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      if (data[offset + 3] === 255) continue;
      let alpha = 0;
      for (let row = Math.max(0, y - radius); row <= Math.min(height - 1, y + radius) && alpha < 255; row++) {
        const span = spans[Math.abs(row - y)];
        for (let column = Math.max(0, x - span); column <= Math.min(width - 1, x + span); column++) {
          alpha = Math.max(alpha, data[(row * width + column) * 4 + 3]);
          if (alpha === 255) break;
        }
      }
      if (!alpha) continue;
      outline.data.set([255, 255, 255, alpha], offset);
    }
  }
  ctx.putImageData(outline, 0, 0);
}

function fallbackSprite(maxH = 72) {
  const size = Math.min(72, maxH);
  const canvas = canvasOf(size, size);
  const ctx = canvas.getContext("2d");
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.37, 0, Math.PI * 2);
  ctx.fillStyle = "#4ac9f3";
  ctx.fill();
  return canvas;
}

export function prepareSprite(source, { outlinePx = 6, maxH = 256 } = {}) {
  if (!Number.isInteger(maxH) || maxH < 1 || !Number.isFinite(outlinePx) || outlinePx < 0) {
    throw new RangeError("캐릭터 그림의 크기와 테두리를 확인해 주세요.");
  }
  const width = source?.naturalWidth ?? source?.width;
  const height = source?.naturalHeight ?? source?.height;
  if (!width || !height) return fallbackSprite(maxH);

  const work = canvasOf(width, height);
  const ctx = work.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height);
  let hasAlpha = false;
  for (let i = 3; i < pixels.data.length && !hasAlpha; i += 4) hasAlpha = pixels.data[i] < 255;
  if (!hasAlpha) {
    clearBackground(pixels.data, width, height);
    ctx.putImageData(pixels, 0, 0);
  }

  const bounds = alphaBounds(pixels.data, width, height);
  if (bounds.w <= 0 || bounds.h <= 0) return fallbackSprite(maxH);
  const radius = Math.min(Math.round(outlinePx), Math.floor((maxH - 1) / 2));
  const scale = Math.min(1, (maxH - radius * 2) / bounds.h);
  const w = Math.max(1, Math.round(bounds.w * scale));
  const h = Math.max(1, Math.round(bounds.h * scale));
  const foreground = canvasOf(w + radius * 2, h + radius * 2);
  const foregroundCtx = foreground.getContext("2d", { willReadFrequently: true });
  foregroundCtx.imageSmoothingQuality = "high";
  foregroundCtx.drawImage(work, bounds.x, bounds.y, bounds.w, bounds.h, radius, radius, w, h);
  if (!radius) return foreground;

  const result = canvasOf(foreground.width, foreground.height);
  const resultCtx = result.getContext("2d");
  drawOutline(resultCtx, foreground, radius);
  resultCtx.drawImage(foreground, 0, 0);
  return result;
}

// 달리기 움직임 컷 여러 장(character.runFrames)을 같은 틀로 다듬는다(인증 품질 2차, 2026-11-19).
// 모든 컷을 합친 범위로 똑같이 잘라야 발 위치·튀어 오름이 컷마다 어긋나지 않는다. 돌려주는 첫 컷에 .frames(전부)가 붙는다.
export function prepareFrames(sources, { outlinePx = 6, maxH = 256 } = {}) {
  const list = (sources ?? []).filter(source => (source?.naturalWidth ?? source?.width) > 0);
  if (!list.length) return null;
  const W = Math.max(...list.map(source => source.naturalWidth ?? source.width));
  const H = Math.max(...list.map(source => source.naturalHeight ?? source.height));
  const works = list.map(source => {
    const work = canvasOf(W, H);
    const ctx = work.getContext("2d", { willReadFrequently: true });
    const sw = source.naturalWidth ?? source.width;
    const sh = source.naturalHeight ?? source.height;
    ctx.drawImage(source, Math.round((W - sw) / 2), H - sh);   // 가운데·바닥 맞춤
    return work;
  });
  let left = W, right = -1, top = H, bottom = -1;
  for (const work of works) {
    const b = alphaBounds(work.getContext("2d").getImageData(0, 0, W, H).data, W, H);
    if (b.w <= 0 || b.h <= 0) continue;
    left = Math.min(left, b.x); top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.w - 1); bottom = Math.max(bottom, b.y + b.h - 1);
  }
  if (right < left) return null;
  const bounds = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
  const radius = Math.min(Math.round(outlinePx), Math.floor((maxH - 1) / 2));
  const scale = Math.min(1, (maxH - radius * 2) / bounds.h);
  const w = Math.max(1, Math.round(bounds.w * scale));
  const h = Math.max(1, Math.round(bounds.h * scale));
  const frames = works.map(work => {
    const foreground = canvasOf(w + radius * 2, h + radius * 2);
    const fctx = foreground.getContext("2d", { willReadFrequently: true });
    fctx.imageSmoothingQuality = "high";
    fctx.drawImage(work, bounds.x, bounds.y, bounds.w, bounds.h, radius, radius, w, h);
    if (!radius) return foreground;
    const result = canvasOf(foreground.width, foreground.height);
    const rctx = result.getContext("2d");
    drawOutline(rctx, foreground, radius);
    rctx.drawImage(foreground, 0, 0);
    return result;
  });
  const first = frames[0];
  first.frames = frames;
  return first;
}

// 컷 고르기: phase(0~1, 한 걸음 주기 안의 자리) → 그릴 그림. 컷이 없으면 그림 그대로
export function frameAt(img, phase = 0) {
  const frames = img?.frames;
  if (!frames?.length) return img;
  const i = Math.floor((((phase % 1) + 1) % 1) * frames.length) % frames.length;
  return frames[i];
}

export async function loadSprite(url) {
  if (url) {
    try {
      const image = await new Promise((resolve, reject) => {
        const source = new Image();
        source.crossOrigin = "anonymous";
        source.onload = () => resolve(source);
        source.onerror = reject;
        source.src = url;
      });
      return prepareSprite(image);
    } catch {
      // A missing or unreadable image still leaves a marker on the map.
    }
  }
  return fallbackSprite();
}
