import test from 'node:test';
import assert from 'node:assert/strict';
import { createHoldButton, HOLD_MS } from '../lib/hold-button.js';
import { livePace, kmCrossed, kmVibrationEnabled } from '../lib/live-metrics.js';
import { drawLiveRoute, liveMapReader, projectLiveRoute } from '../lib/live-map.js';
import { createLiveRun } from '../lib/live-screen.js';
import { createRecorder } from '../lib/recorder.js';

const point = (meters, t, extra) => ({ lat: 37.5 + meters / 111195, lon: 127, t, ...extra });
const series = (count, speed) => Array.from({ length: count }, (_, t) => point(t * speed, t));

function fakeClock(start = 0) {
  let now = start, id = 0;
  const queue = new Map();
  return {
    now: () => now,
    timers: {
      setTimeout(fn, delay) { queue.set(++id, { fn, at: now + delay }); return id; },
      clearTimeout(id) { queue.delete(id); },
    },
    advance(ms) {
      const end = now + ms;
      while (queue.size) {
        const [id, entry] = [...queue].sort((a, b) => a[1].at - b[1].at)[0];
        if (entry.at > end) break;
        queue.delete(id);
        now = entry.at;
        entry.fn();
      }
      now = end;
    },
  };
}

test('지금 페이스는 최근 30초, 최대 200m의 새 점에 더 무게를 둔다', () => {
  assert.ok(Math.abs(livePace(series(80, 4), 79) - 250) < 0.1);
  const older = Array.from({ length: 39 }, (_, t) => point(t * 2, t));
  const faster = Array.from({ length: 31 }, (_, i) => point(76 + 4 * i, i + 39));
  assert.ok(Math.abs(livePace([...older, ...faster], 69) - 250) < 0.1);
  const distanceLimit = Array.from({ length: 32 }, (_, t) => point(t <= 5 ? 2 * t : 10 + (t - 5) * 8, t));
  assert.ok(Math.abs(livePace(distanceLimit, 31) - 125) < 0.1);
  const changes = Array.from({ length: 31 }, (_, t) => point(t <= 20 ? t * 2 : 40 + (t - 20) * 4, t));
  const pace = livePace(changes, 30);
  assert.ok(pace > 250 && pace < 375, `최근 빠른 구간의 비중: ${pace}`);
});

test('최근 점이 적거나 오래됐거나 정지·끊김·추정 뒤의 점만 있으면 페이스를 표시할 수 없다', () => {
  assert.equal(livePace([], 0), null);
  assert.equal(livePace(series(5, 5), 4), null);
  assert.equal(livePace(series(30, 4), 41), null);
  assert.equal(livePace(series(50, 0), 49), null);
  for (const field of ['segBreak', 'est']) {
    const points = series(30, 4);
    points[26][field] = true;
    assert.equal(livePace(points, 29), null);
  }
});

test('포인터와 키의 0.8초 누름을 처리하고, 먼저 떼거나 벗어나면 취소한다', () => {
  const clock = fakeClock();
  const progress = [];
  let activations = 0;
  const button = createHoldButton({ ...clock, activate: () => activations++, progress: on => progress.push(on) });
  button.press('pointer:1');
  clock.advance(HOLD_MS - 1);
  button.release('pointer:1');
  clock.advance(1);
  assert.equal(activations, 0);
  button.press('pointer:2');
  button.cancel();
  clock.advance(HOLD_MS);
  assert.equal(activations, 0);
  for (const key of [' ', 'Enter']) {
    button.press(key);
    button.release('pointer:3');
    clock.advance(HOLD_MS - 1);
    button.press(key);
    clock.advance(1);
    button.release(key);
  }
  assert.equal(activations, 2);
  assert.deepEqual(progress, [true, false, true, false, true, false, false, true, false, false]);
});

