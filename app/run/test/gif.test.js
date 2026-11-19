import assert from "node:assert/strict";
import test from "node:test";
import { createGifEncoder } from "../lib/gif.js";

function decodeLzw(bytes, minCodeSize) {
  const literalCount = 1 << minCodeSize;
  const clear = literalCount;
  const end = clear + 1;
  let dictionary = [];
  let width;
  let previous;
  let bit = 0;
  let clears = 0;
  const widths = new Set();
  const pixels = [];

  while (bit + width <= bytes.length * 8 || bit === 0) {
    width ??= minCodeSize + 1;
    widths.add(width);
    let code = 0;
    for (let i = 0; i < width; i++, bit++) code |= ((bytes[bit >> 3] >> (bit & 7)) & 1) << i;
    if (code === end) return { pixels, clears, widths };
    if (code === clear) {
      dictionary = Array.from({ length: literalCount }, (_, value) => [value]);
      dictionary.length = end + 1;
      width = minCodeSize + 1;
      previous = undefined;
      clears++;
      continue;
    }
    const entry = dictionary[code] ?? (code === dictionary.length && previous && [...previous, previous[0]]);
    assert.ok(entry, "unknown LZW code " + code);
    for (const index of entry) pixels.push(index);
    if (previous && dictionary.length < 4096) {
      dictionary.push([...previous, entry[0]]);
      if (dictionary.length === 1 << width && width < 12) width++;
    }
    previous = entry;
  }
  assert.fail("missing LZW end code");
}

function decodeGif(bytes) {
  let pos = 0;
  function byte() {
    assert.ok(pos < bytes.length, "unexpected end of GIF");
    return bytes[pos++];
  }
  function word() {
    return byte() | (byte() << 8);
  }
  function blocks() {
    const data = [];
    for (let count = byte(); count; count = byte()) {
      for (let i = 0; i < count; i++) data.push(byte());
    }
    return data;
  }

  const header = String.fromCharCode(...bytes.subarray(0, 6));
  pos = 6;
  const width = word();
  const height = word();
  const flags = byte();
  const background = byte();
  byte();
  assert.ok(flags & 0x80, "global palette is required");
  const palette = Array.from({ length: 2 << (flags & 7) }, () => [byte(), byte(), byte()]);
  const frames = [];
  const screen = new Uint8Array(width * height).fill(background);
  let delayMs = 0;

  for (let marker = byte(); marker !== 0x3b; marker = byte()) {
    if (marker === 0x21) {
      const extension = byte();
      if (extension === 0xf9) {
        assert.equal(byte(), 4);
        assert.equal((byte() >> 2) & 7, 1);
        delayMs = word() * 10;
        byte();
        assert.equal(byte(), 0);
      } else {
        blocks();
      }
      continue;
    }
    assert.equal(marker, 0x2c);
    const [x, y, w, h] = [word(), word(), word(), word()];
    assert.equal(byte() & 0xc0, 0, "test decoder expects global palette and row order");
    const codeSize = byte();
    const { pixels, clears, widths } = decodeLzw(blocks(), codeSize);
    assert.equal(pixels.length, w * h);
    assert.ok(x + w <= width && y + h <= height);
    for (let row = 0; row < h; row++) {
      screen.set(pixels.slice(row * w, (row + 1) * w), (y + row) * width + x);
    }
    const rgb = Array.from(screen, index => palette[index]).flat();
    frames.push({ rect: [x, y, w, h], delayMs, rgb, clears, widths });
  }
  assert.equal(pos, bytes.length, "unexpected content after GIF trailer");
  return { header, width, height, frames };
}

function spriteFrame(width, height, left) {
  const frame = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const on = left <= x && x < left + 2 && 2 <= y && y < 5;
      frame.set(on ? [244, 90, 8, 255] : [13, 27, 75, 255], (y * width + x) * 4);
    }
  }
  return frame;
}

function assertColors(rgb, rgba, tolerance) {
  assert.equal(rgb.length, rgba.length / 4 * 3);
  let largestError = 0;
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    for (let c = 0; c < 3; c++) largestError = Math.max(largestError, Math.abs(rgb[j + c] - rgba[i + c]));
  }
  assert.ok(largestError <= tolerance, "largest color error was " + largestError);
}

test("GIF89a round trip keeps dimensions, colors, delay and changed rectangles", () => {
  const width = 12;
  const height = 8;
  const encoder = createGifEncoder({ width, height });
  const frames = [2, 3, 3, 4, 5].map(left => spriteFrame(width, height, left));
  for (const rgba of frames) encoder.addFrame(rgba, 85);
  const bytes = encoder.finish();
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(encoder.finish(), bytes);
  const decoded = decodeGif(bytes);
  assert.equal(decoded.header, "GIF89a");
  assert.equal(decoded.width, width);
  assert.equal(decoded.height, height);
  assert.equal(decoded.frames.length, frames.length);
  assert.deepEqual(decoded.frames.map(frame => frame.rect), [
    [0, 0, 12, 8], [2, 2, 3, 3], [0, 0, 1, 1], [3, 2, 3, 3], [4, 2, 3, 3],
  ]);
  assert.deepEqual(decoded.frames.map(frame => frame.delayMs), [90, 80, 90, 80, 90]);
  for (const [i, frame] of decoded.frames.entries()) assertColors(frame.rgb, frames[i], 7);
});

test("LZW round trip grows to 12 bits and clears and reuses its dictionary", () => {
  const width = 120;
  const height = 100;
  const rgba = new Uint8ClampedArray(width * height * 4);
  let state = 17;
  for (let i = 0; i < rgba.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const color = state >>> 24;
    rgba.set([(color & 7) * 32, ((color >> 3) & 7) * 32, (color >> 6) * 64, 255], i);
  }
  const encoder = createGifEncoder({ width, height });
  encoder.addFrame(rgba, 100);
  const frame = decodeGif(encoder.finish()).frames[0];
  assert.deepEqual([...frame.widths], [9, 10, 11, 12]);
  assert.ok(frame.clears > 1);
  assertColors(frame.rgb, rgba, 0);
});

test("median cut and ordered dithering keep a many-color gradient close", () => {
  const width = 64;
  const height = 48;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rgba.set([x * 4, y * 5, x * 2 + y * 2, 255], (y * width + x) * 4);
    }
  }
  const encoder = createGifEncoder({ width, height, dither: true });
  encoder.addFrame(rgba, 100);
  assertColors(decodeGif(encoder.finish()).frames[0].rgb, rgba, 27);
});
