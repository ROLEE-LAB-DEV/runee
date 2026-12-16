// 차를 탄 구간(위치가 띄엄띄엄, 시속 15~22km)이 달린 거리로 들어가는 허점 (2026-12-16 지시 `briefs/개발-차량구간-막기.md`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_PAUSE_RULE, runTiming } from '../lib/auto-pause.js';
import { scanFastSegments } from '../lib/fast-segments.js';
import { addRunOnce, buildRun } from '../lib/geo.js';
import { createRecorder } from '../lib/recorder.js';
import { fastTrackPoints, processTrack } from '../lib/track.js';
import { fastRemovalText } from '../../copy/track.js';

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

// ─── 재현: 고치기 전에는 아래 차 구간이 거리·시간에 들어갔다 ───

for (const [name, phases, before, carM, carSec] of [
  ['3km 달리기 + 택시 8분(시속 18km, 40초마다 위치)', [[1071, 2.8], [480, 5, 40]], [], 2400, 480],
  ['3km 달리기 + 버스 10분(시속 15km, 정류장 포함, 20~60초마다 위치)',
    [[1071, 2.8], [90, 5.5, 30], [40, 0, 40], [120, 5.5, 20], [30, 0, 30], [180, 4.6, 60], [40, 0, 40], [100, 5.5, 25]], [], 2475, 600],
  ['택시 6분(시속 22km, 30초마다) — 평소 기록 5회(개인 상한 5m/s)', [[1071, 2.8], [360, 6.1, 30]], history(5), 2196, 360],
  ['택시 5분(시속 20km, 15초마다 — 끊김 30초 아래라 추정이 아닌 실선)', [[1071, 2.8], [300, 5.6, 15]], [], 1680, 300],
]) {
  test(`차 구간을 뺀다: ${name}`, t => {
    const run = recordOf(phases, before);
    t.diagnostic(JSON.stringify({ distanceM: Math.round(run.distanceM), durationSec: Math.round(run.durationSec),
      fastSec: run.fastSec, fastDistanceM: Math.round(run.fastDistanceM), segments: run.fastSegments }));
    near(run.distanceM, 3000, 120);
    near(run.durationSec, 1071, 60);
    near(run.fastSec, carSec, 60);
    near(run.fastDistanceM, carM, 250);
    // 저장 뒤 다시 계산해도 같다.
    const timing = runTiming(run);
    assert.deepEqual(timing.fastSegments, run.fastSegments);
    assert.equal(timing.fastSec, run.fastSec);
  });
}

// ─── 진짜 달리기는 깎지 않는다 ───

for (const [name, phases, before = []] of [
  ['화면 끄고 시속 6km, 40초마다 위치 30분', [[1800, 6 / 3.6, 40]]],
  ['화면 끄고 시속 10km, 45초마다 위치 30분', [[1800, 10 / 3.6, 45]]],
  ['화면 끄고 시속 14km, 40초마다 위치 30분', [[1800, 14 / 3.6, 40]]],
  ['화면 끄고 시속 14km, 20초마다 위치 30분(개인 상한 5m/s)', [[1800, 14 / 3.6, 20]], history(5)],
  ['화면 끄고 시속 10km, 90초마다 위치 30분', [[1800, 10 / 3.6, 90]]],
  ['터널·고가 밑 30~40초 끊김 세 번', [[600, 2.8], [40, 3.2, 40], [600, 2.8], [35, 3.2, 35], [300, 2.8], [31, 3, 31], [300, 2.8]]],
  ['1분 안팎 질주(시속 21km 60초) + 띄엄띄엄 위치', [[600, 2.8], [60, 5.8, 20], [600, 2.8]], history(5)],
  ['1분 질주가 터널 끊김과 겹침', [[600, 2.8], [60, 6.2, 30], [600, 2.8]], history(5)],
  ['화면 끄고 뛰다가 신호에 서기를 되풀이(시속 12km, 30초마다)',
    [[300, 3.3, 30], [60, 0, 30], [300, 3.3, 30], [60, 0, 30], [300, 3.3, 30], [60, 0, 30], [300, 3.3, 30]]],
  ['빠른 러너 4:10/km(시속 14.4km) 화면 끄고 40초마다, 개인 상한 6m/s', [[2400, 4, 40]], history(5, 4)],
]) {
  test(`그대로 인정한다: ${name}`, t => {
    const run = recordOf(phases, before);
    const total = phases.reduce((sum, [s, v]) => sum + s * v, 0);
    t.diagnostic(JSON.stringify({ distanceM: Math.round(run.distanceM), totalM: Math.round(total), fastSegments: run.fastSegments }));
    assert.deepEqual(run.fastSegments, []);
    assert.equal(run.fastSec, 0);
  });
}

test('옛 가져온 기록을 열 때는 점이 뜸한 구간에 새 규칙을 쓰지 않는다(소급하지 않음)', () => {
  const route = processTrack(rawOf(fixture([[1071, 2.8], [480, 5, 40]])), { startTs: START }).points;
  assert.ok(route.some(p => p.est));
  const run = { source: 'health', startedAt, route, durationSec: route.at(-1).t, distanceM: 5400 };
  const timing = runTiming(run, {}, 6.5);
  assert.equal(timing.fastSegments, undefined);
  assert.equal(timing.movingSec, run.durationSec);
});

test('위치 한 번 튐은 띄엄띄엄 구간을 차로 만들지 않는다', () => {
  const points = fixture([[1800, 10 / 3.6, 40]]);
  points[20] = { ...points[20], lat: points[20].lat + 400 / M_PER_DEG };
  assert.deepEqual(scanFastSegments(points).segments, []);
  assert.deepEqual(scanFastSegments(fastTrackPoints(rawOf(points), START)).segments, []);
});

test('차 구간을 뺀 기록도 저장·성장 거리는 달린 몫만', () => {
  const recording = gps();
  recording.feed(fixture([[1071, 2.8], [480, 5, 40]]));
  const { run } = addRunOnce(recording.store, recording.stop());
  near(run.distanceM, 3000, 120);
  assert.ok(run.rawDistanceM > 5000);
});

test('화면을 끈 채 달리다가(시속 10km) 그대로 택시 8분: 달린 몫만 남는다', () => {
  const run = recordOf([[1800, 10 / 3.6, 40], [480, 5, 40]]);
  near(run.distanceM, 5000, 150);
  near(run.fastSec, 480, 60);
});

test('기록 중 화면의 거리·시간도 차 구간을 찾으면 줄어든다(저장 값과 같다)', () => {
  const recording = gps();
  recording.feed(fixture([[1071, 2.8], [480, 5, 40]]));
  const live = { ...recording.recorder.state };
  const run = recording.stop();
  near(live.distanceM, run.distanceM, 5);
  near(live.durationSec, run.durationSec, 5);
});

test('뺀 차 구간은 기존 문구로 알린다', () => {
  const run = recordOf([[1071, 2.8], [480, 5, 40]]);
  assert.equal(fastRemovalText(runTiming(run)), '빠르게 이동한 구간 8분 · 2.4km는 뺐어요');
});

test('새로 가져온 워치 기록(헬스 커넥트)에도 같은 규칙을 쓴다', () => {
  const points = processTrack(rawOf(fixture([[1071, 2.8], [480, 5, 40]])), { startTs: START }).points;
  const run = buildRun({ source: 'health', startedAt, points, durationSec: 1551, distanceM: 5400 });
  near(run.fastSec, 480, 60);
  near(run.distanceM, 3000, 120);
});
