const PALETTE_SIZE = 256;
const SAMPLE_FRAMES = 4;
const COLOR_BINS = 1 << 15;
const CLEAR_CODE = 256;
const END_CODE = 257;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

class GifBytes {
  buffer = new Uint8Array(4096);
  length = 0;

  byte(value) {
    if (this.length === this.buffer.length) {
      const larger = new Uint8Array(this.length * 2);
      larger.set(this.buffer);
      this.buffer = larger;
    }
    this.buffer[this.length++] = value;
  }

  word(value) {
    this.byte(value);
    this.byte(value >> 8);
  }

  bytes(values) {
    for (const value of values) this.byte(value);
  }
}

function colorBin(r, g, b) {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
}

function overWhite(channel, alpha) {
  return 255 - Math.round((255 - channel) * alpha / 255);
}

function buildPalette(frames) {
  const bins = new Uint32Array(COLOR_BINS * 4);
  for (const [index, { rgba }] of frames.entries()) {
    const stride = Math.max(1, Math.floor(rgba.length / (4 * 65536)));
    for (let i = 4 * (index % stride); i < rgba.length; i += 4 * stride) {
      const alpha = rgba[i + 3];
      const r = overWhite(rgba[i], alpha);
      const g = overWhite(rgba[i + 1], alpha);
      const b = overWhite(rgba[i + 2], alpha);
      const offset = colorBin(r, g, b) * 4;
      bins[offset] += r;
      bins[offset + 1] += g;
      bins[offset + 2] += b;
      bins[offset + 3]++;
    }
  }

  const colors = [];
  for (let i = 0; i < bins.length; i += 4) {
    const count = bins[i + 3];
    if (count) colors.push([bins[i] / count, bins[i + 1] / count, bins[i + 2] / count, count]);
  }

  function colorBox(entries) {
    const min = [255, 255, 255];
    const max = [0, 0, 0];
    let population = 0;
    for (const color of entries) {
      population += color[3];
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], color[c]);
        max[c] = Math.max(max[c], color[c]);
      }
    }

    let channel = 0;
    for (let c = 1; c < 3; c++) {
      if (max[c] - min[c] > max[channel] - min[channel]) channel = c;
    }
    const score = entries.length > 1 ? (max[channel] - min[channel]) * population : 0;
    return { entries, channel, population, score };
  }

  const boxes = [colorBox(colors)];
  while (boxes.length < PALETTE_SIZE) {
    let index = 0;
    for (let i = 1; i < boxes.length; i++) {
      if (boxes[i].score > boxes[index].score) index = i;
    }
    const { entries, channel, population, score } = boxes[index];
    if (!score) break;

    entries.sort((a, b) => a[channel] - b[channel]);
    let split = 0;
    let leftPopulation = 0;
    do {
      leftPopulation += entries[split++][3];
    } while (split < entries.length - 1 && leftPopulation < population / 2);
    boxes[index] = colorBox(entries.slice(0, split));
    boxes.push(colorBox(entries.slice(split)));
  }

  return boxes.map(({ entries, population }) => {
    const sum = [0, 0, 0];
    for (const color of entries) {
      for (let c = 0; c < 3; c++) sum[c] += color[c] * color[3];
    }
    return sum.map(value => Math.round(value / population));
  });
}

function indexPixels(rgba, width, palette, cache, dither) {
  const result = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < result.length; i++) {
    const offset = i * 4;
    const alpha = rgba[offset + 3];
    let r = alpha === 255 ? rgba[offset] : overWhite(rgba[offset], alpha);
    let g = alpha === 255 ? rgba[offset + 1] : overWhite(rgba[offset + 1], alpha);
    let b = alpha === 255 ? rgba[offset + 2] : overWhite(rgba[offset + 2], alpha);
    if (dither) {
      const bias = BAYER[((Math.floor(i / width) & 3) << 2) | ((i % width) & 3)] - 8;
      r = Math.max(0, Math.min(255, r + bias));
      g = Math.max(0, Math.min(255, g + bias));
      b = Math.max(0, Math.min(255, b + bias));
    }

    const bin = colorBin(r, g, b);
    let best = cache[bin];
    if (best === -1) {
      let error = Infinity;
      for (let p = 0; p < palette.length; p++) {
        const color = palette[p];
        const dr = color[0] - r;
        const dg = color[1] - g;
        const db = color[2] - b;
        const distance = dr * dr + dg * dg + db * db;
        if (distance < error) {
          error = distance;
          best = p;
        }
      }
      cache[bin] = best;
    }
    result[i] = best;
  }
  return result;
}

