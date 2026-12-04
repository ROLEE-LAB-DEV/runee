import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { minuteProfile, readRun } from '../../../engine/lib/runs.js';
import { displayRunTiming, fastSpeedLimit } from '../../core/fast-baseline.js';
import { growthRun } from '../../core/run-growth-replay.js';
import { AUTO_PAUSE_RULE, movingPoints, runDisplayDistanceM, runDistanceRoute, runTiming } from '../lib/auto-pause.js';
import { scanFastSegments } from '../lib/fast-segments.js';
import { addRunOnce, buildRun, computeStats } from '../lib/geo.js';
import { createRecorder } from '../lib/recorder.js';
import { createLiveRun } from '../lib/live-screen.js';
import { processTrack } from '../lib/track.js';

const START = Date.parse('2026-12-02T00:00:00Z');
const startedAt = new Date(START).toISOString();
const point = (m, t) => ({ lat: m / 111_195.0802335, lon: 0, t });
const history = (count, speed = 2.8) => Array.from({ length: count }, (_, i) => ({
  id: 'old-' + i, startedAt: new Date(START - (i + 1) * 86_400_000).toISOString(),
  durationSec: 1000, distanceM: speed * 1000, applied: true, source: 'health',
}));
const fixture = phases => {
  let t = 0, m = 0;
  const points = [point(m, t)];
  for (const [seconds, speed] of phases) {
    for (let i = 0; i < seconds; i++) points.push(point(m += speed, ++t));
  }
  return points;
};
const rawOf = points => points.map(({ lat, lon, t }) => ({ lat, lon, acc: 5, ts: START + t * 1000 }));

function gps(records = [], settings = {}) {
  let now = START, send;
  const data = { runs: records, settings };
  const store = { get: key => data[key], set: (key, value) => { data[key] = value; } };
  const recorder = createRecorder({ ctx: { store }, now: () => now, wakeLock: null, visibility: null,
    timers: { setTimeout() {}, clearTimeout() {} },
    geo: { watchPosition: (_, __, opts) => { send = opts.onPositions; return 1; }, clearWatch() {} },
  });
  const feed = points => {
    now = START + points.at(-1).t * 1000;
    send(rawOf(points).map(({ lat, lon, ts }) => ({ coords: { latitude: lat, longitude: lon, accuracy: 5 }, timestamp: ts })));
  };
  const stop = () => buildRun({ ...recorder.stop(), source: 'gps', recordingMethod: 'active', startedAt, autoPauseRule: AUTO_PAUSE_RULE });
  recorder.start();
  return { feed, stop, recorder, store };
}

const check = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);

function report(t, run, before = []) {
  const input = readRun(growthRun(run));
  const opts = { now: new Date(START + 8 * 3600_000).toISOString() };
  const result = engine.applyRun(null, growthRun(run), before, opts);
  t.diagnostic(JSON.stringify({ totalSec: run.elapsedSec ?? run.durationSec, rawM: Math.round(run.rawDistanceM),
    fastSec: run.fastSec, removedM: Math.round(run.fastDistanceM), growthM: Math.round(input.distance),
    growthSec: input.seconds, recognizedMin: +result.recognized.minutes.toFixed(2) }));
  return result;
}

test('① 5km 달리기 + 10km 차량, 저장과 성장에 달리기만 사용한다', t => {
  const points = fixture([[1786, 5000 / 1786], [667, 10000 / 667]]);
  const recording = gps();
  recording.feed(points);
  const full = recording.stop();
  assert.deepEqual(full.fastSegments, [{ from: 1786, to: 2453 }]);
  const map = full.route.map(({ movingM, ...p }) => p);
  assert.deepEqual(map, processTrack(rawOf(points), { startTs: START, keepPauseBreak: true }).points);
  const { run } = addRunOnce(recording.store, full);
  check(run.rawDistanceM, 15000, 4);
  check(run.distanceM, 5000, 4);
  const timing = runTiming(run);
  const prepared = runDistanceRoute(run, timing);
  const splits = computeStats({ ...prepared, pts: movingPoints(run, prepared, timing), durationSec: run.durationSec }).splits;
  assert.equal(splits.length, 5);
  for (const { sec } of splits) check(sec, 1786 / 5, 3);
  const unfiltered = { ...run, route: null, durationSec: run.elapsedSec, distanceM: run.rawDistanceM };
  const opts = { now: new Date(START + 8 * 3600_000).toISOString() };
  assert.equal(engine.applyRun(null, unfiltered, [], opts).recognized.minutes, 0);
  const input = readRun(growthRun(run));
  check(input.distance, 5000, 4);
  assert.ok(input.edges);
  assert.equal(input.seconds, 1786);
  const result = report(t, run);
  assert.ok(result.recognized.minutes > 0);
  const runOnly = { ...run, route: null, distanceM: 5000, durationSec: 1786 };
  check(result.recognized.minutes, engine.applyRun(null, runOnly, [], opts).recognized.minutes);
});

