// 달린 길 점 처리·보존·복구 (2026-11-24, 기록 방 필수 1·2)
import test from 'node:test';
import assert from 'node:assert/strict';
import { processTrack } from '../lib/track.js';
import { createRecorder } from '../lib/recorder.js';
import { addRunOnce, buildRun, haversineM, prepareRoute, visibleRoute } from '../lib/geo.js';

const M_LAT = 1 / 111_320;
const p = (i, { north = i * 3, east = 0, acc = 8, ts = 1_000_000 + i * 1000, ...rest } = {}) => ({ lat: 37 + north * M_LAT, lon: 127 + east * M_LAT / Math.cos(37 * Math.PI / 180), acc, ts, ...rest });
const lengthOf = points => points.slice(1).reduce((sum, point, i) => (point.segBreak ? sum : sum + haversineM(points[i], point)), 0);

test('정확도 50m 넘는 점과 0.5초 안 점은 버린다', () => {
  const raw = [p(0), p(1, { acc: 80 }), p(2, { ts: 1_000_000 + 1200 }), p(3), p(4, { ts: 1_000_000 + 4100 }), p(5, { ts: 1_000_000 + 4300 })];
  const { points } = processTrack(raw);
  assert.equal(points.length, 4);   // 0, 2(1.2초), 3, 4(4.1초). 80m 정확도와 0.2초 뒤 점은 버림
});

test('순간 이동(초당 8m 넘게 튄 점)은 걸러지고, 연속으로 계속 멀면 새 출발로 보고 길을 끊는다', () => {
  const near = [p(0), p(1), p(2, { north: 600 }), p(3)];   // 한 번 튀었다 돌아옴
  const a = processTrack(near);
  assert.equal(a.rejected, 1);
  assert.ok(lengthOf(a.points) < 20);
  const moved = [p(0), p(1), ...Array.from({ length: 6 }, (_, i) => p(i + 2, { north: 600 + i * 3 }))];   // 계속 600m 앞에 있음
  const b = processTrack(moved);
  assert.ok(b.points.some(point => point.segBreak));
  assert.ok(lengthOf(b.points) < 40);   // 600m가 거리에 들어가지 않는다
});

test('30초 넘는 끊김: 달리기 속도면 추정 구간(est)으로 잇고 거리에 세고, 아니면 길을 끊는다', () => {
  const run = [p(0), p(1), p(2), p(3)];
  const gapRun = [...run, p(4, { north: 3 * 3 + 200, ts: 1_000_000 + 3000 + 60_000 })];   // 60초에 200m = 3.3m/s
  const a = processTrack(gapRun);
  assert.equal(a.points.at(-1).est, true);
  assert.ok(a.estimatedM > 190 && a.estimatedM < 210);
  const route = prepareRoute(a.points);
  assert.ok(route.totalM > 200, `추정 구간이 거리에 든다 ${route.totalM}`);
  assert.equal(route.pts.at(-1).est, true);
  assert.equal(route.pts.at(-1).segBreak, true);   // 실선은 긋지 않는다
  // 저장한 뒤 다시 읽어도 같은 거리(화면 거리 = 저장 거리)
  const saved = buildRun({ source: 'gps', startedAt: '2026-11-24T07:00:00+09:00', points: a.points, durationSec: 70, key: 'k', title: 't' });
  assert.equal(Math.round(prepareRoute(saved.route).totalM), Math.round(route.totalM));
  assert.equal(Math.round(saved.distanceM), Math.round(route.totalM));
  // 보이는 길에서도 est 표시가 남는다
  const shown = visibleRoute(route, { hideEndsM: 0 });
  assert.ok(shown.pts.some(point => point.est));
  const impossible = [...run, p(4, { north: 3 * 3 + 5000, ts: 1_000_000 + 3000 + 60_000 })];   // 60초에 5km
  const b = processTrack(impossible);
  assert.equal(b.points.at(-1).segBreak, true);
  assert.ok(!b.points.at(-1).est);
  assert.ok(prepareRoute(b.points).totalM < 20);
});

