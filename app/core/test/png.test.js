// 캔버스 → PNG 파일 한 곳 (core/png.js, 2026-11-29 실기기 13초).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pngBlob, pngNow } from '../png.js';

const url = n => 'data:image/png;base64,' + btoa('x'.repeat(n));

test('바로 압축하는 길(toDataURL)이 있으면 그쪽으로 만들고 toBlob은 부르지 않는다', async () => {
  let slow = 0;
  const blob = await pngBlob({ toDataURL: () => url(90), toBlob() { slow++; } });
  assert.equal(slow, 0);
  assert.equal(blob.type, 'image/png');
  assert.equal(blob.size, 90);
});

test('OffscreenCanvas(toDataURL 없음)는 화면 캔버스에 옮겨 그려 만든다', async () => {
  const drawn = [];
  const document = { createElement: () => ({ getContext: () => ({ drawImage: (...a) => drawn.push(a) }), toDataURL: () => url(120) }) };
  const off = { width: 8, height: 6, convertToBlob() { throw new Error('느린 길'); } };
  const blob = await pngBlob(off, { document });
  assert.equal(blob.size, 120);
  assert.equal(drawn[0][0], off);
});

test('바로 만드는 길이 없거나 실패하면 전처럼: convertToBlob → toBlob, 못 만들면 null', async () => {
  assert.equal(pngNow({ toBlob() {} }, { document: null }), null);
  assert.equal(pngNow({ toDataURL() { throw new Error('SecurityError'); } }), null);
  assert.equal(pngNow({ toDataURL: () => 'data:,' }), null);
  const old = new Blob(['p'], { type: 'image/png' });
  assert.equal(await pngBlob({ convertToBlob: async () => old }, { document: null }), old);
  assert.equal(await pngBlob({ toBlob: cb => cb(old) }, { document: null }), old);
  assert.equal(await pngBlob({ toDataURL() { throw new Error('x'); }, toBlob: cb => cb(null) }), null);
});
