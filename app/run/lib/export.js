import {videoFormats as nativeVideoFormats, shareFiles as nativeShareFiles} from '../../core/native.js';
import {CERT_EXPORT} from '../../copy/run-8.js';
import {frameKey, renderCard, renderStill, renderSticker, STICKER_SIZE, useCpuLayers} from './card.js';
import {cardSize} from './card-layout.js';
import {createGifEncoder} from './gif.js';
import {canUseGifWorker, createWorkerGifEncoder} from './gif-async.js';

const GIF_LIMIT = 10_000_000;
const VIDEO_TYPES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const VIDEO_UNAVAILABLE = CERT_EXPORT.videoUnavailable;
const VIDEO_FAILED = CERT_EXPORT.videoFailed;

// The optional env supplies browser APIs or a clock to tests and other hosts.
function services(env = {}) {
  const document = env.document ?? globalThis.document;
  const OffscreenCanvas = env.OffscreenCanvas ?? globalThis.OffscreenCanvas;
  const schedule = env.setTimeout ?? globalThis.setTimeout.bind(globalThis);
  return {
    document,
    navigator: env.navigator ?? globalThis.navigator,
    MediaRecorder: env.MediaRecorder ?? globalThis.MediaRecorder,
    URL: env.URL ?? globalThis.URL,
    Blob: env.Blob ?? globalThis.Blob,
    File: env.File ?? globalThis.File,
    now: env.now ?? (() => globalThis.performance?.now() ?? Date.now()),
    schedule,
    unschedule: env.clearTimeout ?? globalThis.clearTimeout.bind(globalThis),
    yieldTask: env.yieldTask ?? (() => new Promise(resolve => schedule(resolve, 0))),
    // 시험·다른 환경은 env.createGifEncoder를 준다. 아니면 Worker가 있을 때 화면과 다른 줄기에서 만든다.
    makeGif: env.createGifEncoder ?? (options => {
      if (canUseGifWorker(env.Worker ? env : globalThis)) {
        try { return createWorkerGifEncoder(options, {env: env.Worker ? env : globalThis}); } catch { /* 워커를 못 열면 같은 줄기로 */ }
      }
      return createGifEncoder(options);
    }),
    createCanvas: env.createCanvas ?? ((width, height, {capture}) => {
      if (!capture && typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
      if (!document) return null;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }),
  };
}

function sizeOf(spec) {
  return spec.size ?? cardSize();
}

function openContext(canvas, {read = false} = {}) {
  const ctx = canvas?.getContext('2d', read ? {willReadFrequently: true} : undefined);
  if (!ctx) throw new Error('그림을 그릴 수 없어요. 다른 브라우저에서 열어 주세요.');
  return ctx;
}

function checkPositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${name} 값을 확인해 주세요.`);
}

function abortError() {
  const error = new Error('저장을 취소했어요.');
  error.name = 'AbortError';
  return error;
}

function checkAbort(signal) {
  if (signal?.aborted) throw abortError();
}

function dataUrlToBlob(url) {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], {type: 'image/png'});
}

// 2026-11-29 실기기(안드로이드 16 웹뷰): convertToBlob·toBlob은 화면이 한가한 틈에만 조금씩 압축한다.
// 인증 화면을 막 열어 움직임이 도는 동안에는 1080×1920 한 장(0.46MB)에 13초가 걸렸다(한가할 때는 0.2초).
// toDataURL은 부르는 자리에서 바로 압축하므로, 쓸 수 있으면 그쪽으로 만든다. 안 되면 전처럼.
function toPngNow(canvas) {
  try {
    let el = canvas;
    const doc = globalThis.document;
    if (typeof el.toDataURL !== 'function' && typeof el.convertToBlob === 'function' && typeof doc?.createElement === 'function') {
      el = doc.createElement('canvas');
      el.width = canvas.width;
      el.height = canvas.height;
      el.getContext('2d').drawImage(canvas, 0, 0);
    }
    if (typeof el.toDataURL !== 'function') return null;
    const url = el.toDataURL('image/png');
    return typeof url === 'string' && url.startsWith('data:image/png;base64,') && url.length > 64 ? dataUrlToBlob(url) : null;
  } catch {
    return null;
  }
}

function toPng(canvas) {
  const now = toPngNow(canvas);
  if (now) return Promise.resolve(now);
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({type: 'image/png'});
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('그림을 저장하지 못했어요.'));
    }, 'image/png');
  });
}

export async function exportPng(spec, {scale = 1, signal, onProgress, env} = {}) {
  checkAbort(signal);
  checkPositive(scale, '그림 크기');
  const api = services(env);
  const start = api.now();
  if (onProgress) {
    onProgress(0);
    await api.yieldTask();
    checkAbort(signal);
  }
  const [baseW, baseH] = sizeOf(spec);
  const w = Math.max(1, Math.round(baseW * scale));
  const h = Math.max(1, Math.round(baseH * scale));
  const canvas = api.createCanvas(w, h, {capture: false});
  const ctx = openContext(canvas);
  ctx.setTransform(w / baseW, 0, 0, h / baseH, 0, 0);
  renderStill(ctx, spec);
  onProgress?.(1, 'finish');
  checkAbort(signal);
  const blob = await toPng(canvas);
  checkAbort(signal);
  return {blob, ms: api.now() - start, bytes: blob.size};
}

/** 내 러너 스티커: 바탕이 투명한 PNG(지도·장소 없음). scale 1 = 900×1200 */
export async function exportSticker(spec, {scale = 1, signal, onProgress, env} = {}) {
  checkAbort(signal);
  checkPositive(scale, '그림 크기');
  const api = services(env);
  const start = api.now();
  if (onProgress) {
    onProgress(0);
    await api.yieldTask();
    checkAbort(signal);
  }
  const [baseW, baseH] = STICKER_SIZE;
  const w = Math.max(1, Math.round(baseW * scale));
  const h = Math.max(1, Math.round(baseH * scale));
  const canvas = api.createCanvas(w, h, {capture: false});
  const ctx = openContext(canvas);
  ctx.setTransform(w / baseW, 0, 0, h / baseH, 0, 0);
  renderSticker(ctx, spec);
  onProgress?.(1, 'finish');
  checkAbort(signal);
  const blob = await toPng(canvas);
  checkAbort(signal);
  return {blob, ms: api.now() - start, bytes: blob.size, ext: 'png'};
}

async function encodeGif(spec, {width, fps, seconds}, api, signal, report) {
  const [baseW, baseH] = sizeOf(spec);
  const height = Math.max(1, Math.round(width * baseH / baseW));
  const canvas = api.createCanvas(width, height, {capture: false});
  const ctx = openContext(canvas, {read: true});
  ctx.setTransform(width / baseW, 0, 0, height / baseH, 0, 0);
  useCpuLayers(true);
  const encoder = api.makeGif({width, height});
  let bytes;
  const timings = {renderMs: 0, readMs: 0, addMs: 0};
  const frames = Math.max(1, Math.round(fps * seconds));
  const delay = seconds * 1000 / frames;
  try {
  const at = i => frames === 1 ? 1 : i / (frames - 1);
  const stamp = i => Math.round(i * delay / 10) * 10;
  for (let i = 0; i < frames; i++) {
    checkAbort(signal);
    // 가만히 있는 구간의 같은 그림은 한 번만 그리고 보여 주는 시간만 늘린다(보이는 움직임은 그대로)
    const key = frameKey(spec, at(i));
    let last = i;
    while (last + 1 < frames && frameKey(spec, at(last + 1)) === key) last++;
    let t = api.now();
    renderCard(ctx, spec, at(i));
    timings.renderMs += api.now() - t; t = api.now();
    const {data} = ctx.getImageData(0, 0, width, height);
    timings.readMs += api.now() - t; t = api.now();
    const delayMs = stamp(last + 1) - stamp(i);
    await encoder.addFrame(data, delayMs); // 워커가 밀리면 여기서 기다린다
    timings.addMs += api.now() - t;
    i = last;
    report((i + 1) / frames);
    checkAbort(signal);
    // Let the browser draw progress and dispatch cancellation between frames.
    await api.yieldTask();
  }
  checkAbort(signal);
  bytes = await encoder.finish();
  } finally {
    useCpuLayers(false);
    encoder.dispose?.(); // 취소·오류에도 워커를 닫는다
  }
  if (globalThis.__runeeProfile) globalThis.__runeeGifTimings = {frames, width, height, bytes: bytes.byteLength, ...timings, ...encoder.stats};
  return {data: bytes, frames};
}

export async function exportGif(spec, {width = 540, fps = 10, seconds = 8, onProgress, signal, env} = {}) {
  checkAbort(signal);
  checkPositive(width, 'GIF 너비');
  checkPositive(fps, '초당 그림 수');
  checkPositive(seconds, 'GIF 길이');
  width = Math.max(1, Math.round(width));
  const api = services(env);
  const start = api.now();
  onProgress?.(0);
  let result = await encodeGif(spec, {width, fps, seconds}, api, signal, p => onProgress?.(p * 0.9, 'frames'));
  if (result.data.byteLength > GIF_LIMIT) {
    result = null;
    const smaller = Math.max(1, Math.min(480, Math.floor(width * 0.89)));
    result = await encodeGif(spec, {width: smaller, fps: Math.min(10, fps), seconds}, api, signal, p => onProgress?.(0.9 + p * 0.09, 'frames'));
  }
  if (result.data.byteLength > GIF_LIMIT) {
    throw new Error('GIF가 10MB를 넘어요. 재생 시간을 줄이거나 그림으로 저장해 주세요.');
  }
  if (onProgress) {
    onProgress(0.99, 'finish');
    await api.yieldTask();
    checkAbort(signal);
  }
  const blob = new api.Blob([result.data], {type: 'image/gif'});
  onProgress?.(1);
  checkAbort(signal);
  return {blob, ms: api.now() - start, bytes: blob.size, frames: result.frames};
}

function supportedVideoTypes(MediaRecorder, canvas, env) {
  if (typeof canvas?.captureStream !== 'function' || typeof MediaRecorder?.isTypeSupported !== 'function') return [];
  // 기기가 지원하는 형식만, MP4 먼저. 아이폰 웹뷰는 MP4만 받는다(native.videoFormats). 하나도 없으면 호출한 쪽이 GIF를 안내한다.
  const allowed = nativeVideoFormats(env);
  return VIDEO_TYPES.filter(type => allowed.includes(type.startsWith('video/mp4') ? 'mp4' : 'webm') && MediaRecorder.isTypeSupported(type));
}

function openRecorder(MediaRecorder, stream, types) {
  let cause;
  for (const mimeType of types) {
    try {
      const recorder = new MediaRecorder(stream, {mimeType});
      recorder.start(500);
      return {recorder, mimeType};
    } catch (error) {
      cause = error;
    }
  }
  throw cause;
}

function recordCanvas(canvas, ctx, spec, types, {fps, seconds, onProgress, signal}, api, start) {
  const duration = seconds * 1000;
  const interval = 1000 / fps;
  return new Promise((resolve, reject) => {
    let stream, recorder, timer, startedAt, settled = false, completed = false;
    let nextFrame = 1;
    const parts = [];

    function cleanup() {
      if (timer !== undefined) api.unschedule(timer);
      signal?.removeEventListener('abort', cancel);
      if (recorder) {
        recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          try { recorder.stop(); } catch { /* Recorder may already be stopping. */ }
        }
      }
      for (const track of stream?.getTracks() ?? []) track.stop();
    }

    function fail(error) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    }

    function cancel() {
      fail(abortError());
    }

    function tick() {
      if (settled) return;
      try {
        const elapsed = Math.max(0, api.now() - startedAt);
        const t = Math.min(1, elapsed / duration);
        renderCard(ctx, spec, t);
        if (t === 1) {
          completed = true;
          stream.getVideoTracks?.()[0]?.requestFrame?.();
          // 마지막 캔버스 갱신을 캡처할 한 프레임을 남기고, 종료 이벤트에도 기한을 둔다.
          timer = api.schedule(() => {
            if (settled) return;
            try {
              timer = api.schedule(() => fail(new Error(VIDEO_FAILED)), 3000);
              recorder.stop();
            } catch (cause) { fail(new Error(VIDEO_FAILED, {cause})); }
          }, interval);
          return;
        }
        onProgress?.(t);
        if (settled) return;
        const now = api.now() - startedAt;
        nextFrame = Math.max(nextFrame + 1, Math.floor(now / interval) + 1);
        timer = api.schedule(tick, Math.max(0, Math.min(nextFrame * interval, duration) - now));
      } catch (cause) {
        fail(new Error(VIDEO_FAILED, {cause}));
      }
    }

    try {
      checkAbort(signal);
      signal?.addEventListener('abort', cancel, {once: true});
      renderCard(ctx, spec, 0);
      stream = canvas.captureStream(fps);
      const selected = openRecorder(api.MediaRecorder, stream, types);
      recorder = selected.recorder;
      recorder.ondataavailable = event => { if (event.data?.size) parts.push(event.data); };
      recorder.onerror = event => fail(new Error(VIDEO_FAILED, {cause: event.error}));
      recorder.onstop = () => {
        if (settled) return;
        if (!completed || !parts.length) {
          fail(new Error(VIDEO_FAILED));
          return;
        }
        try {
          const mimeType = recorder.mimeType || selected.mimeType;
          const blob = new api.Blob(parts, {type: mimeType});
          const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
          onProgress?.(1);
          if (settled) return;
          settled = true;
          cleanup();
          resolve({blob, mimeType, ext, ms: api.now() - start, bytes: blob.size});
        } catch (error) {
          fail(error);
        }
      };
      startedAt = api.now();
      onProgress?.(0);
      if (!settled) timer = api.schedule(tick, Math.min(interval, duration));
    } catch (cause) {
      fail(cause?.name === 'AbortError' ? cause : new Error(VIDEO_FAILED, {cause}));
    }
  });
}

export async function exportVideo(spec, {fps = 30, seconds = 8, onProgress, signal, env} = {}) {
  checkAbort(signal);
  checkPositive(fps, '초당 그림 수');
  checkPositive(seconds, '영상 길이');
  const api = services(env);
  const start = api.now();
  const canvas = api.createCanvas(...sizeOf(spec), {capture: true});
  const types = supportedVideoTypes(api.MediaRecorder, canvas, env);
  if (!types.length) throw new Error(VIDEO_UNAVAILABLE);
  // WebCodecs VideoEncoder could render faster than real time with a container muxer.
  const ctx = openContext(canvas);
  let lastError;
  // 형식을 하나씩 시도한다(MP4가 되다 안 되다 하는 기기 대비). 사용자가 취소한 경우만 멈춘다.
  let mp4Failed = false;
  for (const type of types) {
    if (mp4Failed && type.startsWith('video/mp4')) continue; // 같은 MP4 인코더라 또 해도 같다
    try {
      return await recordCanvas(canvas, ctx, spec, [type], {fps, seconds, onProgress, signal}, api, start);
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      lastError = error;
      if (type.startsWith('video/mp4')) mp4Failed = true;
      console.warn?.('[영상] 이 형식은 건너뛰어요:', type, error?.cause ?? error);
    }
  }
  throw lastError;
}

export function canShareFiles(navigator, files) {
  try {
    return typeof navigator?.share === 'function' && navigator.canShare?.({files}) === true;
  } catch {
    return false;
  }
}

export async function shareFiles(files, {title, text, env} = {}) {
  const api = services(env);
  const list = Array.from(files);
  if (!list.length) return {method: 'download', ok: false};
  // 폰 앱(감싸기) 안이면 시스템 공유 창으로 보낸다(안드로이드 웹뷰에는 파일 공유가 없다). 못 보내면 아래 웹 방식으로.
  const viaApp = await nativeShareFiles(list, {title, text, env});
  if (viaApp) return {method: 'share', ok: viaApp.ok};
  try {
    if (canShareFiles(api.navigator, list)) {
      await api.navigator.share({files: list, title, text});
      return {method: 'share', ok: true};
    }
  } catch (error) {
    if (error?.name === 'AbortError') return {method: 'share', ok: false};
  }

  if (!api.document?.body || !api.URL?.createObjectURL) return {method: 'download', ok: false};
  try {
    for (const file of list) {
      const link = api.document.createElement('a');
      const url = api.URL.createObjectURL(file);
      try {
        link.href = url;
        link.download = file.name || 'runee';
        api.document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        api.schedule(() => api.URL.revokeObjectURL(url), 1000);
      }
    }
    return {method: 'download', ok: true};
  } catch {
    return {method: 'download', ok: false};
  }
}

let nextExportId = Math.floor(Math.random() * 36 ** 4);

export function suggestFileName(run, kind = 'png') {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(run?.startedAt)?.[0] ?? new Date().toISOString().slice(0, 10);
  const km = Number.isFinite(run?.distanceM) ? Math.max(0, run.distanceM) / 1000 : 0;
  const format = String(kind).split(';')[0].split('/').at(-1);
  const ext = ['png', 'gif', 'mp4', 'webm'].includes(format) ? format : kind === 'video' ? 'mp4' : 'png';
  const id = (nextExportId++).toString(36).padStart(4, '0');
  return `runee-${date.replaceAll('-', '')}-${km.toFixed(1)}km-${id}.${ext}`;
}

export function describeSupport(options = {}) {
  const api = services(options.env ?? options);
  const types = supportedVideoTypes(api.MediaRecorder, api.createCanvas(1, 1, {capture: true}), options.env ?? options);
  const formats = [...new Set(types.map(type => type.startsWith('video/mp4') ? 'MP4' : 'WebM'))];
  const video = formats.length ? `${formats.join(' 또는 ')} 영상으로 저장할 수 있어요.` : VIDEO_UNAVAILABLE;
  const canShare = typeof api.File === 'function'
    && canShareFiles(api.navigator, [new api.File([''], 'runee.png', {type: 'image/png'})]);
  const share = canShare ? '파일을 바로 공유할 수 있어요.' : '파일을 저장한 뒤 공유할 수 있어요.';
  return `${video} ${share}`;
}
