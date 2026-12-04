import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_PAUSE_RULE, LONG_STOP_PROMPT_SEC, detectStops, movingSeconds, retime, runDisplayDistanceM, runDistanceRoute, runTiming, trustedStops } from '../lib/auto-pause.js';
import { addRunOnce, buildRun, computeStats, formatKm, haversineM, prepareRoute, timeAt } from '../lib/geo.js';
import { slimRoute } from '../lib/route-slim.js';
import { createRecorder } from '../lib/recorder.js';
import { processTrack } from '../lib/track.js';
import { runTotals } from '../../core/record-summary.js';
import { makeBackup, readBackup } from '../../core/backup.js';
import { displayRunTiming } from '../../core/fast-baseline.js';

const START = Date.parse('2026-01-10T12:00:00Z');
const LAT = 18, LON = -48;
const start = { lat: LAT, lon: LON, acc: 8, ts: START };
const point = (m, t, side = 0, acc = 8) => ({
  ...start, lat: LAT + m / 111_195,
  lon: LON + side / (111_195 * Math.cos(LAT * Math.PI / 180)), ts: START + t * 1000, acc,
});

function randomFrom(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
}

// 실행 경로와 같은 점 처리를 거친다. 각 구간의 이동은 직전 시각부터 1초 동안 이루어진다.
function route(parts, { seed = 20261202, keep = () => true } = {}) {
  const random = randomFrom(seed);
  const raw = [start], truth = [];
  let t = 0, d = 0;
  for (const [seconds, speed, noise = 0] of parts) {
    if (!speed) truth.push({ from: t, to: t + seconds });
    for (let i = 0; i < seconds; i++) {
      t++;
      d += speed;
      const next = point(d + noise * random(), t, noise * random());
      if (keep(t)) raw.push(next);
    }
  }
  return { raw, points: processTrack(raw).points, elapsedSec: t, truth };
}

const lights = () => route([[450, 2.8], [45, 0], [450, 2.8], [70, 0], [450, 2.8], [90, 0], [450, 2.8]]);
const water = () => route([[60, 2.8], [120, 0, 4], [60, 2.8]]);
const walking = () => route([[180, 1.1]]);
const noisy = () => route([[300, 2.8, 6]]);
const lost = () => route([[180, 2.8]], { keep: t => t <= 50 || t >= 88 });
const ends = () => route([[60, 0], [180, 2.8], [60, 0]]);
const stoppedFor = stops => stops.reduce((n, { from, to }) => n + to - from, 0);
const stopsOf = ({ points, elapsedSec }) => detectStops(points, { totalSec: elapsedSec });

test('30분 달리기 중 신호등 3번을 5초 오차 안에서 뺀다', () => {
  const fixture = lights();
  const stops = stopsOf(fixture);
  assert.equal(stops.length, 3);
  assert.ok(Math.abs(stoppedFor(stops) - 205) <= 5, JSON.stringify(stops));
});

test('2분 동안 물을 마시며 생긴 4m 위치 흔들림은 한 구간으로 뺀다', () => {
  const stops = stopsOf(water());
  assert.equal(stops.length, 1, JSON.stringify(stops));
  assert.ok(Math.abs(stoppedFor(stops) - 120) <= 10, JSON.stringify(stops));
});

test('1.1m/s로 3분 걸으면 멈춤이 없다', () => {
  assert.deepEqual(stopsOf(walking()), []);
});

test('6m 위치 흔들림이 있는 달리기는 멈춘 시간으로 분류한 비율이 2% 미만이다', () => {
  const fixture = noisy();
  assert.ok(stoppedFor(stopsOf(fixture)) / fixture.elapsedSec < 0.02);
});

test('38초 신호 공백을 추정으로 이은 구간은 이동으로 센다', () => {
  const fixture = lost();
  assert.ok(fixture.points.some(p => p.est));
  assert.deepEqual(stopsOf(fixture), []);
});

test('같은 곳에서 35초 뒤 신호가 잡히면 활동 시간에서 멈춤으로 센다', () => {
  const fixture = route([[30, 2.8], [35, 0], [30, 2.8]], { keep: t => t <= 30 || t >= 65 });
  assert.equal(fixture.points.find(p => p.t === 65).segBreak, true);
  assert.deepEqual(stopsOf(fixture), [{ from: 30, to: 65 }]);
});

function indoor() {
  const raw = Array.from({ length: 13 }, (_, i) => point(i * 6, i * 20, i % 2 ? 2 : -2, i % 2 ? 65 : 42));
  return { raw, elapsedSec: 240 };
}

