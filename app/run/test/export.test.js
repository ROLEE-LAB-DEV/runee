import assert from "node:assert/strict";
import test from "node:test";
import { cardSize } from "../lib/card-layout.js";
import { describeSupport, exportGif, exportPng, exportVideo, shareFiles, suggestFileName } from "../lib/export.js";

const AVC = "video/mp4;codecs=avc1.42E01E";
const MP4 = "video/mp4";
const VP9 = "video/webm;codecs=vp9";
const VP8 = "video/webm;codecs=vp8";
const spec = { run: { startedAt: "2026-11-18T01:00:00+09:00", distanceM: 5200, durationSec: 1930, place: "공원" } };

function fakeCanvas() {
  const dimensions = [];
  const transforms = [];
  const texts = [];
  let reads = 0;
  let stoppedTracks = 0;
  let capturedFps;
  const env = {
    createCanvas(width, height, options) {
      dimensions.push([width, height, options.capture]);
      const gradient = { addColorStop() {} };
      const ctx = new Proxy({
        globalAlpha: 1,
        setTransform(...args) { transforms.push(args); },
        fillText(value) { texts.push(value); },
        createLinearGradient() { return gradient; },
        createRadialGradient() { return gradient; },
        measureText(value) { return { width: String(value).length * 20, actualBoundingBoxAscent: 24, actualBoundingBoxDescent: 5 }; },
        getImageData() {
          reads++;
          return { data: new Uint8ClampedArray(width * height * 4).fill(255) };
        },
      }, {
        get(target, prop, receiver) { return Reflect.get(target, prop, receiver) ?? (() => {}); },
      });
      return {
        width, height,
        getContext: () => ctx,
        toBlob(callback, type) { callback(new Blob(["png"], { type })); },
        captureStream(fps) {
          capturedFps = fps;
          return { getTracks: () => [{ stop() { stoppedTracks++; } }] };
        },
      };
    },
  };
  return {
    env, dimensions, transforms, texts,
    get capturedFps() { return capturedFps; },
    get stoppedTracks() { return stoppedTracks; },
    get reads() { return reads; },
  };
}

function mediaEnv(supported, failOn) {
  const surface = fakeCanvas();
  const attempts = [];
  const jobs = new Map();
  let step = 0;
  let clock = 0;
  let stops = 0;

  class Recorder {
    static isTypeSupported(type) { return supported.includes(type); }
    constructor(stream, { mimeType }) {
      attempts.push(mimeType);
      if (mimeType === failOn) throw new Error("encoder unavailable");
      this.mimeType = mimeType;
      this.state = "inactive";
    }
    start() { this.state = "recording"; }
    stop() {
      stops++;
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["video"], { type: this.mimeType }) });
      this.onstop?.();
    }
  }
  return Object.assign(surface, {
    attempts, jobs,
    getStops: () => stops,
    runAt(ms) {
      clock = ms;
      const [id, { fn }] = jobs.entries().next().value;
      jobs.delete(id);
      fn();
    },
    env: {
      ...surface.env, MediaRecorder: Recorder, now: () => clock,
      setTimeout(fn, delay) {
        jobs.set(++step, { fn, delay });
        return step;
      },
      clearTimeout(id) { jobs.delete(id); },
    },
  });
}

function mockSprites(t, fake) {
  const original = { OffscreenCanvas: globalThis.OffscreenCanvas, Path2D: globalThis.Path2D };
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { return fake.env.createCanvas(width, height, { capture: false }); }
  };
  globalThis.Path2D = class { ellipse() {} };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
}

test("PNG renders the still at the requested scale", async () => {
  const fake = fakeCanvas();
  const result = await exportPng(spec, { scale: 0.5, env: fake.env });
  assert.deepEqual(fake.dimensions, [[540, 960, false]]);
  assert.deepEqual(fake.transforms, [[0.5, 0, 0, 0.5, 0, 0]]);
  assert.ok(fake.texts.join("").includes("5.20") && fake.texts.includes("runee"));
  assert.equal(result.blob.type, "image/png");
  assert.equal(result.bytes, result.blob.size);
  assert.ok(result.ms >= 0);
});

