import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoute } from '../lib/geo.js';
import { readRun } from '../../../engine/lib/runs.js';

// 2026-12-18 큰 묶음 2(⑫): 50km 넘는 한 걸음은 추정 표시(est)가 있어도 거리에 넣지 않는다. 엔진과 같다.
const pt = (lon, t, extra) => ({ lat: 0, lon, t, ...extra });

test('⑫ 추정 표시가 붙은 50km 넘는 한 걸음은 앱 거리에서 빠진다', () => {
  const r = prepareRoute([pt(0, 0), pt(.001, 60), pt(.501, 7000, { est: true })]);
  assert.ok(r.totalM > 100 && r.totalM < 120, String(r.totalM));
  assert.equal(r.pts.at(-1).segBreak, true);
});

test('⑫ 50km 안쪽 추정 구간은 그대로 센다(앱·엔진이 같다)', () => {
  const points = [pt(0, 0), pt(.4, 7000, { est: true })];
  const r = prepareRoute(points);
  assert.ok(r.totalM > 44000);
  const engineM = readRun({ id: 'a', startedAt: '2026-12-14T09:00:00+09:00', durationSec: 7000, distanceM: r.totalM, route: r.pts }).distance;
  assert.ok(Math.abs(engineM - r.totalM) < 50, `${engineM} ${r.totalM}`);
});

test('⑫ 앱이 만든 길을 엔진이 읽어도 50km 걸음은 0', () => {
  const r = prepareRoute([pt(0, 0), pt(.001, 60), pt(.501, 7000, { est: true })]);
  const engineM = readRun({ id: 'a', startedAt: '2026-12-14T09:00:00+09:00', durationSec: 7000, distanceM: r.totalM, route: r.pts }).distance;
  assert.ok(engineM < 200, String(engineM));
});
