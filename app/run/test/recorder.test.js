import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder } from '../lib/recorder.js';
import { prepareRoute } from '../lib/geo.js';

const positionAt = (latitude, timestamp, accuracy = 10) => ({ coords: { latitude, longitude: 127, accuracy }, timestamp });

function fixture(extra = {}) {
  let now = 10_000;
  let position;
  let onPositions;
  let fail;
  const cleared = [];
  const geo = {
    watchPosition(onPosition, onError, options) {
      assert.equal(options.enableHighAccuracy, true);
      position = onPosition;
      onPositions = options.onPositions;
      fail = onError;
      return 0;
    },
    clearWatch(id) { cleared.push(id); },
  };
  return {
    recorder: createRecorder({ geo, now: () => now, ...extra }), cleared,
    tick(ms) { now += ms; },
    get batch() { return onPositions; },
    fix(lat, accuracy = 10, timestamp = now) {
      position(positionAt(lat, timestamp, accuracy));
    },
    deny() { fail({ code: 1 }); },
  };
}

test('정확도가 낮거나 시간 간격이 이상한 점을 버리고 3m 미만 이동을 합산하지 않는다', () => {
  const { recorder, fix, tick, cleared } = fixture();
  const updates = [];
  const unsubscribe = recorder.onUpdate(state => updates.push(state.status));
  recorder.start();
  fix(37, 51);
  assert.equal(recorder.state.points.length, 0);
  fix(37);
  fix(38);
  tick(1000);
  fix(37.00002);
  assert.equal(recorder.state.distanceM, 0);
  tick(1000);
  fix(37.00004);
  assert.ok(recorder.state.distanceM > 4 && recorder.state.distanceM < 5);
  tick(65_000);
  fix(38);   // 65초 만에 111km: 달리기 속도가 아니라 이어지지 않는 새 출발(길을 끊는다)
  assert.equal(recorder.state.points.length, 4);
  tick(1000);
  fix(38.00005);
  unsubscribe();
  const result = recorder.stop();
  assert.equal(result.durationSec, 68);
  assert.equal(result.points[3].segBreak, true);
  assert.equal(prepareRoute(result.points).totalM, recorder.state.distanceM);
  assert.deepEqual(cleared, [0]);
  assert.ok(updates.includes('recording'));
});

test('일시 정지 동안의 시간과 위치 이동은 기록에서 빠진다', () => {
  const { recorder, fix, tick, cleared } = fixture();
  recorder.start();
  fix(37);
  tick(1000);
  recorder.pause();
  tick(5000);
  fix(39);
  recorder.resume();
  fix(38);
  tick(1000);
  const { points, durationSec } = recorder.stop();
  assert.equal(durationSec, 2);
  assert.equal(points.length, 2);
  assert.equal(points[1].t, 1);
  assert.equal(points[1].segBreak, true);
  assert.equal(recorder.state.distanceM, 0);
  assert.deepEqual(cleared, [0, 0]);
});

test('정상 기록·복구·살아 있는 서비스에 다시 붙기의 거리와 시간과 끊긴 위치가 같다', () => {
  const live = fixture();
  const pointsRaw = [];
  const events = [];
  const fix = (north, t, acc = 10) => {
    const lat = 37 + north / 111_320;
    pointsRaw.push({ lat, lon: 127, acc, t });
    live.fix(lat, acc, t);
  };
  live.recorder.start();
  fix(0, 10_000);
  live.tick(1000);
  fix(4, 11_000);
  live.tick(1000);
  live.recorder.pause();
  events.push({ type: 'end', ts: 12_000 });
  live.tick(60_000);
  live.recorder.resume();
  events.push({ type: 'resume', ts: 72_000 });
  fix(104, 71_900, 60);
  fix(104, 72_000);
  live.tick(1000);
  fix(108, 73_000);
  live.tick(1000);
  live.recorder.pause();
  events.push({ type: 'pause', ts: 74_000 });
  live.tick(3000);
  live.recorder.resume();
  events.push({ type: 'resume', ts: 77_000 });
  fix(116, 77_000);
  live.tick(1000);
  fix(120, 78_000);
  live.tick(1000);
  const expected = live.recorder.stop();
  const expectedDistance = live.recorder.state.distanceM;
  assert.equal(expected.durationSec, 6);
  assert.deepEqual(expected.points.map(p => Boolean(p.segBreak)), [false, false, true, false, true, false]);
  assert.ok(expectedDistance > 11 && expectedDistance < 13);

  const recovered = fixture();
  recovered.tick(100_000);
  const { id, startedAt } = live.recorder.state;
  const args = { id, startedAt, startTs: 10_000, pointsRaw, events };
  recovered.recorder.restore({ ...args, events: [...events, { type: 'end', ts: 79_000 }] });
  assert.deepEqual(recovered.recorder.stop(), expected);
  assert.equal(recovered.recorder.state.distanceM, expectedDistance);   // 정지 중 걸은 100m는 빠진다

  const attached = fixture();
  attached.tick(69_000);
  attached.recorder.attach(args);
  assert.equal(attached.recorder.state.status, 'recording');
  assert.deepEqual(attached.recorder.stop(), expected);
  assert.equal(attached.recorder.state.distanceM, expectedDistance);
});