test('② 3km + 정류장에 선 버스 10분 + 2km, 양쪽 달리기와 km별 페이스를 남긴다', t => {
  const points = fixture([[1071, 3000 / 1071], [120, 8.5], [40, 0], [120, 11], [40, 0],
    [120, 12], [40, 0], [120, 10], [714, 2000 / 714]]);
  const recording = gps();
  recording.feed(points);
  const run = recording.stop();
  assert.deepEqual(run.fastSegments, [{ from: 1071, to: 1671 }]);
  assert.equal(run.fastSec, 600);
  check(run.fastDistanceM, 4980);
  check(run.distanceM, 5000, 15);
  check(run.durationSec, 1785, 3);
  const timing = runTiming(run);
  assert.equal(timing.fastSec + timing.stoppedSec + timing.movingSec, timing.elapsedSec);
  assert.ok(report(t, run).recognized.minutes > 0);
});

test('③ 최근 3개일 때 자전거 20·22·25km/h와 앱·엔진의 서로 다른 상한', t => {
  const before = history(3);
  for (const [kmh, removed, engineRecognizes] of [[20, false, true], [22, false, false], [25, true, false]]) {
    const recording = gps(before);
    recording.feed(fixture([[1800, kmh / 3.6]]));
    const run = recording.stop();
    assert.equal(run.fastSegments.length > 0, removed);
    assert.equal(minuteProfile({ parts: [readRun({ ...run, route: null, distanceM: run.rawDistanceM, durationSec: 1800 })] }, 2.8, false).speedLimit, 6);
    t.diagnostic(`${kmh} km/h`);
    assert.equal(report(t, run, before).recognized.minutes > 0, engineRecognizes);
  }
});

test('④ 3:30/km 10km는 개인 상한이 적용되어도 남긴다', t => {
  const before = history(5, 4);
  assert.equal(fastSpeedLimit({ get: key => key === 'runs' ? before : null }, startedAt), 6);
  const recording = gps(before);
  recording.feed(fixture([[2100, 1000 / 210]]));
  const run = recording.stop();
  assert.deepEqual(run.fastSegments, []);
  check(run.distanceM, 10000);
  assert.ok(report(t, run, before).recognized.minutes > 0);
});

test('⑤ 느린 러너 개인 상한 5m/s에서도 내리막 2:50/km 1분을 남긴다', t => {
  const before = history(5);
  assert.equal(fastSpeedLimit({ get: key => key === 'runs' ? before : null }, startedAt), 5);
  const recording = gps(before);
  recording.feed(fixture([[600, 2.8], [60, 1000 / 170], [600, 2.8]]));
  const run = recording.stop();
  assert.deepEqual(run.fastSegments, []);
  report(t, run, before);
  const onHysteresisBand = fixture([[600, 2.8], [60, 1000 / 170], [90, 4.5]]);
  assert.deepEqual(scanFastSegments(onHysteresisBand, 5).segments, []);
});

test('⑥ 터널 40초를 추정으로 잇고 계산 속도가 개인 상한을 넘어도 빠른 구간은 없다', t => {
  const recording = gps(history(5));
  recording.feed(fixture([[600, 2.8], [40, 6.4], [600, 2.8]]).filter(p => p.t <= 600 || p.t >= 640));
  const run = recording.stop();
  assert.ok(run.route.some(p => p.est));
  assert.deepEqual(run.fastSegments, []);
  report(t, run, history(5));
});

