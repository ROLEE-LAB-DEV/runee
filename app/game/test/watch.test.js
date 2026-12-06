import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraRunners } from '../lib/watch.js';

test('8명 대결에서 선두와 나, 라이벌은 관전에 보이며 최대 4명 그림을 순위대로 비춘다', () => {
  const order = ['lead', 'second', 'third', 'fourth', 'fifth', 'sixth', 'rival', 'me'];
  assert.deepEqual(cameraRunners(order, 'me', 'rival'), ['lead', 'second', 'third', 'me']);   // 라이벌은 카메라에 넣지 않는다(2026-12-06)
  assert.deepEqual(cameraRunners(order, 'me', 'lead'), ['lead', 'second', 'third', 'me']);
  assert.deepEqual(cameraRunners(order, 'me'), ['lead', 'second', 'third', 'me']);
  assert.deepEqual(cameraRunners(['me', 'friend'], 'me'), ['me', 'friend']);
});
