// gif.js의 인코더와 같은 모양(addFrame·finish)이지만 Web Worker에서 돌린다. addFrame·finish가 약속(Promise)을 돌려준다.
// 쓸 수 없는 곳(Worker 없음 등)에서는 canUseGifWorker()가 false라 호출하는 쪽이 같은 줄기 인코더를 쓴다.
const MAX_IN_FLIGHT = 4; // 워커가 못 따라오면 그림이 쌓여 메모리가 늘지 않게, 이 수만큼만 먼저 보낸다

export function canUseGifWorker(env = globalThis) {
  return typeof env.Worker === 'function';
}

export function createWorkerGifEncoder(options, { env = globalThis } = {}) {
  const worker = new env.Worker(new URL('./gif-worker.js', import.meta.url), { type: 'module' });
  let inFlight = 0;
  let waiting = null;      // addFrame이 자리가 나기를 기다리는 중
  let finishing = null;    // finish()의 약속 { resolve, reject }
  let failure = null;
  let ended = false;

  const stop = () => { ended = true; worker.terminate?.(); };
  const settle = error => {
    failure = failure ?? error;
    waiting?.reject(failure); waiting = null;
    finishing?.reject(failure); finishing = null;
    stop();
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'ack') {
      inFlight--;
      if (waiting && inFlight < MAX_IN_FLIGHT) { waiting.resolve(); waiting = null; }
    } else if (data.type === 'done') {
      finishing?.resolve({ bytes: new Uint8Array(data.buffer), stats: data.stats });
      finishing = null;
      stop();
    } else if (data.type === 'error') {
      settle(new Error(data.message));
    }
  };
  worker.onerror = event => settle(new Error(event?.message || 'GIF를 만들지 못했어요.'));
  worker.postMessage({ type: 'start', options });

  return {
    stats: {},
    async addFrame(rgba, delayMs) {
      if (failure) throw failure;
      if (ended) throw new Error('이미 GIF를 만들었어요.');
      // getImageData가 준 버퍼는 이 한 번 말고 쓰이지 않으므로 복사 없이 넘긴다(소유권이 워커로 옮겨 간다)
      worker.postMessage({ type: 'frame', buffer: rgba.buffer, delayMs }, [rgba.buffer]);
      inFlight++;
      if (inFlight >= MAX_IN_FLIGHT) await new Promise((resolve, reject) => { waiting = { resolve, reject }; });
    },
    async finish() {
      if (failure) throw failure;
      const done = await new Promise((resolve, reject) => { finishing = { resolve, reject }; worker.postMessage({ type: 'finish' }); });
      this.stats = done.stats ?? {};
      return done.bytes;
    },
    dispose() { if (!ended) stop(); },
  };
}