test("PNG, video and GIF use the selected destination aspect ratio", async () => {
  for (const destination of ["story", "feed", "square"]) {
    const size = cardSize(destination);
    const input = { ...spec, size };
    const picture = fakeCanvas();
    await exportPng(input, { env: picture.env });
    assert.deepEqual(picture.dimensions, [[...size, false]]);

    const gif = fakeCanvas();
    await exportGif(input, { width: 36, fps: 1, seconds: 1, env: gif.env });
    assert.deepEqual(gif.dimensions, Array.from({ length: 2 }, () => [36, size[1] / 30, false]));

    const video = mediaEnv([AVC]);
    const recording = exportVideo(input, { fps: 10, seconds: 1, env: video.env });
    video.runAt(1000);
    video.runAt(1100);
    assert.equal((await recording).ext, "mp4");
    const height = Math.round(size[1] / 4) * 2;
    assert.deepEqual(video.dimensions, [[540, height, true], [540, height, false]]);
  }
});

test('지나감·한 주·쌓인 기록을 영상과 GIF로 내보낸다', async t => {
  const runner = { width: 37, height: 100 };
  const sprite = { ...runner, frames: [runner, { ...runner }] };
  const gif = fakeCanvas();
  mockSprites(t, gif);
  for (const [template, heading] of [['passing', '수요일 새벽 달리기'], ['week', '11.23–11.29 · 한 주'],
    ['then-now', '8주 동안 12번 달렸어요']]) {
    const input = { ...spec, template, title: '수요일 새벽 달리기',
      character: { img: sprite }, weekSummary: { week: '2026-11-23' }, stack: {
        count: 12, firstDay: '2026-10-05', lastDay: '2026-11-29', weeks: 8, weeklyDays: [3, 0, 1, 4, 1, 0, 2, 1],
      } };
    const { blob } = await exportGif(input, { width: 36, fps: 2, seconds: 2, env: gif.env });
    assert.equal(blob.type, 'image/gif');
    assert.match(await blob.slice(0, 6).text(), /^GIF8[79]a$/);
    const video = mediaEnv([AVC]);
    const pending = exportVideo(input, { width: 36, fps: 4, seconds: 1, env: video.env });
    for (const ms of [250, 500, 750, 1000, 1250]) if (video.jobs.size) video.runAt(ms);
    assert.equal((await pending).ext, 'mp4');
    assert(video.texts.includes(heading));
  }
});

test("PNG discards the rendered frame if the user changes the settings during encoding", async () => {
  const fake = fakeCanvas();
  const controller = new AbortController();
  const encoded = Promise.withResolvers();
  const result = exportPng(spec, { signal: controller.signal, env: {
    ...fake.env,
    createCanvas: (...args) => {
      const canvas = fake.env.createCanvas(...args);
      canvas.toBlob = callback => encoded.promise.then(callback);
      return canvas;
    },
  } });
  controller.abort();
  encoded.resolve(new Blob(["png"], { type: "image/png" }));
  await assert.rejects(result, { name: "AbortError" });
});

