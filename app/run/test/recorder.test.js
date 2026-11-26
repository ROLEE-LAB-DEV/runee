import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder } from '../lib/recorder.js';
import { prepareRoute } from '../lib/geo.js';

function fixture(extra = {}) {
  let now = 10_000;
  let position;
  let fail;
  const cleared = [];
  const geo = {
    watchPosition(onPosition, onError, options) {
      assert.equal(options.enableHighAccuracy, true);
      position = onPosition;
      fail = onError;
      return 0;
    },
    clearWatch(id) { cleared.push(id); },
  };
  return {
    recorder: createRecorder({ geo, now: () => now, ...extra }), cleared,
    tick(ms) { now += ms; },
    fix(lat, accuracy = 10, timestamp = now) {
      position({ coords: { latitude: lat, longitude: 127, accuracy }, timestamp });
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

