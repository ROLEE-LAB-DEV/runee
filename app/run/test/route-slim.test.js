import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../../core/store.js';
import { addRunOnce, buildRun, prepareRoute, SLIM_FROM_POINTS } from '../lib/geo.js';
import { slimRoute } from '../lib/route-slim.js';

test('경로를 줄여도 추정 표시와 그 바로 앞 점이 남는다', () => {
  const route = Array.from({ length: 5 }, (_, i) => ({ lat: 37 + i * 0.00003, lon: 127, t: i * 2 }));
  route[2].est = true;
  assert.deepEqual(slimRoute(route), [route[0], route[1], route[2], route[4]]);
});

test('긴 GPS 기록을 저장해도 추정 구간과 다시 잰 거리가 유지된다', () => {
  const gap = 111;
  const points = Array.from({ length: SLIM_FROM_POINTS + 2 }, (_, i) => ({
    lat: 37 + (i + (i >= gap ? 40 : 0)) * 0.00003,
    lon: 127,
    t: i + (i >= gap ? 42 : 0),
    ...(i === gap && { est: true }),
  }));
  const original = prepareRoute(points);
  const run = buildRun({ source: 'gps', startedAt: '2026-11-25T07:00:00+09:00', points });
  assert.ok(run.route.length > SLIM_FROM_POINTS);
  assert.equal(addRunOnce(store, run).added, true);

  const [saved] = store.get('runs');
  assert.ok(saved.route.length < run.route.length);
  const index = saved.route.findIndex(point => point.est);
  assert.ok(index > 0);
  assert.equal(saved.route[index].segBreak, true);
  assert.ok(Math.abs(saved.route[index - 1].lat - points[gap - 1].lat) < 0.000001);
  const { totalM } = prepareRoute(saved.route);
  assert.ok(Math.abs(totalM - original.totalM) <= Math.min(2, original.totalM * 0.005));
});