test('활동 초에서 손 일시 정지는 한 번만 빠지고 창은 경계를 건너지 않는다', () => {
  const fixture = route([[30, 2.8], [180, 0], [30, 2.8]], { keep: t => t <= 60 || t >= 180 });
  const pauses = [{ from: START + 60_000, to: START + 180_000 }];
  const raw = fixture.raw.map(p => ({ ...p, ...(p.ts === pauses[0].to && { gapBreak: true }) }));
  const points = processTrack(raw, { pauses, keepPauseBreak: true }).points;
  assert.ok(points.some(p => p.t === 60 && p.pauseBreak));
  const stops = detectStops(points);
  assert.ok(Math.abs(stoppedFor(stops) - 60) <= 3, JSON.stringify(stops));
  assert.ok(Math.abs(movingSeconds(120, stops) - 60) <= 3);
  const longManualBoundary = [
    { ...points[0], t: 1 }, { ...points[0], t: 42, segBreak: true, pauseBreak: true },
  ];
  assert.deepEqual(detectStops(longManualBoundary), []);
});

test('시작과 끝의 1분을 빼고, 10초 미만 정지는 유지한다', () => {
  const stops = stopsOf(ends());
  assert.equal(stops.length, 2);
  assert.equal(stops[0].from, 0);
  assert.equal(stops[1].to, 300);
  assert.ok(Math.abs(stoppedFor(stops) - 120) <= 3, JSON.stringify(stops));
  assert.deepEqual(stopsOf(route([[30, 2.8], [9, 0], [30, 2.8]])), []);
  assert.equal(stopsOf(route([[30, 2.8], [10, 0], [30, 2.8]])).length, 1);
});

test('시작 뒤 첫 위치점이 늦어도 점이 없던 시간은 멈춤으로 잡지 않는다', () => {
  const points = Array.from({ length: 11 }, (_, i) => ({ lat: LAT, lon: LON, t: 20 + i }));
  assert.deepEqual(detectStops(points), [{ from: 20, to: 30 }]);
});

test('잘못 잡기와 놓치기 비율을 표로 남긴다', () => {
  const table = [];
  let totalMoving = 0, totalStopped = 0, falseSec = 0, missedSec = 0;
  for (const [name, make] of [['신호등', lights], ['물', water], ['걷기', walking], ['위치 흔들림', noisy],
    ['위치 공백', lost], ['시작·끝', ends]]) {
    const fixture = make();
    const stops = stopsOf(fixture);
    const truthSec = stoppedFor(fixture.truth);
    const removedSec = stoppedFor(stops);
    const overlap = stops.reduce((sum, stop) => sum + fixture.truth.reduce((n, actual) =>
      n + Math.max(0, Math.min(stop.to, actual.to) - Math.max(stop.from, actual.from)), 0), 0);
    totalMoving += fixture.elapsedSec - truthSec;
    totalStopped += truthSec;
    falseSec += removedSec - overlap;
    missedSec += truthSec - overlap;
    table.push({ 견본: name, '이동 초': fixture.elapsedSec - truthSec, '멈춤 초': truthSec,
      '잘못 뺀 초': removedSec - overlap, '놓친 초': truthSec - overlap });
  }
  console.table(table);
  const falseRate = falseSec / totalMoving, missedRate = missedSec / totalStopped;
  console.log(`잘못 잡기 ${(falseRate * 100).toFixed(2)}% (${falseSec}/${totalMoving}초), 놓치기 ${(missedRate * 100).toFixed(2)}% (${missedSec}/${totalStopped}초)`);
  assert.ok(falseRate <= 0.02);
  assert.ok(missedRate <= 0.15);
});

function recorderFor(settings, storage) {
  let now = START, send, timerId = 0;
  const pending = new Map();
  const recorder = createRecorder({
    storage,
    ctx: { store: { get: key => key === 'settings' ? settings : null } },
    now: () => now,
    geo: { watchPosition: (position, fail, options) => { send = options.onPositions; return 1; } },
    timers: {
      setTimeout(fn, ms) { pending.set(++timerId, { fn, at: now + ms }); return timerId; },
      clearTimeout(id) { pending.delete(id); },
    },
  });
  return {
    recorder,
    feed(raw) {
      now = raw.at(-1).ts;
      send(raw.map(({ lat, lon, ts, acc }) => ({ coords: { latitude: lat, longitude: lon, accuracy: acc }, timestamp: ts })));
    },
    advance(sec) {
      now += sec * 1000;
      for (const [id, { at, fn }] of pending) if (at <= now) { pending.delete(id); fn(); }
    },
  };
}

function saveInput(fixture, settings) {
  const live = recorderFor(settings);
  live.recorder.start();
  live.feed(fixture.raw);
  return { ...live.recorder.stop(), startedAt: live.recorder.state.startedAt, recordingMethod: 'active', autoPauseRule: AUTO_PAUSE_RULE };
}