test("움직이는 GIF는 한 장씩 그리며 진행과 취소를 알린다", async t => {
  const image = { width: 30, height: 100 };
  const input = { ...spec, character: { img: image }, template: "poster" };
  const fake = fakeCanvas();
  mockSprites(t, fake);
  const progress = [];
  const result = await exportGif(input, { width: 18, fps: 4, seconds: 1, onProgress: x => progress.push(x), env: fake.env });
  assert.equal(result.frames, 4);
  assert.equal(fake.reads, 5); // 러너 자르기 한 번과 GIF 그림 네 번
  assert.deepEqual(fake.dimensions, [[18, 32, false], [30, 100, false], [18, 32, false], [18, 32, false], [18, 32, false]]);
  assert.equal(result.blob.type, "image/gif");
  assert.equal(result.bytes, result.blob.size);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((x, i) => i === 0 || x >= progress[i - 1]));

  const interrupted = fakeCanvas();
  const controller = new AbortController();
  await assert.rejects(exportGif(input, {
    width: 18, env: interrupted.env, signal: controller.signal,
    onProgress: fraction => { if (fraction > 0) controller.abort(); },
  }), { name: "AbortError" });
  assert.equal(interrupted.reads, 1);
});

test("video prefers AVC MP4 and a late frame follows elapsed time", async () => {
  const fake = mediaEnv([VP8, VP9, MP4, AVC]);
  const progress = [];
  const recording = exportVideo(spec, { fps: 10, seconds: 1, env: fake.env, onProgress: x => progress.push(x) });
  assert.deepEqual(fake.attempts, [AVC]);
  assert.equal(fake.capturedFps, 10);
  fake.runAt(340);
  assert.equal(fake.jobs.values().next().value.delay, 60);
  fake.runAt(1000);
  fake.runAt(1100);
  const result = await recording;
  assert.deepEqual(progress, [0, 0.34, 1]);
  assert.equal(result.mimeType, AVC);
  assert.equal(result.ext, "mp4");
  assert.equal(result.ms, 1100);
  assert.equal(result.bytes, 5);
  assert.equal(fake.stoppedTracks, 1);
});

test("GIF above 10 MB retries once at a smaller size with the same duration", async () => {
  const fake = fakeCanvas();
  const attempts = [];
  const progress = [];
  const result = await exportGif(spec, {
    width: 18, fps: 12, seconds: 1,
    onProgress: value => progress.push(value),
    env: {
      ...fake.env,
      yieldTask: async () => {},
      createGifEncoder(size) {
        const delays = [];
        const oversized = attempts.length === 0;
        attempts.push({ ...size, delays });
        return {
          addFrame(_pixels, delay) { delays.push(delay); },
          finish: () => new Uint8Array(oversized ? 10_000_001 : 25),
        };
      },
    },
  });
  assert.deepEqual(attempts.map(({ width, height }) => [width, height]), [[18, 32], [16, 28]]);
  assert.deepEqual(attempts.map(({ delays }) => delays.length), [1, 1]);
  assert.ok(attempts.every(({ delays }) => delays.reduce((sum, delay) => sum + delay, 0) === 1000));
  assert.ok(progress.every((value, i) => i === 0 || value >= progress[i - 1]));
  assert.equal(progress.at(-1), 1);
  assert.equal(result.bytes, 25);
  assert.equal(result.frames, 10);
});

test("video tries the next supported codec and advises GIF if unavailable", async () => {
  const fake = mediaEnv([VP8, VP9], VP9);
  const recording = exportVideo(spec, { seconds: 0.1, env: fake.env });
  await new Promise(resolve => setImmediate(resolve)); // 첫 형식이 열리지 않아 다음 형식으로 넘어갈 시간
  fake.runAt(100);
  fake.runAt(134);
  const result = await recording;
  assert.deepEqual(fake.attempts, [VP9, VP8]);
  assert.equal(result.mimeType, VP8);
  assert.equal(result.ext, "webm");
  await assert.rejects(exportVideo(spec, { env: mediaEnv([]).env }), /GIF로 저장/);
});

test("WebM can return its first data at stop after five seconds", async () => {
  const fake = mediaEnv(["video/webm"]);
  const recording = exportVideo(spec, { fps: 10, seconds: 8, env: fake.env });
  fake.runAt(5100);
  fake.runAt(8000);
  fake.runAt(8100);
  assert.equal((await recording).ext, "webm");
  assert.equal(fake.jobs.size, 0);
});