function changedRect(current, previous, width, height) {
  if (!previous) return { x: 0, y: 0, w: width, h: height };
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (current[i] === previous[i]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }

  // GIF still needs an image block to carry the delay of an unchanged frame.
  if (right === -1) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

function writeLzw(out, pixels, stride, { x, y, w, h }) {
  out.byte(8);
  const block = new Uint8Array(255);
  let length = 0;
  let bits = 0;
  let buffered = 0;
  let codeWidth = 9;
  let nextCode = END_CODE + 1;
  const keys = new Int32Array(8192);
  const codes = new Uint16Array(keys.length);

  function flushBlock() {
    out.byte(length);
    out.bytes(block.subarray(0, length));
    length = 0;
  }

  function pushByte(byte) {
    block[length++] = byte;
    if (length === block.length) flushBlock();
  }

  function emit(code) {
    buffered |= code << bits;
    bits += codeWidth;
    while (bits >= 8) {
      pushByte(buffered & 255);
      buffered >>>= 8;
      bits -= 8;
    }
  }

  function emitPrefix(prefix) {
    emit(prefix);
    // The decoder adds the preceding entry after reading this code.
    if (nextCode === 1 << codeWidth && codeWidth < 12) codeWidth++;
  }

  emit(CLEAR_CODE);
  let prefix = pixels[y * stride + x];
  for (let row = y; row < y + h; row++) {
    const start = row * stride + x;
    for (let i = start + Number(row === y); i < start + w; i++) {
      const pixel = pixels[i];
      const key = ((prefix << 8) | pixel) + 1;
      let slot = (key ^ (key >>> 11)) & (keys.length - 1);
      while (keys[slot] && keys[slot] !== key) slot = (slot + 1) & (keys.length - 1);
      if (keys[slot]) {
        prefix = codes[slot];
        continue;
      }

      emitPrefix(prefix);
      if (nextCode === 4096) {
        emit(CLEAR_CODE);
        keys.fill(0);
        codeWidth = 9;
        nextCode = END_CODE + 1;
      } else {
        keys[slot] = key;
        codes[slot] = nextCode++;
      }
      prefix = pixel;
    }
  }
  emitPrefix(prefix);
  emit(END_CODE);
  if (bits) pushByte(buffered);
  if (length) flushBlock();
  out.byte(0);
}

const now = () => globalThis.performance?.now() ?? Date.now();

export function createGifEncoder({ width, height, loop = 0, dither = false }) {
  if (![width, height].every(value => Number.isInteger(value) && value > 0 && value <= 65535)) {
    throw new RangeError("GIF의 가로와 세로는 1~65535픽셀이어야 해요.");
  }
  if (!Number.isInteger(loop) || loop < 0 || loop > 65535) {
    throw new RangeError("GIF 반복 횟수는 0~65535여야 해요.");
  }

  const out = new GifBytes();
  const pending = [];
  const cache = new Int16Array(COLOR_BINS).fill(-1);
  let palette;
  let previous;
  let result;
  let totalDelay = 0;
  let writtenDelay = 0;
  const stats = { paletteMs: 0, indexMs: 0, diffMs: 0, lzwMs: 0 }; // 어느 단계가 무거운지 재려고 모은다(시간 합계)

  function writeFrame({ rgba, delayMs }) {
    let t = now();
    const pixels = indexPixels(rgba, width, palette, cache, dither);
    stats.indexMs += now() - t; t = now();
    const rect = changedRect(pixels, previous, width, height);
    stats.diffMs += now() - t; t = now();
    totalDelay += delayMs / 10;
    const delay = Math.min(65535, Math.max(0, Math.round(totalDelay) - writtenDelay));
    writtenDelay += delay;
    out.bytes([0x21, 0xf9, 4, 4]); // Keep the previous image behind a smaller frame.
    out.word(delay);
    out.bytes([0, 0, 0x2c]);
    for (const value of [rect.x, rect.y, rect.w, rect.h]) out.word(value);
    out.byte(0);
    writeLzw(out, pixels, width, rect);
    stats.lzwMs += now() - t;
    previous = pixels;
  }

  function start() {
    const t = now();
    palette = buildPalette(pending);
    stats.paletteMs += now() - t;
    out.bytes([71, 73, 70, 56, 57, 97]); // GIF89a
    out.word(width);
    out.word(height);
    out.bytes([0xf7, 0, 0]);
    for (let i = 0; i < PALETTE_SIZE; i++) out.bytes(palette[i] ?? palette[0]);
    out.bytes([0x21, 0xff, 11, 78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, 3, 1]);
    out.word(loop);
    out.byte(0);
    for (const frame of pending) writeFrame(frame);
    pending.length = 0;
  }

  return {
    stats,
    // GIF output is opaque. Composite source alpha over white before quantizing.
    addFrame(rgba, delayMs) {
      if (result) throw new Error("이미 GIF를 만들었어요.");
      if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== width * height * 4) {
        throw new TypeError("GIF 장면의 픽셀 수가 그림 크기와 맞지 않아요.");
      }
      if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > 655350) {
        throw new RangeError("GIF 장면의 재생 시간이 범위를 벗어났어요.");
      }
      if (palette) {
        writeFrame({ rgba, delayMs });
        return;
      }

      pending.push({ rgba: rgba.slice(), delayMs });
      if (pending.length === SAMPLE_FRAMES) start();
    },

    finish() {
      if (result) return result;
      if (!palette && pending.length === 0) throw new Error("GIF에 넣을 그림이 없어요.");
      if (!palette) start();
      out.byte(0x3b);
      result = out.buffer.subarray(0, out.length);
      previous = null;
      return result;
    },
  };
}