test('직접 기록만 설정에 따라 이동 시간과 멈춤 구간을 저장한다', () => {
  const fixture = lights();
  const active = saveInput(fixture);
  const run = buildRun({ ...active, source: 'gps' });
  assert.equal(run.durationSec, movingSeconds(active.elapsedSec, active.autoPauses));
  assert.equal(run.elapsedSec, fixture.elapsedSec);
  assert.deepEqual(run.autoPauses, active.autoPauses);
  assert.equal(run.autoPauseRule, 'ap2');
  assert.deepEqual(run.route.map(({ movingM, ...p }) => p), active.points);
  assert.deepEqual(runTiming(run, { autoPause: false }).stops, active.autoPauses);
  assert.equal(runTiming(run, { autoPause: false }).movingSec, run.durationSec);

  const unadjusted = saveInput(fixture, { autoPause: false });
  const off = buildRun({ ...unadjusted, source: 'gps' });
  assert.equal(off.durationSec, fixture.elapsedSec);
  assert.deepEqual(off.route, active.points);
  for (const key of ['autoPauses', 'elapsedSec', 'autoPauseRule']) assert.ok(!Object.hasOwn(off, key));

  for (const source of ['health', 'gpx', 'sample']) {
    const imported = buildRun({ ...active, durationSec: fixture.elapsedSec, source });
    assert.equal(imported.durationSec, fixture.elapsedSec);
    for (const key of ['autoPauses', 'elapsedSec', 'autoPauseRule']) assert.ok(!Object.hasOwn(imported, key));
    assert.deepEqual(runTiming(imported, {}), { movingSec: fixture.elapsedSec, elapsedSec: fixture.elapsedSec,
      stoppedSec: 0, stops: [], growthSec: fixture.elapsedSec, recomputed: false });
  }
});

test('옛 기록은 표시만 다시 계산하고 km용 점도 원래 활동 초를 보존한다', () => {
  const { points: route, elapsedSec } = lights();
  const old = Object.freeze({ source: 'gps', durationSec: elapsedSec, route: Object.freeze(route.map(Object.freeze)) });
  const timing = runTiming(old, {});
  assert.equal(timing.recomputed, true);
  assert.equal(timing.growthSec, elapsedSec);
  assert.equal(old.durationSec, elapsedSec);
  assert.ok(!Object.hasOwn(old, 'autoPauses'));
  assert.equal(runTiming(old, { autoPause: false }).movingSec, elapsedSec);
  assert.equal(runTotals([old]).totalSeconds, timing.movingSec);
  const timed = retime(old.route, timing.stops);
  assert.equal(timed.at(-1).t, timing.movingSec);
  assert.equal(old.route.at(-1).t, elapsedSec);
  assert.equal(timed.find(p => p.t === timing.stops[0].from).t,
    timed.find((p, i) => old.route[i].t === timing.stops[0].to).t);
});

test('백업과 헬스 기록 병합에 저장된 GPS 멈춤 자료가 남는다', () => {
  const run = buildRun({ ...saveInput(lights()), source: 'gps' });
  const other = { id: 'health-1', source: 'health', distanceM: run.distanceM, route: null,
    durationSec: 100, startedAt: new Date(Date.parse(run.startedAt) + (run.elapsedSec - 150) * 1000).toISOString() };
  const data = { app: { onboarded: false }, runs: [other] };
  const store = { get: key => data[key], set: (key, value) => { data[key] = value; }, keys: () => Object.keys(data) };
  const saved = addRunOnce(store, run).run;
  assert.equal(saved.mergedFrom[0].id, other.id);
  assert.deepEqual(saved.autoPauses, run.autoPauses);
  assert.equal(saved.elapsedSec, run.elapsedSec);
  for (const { from, to } of saved.autoPauses) {
    assert.ok(saved.route.some(point => Math.abs(point.t - from) <= 1));
    assert.ok(saved.route.some(point => Math.abs(point.t - to) <= 1));
  }
  const backup = makeBackup(store, { includeRoute: false });
  const copied = readBackup(JSON.stringify(backup)).data.runs[0];
  assert.equal(copied.route, null);
  assert.deepEqual(runTiming(copied), runTiming(saved));
});

test('가짜 위치 기록에서 자동으로 멈췄다가 이어지고 화면 시간은 뒤로 가지 않는다', () => {
  const fixture = route([[150, 2.8], [45, 0], [30, 2.8]]);
  const { recorder, feed, advance } = recorderFor({});
  let previous = 0, confirmed;
  recorder.onUpdate(state => {
    assert.ok(state.durationSec >= previous);
    previous = state.durationSec;
    if (state.autoPaused) confirmed ??= previous;
  });
  recorder.start();
  for (const p of fixture.raw.slice(0, 196)) feed([p]);
  assert.equal(recorder.state.autoPaused, true);
  assert.equal(recorder.state.durationSec, confirmed);
  advance(16);
  assert.equal(recorder.state.autoPaused, true);
  assert.equal(recorder.state.durationSec, confirmed);
  // 뒤늦게 받은 점 묶음이 16초 사이 다시 달리기 시작한 시각을 알려 준다.
  feed(fixture.raw.slice(196, 212));
  assert.equal(recorder.state.autoPaused, false);
  assert.ok(recorder.state.durationSec > confirmed);
  feed(fixture.raw.slice(212));
  const result = recorder.stop();
  assert.equal(result.elapsedSec, fixture.elapsedSec);
  assert.deepEqual(result.autoPauses, stopsOf(fixture));
  assert.equal(result.durationSec, movingSeconds(result.elapsedSec, result.autoPauses));
});