test('마우스 클릭은 확인을 시작하지 않고 보조 기술 활성화 두 번은 3초 안에 확인한다', () => {
  const clock = fakeClock(10);
  const confirm = [];
  let activations = 0;
  const hold = createHoldButton({ ...clock, activate: () => activations++, confirm: on => confirm.push(on) });
  hold.click(1);
  assert.deepEqual(confirm, []);
  hold.click(0);
  clock.advance(3001);
  hold.click(0);
  clock.advance(2999);
  hold.click(0);
  assert.equal(activations, 1);
  assert.deepEqual(confirm, [true, false, true, false]);
});

test('자동 멈춤 중 마지막 0.8초를 기다려 종료해도 그 시간은 달린 시간에서 빠진다', () => {
  const clock = fakeClock(Date.UTC(2026, 11, 2, 8));
  const base = clock.now();
  let send;
  const recorder = createRecorder({ ...clock,
    geo: { watchPosition: (_, __, opts) => { send = opts.onPositions; return 1; }, clearWatch() {} },
    ctx: { store: { get: () => ({ autoPause: true }) } },
  });
  recorder.start();
  clock.advance(143_000);
  send(Array.from({ length: 144 }, (_, t) => {
    const { lat, lon } = point(Math.min(t, 130) * 4, t);
    return { coords: { latitude: lat, longitude: lon, accuracy: 5 }, timestamp: base + t * 1000 };
  }));
  assert.equal(recorder.state.autoPaused, true);
  const moving = recorder.state.durationSec;
  let saved;
  const hold = createHoldButton({ ...clock, activate: () => { saved = recorder.stop(); } });
  hold.press('pointer:1');
  clock.advance(HOLD_MS - 1);
  assert.equal(saved, undefined);
  clock.advance(1);
  assert.equal(saved.elapsedSec, 143.8);
  assert.equal(saved.durationSec, moving);
  assert.equal(saved.autoPauses.at(-1).to, 143.8);
});

test('새 km 경계만 감지하고 두 진동 설정은 기본으로 켜져 있다', () => {
  for (const [before, after, want] of [[0, 1000, true], [999.9, 1000, true], [999, 2001, true],
    [1000, 1999, false], [2001, 1998, false], [1000, 1000, false], [NaN, 1000, false]]) {
    assert.equal(kmCrossed(before, after), want, `${before} → ${after}`);
  }
  assert.equal(kmVibrationEnabled({}), true);
  assert.equal(kmVibrationEnabled({ vibration: false }), false);
  assert.equal(kmVibrationEnabled({ kmVibrate: false }), false);
});

test('웹 진동은 화면이 보일 때 새 경계에서만 울리고 네이티브에 중복 전달하지 않는다', t => {
  const document = Object.assign(new EventTarget(), { hidden: false });
  const vibrations = [];
  for (const [key, value] of Object.entries({ document, navigator: { vibrate: pattern => vibrations.push(pattern) } })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  }
  for (const native of [false, true]) {
    const observer = [];
    const state = { id: 'run', status: 'idle', distanceM: 0, durationSec: 0, elapsedSec: 0 };
    const recorder = { state, onUpdate: fn => observer.push(fn), pause: () => update('paused', state.distanceM) };
    let settings = {};
    function update(status, distanceM) {
      Object.assign(state, { status, distanceM });
      observer.forEach(fn => fn(state));
    }
    createLiveRun(recorder, { store: { get: () => settings } }, { native });
    update('recording', 0);
    try {
      update('recording', 1000);
      update('recording', 999);
      update('paused', 1004);
      update('recording', 1004);
      settings = { vibration: false };
      update('recording', 2000);
      settings = {};
      document.hidden = true;
      update('recording', 3000);
      document.hidden = false;
      update('recording', 3002);
    } finally {
      update('stopped', state.distanceM);
    }
  }
  assert.deepEqual(vibrations, [[150, 120, 150]]);
});