test('⑦ 걷기와 긴 정지는 빠른 구간에 넣지 않고 자동 멈춤만 뺀다', t => {
  const recording = gps(history(5));
  recording.feed(fixture([[300, 1.2], [300, 2.5], [300, 0], [300, 2.4]]));
  const run = recording.stop();
  assert.deepEqual(run.fastSegments, []);
  assert.ok(run.autoPauses.length);
  assert.equal(run.fastSec, 0);
  report(t, run, history(5));
  t.diagnostic('자동 멈춤 ' + runTiming(run).stoppedSec + '초');
});

test('터널 추정이나 순간 위치 튐으로 빠른 구간을 이어 붙이지 않는다', () => {
  const points = [...fixture([[59, 7]]), { ...point(1000, 99), est: true },
    ...fixture([[59, 7]]).slice(1).map(p => ({ ...p, t: p.t + 99, lat: p.lat + point(1000, 0).lat }))];
  assert.deepEqual(scanFastSegments(points).segments, []);
  const spike = fixture([[100, 3]]);
  spike[3] = point(1000, 3);
  assert.deepEqual(scanFastSegments(spike).segments, []);
});

test('옛 가져온 기록을 열 때 점이 뜸한 빠른 선분과 한 번 튄 위치는 거리에서 빼지 않는다', () => {
  const points = fixture([[120, 1.4], [120, 8.5], [120, 1.4], [90, 8.5], [120, 1.4]]);
  points[40] = point(420, 40);
  const sparse = points.filter(({ t }) => t <= 120 || t >= 240 || (t - 120) % 40 === 0);
  const unconfirmed = sparse.filter(({ t }) => t <= 360);
  const confirmed = { from: 360, to: 450 };
  const store = { get: key => key === 'runs' ? [] : {} };
  for (const source of ['health', 'gpx']) {
    for (const route of [unconfirmed, sparse]) {
      const run = { source, startedAt, route, durationSec: route.at(-1).t, distanceM: 1500 };
      const original = structuredClone(run);
      const timing = displayRunTiming(run, store);
      const hasConfirmedFast = route === sparse;
      assert.deepEqual(timing.fastSegments ?? [], hasConfirmedFast ? [confirmed] : []);
      assert.equal(timing.movingSec, run.durationSec - (hasConfirmedFast ? 90 : 0));
      check(runDisplayDistanceM(run, timing), run.distanceM - (hasConfirmedFast ? 765 : 0));
      assert.deepEqual(run, original);
    }
  }
});

test('빠른 이동 90초에 한 번만 묻고 계속 기록한 뒤 마지막 구간을 저장에서 뺀다', () => {
  const recording = gps([], { autoPause: false });
  const { recorder } = recording;
  const points = fixture([[160, 3.5], [200, 7]]);
  recording.feed(points.slice(0, 250));
  assert.equal(recorder.state.fastPrompt, false);
  recording.feed(points.slice(250, 251));
  assert.equal(recorder.state.fastPrompt, true);
  assert.equal(recorder.state.status, 'recording');
  recorder.dismissFastPrompt();
  recording.feed(points.slice(251));
  assert.equal(recorder.state.fastPrompt, false);
  assert.equal(recorder.state.status, 'recording');
  const run = recording.stop();
  assert.deepEqual(run.fastSegments, [{ from: 160, to: 360 }]);
  assert.equal(run.durationSec, 160);
  check(run.distanceM, 560, 2);
});

test('웹 km 진동은 빠른 구간의 잠정 거리로 울리지 않고 다음 실제 km에서 한 번 울린다', t => {
  const document = Object.assign(new EventTarget(), { hidden: false, getElementById: () => null });
  const vibrations = [];
  for (const [key, value] of Object.entries({ document, navigator: { vibrate: pattern => vibrations.push(pattern) } })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  }
  const recording = gps([], { autoPause: false });
  createLiveRun(recording.recorder, { store: recording.store }, { native: false });
  t.after(() => recording.recorder.stop());
  const points = fixture([[280, 3.5], [150, 7], [20, 3.5]]);
  recording.feed(points.slice(0, 281));
  recording.feed(points.slice(281, 285));
  assert.ok(recording.recorder.state.distanceM > 1000);
  assert.deepEqual(vibrations, []);
  recording.feed(points.slice(285, 431));
  assert.ok(recording.recorder.state.distanceM < 1000);
  assert.deepEqual(vibrations, []);
  recording.feed(points.slice(431));
  assert.ok(recording.recorder.state.distanceM > 1000);
  assert.equal(vibrations.length, 1);
});