test('복구를 거쳐 저장해도 손 정지와 자동 멈춤을 한 번씩 뺀다', () => {
  const fixture = route([[150, 2.8], [180, 0], [30, 2.8]], { keep: t => t <= 180 || t >= 300 });
  const events = [{ type: 'pause', ts: START + 180_000 }, { type: 'resume', ts: START + 300_000 },
    { type: 'end', ts: START + 360_000 }];
  for (const autoPause of [true, false]) {
    const { recorder, advance } = recorderFor({ autoPause });
    advance(420);
    const startedAt = new Date(START).toISOString();
    recorder.restore({ startedAt, startTs: START, events, pointsRaw: fixture.raw.map(({ ts, ...p }) => ({ ...p, t: ts })) });
    const run = buildRun({ ...recorder.stop({ check: false }), startedAt, source: 'gps', recordingMethod: 'active', autoPauseRule: AUTO_PAUSE_RULE });
    assert.equal(run.route.at(-1).t, 240);
    if (autoPause) {
      assert.equal(run.elapsedSec, 240);
      assert.ok(Math.abs(run.durationSec - 180) <= 3);
    } else {
      assert.equal(run.durationSec, 240);
      assert.ok(!Object.hasOwn(run, 'autoPauses'));
    }
  }
});

test('멈춤을 확인한 뒤 위치점 없이 손으로 멈춰도 손 정지 전까지만 자동으로 뺀다', () => {
  const { recorder, feed, advance } = recorderFor({});
  recorder.start();
  feed(route([[150, 2.8], [30, 0]]).raw);
  assert.equal(recorder.state.autoPaused, true);
  advance(20);
  recorder.pause();
  advance(60);
  recorder.resume();
  feed(Array.from({ length: 21 }, (_, i) => point(420 + i * 2.8, 260 + i)));
  const result = recorder.stop();
  assert.equal(result.elapsedSec, 220);
  assert.equal(result.autoPauses[0].to, 200);
  assert.ok(Math.abs(result.durationSec - 170) <= 1);
});

test('달리는 중 설정을 끄면 마지막 점 이후에 바꿔도 전체 시간으로 저장한다', () => {
  const settings = { autoPause: true };
  const { recorder, feed } = recorderFor(settings);
  recorder.start();
  feed(route([[150, 2.8], [30, 0]]).raw);
  assert.equal(recorder.state.autoPaused, true);
  settings.autoPause = false;
  const result = recorder.stop();
  assert.equal(result.durationSec, 180);
  assert.ok(!Object.hasOwn(result, 'autoPauses'));
});

test('확인된 마지막 정지는 점이 15초 넘게 오지 않아도 종료 시각까지 이어진다', () => {
  const fixture = route([[150, 2.8], [30, 0]]);
  const { recorder, feed, advance } = recorderFor({});
  recorder.start();
  feed(fixture.raw);
  advance(20);
  const { durationSec, elapsedSec, autoPauses } = recorder.stop();
  assert.equal(elapsedSec, 200);
  assert.equal(autoPauses.at(-1).to, 200);
  assert.ok(Math.abs(durationSec - 150) <= 2);
});

test('60초 창이 겹쳐도 같은 시간과 거리는 한 번만 세고, 세 가지 기준을 모두 적용한다', () => {
  for (const [seconds, speed, trusted] of [[119, 3, false], [120, 2, false], [600, 0.85, false], [120, 2.51, true]]) {
    const points = [...Array.from({ length: Math.ceil(seconds / 5) }, (_, i) => i * 5), seconds]
      .map(t => ({ ...point(t * speed, t), t }));
    const stops = [{ from: seconds, to: seconds + 900 }];
    assert.deepEqual(trustedStops(stops, seconds + 900, points), trusted ? stops : [], `${seconds}s @ ${speed}m/s`);
  }
});

function outing(parts, sparse = false) {
  const raw = [start];
  let t = 0, d = 0, shortStop = 0, interval = 0;
  for (const [seconds, speed, drift = 20] of parts) {
    const times = [];
    if (sparse) {
      if (speed) times.push(2, 6, 34, 63, 92);
      else if (seconds > 60) for (let at = 281; at < seconds; at += 281) times.push(at);
      else times.push(...(shortStop++ ? [2, 5, 11, 21] : [2, 5, 21]));
    } else {
      for (let at = 1; at < seconds; at += [3, 1, 5, 2, 4][interval++ % 5]) {
        if (!speed && at > 180 && at % 540 < 281) continue;
        times.push(at);
      }
    }
    for (const at of [...times, seconds]) {
      const radius = speed || at === seconds ? 0 : drift * (.625 + .375 * Math.sin(at / 39));
      raw.push(point(d + speed * at + radius * Math.sin(at / 11), t + at, radius * Math.cos(at / 11)));
    }
    t += seconds;
    d += speed * seconds;
  }
  return { raw, elapsedSec: t };
}