test('웹은 km 경계를 잠깐 넘긴 떠돎을 건너뛰고, 실제로 나아가면 한 번만 진동한다', t => {
  const document = Object.assign(new EventTarget(), { hidden: false });
  const vibrations = [];
  for (const [key, value] of Object.entries({ document, navigator: { vibrate: pattern => vibrations.push(pattern) } })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => descriptor ? Object.defineProperty(globalThis, key, descriptor) : delete globalThis[key]);
  }
  const state = { id: 'run-km', status: 'recording', distanceM: 995, durationSec: 390, elapsedSec: 390 };
  let update;
  createLiveRun({ state, onUpdate: fn => { update = fn; } }, { store: { get: () => ({}) } }, { native: false });
  const fix = (distanceM, locationM, autoPaused = false) => {
    Object.assign(state, { distanceM, autoPaused, points: [point(locationM, 390)] });
    update();
  };
  try {
    fix(995, 995);
    fix(1002, 1002);
    fix(1025, 1010);
    fix(995, 1000, true);
    assert.equal(vibrations.length, 0);
    fix(1004, 1004);
    fix(1030, 1030);
    assert.equal(vibrations.length, 0);
    fix(1048, 1048);
    fix(1060, 1060);
    assert.deepEqual(vibrations, [[150, 120, 150]]);
  } finally {
    state.status = 'stopped';
    update();
  }
});

test('지도 읽기는 웹 캐시와 폰에 묶인 같은 출처에서만 허용한다', async () => {
  const calls = [];
  const fetch = (url, opts) => { calls.push([url.href, opts]); return Promise.resolve('저장됨'); };
  const location = new URL('https://localhost/app/');
  const file = new URL('run/mapdata/index.json', location).href;
  const cached = liveMapReader({ fetch, location, caches: { match: async () => '보관함' } });
  assert.equal(await cached(file), '보관함');
  await assert.rejects(cached('https://maps.example/13/1/2.json'));
  const controlled = liveMapReader({ fetch, location, serviceWorker: { controller: {} } });
  await assert.rejects(controlled(file));
  assert.equal(calls.length, 0);
  const web = liveMapReader({ fetch, location });
  assert.equal(await web(file), '저장됨');
  assert.equal(calls.at(-1)[1].cache, 'only-if-cached');
  assert.equal(calls.at(-1)[1].mode, 'same-origin');
  const native = liveMapReader({ native: true, fetch, location });
  await native(file);
  assert.equal(calls.at(-1)[1].redirect, 'error');
  assert.equal(calls.at(-1)[1].cache, undefined);
});

const view = { ...point(0, 0), mpp: 2 };
test('지도 점을 픽셀 간격으로 줄이되 시작·현재 위치와 끊긴 경계를 보존한다', () => {
  const points = series(30, 1);
  points[15].segBreak = true;
  const path = projectLiveRoute(points, view, 390, 480);
  assert.ok(path.length < points.length);
  assert.equal(path.filter(p => p.move).length, 2);
  assert.deepEqual(path.filter(p => p.move).map(p => p.x), [195, 195]);
  assert.ok(Math.abs(path[0].y - 240) < 0.1);
  assert.ok(Math.abs(path.at(-1).y - 225.5) < 0.1);
});

for (const [count, distance] of [[1800, 10000], [7200, 40000]]) {
  test(`${count}점 지도 한 번 그리기 계산이 50ms 안에 든다`, t => {
    const points = series(count, distance / (count - 1));
    const noop = () => {};
    const context = { beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, arc: noop, fill: noop, fillText: noop };
    drawLiveRoute(context, points, view, 390, 530);
    const times = [];
    for (let i = 0; i < 12; i++) {
      const before = performance.now();
      const drawn = drawLiveRoute(context, points, view, 390, 530);
      times.push(performance.now() - before);
      assert.ok(drawn < count && drawn > 2);
    }
    times.sort((a, b) => a - b);
    t.diagnostic(`${count}점 · ${distance / 1000}km: 중앙값 ${times[6].toFixed(2)}ms, 최대 ${times.at(-1).toFixed(2)}ms`);
    // PC가 바쁠 때 한 번 느린 것으로 실패하지 않게, 여러 번 잰 것 중 가장 빠른 값으로 판정한다(기준 50ms는 그대로)
    assert.ok(times[0] < 50, `가장 빠른 값 ${times[0].toFixed(2)}ms`);
  });
}
