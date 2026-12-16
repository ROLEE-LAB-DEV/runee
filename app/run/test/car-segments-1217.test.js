// 2026-12-17 밤 버그 사냥: 띄엄띄엄 구간 규칙(cbd4c7a6)이 진짜 달리기를 깎던 경우. 도우미는 car-segments.test.js와 같다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_PAUSE_RULE, runTiming } from '../lib/auto-pause.js';
import { scanFastSegments } from '../lib/fast-segments.js';
import { addRunOnce, buildRun } from '../lib/geo.js';
import { createRecorder } from '../lib/recorder.js';
import { fastTrackPoints, processTrack } from '../lib/track.js';
import { fastRemovalText } from '../../copy/track.js';
import { toRun } from '../../core/health-import.js';

const START = Date.parse('2026-12-02T00:00:00Z');
const startedAt = new Date(START).toISOString();
const M_PER_DEG = 111_195.0802335;
const point = (m, t) => ({ lat: m / M_PER_DEG, lon: 0, t });
const history = (count, speed = 2.8) => Array.from({ length: count }, (_, i) => ({
  id: 'old-' + i, startedAt: new Date(START - (i + 1) * 86_400_000).toISOString(),
  durationSec: 1000, distanceM: speed * 1000, applied: true, source: 'health',
}));
// phases: [초, m/s, 점 간격(초)]. 간격이 1보다 크면 그만큼 띄엄띄엄 점을 남긴다.
const fixture = phases => {
  let t = 0, m = 0;
  const points = [point(m, t)];
  for (const [seconds, speed, every = 1] of phases) {
    for (let i = 1; i <= seconds; i++) {
      m += speed; t++;
      if (i % every === 0 || i === seconds) points.push(point(m, t));
    }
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
const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected} (±${tolerance})`);
const recordOf = (phases, before = []) => {
  const recording = gps(before);
  recording.feed(fixture(phases));
  return recording.stop();
};

for (const [name, phases, before = []] of [
  ['20초마다 위치, 6km 중간 2분 질주(시속 18km)', [[900, 3.6, 20], [120, 5, 20], [600, 3.6, 20]]],
  ['20초마다 위치, 평소 4.34m/s 러너(개인 상한에 닿음)가 같은 속도로 20분', [[1200, 4.34, 20]], history(5, 4.34)],
]) {
  test(`그대로 인정한다(12-17): ${name}`, () => {
    const run = recordOf(phases, before);
    assert.deepEqual(run.fastSegments, []);
    near(run.distanceM, phases.reduce((sum, [s, v]) => sum + s * v, 0), 30);
  });
}

test('그대로 인정한다(12-17): GPS가 다시 잡힐 때 점 하나가 튀어도 앞의 20분을 빼지 않는다', () => {
  const p = fixture([[1200, 3.6, 20], [600, 2.8, 2]]);
  p[60] = point(4440, 1200);
  const g = gps();
  g.feed(p);
  const run = g.stop();
  assert.deepEqual(run.fastSegments, []);
  near(run.distanceM, 6000, 30);
});

test('택시 바로 앞의 띄엄띄엄 잡힌 시속 13km 달리기는 남기고 택시만 뺀다(12-17)', () => {
  const run = recordOf([[900, 3.6, 20], [480, 5.5, 40]]);
  near(run.distanceM, 3240, 60);
  near(run.fastSec, 480, 30);
});

// 기록기와 워치 가져오기가 같은 원본 시각·위치에서 같은 구간을 빼야 한다.
function checkTrip(phases, segments, keptM, before = []) {
  const points = fixture(phases);
  const run = recordOf(phases, before);
  const watch = toRun({ startedAt, routePoints: rawOf(points), durationSec: points.at(-1).t,
    distanceM: Math.round(points.at(-1).lat * M_PER_DEG) });
  for (const saved of [run, watch]) {
    assert.deepEqual(saved.fastSegments, segments);
    assert.equal(saved.fastSec, segments.reduce((sum, s) => sum + s.to - s.from, 0));
    assert.equal(runTiming(saved).fastSec ?? 0, saved.fastSec);
    // 기록기는 간격이 바뀌는 경계점도 이웃과 섞어 저장한다.
    near(saved.distanceM, keptM, saved === run ? 45 : 1);
  }
  return run;
}

test('① 택시 앞뒤에 대기하거나 걸어도 달린 거리를 남긴다', () => {
  const run = [900, 3.6, 20], taxi = [480, 5.5, 40];
  for (const wait of [40, 60]) {
    const stop = [wait, 0, 20];
    const saved = checkTrip([run, stop, taxi], [{ from: 900 + wait, to: 1380 + wait }], 3240);
    assert.equal(saved.durationSec, 900);
    checkTrip([taxi, stop, run], [{ from: 0, to: 480 }], 3240);
  }
  checkTrip([run, [60, 1.5, 20], taxi], [{ from: 960, to: 1440 }], 3330);
  checkTrip([[100, 4.6, 20], [60, 1.5, 20], taxi], [{ from: 160, to: 640 }], 550);
  checkTrip([taxi, [900, 4, 20]], [{ from: 0, to: 480 }], 3600);
});

test('② 초속 6m와 4m를 오가는 택시 10분을 뺀다', () => {
  const taxi = Array(10).fill([[30, 6, 30], [30, 4, 30]]).flat();
  const run = checkTrip([[1200, 2.5, 1], ...taxi], [{ from: 1200, to: 1800 }], 3000);
  assert.equal(run.durationSec, 1200);
  checkTrip([[1200, 2.5, 1], ...taxi.toReversed()], [{ from: 1200, to: 1800 }], 3000);
});

test('⑤ 평소 속도로 1분 달린 앞뒤의 1분 질주를 남긴다', () => {
  const phases = [[900, 3.6, 20], [60, 4.6, 20], [60, 3.6, 20], [60, 4.6, 20], [600, 3.6, 20]];
  const run = checkTrip(phases, [], 6168);
  assert.equal(run.durationSec, 1680);
});

test('⑥ 정류장에 40~60초 선 버스의 앞뒤 3분을 모두 뺀다', () => {
  const bus = [180, 5, 30];
  for (const wait of [40, 60]) {
    const run = checkTrip([[1200, 2.5, 1], bus, [wait, 0, wait], bus], [{ from: 1200, to: 1560 + wait }], 3000);
    assert.equal(run.durationSec, 1200);
    near(run.fastDistanceM, 1800, 1);
  }
  checkTrip([[1200, 2.5, 1], bus, [90, 0, 90], bus],
    [{ from: 1200, to: 1380 }, { from: 1470, to: 1650 }], 3000);
});

test('⑦ GPS 간격이 30초와 1초로 바뀌어도 택시 10분을 뺀다', () => {
  const taxi = Array(10).fill([[30, 5, 30], [30, 5, 1]]).flat();
  for (const before of [[], history(5)]) {
    const run = checkTrip([[1200, 2.5, 1], ...taxi], [{ from: 1200, to: 1800 }], 3000, before);
    assert.equal(run.durationSec, 1200);
    near(run.fastDistanceM, 3000, 1);
  }
  // 90초씩 촘촘하게 잡히면 빠른 쪽은 두 검사에 모두 잡힌다. 거리는 한 번만 뺀다.
  for (const speed of [5, 7]) {
    const points = fixture(Array(5).fill([[30, speed, 30], [90, speed, 1]]).flat());
    const scan = scanFastSegments(points);
    assert.deepEqual(scan.segments, [{ from: 0, to: 600 }]);
    near(scan.distanceM, 600 * speed, 1);
  }
});