const realShape = Array.from({ length: 18 }, (_, i) =>
  [[100, 2.9], [i === 8 ? 2016 : i === 0 ? 32 : 30, 0, i === 8 ? 20 : 5]]).flat();

test('ap2 여섯 사례를 기록기와 저장 거리로 검증한다', t => {
  const cases = [
    ['① 식사 뒤 재개', outing([[900, 3], [3600, 0], [600, 3]]), 3600],
    ['② 앉아서 종료', outing([[600, 3], [5400, 0]]), 5400],
    ['③ 서 있다 출발', outing([[1200, 0], [1200, 3]]), 1200],
    ['④ 실내 800m', indoor(), 0],
    ['⑤ 러닝머신', outing([[1800, 0, 6]]), 0],
    ['⑥ 201점 · 멈춤 18개', outing(realShape, true), 2528],
  ];
  const report = [];
  for (const [name, fixture, expectedStopped] of cases) {
    const { recorder, feed } = recorderFor({});
    recorder.start();
    feed(fixture.raw);
    const liveM = recorder.state.distanceM;
    const liveSec = recorder.state.durationSec;
    const result = recorder.stop();
    const run = buildRun({ ...result, source: 'gps', recordingMethod: 'active', autoPauseRule: AUTO_PAUSE_RULE });
    const removedSec = result.elapsedSec - result.durationSec;
    const removedM = prepareRoute(result.points).totalM - run.distanceM;
    assert.equal(result.elapsedSec, fixture.elapsedSec);
    assert.equal(liveM, run.distanceM);
    assert.equal(run.elapsedSec, result.elapsedSec);
    report.push({ 사례: name, 전체_초: result.elapsedSec, 이동_초: Math.round(run.durationSec),
      뺀_초: Math.round(removedSec), 뺀_m: Math.round(removedM), 멈춤: result.autoPauses.length });
    t.diagnostic(JSON.stringify(report.at(-1)));
    if (!expectedStopped) {
      assert.equal(liveSec, fixture.elapsedSec);
      assert.equal(removedSec, 0);
      assert.equal(removedM, 0);
    } else {
      assert.ok(Math.abs(removedSec - expectedStopped) <= (name.startsWith('⑥') ? 60 : 25), JSON.stringify(report.at(-1)));
      assert.ok(removedM > 0);
    }
    if (name.startsWith('⑥')) {
      assert.equal(fixture.raw.length, 201);
      assert.equal(Math.max(...fixture.raw.slice(1).map((p, i) => (p.ts - fixture.raw[i].ts) / 1000)), 281);
      assert.equal(result.autoPauses.length, 18);
    }
  }
});

test('출발 전에는 전체 시간이 흐르고 나아간 증거가 쌓이면 앞의 긴 멈춤을 바로잡는다', () => {
  const { recorder, feed } = recorderFor({});
  const fixture = route([[1200, 0], [150, 3]], { keep: t => t % 3 === 0 });
  recorder.start();
  feed(fixture.raw.slice(0, 401));
  assert.equal(recorder.state.durationSec, 1200);
  assert.equal(recorder.state.autoPaused, false);
  feed(fixture.raw.slice(401));
  assert.ok(recorder.state.durationSec >= 148 && recorder.state.durationSec <= 152);
  assert.equal(recorder.state.durationSec, recorder.stop().durationSec);
});

test('같은 멈춤 안의 선분만 빼고, 저장을 줄여도 km 경계가 유지된다', () => {
  const fixture = outing([[310, 3], [235, 0], [400, 3]]);
  const input = saveInput(fixture);
  const run = buildRun({ ...input, source: 'gps' });
  const data = { runs: [] };
  const store = { get: key => data[key], set: (key, value) => { data[key] = value; } };
  const saved = addRunOnce(store, run).run;
  assert.ok(saved.route.length < run.route.length);
  const metrics = route => {
    const record = { ...run, route };
    const timing = runTiming(record);
    const prepared = runDistanceRoute(record, timing);
    return { ...prepared, pts: retime(prepared.pts, timing.stops), durationSec: timing.movingSec };
  };
  const full = metrics(run.route), slim = metrics(saved.route);
  assert.equal(slim.totalM, run.distanceM);
  for (const boundary of [1000, 2000]) assert.equal(timeAt(slim.pts, boundary), timeAt(full.pts, boundary));
  assert.deepEqual(computeStats(slim), computeStats(full));
  const edge = [[0, 0], [100, 100], [110, 200], [210, 300], [310, 400]]
    .map(([d, t]) => ({ ...point(d, t), t }));
  const prepared = prepareRoute(edge, { stops: [{ from: 100, to: 200 }, { from: 220, to: 280 }, { from: 300, to: 390 }] });
  assert.deepEqual(prepared.pts.map(({ d }) => Math.round(d)), [0, 100, 100, 200, 300]);
  assert.equal(Math.round(prepared.stoppedM), 10);
});

