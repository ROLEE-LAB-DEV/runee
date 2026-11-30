// 커밋 전 코드 검수 56 (2026-11-25) 시험 전 필수 2~9
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { consolidate, isSameRun } from '../run-merge.js';
import { weekStats } from '../goals.js';
import { isRecordedRun } from '../run-eligibility.js';
import { buildRun } from '../../run/lib/geo.js';
import { createRecorder } from '../../run/lib/recorder.js';
import { ensure } from '../permissions.js';

const ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const J = 'mobile/android/app/src/main/java/app/runee/game/';

test('2. 남은 기록 확인이 끝나기 전에는 시작을 막고, 읽기 실패는 다시 시도, 네이티브는 미해결 기록이 있으면 새 시작을 거절한다', () => {
  const run = read('app/run/index.js');
  assert.ok(run.includes('let recoveryHold = Boolean(geo)') && run.includes('recoveryHold ||'));
  assert.ok(run.includes('found?.failed') && run.includes('TRACK.recoverRetry'));
  const plugin = read(J + 'RuneeTrackPlugin.java');
  assert.ok(plugin.includes('hasUnresolved') && plugin.includes('call.reject("unresolved")'));
  const service = read(J + 'RuneeTrackService.java');
  // 이전 파일은 서비스가 시작된 뒤(ACTION_START 안)에만 지운다: reset() 안에는 delete 가 없다
  const reset = service.slice(service.indexOf('static synchronized void reset'), service.indexOf('static void discard'));
  assert.ok(!reset.includes('delete()'));
  // 새 시작은 위치 등록이 성공한 뒤에만 이전 파일을 지운다(2026-11-30 달리기 안정화 6)
  const begin = service.slice(service.indexOf('private boolean beginRun'), service.indexOf('private int failStart'));
  assert.ok(begin.indexOf('startUpdates()') > 0 && begin.indexOf('startUpdates()') < begin.indexOf('Files.deleteIfExists(file.toPath())'));
  assert.ok(plugin.includes('fileIdMatches') && read('app/core/native-track.js').includes('{ failed: true }'));
});

test('3. 서비스가 살아 있으면 복구 카드 대신 기록 중으로 다시 붙고, 그 사이 달린 시간도 활동 시간이다', () => {
  let now = 10_000_000;
  const calls = [];
  const geo = { watchPosition(ok, err, o) { calls.push(o); return 1; }, clearWatch() {}, async flush() {} };
  const recorder = createRecorder({ geo, now: () => now, visibility: undefined });
  const start = 9_000_000;   // 서비스는 1000초 전에 시작했고 계속 기록 중
  const points = Array.from({ length: 30 }, (_, i) => ({ lat: 37 + i * 0.00003, lon: 127, acc: 6, t: start + i * 1000 }));
  recorder.attach({ id: 'gps-live', startedAt: '2026-11-25T07:00:00+09:00', startTs: start, pointsRaw: points, events: [] });
  assert.equal(recorder.state.status, 'recording');
  assert.equal(calls.at(-1).continueRun, true);
  assert.ok(Math.abs(recorder.state.durationSec - 1000) < 1, `끊김 없이 1000초 ${recorder.state.durationSec}`);
  // 서비스가 일시 정지였으면 정지 상태로 붙는다
  const paused = createRecorder({ geo, now: () => now, visibility: undefined });
  paused.attach({ id: 'gps-p', startedAt: 's', startTs: start, pointsRaw: points, events: [{ type: 'pause', ts: start + 29_000 }] });
  assert.equal(paused.state.status, 'paused');
  assert.ok(read('app/run/index.js').includes('recorder.attach(args)'));
});

test('4. 자료 모두 지우기는 서비스를 멈추고 위치 원본을 먼저 지운다', () => {
  const settings = read('app/screens/settings.js');
  const at = settings.indexOf("'모두 지우기'");
  const body = settings.slice(at, at + 600);
  assert.ok(body.indexOf('nativeGeo()?.discard()') > 0 && body.indexOf('nativeGeo()?.discard()') < body.indexOf('store.clearAll()'));
  assert.ok(read(J + 'RuneeTrackPlugin.java').includes('stopService') && read(J + 'RuneeTrackService.java').includes('static void discard'));
});

const route5k = (shiftM = 0) => Array.from({ length: 30 }, (_, i) => ({ lat: 37 + i * 0.0015 + shiftM / 111320, lon: 127, t: i * 60 }));
const gpsRun = { id: 'gps-1', source: 'gps', startedAt: '2026-11-25T19:00:00+09:00', durationSec: 1800, distanceM: 5000, route: route5k(), recordingMethod: 'active' };
const watchRun = (extra = {}) => ({ id: 'health-1', source: 'health', startedAt: '2026-11-25T19:00:20+09:00', durationSec: 1790, distanceM: 5050, route: route5k(3), recordingMethod: 'active', ...extra });

