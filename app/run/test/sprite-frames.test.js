import test from 'node:test';
import assert from 'node:assert/strict';
import { frameAt } from '../lib/sprite.js';

// 인증 품질 2차: 움직임 컷 고르기
test('frameAt picks the cut for a step phase and falls back to the single picture', () => {
  const frames = Array.from({ length: 8 }, (_, i) => ({ i }));
  const img = { ...frames[0], frames };
  assert.equal(frameAt(img, 0).i, 0);
  assert.equal(frameAt(img, 0.5).i, 4);
  assert.equal(frameAt(img, 0.999).i, 7);
  assert.equal(frameAt(img, 1.25).i, 2);
  assert.equal(frameAt(img, -0.125).i, 7);
  const single = { width: 10 };
  assert.equal(frameAt(single, 0.4), single);
});