test('1초 점으로 기록한 걷기·조깅과 멈춤은 줄여 저장해도 거리와 멈춤 합이 같다', t => {
  const fixture = route([[350, 1.5], [18, 0], [390, 2], [28, 0], [410, 2.5],
    [2017, 0], [390, 1.7], [21, 0], [370, 2.1]]);
  // 짧은 수직 왕복 여러 번과 식사 중 5~20m 왕복을 지어낸다.
  fixture.truth.forEach(({ from, to }, i) => {
    const radius = [5, 7, 20, 5][i];
    for (let t = from + 1; t < to; t++) {
      const fraction = (t - from) / (to - from);
      fixture.raw[t].lon = point(0, t, radius * Math.sin(Math.PI * fraction) ** 2).lon;
    }
  });
  const input = saveInput(fixture);
  const full = buildRun({ ...input, source: 'gps' });
  const data = { runs: [] };
  const store = { get: key => data[key], set: (key, value) => { data[key] = value; } };
  const saved = addRunOnce(store, full).run;
  assert.ok(saved.route.length < full.route.length / 4);
  assert.ok(saved.route.some((p, i) => i && p.t - saved.route[i - 1].t > 10));
  assert.ok(input.autoPauses.length >= 3 && input.autoPauses.some(({ from, to }) => to - from > 1800));
  const timing = runTiming(saved);
  assert.deepEqual(timing.stops, full.autoPauses);
  assert.equal(timing.stoppedSec, stoppedFor(full.autoPauses));
  assert.equal(timing.movingSec, full.durationSec);
  assert.equal(runDisplayDistanceM(saved, timing), full.distanceM);
  assert.equal(runDistanceRoute(saved, timing).totalM, full.distanceM);

  const raw = buildRun({ ...input, source: 'gps', autoPauses: undefined, durationSec: full.elapsedSec });
  const old = { ...raw, route: slimRoute(raw.route) };
  const oldTiming = runTiming(old);
  const oldDistance = runDisplayDistanceM(old, oldTiming);
  assert.ok(Math.abs(oldDistance - full.distanceM) / full.distanceM < 0.02, `${oldDistance} vs ${full.distanceM}`);
  assert.ok((old.distanceM - oldDistance) / old.distanceM < 0.02);
  t.diagnostic(`${full.route.length}→${saved.route.length}점, 새 기록 ${full.distanceM.toFixed(2)}m, 옛 기록 화면 ${oldDistance.toFixed(2)}m, 멈춤 ${timing.stoppedSec}초`);
});

test('멈춤 정보 없는 줄인 길은 5분 초과·42m 이내인 공백만 멈춤으로 추정한다', () => {
  const withGap = (gap, displacement, boundary = {}) => {
    const route = [[0, 0], [800, 400], [800 + displacement, 400 + gap], [1500 + displacement, 750 + gap]]
      .map(([d, t], i) => ({ ...point(d, t), t, ...(i === 2 && boundary) }));
    return { source: 'gps', route, durationSec: 750 + gap, distanceM: 1500 + displacement };
  };
  for (const old of [withGap(66, 2), withGap(281, 2), withGap(300, 2), withGap(301, 43),
    withGap(330, 2, { segBreak: true, pauseBreak: true }), withGap(330, 2, { segBreak: true, est: true })]) {
    const timing = runTiming(old);
    assert.deepEqual(timing.stops, []);
    assert.equal(runDisplayDistanceM(old, timing), old.distanceM);
  }
  const old = withGap(330, 40);
  const timing = runTiming(old);
  assert.deepEqual(timing.stops, [{ from: 400, to: 730 }]);
  assert.equal(Math.round(runDisplayDistanceM(old, timing)), 1500);
  const unobservedTail = withGap(66, 2);
  unobservedTail.route.push(...Array.from({ length: 13 }, (_, i) => ({ ...unobservedTail.route.at(-1), t: 817 + i })));
  unobservedTail.durationSec += 600;
  assert.deepEqual(runTiming(unobservedTail).stops, [{ from: 816, to: 829 }]);
});

