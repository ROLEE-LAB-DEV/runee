import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRun, computeStats, prepareRoute, visibleRoute } from '../lib/geo.js';
import { pickScene, sceneIsVisible } from '../lib/scenes.js';

const pts = [
  { lat: 37, lon: 127, d: 0, t: 0, ele: 10 },
  { lat: 37.004, lon: 127, d: 500, t: 150, ele: 12 },
  { lat: 37.008, lon: 127, d: 1000, t: 300, ele: 13 },
  { lat: 37.012, lon: 127, d: 1500, t: 455, ele: 65 },
  { lat: 37.015, lon: 127, d: 2000, t: 610, ele: 60 },
  { lat: 37.017, lon: 127, d: 2500, t: 756, ele: 38 },
  { lat: 37.014, lon: 127, d: 3000, t: 902, ele: 23 },
  { lat: 37.013, lon: 127, d: 3200, t: 965, ele: 12 },
];
const route = { pts, totalM: 3200, durationSec: 965 };
const stats = computeStats(route);

test('eligible scene labels rotate deterministically without selecting the fastest split', () => {
  const options = { hasElevation: true };
  const sequence = [
    ['한결같은 걸음', 2, 1500], ['오르막 친구', 2, 1250], ['반환점', 3, 2500],
    ['마지막 한 바퀴', 4, 3100], ['오늘의 길', 1, 500], ['한결같은 걸음', 2, 1500],
  ];
  for (const [label, km, distanceM] of sequence) {
    const expected = { label, km, distanceM };
    assert.deepEqual(pickScene(stats, route, options), expected);
    assert.deepEqual(pickScene(stats, route, options), expected);
    options.lastLabel = label;
  }
  assert.equal(pickScene(stats, route, { lastLabel: '한결같은 걸음', hasElevation: false }).label, '반환점');
  assert.equal(pickScene(computeStats({ ...route, durationSec: null }), route, {}).label, '반환점');
});

test('a hidden turnaround is skipped, hidden tail scenes can be replaced, and hide-all yields no scene', () => {
  const visible = { ...route, segments: [pts.slice(1, 5), pts.slice(6)] };
  const scene = pickScene(stats, route, { lastLabel: '오르막 친구', visible });
  assert.deepEqual(scene, { label: '마지막 한 바퀴', km: 4, distanceM: 3100 });
  assert.equal(sceneIsVisible({ distanceM: 2500 }, visible), false);
  const hiddenTail = { ...visible, segments: [pts.slice(1, 5)] };
  assert.equal(pickScene(stats, route, { lastLabel: '오르막 친구', visible: hiddenTail }).label, '오늘의 길');
  assert.equal(pickScene(stats, route, { visible: visibleRoute(route, { hideAll: true }) }), null);
});

test('point elevation survives saving a record without reshuffling its old ID', () => {
  const input = { source: 'gpx', startedAt: '2026-11-19T10:00:00+09:00', points: pts };
  const withElevation = buildRun(input);
  const withoutElevation = buildRun({ ...input, points: pts.map(({ ele, ...point }) => point) });
  assert.equal(withElevation.id, withoutElevation.id);
  assert.equal(withElevation.route[3].ele, 65);
  assert.equal(prepareRoute(withElevation.route).elevGainM, 55);
});