test('지그재그를 줄인다: 옆으로 ±4m 흔들리는 직선의 거리가 원본보다 짧고 참값에 가깝다', () => {
  const raw = Array.from({ length: 60 }, (_, i) => p(i, { north: i * 3, east: i % 2 ? 4 : -4 }));
  const truth = 59 * 3;
  const rawLength = lengthOf(raw);
  const { points } = processTrack(raw);
  const smoothed = lengthOf(points);
  assert.ok(rawLength > truth * 1.5, `원본이 많이 길다 ${rawLength}`);
  assert.ok(smoothed < rawLength * 0.8 && smoothed > truth * 0.9, `매끄럽게 한 뒤 ${smoothed} (참값 ${truth})`);
});

test('일시 정지 시간은 활동 시간에서 빠지고, 정지 뒤 첫 점은 앞과 잇지 않는다', () => {
  const raw = [p(0), p(1), p(2), p(10, { north: 30, gapBreak: true }), p(11, { north: 33 })];
  const { points } = processTrack(raw, { startTs: 1_000_000, pauses: [{ from: 1_000_000 + 2500, to: 1_000_000 + 9500 }] });
  assert.equal(points[3].segBreak, true);
  assert.ok(Math.abs(points[3].t - 3) < 0.01, `정지 7초가 빠진 시각 ${points[3].t}`);
});

function recorderFixture() {
  let now = 5_000_000;
  const calls = [];
  const geo = { watchPosition(ok, err, options) { calls.push({ options }); this.ok = ok; return calls.length; }, clearWatch() {}, async flush() { calls.push('flush'); } };
  return { calls, geo, recorder: createRecorder({ geo, now: () => now }), tick: ms => { now += ms; }, now: () => now };
}

test('남은 달리기 불러오기: 일시 정지 상태로 시간·거리를 읽고, 이어 달리기는 서비스에 "이어서"로 요청한다', () => {
  const { recorder, calls, tick } = recorderFixture();
  const start = 4_900_000;
  const points = Array.from({ length: 30 }, (_, i) => ({ ...p(i), t: start + i * 1000 }));
  recorder.restore({ id: 'gps-x', startedAt: '2026-11-24T07:00:00+09:00', startTs: start, pointsRaw: points, events: [] });
  assert.equal(recorder.state.status, 'paused');
  assert.ok(recorder.state.distanceM > 70 && recorder.state.distanceM < 95, String(recorder.state.distanceM));
  assert.ok(Math.abs(recorder.state.durationSec - 29) < 0.5, String(recorder.state.durationSec));
  tick(120_000);
  recorder.resume();
  assert.equal(recorder.state.status, 'recording');
  assert.equal(calls.at(-1).options.continueRun, true);
  // 앱이 닫혀 있던 2분은 활동 시간에 들어가지 않는다
  assert.ok(recorder.state.durationSec < 31, String(recorder.state.durationSec));
});

test('정지·종료 직전에 마지막 점까지 가져온다(flush)', async () => {
  const { recorder, calls } = recorderFixture();
  recorder.start();
  await recorder.flush();
  assert.ok(calls.includes('flush'));
});

test('같은 달리기는 한 번만 저장된다(이어 달리기·복구 저장을 두 번 눌러도)', () => {
  const store = (() => { const d = new Map(); return { get: (k, f) => d.get(k) ?? f, set: (k, v) => d.set(k, v) }; })();
  const { points } = processTrack(Array.from({ length: 40 }, (_, i) => p(i)));
  const run = () => buildRun({ source: 'gps', startedAt: '2026-11-24T07:00:00+09:00', points, durationSec: 40, key: '2026-11-24T07:00:00+09:00', title: '지금 달린 길' });
  const first = addRunOnce(store, run());
  const second = addRunOnce(store, run());
  assert.equal(first.added, true);
  assert.equal(second.added, false);
  assert.equal(store.get('runs').length, 1);
});