test('1.2~2m/s로 움직이면 기록 중·저장·다시 연 거리에서 이동을 빼지 않는다', () => {
  const fixture = route([[170, 1.2], [190, 1.5], [330, 2]]);
  const { recorder, feed } = recorderFor({});
  recorder.start();
  let lastM = 0;
  recorder.onUpdate(state => { assert.ok(state.distanceM >= lastM); lastM = state.distanceM; });
  for (let at = 0; at < fixture.raw.length; at += 10) feed(fixture.raw.slice(at, at + 10));
  const input = recorder.stop();
  const run = buildRun({ ...input, source: 'gps', recordingMethod: 'active', autoPauseRule: AUTO_PAUSE_RULE });
  assert.deepEqual(input.autoPauses, []);
  assert.equal(run.durationSec, fixture.elapsedSec);
  assert.equal(run.distanceM, lastM);
  assert.equal(run.distanceM, prepareRoute(input.points).totalM);
  assert.equal(runDisplayDistanceM(run, runTiming(run)), lastM);
});

test('ap1 짧은 산책은 저장 멈춤과 시간을 유지하고 확인된 떠돎만 표시 거리에서 뺀다', () => {
  const stops = [150, 305, 480, 655].map((from, i) => ({ from, to: from + 10 + i }));
  const durationSec = 792, distanceM = 1137, expectedM = 1129;
  const elapsedSec = durationSec + stoppedFor(stops);
  const samples = [];
  let prev = 0, stopped = 0;
  const sample = (t, side = 0, movingTime = t - stopped) => ({ ...point(expectedM * movingTime / durationSec, t, side), t });
  for (const stop of stops) {
    for (let at = prev; at < stop.from; at += 66) samples.push(sample(at));
    samples.push(sample(stop.from), sample((stop.from + stop.to) / 2, 1, stop.from - stopped));
    stopped += stop.to - stop.from;
    prev = stop.to;
  }
  for (let at = prev; at < elapsedSec; at += 66) samples.push(sample(at));
  samples.push(sample(elapsedSec));
  const run = { source: 'gps', autoPauseRule: 'ap1', distanceM, durationSec, elapsedSec, autoPauses: stops, route: samples };
  const timing = runTiming(run);
  assert.equal(Math.round(runDisplayDistanceM(run, timing)), expectedM);
  assert.equal(timing.movingSec, durationSec);
  assert.equal(timing.stoppedSec, stoppedFor(stops));
  assert.equal(timing.stops, stops);
  assert.equal(Math.max(...samples.slice(1).map((p, i) => p.t - samples[i].t)), 66);
  const upgraded = { ...run, autoPauseRule: AUTO_PAUSE_RULE, distanceM: expectedM };
  assert.equal(runDisplayDistanceM(upgraded, runTiming(upgraded)), expectedM);
});