test("cancelling a video clears its timer and stops both recorder and stream", async () => {
  const fake = mediaEnv([MP4]);
  const controller = new AbortController();
  const recording = exportVideo(spec, { env: fake.env, signal: controller.signal });
  fake.runAt(50);
  controller.abort();
  await assert.rejects(recording, { name: "AbortError" });
  assert.equal(fake.jobs.size, 0);
  assert.equal(fake.getStops(), 1);
  assert.equal(fake.stoppedTracks, 1);
});

test("share falls back to download when files cannot be shared", async () => {
  const file = new File(["png"], "runee.png", { type: "image/png" });
  const events = [];
  const link = {
    click() { events.push([this.href, this.download]); },
    remove() { events.push("removed"); },
  };
  const result = await shareFiles([file], {
    env: {
      navigator: {
        canShare({ files }) { assert.deepEqual(files, [file]); return false; },
        share() { assert.fail("should download the file"); },
      },
      document: { createElement: () => link, body: { appendChild() {} } },
      URL: { createObjectURL: () => "blob:runee", revokeObjectURL: url => events.push(url) },
      setTimeout(fn) { fn(); },
    },
  });
  assert.deepEqual(result, { method: "download", ok: true });
  assert.deepEqual(events, [["blob:runee", "runee.png"], "removed", "blob:runee"]);
});

test("share hands off files and closing the share dialog is a normal cancellation", async () => {
  const files = [new File(["gif"], "runee.gif", { type: "image/gif" })];
  const navigator = {
    canShare: () => true,
    async share(data) { assert.deepEqual(data, { files, title: "달리기", text: "내 기록" }); },
  };
  assert.deepEqual(await shareFiles(files, { title: "달리기", text: "내 기록", env: { navigator } }),
    { method: "share", ok: true });
  navigator.share = async () => { throw new DOMException("closed", "AbortError"); };
  const document = { body: {}, createElement() { assert.fail("should not download on cancellation"); } };
  assert.deepEqual(await shareFiles(files, { env: { navigator, document } }), { method: "share", ok: false });
});

test("suggestions use the run's own calendar date and summarize support in Korean", () => {
  assert.match(suggestFileName(spec.run, "png"), /^runee-20261118-5\.2km-[a-z0-9]{4,}\.png$/);
  assert.match(suggestFileName(spec.run, VP9), /^runee-20261118-5\.2km-[a-z0-9]{4,}\.webm$/);
  const { env } = mediaEnv([MP4, VP9]);
  assert.match(describeSupport({ ...env, navigator: { share() {}, canShare: () => true } }), /MP4 또는 WebM.*바로 공유/);
  assert.match(describeSupport({ ...mediaEnv([]).env, navigator: {} }), /GIF로 저장.*저장한 뒤 공유/);
});

test("each export gets a distinct filename containing only the date, distance, and identifier", () => {
  const run = { ...spec.run, title: "달린 길", place: "우리 집", nickname: "러너", route: [{ lat: 37, lon: 127 }] };
  const names = Array.from({ length: 20 }, () => suggestFileName(run));
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.match(name, /^runee-20261118-5\.2km-[a-z0-9]{4,}\.png$/);
});

test("PNG는 바로 압축하는 길(toDataURL)이 있으면 그쪽으로 만든다: 화면이 가만히 있으면 한참 기다리는 toBlob을 부르지 않는다 (2026-11-29 실기기 13초)", async () => {
  const fake = fakeCanvas();
  const make = fake.env.createCanvas;
  let slow = 0;
  const bytes = "x".repeat(90);
  fake.env.createCanvas = (...args) => Object.assign(make(...args), {
    toDataURL: () => "data:image/png;base64," + btoa(bytes),
    toBlob() { slow++; },
  });
  const result = await exportPng(spec, { env: fake.env });
  assert.equal(slow, 0);
  assert.equal(result.blob.type, "image/png");
  assert.equal(result.bytes, bytes.length);
});
