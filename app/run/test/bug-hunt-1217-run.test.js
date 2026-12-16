import test from 'node:test';
import assert from 'node:assert/strict';
import { paceBars } from '../index.js';
import { AUTO_PAUSE_RULE } from '../lib/auto-pause.js';
import { buildRun, computeStats, prepareRoute, routeForStorage } from '../lib/geo.js';
import { createRecorder } from '../lib/recorder.js';

const start = Date.parse('2026-12-12T10:00:00Z');

// 직선 코스의 [구간 초, 초속, 위치 간격 초]를 실제 기록기에 한 묶음으로 보낸다.
function record(phases, drift = 0) {
  let sec = 0, meters = 0, send;
  const now = () => start + sec * 1000;
  const point = () => ({
    coords: { latitude: meters / 111195.0802335, longitude: 0, accuracy: 5 }, timestamp: now(),
  });
  const recorder = createRecorder({
    now, geo: { watchPosition(_, __, options) { send = options.onPositions; return 1; } },
    timers: { setTimeout() {}, clearTimeout() {} },
  });
  recorder.start();
  const positions = [point()];
  for (const [duration, speed, interval] of phases) {
    for (let i = 0; i < duration; i += interval) {
      sec += interval;
      meters += speed * interval;
      const sample = point();
      if (!speed && i + interval < duration) sample.coords.latitude += drift / 111195.0802335;
      positions.push(sample);
    }
  }
  send(positions);
  return buildRun({ ...recorder.stop(), startedAt: recorder.state.startedAt,
    source: 'gps', recordingMethod: 'active', autoPauseRule: AUTO_PAUSE_RULE });
}

test('12번 20초 간격 GPS에서 신호 대기 1분 세 번을 온전히 뺀다', () => {
  const run = record([...Array(3).fill([[300, 2.5, 20], [60, 0, 20]]).flat(), [300, 2.5, 20]]);
  assert.deepEqual(run.autoPauses, [{ from: 300, to: 360 }, { from: 660, to: 720 }, { from: 1020, to: 1080 }]);
  assert.equal(run.elapsedSec, 1380);
  assert.equal(run.durationSec, 1200);
  assert.equal(Math.round(run.distanceM), 3000);
});

test('12번 신호 대기 중 GPS가 4m 흔들려도 앞뒤로 달린 거리를 보존한다', () => {
  const run = record([[300, 2.5, 20], [60, 0, 20], [300, 2.5, 20]], 4);
  assert.deepEqual(run.autoPauses, [{ from: 300, to: 360 }]);
  assert.equal(Math.round(run.distanceM), 1500);
});

test('13번 직선 3km를 줄여 저장해도 가운데 1km의 빠른 페이스가 남는다', () => {
  const run = record([[400, 2.5, 5], [300, 1000 / 300, 5], [400, 2.5, 5]]);
  const saved = routeForStorage(run);
  assert.ok(saved.length < run.route.length);
  const bars = route => paceBars(computeStats(prepareRoute(route)).splits);
  const original = bars(run.route);
  assert.deepEqual(original.map(bar => bar.best), [false, true, false]);
  assert.deepEqual(bars(saved).map(bar => bar.pace), original.map(bar => bar.pace));
});

test('13번 정확히 km 경계에 찍힌 점과 양옆의 시각을 보존한다', () => {
  const route = Array.from({ length: 301 }, (_, i) => ({ lat: i * 10 / 111195.0802335, lon: 0, t: i * 3.625 }));
  const saved = routeForStorage({ route, distanceM: 3000 });
  const times = new Set(saved.map(p => p.t));
  for (const i of [99, 100, 101, 199, 200, 201]) assert.ok(times.has(route[i].t), String(i));
});