test('5. 폰 GPS와 워치(건강 기록)가 둘 다 경로를 남겨도 같은 5km는 한 번만 센다(어느 쪽을 먼저 가져와도)', () => {
  assert.equal(isSameRun(gpsRun, watchRun()), true);
  for (const list of [[gpsRun, watchRun()], [watchRun(), gpsRun]]) {
    const out = consolidate(list);
    assert.equal(out.runs.length, 1);
    assert.equal(out.merged.length, 1);
  }
  // 앱 GPS끼리·거리가 많이 다른 경로 기록은 따로 기록한 것
  assert.equal(isSameRun(gpsRun, { ...gpsRun, id: 'gps-2' }), false);
  assert.equal(isSameRun(gpsRun, watchRun({ distanceM: 1500 })), false);
});

test('6. 견본 달리기는 주간 목표에 세지 않고, 같은 시간대의 실제 워치 기록을 밀어내지 않는다', () => {
  const sample = { id: 'sample-1', source: 'sample', startedAt: '2026-11-25T19:00:00+09:00', durationSec: 3600, distanceM: 8000, route: route5k(), applied: false };
  assert.equal(isRecordedRun(sample), false);
  assert.deepEqual(weekStats([sample], '2026-11-23'), { days: 0, minutes: 0 });
  const watchNoRoute = { id: 'health-2', source: 'health', startedAt: '2026-11-25T19:05:00+09:00', durationSec: 1800, distanceM: 5000, route: null, recordingMethod: 'active' };
  assert.equal(isSameRun(sample, watchNoRoute), false);
  const out = consolidate([sample, watchNoRoute]);
  assert.equal(out.runs.length, 2);
  assert.ok(out.runs.some(run => run.id === 'health-2'));
  // 견본 모드의 이미 반영된 견본 기록은 그대로 센다
  assert.equal(isRecordedRun({ ...sample, applied: true }), true);
});

test('7. 만 14세 미만은 위치 기록을 시작할 수 없고(전날), 당일에는 된다. 남은 위치 원본은 복구하지 않고 지우며, 길 공유는 꺼진다', async () => {
  const toasts = [];
  const ctxFor = birthDate => ({ store: { get: key => (key === 'profile' ? { birthDate } : key === 'settings' ? { permissionsAsked: { route: 'granted' } } : undefined), set() {} }, toast: m => toasts.push(m) });
  const today = new Date();
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayBefore14 = ymd(new Date(today.getFullYear() - 14, today.getMonth(), today.getDate() + 1));
  const on14 = ymd(new Date(today.getFullYear() - 14, today.getMonth(), today.getDate()));
  assert.equal(await ensure(ctxFor(dayBefore14), 'route'), false);   // 예전에 허용한 기기여도 막는다
  assert.ok(toasts.at(-1).includes('만 14세'));
  assert.notEqual(await ensure(ctxFor(on14), 'route'), undefined);
  assert.equal(await ensure(ctxFor(on14), 'route'), true);
  const run = read('app/run/index.js');
  assert.ok(run.includes("ageGate(ctx.store.get('profile')) === 'under'") && run.includes('await geo.discard()'));
  assert.ok(run.includes('forceHide') && run.includes('AGE_TEXT.underShare'));
});

test('8. 건강 기록의 운동 시간·거리는 워치 값을 유지한다(경로 길이에 따라 바뀌지 않는다)', () => {
  const points = Array.from({ length: 40 }, (_, i) => ({ lat: 37 + i * 0.00003, lon: 127, t: i * 2, ele: 20 }));   // 경로는 78초
  const withRoute = buildRun({ source: 'health', title: 't', startedAt: '2026-11-25T19:00:00+09:00', points, durationSec: 1800, distanceM: 5000, key: 'k1' });
  const without = buildRun({ source: 'health', title: 't', startedAt: '2026-11-25T19:00:00+09:00', points: null, durationSec: 1800, distanceM: 5000, key: 'k1' });
  assert.equal(withRoute.durationSec, 1800);
  assert.equal(withRoute.distanceM, 5000);
  assert.equal(withRoute.durationSec, without.durationSec);
  // 다른 출처(파일)는 그대로 경로 시간을 쓴다
  const gpx = buildRun({ source: 'gpx', title: 't', startedAt: '2026-11-25T19:00:00+09:00', points, key: 'k2' });
  assert.ok(gpx.durationSec < 100);
});

test('9. 구매 전 미리 보기는 견본 길만 쓰고, 내 기록으로 보기는 이미 가진 겉모습에만 있다', () => {
  assert.ok(read('app/screens/shop.js').includes('const toggle = lastRun && owned ?'));
});
