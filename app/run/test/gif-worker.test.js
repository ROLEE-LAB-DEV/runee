// GIF을 Web Worker에서 만드는 길: 같은 그림이면 같은 파일이 나오고, 오류·취소는 약속으로 전해진다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGifEncoder } from '../lib/gif.js';
import { canUseGifWorker, createWorkerGifEncoder } from '../lib/gif-async.js';
import { frameKey } from '../lib/card.js';

// 워커 흉내: gif-worker.js를 같은 프로세스에서 self에 걸어 두고, 메시지를 비동기로 오간다.
async function fakeEnv() {
  const worker = { terminated: false };
  globalThis.self = {
    postMessage: message => queueMicrotask(() => worker.onmessage?.({ data: message })),
  };
  await import(`../lib/gif-worker.js?t=${Math.random()}`);
  worker.postMessage = message => queueMicrotask(() => globalThis.self.onmessage({ data: message }));
  worker.terminate = () => { worker.terminated = true; };
  return { worker, env: { Worker: function Worker() { return worker; } } };
}

const frame = (w, h, seed) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = (i * 7 + seed * 40) % 256; data[i * 4 + 1] = (i * 3) % 256; data[i * 4 + 2] = seed * 60; data[i * 4 + 3] = 255; }
  return data;
};

test('워커 인코더는 같은 그림으로 같은 GIF를 만든다', async () => {
  const { worker, env } = await fakeEnv();
  const sync = createGifEncoder({ width: 16, height: 12 });
  const remote = createWorkerGifEncoder({ width: 16, height: 12 }, { env });
  for (let seed = 0; seed < 6; seed++) {
    sync.addFrame(frame(16, 12, seed), 100);
    await remote.addFrame(frame(16, 12, seed), 100);
  }
  const expected = sync.finish();
  const got = await remote.finish();
  assert.deepEqual([...got], [...expected]);
  assert.ok(worker.terminated, '끝나면 워커를 닫아요');
  assert.ok(remote.stats.lzwMs >= 0);
});

test('워커 인코더: 잘못된 그림 크기는 오류로 돌아오고 워커를 닫는다', async () => {
  const { worker, env } = await fakeEnv();
  const remote = createWorkerGifEncoder({ width: 8, height: 8 }, { env });
  await remote.addFrame(new Uint8ClampedArray(4), 100).catch(() => {});
  await assert.rejects(() => remote.finish(), /GIF/);
  assert.ok(worker.terminated);
});

test('워커를 쓸 수 없으면 알 수 있다', () => {
  assert.equal(canUseGifWorker({}), false);
  assert.equal(canUseGifWorker({ Worker() {} }), true);
});

test('frameKey: 가만히 있는 구간은 같은 이름, 움직이는 구간은 다른 이름', () => {
  const spec = { route: { pts: [{}, {}] } };
  assert.equal(frameKey(spec, 0), frameKey(spec, 0.07));
  assert.notEqual(frameKey(spec, 0.07), frameKey(spec, 0.2));
  assert.notEqual(frameKey(spec, 0.2), frameKey(spec, 0.21));
  assert.equal(frameKey(spec, 0.74), frameKey(spec, 0.78));
  assert.notEqual(frameKey(spec, 0.78), frameKey(spec, 0.82));
  assert.equal(frameKey(spec, 0.9), frameKey(spec, 1));
  assert.notEqual(frameKey({ ...spec, still: true }, 0), frameKey({ ...spec, still: true }, 0.01));
});