test('재개 뒤 묶음 맨 앞에 온 정지 전 점은 앞 구간에 남고 복구와 거리가 같다', () => {
  const live = fixture();
  const pointsRaw = [
    [0, 10_000], [4, 11_000], [8, 12_000], [108, 72_000], [112, 73_000],
  ].map(([north, t]) => ({ lat: 37 + north / 111_320, lon: 127, acc: 10, t }));

  live.recorder.start();
  for (const { lat, acc, t } of pointsRaw.slice(0, 2)) live.fix(lat, acc, t);
  live.tick(2000);
  live.recorder.pause();
  live.tick(60_000);
  live.recorder.resume();
  live.batch(pointsRaw.slice(2).map(({ lat, t, acc }) => positionAt(lat, t, acc)));
  live.tick(2000);
  const recorded = live.recorder.stop();

  const recovered = fixture();
  const { id, startedAt } = live.recorder.state;
  recovered.recorder.restore({ id, startedAt, startTs: 10_000, pointsRaw, events: [
    { type: 'end', ts: 12_000 }, { type: 'resume', ts: 72_000 }, { type: 'end', ts: 74_000 },
  ] });
  assert.deepEqual(recorded, recovered.recorder.stop());
  assert.deepEqual(recorded.points.map(p => Boolean(p.segBreak)), [false, false, false, true, false]);
  assert.equal(live.recorder.state.distanceM, recovered.recorder.state.distanceM);
  assert.ok(live.recorder.state.distanceM > 11 && live.recorder.state.distanceM < 13);
});

test('재개 뒤 점이 파일에 없으면 서비스에 다시 붙어 받은 첫 유효한 점에서 길을 끊는다', () => {
  const { recorder, fix, tick } = fixture();
  tick(63_000);
  recorder.attach({
    startTs: 10_000,
    pointsRaw: [{ lat: 37, lon: 127, acc: 10, t: 10_000 }],
    events: [{ type: 'pause', ts: 11_000 }, { type: 'resume', ts: 71_000 }],
  });
  fix(37.001, 60, 72_000);
  fix(37.001);
  assert.equal(recorder.stop().points[1].segBreak, true);
  assert.equal(recorder.state.distanceM, 0);
});

test('3600점 묶음은 1초 안에 처리하고 화면에 한 번만 알린다', t => {
  const run = fixture();
  run.recorder.start();
  let updates = 0;
  run.recorder.onUpdate(() => { updates++; });
  const positions = Array.from({ length: 3600 }, (_, i) => positionAt(37 + i * 0.00004, 10_000 + i * 1000));
  const started = performance.now();
  run.batch(positions);
  const ms = performance.now() - started;
  assert.equal(updates, 1);
  assert.equal(run.recorder.state.points.length, 3600);
  assert.ok(ms < 1000, `${ms.toFixed(1)}ms`);
  t.diagnostic(`묶음 처리 ${ms.toFixed(1)}ms`);
  run.recorder.stop();
});

test('묶음과 한 점씩 기록의 거리·점·신호 경고가 같고 옛 묶음은 버린다', () => {
  const single = fixture();
  const grouped = fixture();
  for (const run of [single, grouped]) {
    run.recorder.start();
    run.fix(37);
    run.tick(1000);
    run.recorder.pause();
    run.tick(60_000);
  }
  const oldBatch = grouped.batch;
  single.recorder.resume();
  grouped.recorder.resume();
  oldBatch([positionAt(38, 71_000)]);
  const feed = positions => {
    for (const { coords, timestamp } of positions) single.fix(coords.latitude, coords.accuracy, timestamp);
    grouped.batch(positions);
    assert.deepEqual(grouped.recorder.state.points, single.recorder.state.points);
    assert.equal(grouped.recorder.state.distanceM, single.recorder.state.distanceM);
    assert.equal(grouped.recorder.state.warning, single.recorder.state.warning);
  };
  feed([positionAt(38, 71_000, 51), positionAt(37.001, 71_000), positionAt(38, 71_200), positionAt(37.00104, 72_000)]);
  assert.equal(grouped.recorder.state.points[1].segBreak, true);
  assert.equal(grouped.recorder.state.warning, null);
  feed([positionAt(37.00108, 73_000), positionAt(37.002, 113_000), positionAt(37.00204, 114_000)]);
  assert.equal(grouped.recorder.state.warning, '위치 신호가 잠시 약해요.');
  assert.deepEqual(grouped.recorder.stop(), single.recorder.stop());
});

test('화면이 숨겨지면 안내하고 화면 잠금 방지를 해제한다', async () => {
  const visibility = new EventTarget();
  visibility.hidden = false;
  let locks = 0;
  let releases = 0;
  const wakeLock = {
    async request(type) {
      assert.equal(type, 'screen');
      locks++;
      return { async release() { releases++; } };
    },
  };
  const { recorder } = fixture({ visibility, wakeLock });
  recorder.start();
  await Promise.resolve();
  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  assert.ok(recorder.state.warning.includes('화면'));
  assert.equal(releases, 1);
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  assert.equal(locks, 2);
  recorder.stop();
  assert.equal(releases, 2);
});

test('위치 권한 거부와 위치 기록 미지원 안내', () => {
  const { recorder, deny } = fixture();
  recorder.start();
  deny();
  assert.equal(recorder.state.status, 'error');
  assert.match(recorder.state.error, /브라우저 설정에서 위치(?:를| 사용을) 허용/);
  const unsupported = createRecorder({ geo: null });
  unsupported.start();
  assert.match(unsupported.state.error, /위치(?:를 기록할| 기록을 쓸) 수 없어요/);
});

