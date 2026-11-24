// GIF 만들기의 무거운 일(색 줄이기·압축)을 화면과 다른 줄기(Web Worker)에서 한다. 만드는 동안 화면이 멈추지 않는다.
// 주고받는 말: start{options} → frame{buffer,delayMs} (받을 때마다 ack) → finish → done{buffer,stats} | error{message}
import { createGifEncoder } from './gif.js';

let encoder = null;
const fail = error => self.postMessage({ type: 'error', message: String(error?.message ?? error) });

self.onmessage = ({ data }) => {
  try {
    if (data.type === 'start') {
      encoder = createGifEncoder(data.options);
    } else if (data.type === 'frame') {
      encoder.addFrame(new Uint8ClampedArray(data.buffer), data.delayMs);
      self.postMessage({ type: 'ack' });
    } else if (data.type === 'finish') {
      const bytes = encoder.finish().slice(); // 따로 복사해 넘기면 큰 버퍼를 통째로 옮길 수 있다
      self.postMessage({ type: 'done', buffer: bytes.buffer, stats: encoder.stats }, [bytes.buffer]);
    }
  } catch (error) { fail(error); }
};