test('초마다 지어낸 ap1 식사 산책을 줄여도 멈춤 경계를 지나는 걷기는 거리로 남긴다', t => {
  const meal = { from: 1635, to: 3652 };
  const shortStop = (from, seconds = 30) => ({ from, to: from + seconds });
  const stops = [...Array.from({ length: 8 }, (_, i) => shortStop(140 * (i + 1), i ? 30 : 31)),
    meal, ...Array.from({ length: 9 }, (_, i) => shortStop(3692 + 65 * i))];
  // 저장된 초와 멈춤 경계 초의 합은 독립된 값이다. 이 사례에서는 두 값이 1초 차이 난다.
  const elapsedSec = 4324, durationSec = 1797, distanceM = 2631;
  const activeSec = movingSeconds(elapsedSec, stops);
  const speed = 2496 / activeSec;
  // 번갈아 북쪽과 동쪽으로 걷는다. 짧은 멈춤은 굽이 사이에 있어 경계를 남기지 않는 옛 저장 방식에서 생략된다.
  const pauseTimes = stops.filter(stop => stop !== meal).map(stop => movingSeconds(stop.from, stops));
  const turns = Array.from({ length: 188 }, (_, i) => Math.round((i + 1) * activeSec / 189) + 2)
    .filter(turn => !pauseTimes.some(at => Math.abs(at - turn) <= 5));
  turns.push(...pauseTimes.flatMap(at => [at - 5, at + 5]));
  turns.sort((a, b) => a - b);
  const mealDrift = [0, 281, 562, 843, 1124, 1405, 1686, 1967, 2017];
  const raw = [];
  let active = 0, turn = 0, north = 0, east = 0;
  for (let sec = 0; sec <= elapsedSec; sec++) {
    if (sec > 0 && !stops.some(({ from, to }) => from < sec && sec <= to)) {
      if (turn % 2) north += speed;
      else east += speed;
      if (++active === turns[turn]) turn++;
    }
    const mealTime = sec - meal.from;
    let drift = 0;
    if (mealTime > 0 && mealTime < meal.to - meal.from) {
      const i = mealDrift.findIndex(at => at > mealTime) - 1;
      const share = (mealTime - mealDrift[i]) / (mealDrift[i + 1] - mealDrift[i]);
      drift = 135 / 8 * (i % 2 ? 1 - share : share);
    }
    const { lat, lon } = point(north + (turn % 2 ? 0 : drift), sec, east + (turn % 2 ? drift : 0));
    raw.push({ lat, lon, t: sec });
  }
  const route = slimRoute(raw);
  assert.equal(raw.length, 4325);
  assert.equal(Math.round(prepareRoute(raw).totalM), distanceM);
  assert.equal(route.length, 201);
  assert.equal(Math.max(...route.slice(1).map((p, i) => p.t - route[i].t)), 281);
  assert.equal(stops.length, 18);
  assert.equal(stoppedFor(stops), 2528);

  const run = { source: 'gps', recordingMethod: 'active', autoPauseRule: 'ap1',
    distanceM, durationSec, elapsedSec, autoPauses: stops, route };
  const original = structuredClone(run);
  const timing = displayRunTiming(run, { get: () => ({ autoPause: true }) });
  assert.equal(timing.movingSec, durationSec);
  assert.equal(timing.elapsedSec, elapsedSec);
  assert.equal(timing.stoppedSec, 2527);
  assert.equal(timing.stops, stops);
  assert.equal(timing.recomputed, false);
  assert.equal(timing.fastDistanceM ?? 0, 0);
  assert.equal(timing.fastSegments?.length ?? 0, 0);

  // 옛 규칙은 점 사이의 선분에서 멈춤과 겹치는 시간 비율만큼 거리를 뺐다.
  let oldDeduction = 0, mealDeduction = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const step = haversineM(a, b);
    for (const stop of stops) {
      const overlap = Math.max(0, Math.min(b.t, stop.to) - Math.max(a.t, stop.from));
      const deduction = step * overlap / (b.t - a.t);
      oldDeduction += deduction;
      if (stop === meal) mealDeduction += deduction;
    }
  }
  const prepared = runDistanceRoute(run, timing);
  const displayedM = runDisplayDistanceM(run, timing, prepared);
  assert.equal(formatKm(distanceM - oldDeduction), '2.29');
  assert.equal(Math.round(mealDeduction), 135);
  assert.ok(Math.abs(prepared.stoppedM - mealDeduction) < 0.001);
  assert.equal(formatKm(displayedM), '2.50');
  assert.equal(runDisplayDistanceM(run, timing), displayedM);
  assert.deepEqual(run, original);
  const routeRatioM = distanceM * prepared.totalM / prepareRoute(route).totalM;
  const timeRatioM = distanceM * durationSec / elapsedSec;
  t.diagnostic(`예전 표시 ${(distanceM - oldDeduction).toFixed(1)}m (식사 ${mealDeduction.toFixed(1)}m, 멈춤 경계 ${(oldDeduction - mealDeduction).toFixed(1)}m, 빠른 구간 0m), 현재 표시 ${displayedM.toFixed(1)}m, 경로 거리 비율 ${routeRatioM.toFixed(1)}m, 이동 시간 비율 ${timeRatioM.toFixed(1)}m`);
});

test('15분 멈춤 안내는 새 위치점 없이도 뜨고, 종료 시 마지막 멈춤을 계속 뺀다', () => {
  const { recorder, feed, advance } = recorderFor({});
  recorder.start();
  const fixture = route([[150, 3], [30, 0]], { keep: t => t % 2 === 0 });
  feed(fixture.raw);
  assert.equal(recorder.state.autoPaused, true);
  const movingSec = recorder.state.durationSec;
  advance(LONG_STOP_PROMPT_SEC - (180 - movingSec) - 1);
  assert.equal(recorder.state.longStopPrompt, false);
  advance(1);
  assert.equal(recorder.state.longStopPrompt, true);
  advance(30);
  const result = recorder.stop();
  assert.equal(result.durationSec, movingSec);
  assert.equal(result.autoPauses.at(-1).to, result.elapsedSec);
  assert.ok(result.elapsedSec - result.durationSec >= LONG_STOP_PROMPT_SEC);
});

test('기록 중인 서비스에 다시 붙으면 안내를 복원하고, 계속 기록을 골랐다면 다시 묻지 않는다', () => {
  const remembered = new Map();
  const storage = { getItem: key => remembered.get(key), setItem: (key, value) => remembered.set(key, value) };
  const fixture = route([[150, 3], [930, 0]], { keep: t => t % 3 === 0 });
  const track = { id: 'still-running', startedAt: new Date(START).toISOString(), startTs: START,
    pointsRaw: fixture.raw.map(({ ts, ...p }) => ({ ...p, t: ts })), events: [] };
  const open = () => {
    const { recorder, advance } = recorderFor({}, storage);
    advance(fixture.elapsedSec);
    recorder.attach(track);
    return recorder;
  };
  const recorder = open();
  assert.equal(recorder.state.status, 'recording');
  assert.equal(recorder.state.longStopPrompt, true);
  recorder.dismissLongStopPrompt();
  assert.equal(recorder.state.status, 'recording');
  assert.equal(recorder.state.longStopPrompt, false);
  const reopened = open();
  assert.equal(reopened.state.autoPaused, true);
  assert.equal(reopened.state.longStopPrompt, false);
});
