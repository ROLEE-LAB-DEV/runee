// 백그라운드 위치 기록 (2026-11-24): 폰 앱은 앞 단계 서비스가 모은 점을 어댑터가 기록기에 넘긴다. 서비스가 없으면 브라우저 위치 읽기로 그대로 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { nativeGeo, recoverUnstoredTrack, testKmVibrate } from '../native-track.js';
import { createRecorder } from '../../run/lib/recorder.js';
import { prepareRoute } from '../../run/lib/geo.js';

const ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');

function fakeEnv({ plugin = true, platform = 'android' } = {}) {
  const calls = [];
  const buffer = [];
  const api = {
    async start(o) { calls.push('start'); calls.start = o; },
    async continueRun(o) { calls.push('continue'); calls.continued = o; },
    async recover() { calls.push('recover'); return { exists: true, id: 'gps-1', points: [{ lat: 37, lon: 127, acc: 5, t: 1 }, { lat: 37.0001, lon: 127, acc: 5, t: 2 }], events: [] }; },
    async discard() { calls.push('discard'); },
    async stop() { calls.push('stop'); },
    async drain({ from }) { calls.push('drain:' + from); const points = buffer.slice(from); return { points, next: buffer.length, running: true }; },
  };
  const listeners = new Map();
  const doc = { hidden: false, addEventListener: (n, f) => listeners.set(n, f), removeEventListener: n => listeners.delete(n) };
  let tick;
  const timers = { setInterval: f => { tick = f; return 1; }, clearInterval: () => { tick = null; } };
  const browser = { calls: [], watchPosition(ok) { this.calls.push('watch'); this.ok = ok; return 9; }, clearWatch(id) { this.calls.push('clear' + id); } };
  const env = { Capacitor: { isNativePlatform: () => true, getPlatform: () => platform, registerPlugin: () => (plugin ? api : null) }, document: doc, timers, geolocation: browser };
  return { env, api, calls, buffer, doc, listeners, browser, tick: () => tick?.() };
}
const wait = () => new Promise(r => setTimeout(r, 5));
const startFailure = '위치 기록을 시작하지 못했어요. 다시 시작해 주세요. 지금까지 저장된 기록은 그대로예요.';
const unresolvedFailure = '지난 달리기 기록이 남아 있어요. 이 화면을 다시 열어 저장하거나 버린 뒤 시작해 주세요.';

test('합쳐지거나 지운 달리기는 복구로 되살리지 않고, 파일 정리에 실패하면 다시 확인할 수 있다', async () => {
  const f = fakeEnv();
  const discarded = [];
  let fail = true;
  f.api.discard = async ({ id }) => {
    if (fail) throw new Error('failed');
    discarded.push(id);
  };
  const geo = nativeGeo(f.env);
  const db = { runs: [{ id: 'keeper' }], mergedRuns: [{ id: 'gps-1', into: 'keeper' }] };
  const store = { get: key => db[key] };
  assert.equal(await recoverUnstoredTrack(store, geo), null);
  assert.deepEqual(await recoverUnstoredTrack(store, geo, { clearStored: true }), { failed: true, cleanupFailed: true });
  fail = false;
  assert.equal(await recoverUnstoredTrack(store, geo, { clearStored: true }), null);
  delete db.mergedRuns;
  db.deletedRuns = [{ id: 'keeper', deleted: true, aliases: ['gps-1'] }];
  assert.equal(await recoverUnstoredTrack(store, geo, { clearStored: true }), null);
  assert.deepEqual(discarded, ['gps-1', 'gps-1']);
});

test('안드로이드 폰 앱이 아니면 쓰지 않는다(웹·아이폰은 브라우저 위치 읽기)', () => {
  assert.equal(nativeGeo({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }), null);
  assert.equal(nativeGeo(fakeEnv({ platform: 'ios' }).env), null);
  assert.ok(nativeGeo(fakeEnv().env).background);
});

test('시작하면 서비스를 켜고, 1초마다 모인 점을 가져와 위치 읽기와 같은 모양으로 넘기고, 멈추면 서비스를 끈다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  const got = [];
  const id = geo.watchPosition(p => got.push(p), () => assert.fail('오류 없음'));
  await wait();
  assert.equal(f.calls[0], 'start');
  f.buffer.push({ lat: 37.5, lon: 127, acc: 6, t: 1000 }, { lat: 37.5001, lon: 127, acc: 7, t: 2000 });
  await f.tick(); await wait();
  assert.deepEqual(got.map(p => [p.coords.latitude, p.coords.accuracy, p.timestamp]), [[37.5, 6, 1000], [37.5001, 7, 2000]]);
  f.buffer.push({ lat: 37.5002, lon: 127, acc: 5, t: 3000 });
  await f.tick(); await wait();
  assert.equal(got.length, 3);                       // 이미 가져온 점은 다시 안 준다
  assert.ok(f.calls.includes('drain:2'));
  geo.clearWatch(id); await wait();
  assert.ok(f.calls.includes('stop'));
  assert.equal(f.listeners.size, 0);
});

test('화면이 꺼져 있던 동안 모인 점은 화면이 돌아오는 순간 바로 가져온다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  const got = [];
  geo.watchPosition(p => got.push(p), () => {});
  await wait();
  f.doc.hidden = true;
  f.buffer.push({ lat: 37.5, lon: 127, acc: 5, t: 1000 }, { lat: 37.501, lon: 127, acc: 5, t: 61000 });
  f.doc.hidden = false;
  f.listeners.get('visibilitychange')();
  await wait();
  assert.equal(got.length, 2);
});

test('묶음 받기를 요청하면 가져온 점을 한 번에 넘기고 빈 묶음은 건너뛴다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  const batches = [];
  const singles = [];
  const id = geo.watchPosition(p => singles.push(p), () => {}, { onPositions: points => batches.push(points) });
  await wait();
  assert.deepEqual(batches, []);
  f.buffer.push({ lat: 37, lon: 127, acc: 5, t: 1000, ele: 12 }, { lat: 37.00004, lon: 127, acc: 6, t: 2000 });
  await f.tick();
  await f.tick();
  assert.deepEqual(singles, []);
  assert.deepEqual(batches, [[
    { coords: { latitude: 37, longitude: 127, accuracy: 5, altitude: 12 }, timestamp: 1000 },
    { coords: { latitude: 37.00004, longitude: 127, accuracy: 6 }, timestamp: 2000 },
  ]]);
  geo.clearWatch(id);
});

test('진동을 끈 설정은 서비스 시작과 이어 달리기에 함께 전달한다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  let settings = { vibration: false };
  const recorder = createRecorder({ geo, ctx: { store: { get: () => settings } } });
  recorder.start();
  await wait();
  assert.equal(f.calls.start.kmVibrate, false);
  recorder.pause();
  settings = { kmVibrate: false };
  recorder.resume();
  await wait();
  assert.equal(f.calls.continued.kmVibrate, false);
  recorder.stop();
});

test('서비스 플러그인이 없는 환경(점검용 가짜 폰)은 브라우저 위치 읽기로 그대로 기록한다', async () => {
  const f = fakeEnv({ plugin: false });
  const geo = nativeGeo(f.env);
  const id = geo.watchPosition(() => {}, () => assert.fail('오류 없음'));
  await wait();
  assert.deepEqual(f.browser.calls, ['watch']);
  geo.clearWatch(id);
  assert.deepEqual(f.browser.calls, ['watch', 'clear9']);
});

test('위치 권한이 없으면 오류 코드 1(권한)로 알린다', async () => {
  const f = fakeEnv();
  f.env.Capacitor.registerPlugin = () => ({ async start() { throw new Error('denied'); }, async stop() {}, async drain() { return { points: [], next: 0 }; } });
  const codes = [];
  nativeGeo(f.env).watchPosition(() => {}, e => codes.push(e));
  await wait();
  assert.deepEqual(codes, [{ code: 1 }]);
});

for (const reason of ['start-failed', 'failed', 'unresolved']) {
  test(`서비스 시작 요청 거절(${reason})은 시계를 멈추고 다시 시작할 수 있다`, async () => {
    const f = fakeEnv();
    const start = f.api.start;
    f.api.start = async () => { throw new Error(reason); };
    let now = 10_000;
    const geo = nativeGeo(f.env);
    const recorder = createRecorder({ geo, now: () => now });
    recorder.start();
    now += 1000;
    await wait();
    assert.equal(recorder.state.status, 'error');
    assert.equal(recorder.state.error, reason === 'unresolved' ? unresolvedFailure : startFailure);
    assert.equal(recorder.state.durationSec, 1);
    assert.equal(f.tick(), undefined);
    assert.equal(f.listeners.size, 0);
    assert.deepEqual(f.calls, []);   // 거절된 요청 때문에 이전 달리기를 종료하지 않는다
    now += 10_000;
    assert.equal(recorder.stop().durationSec, 1);

    recorder.start();
    await wait();
    assert.equal(recorder.state.status, 'error');
    f.api.start = start;
    recorder.start();
    await wait();
    assert.equal(recorder.state.status, 'recording');
    assert.equal(recorder.state.error, null);
    assert.ok(f.calls.includes('start'));
    recorder.stop();
  });
}

test('서비스가 점을 가져올 때 보낸 시작 실패도 타이머를 멈추고 오류로 알린다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  let now = 10_000;
  const recorder = createRecorder({ geo, now: () => now });
  recorder.start();
  await wait();
  assert.equal(recorder.state.status, 'recording');
  f.api.drain = async ({ from }) => ({ points: [], next: from, error: 'unavailable' });
  await f.tick();
  assert.equal(recorder.state.status, 'recording');
  assert.match(recorder.state.warning, /위치 신호를 잡는 중/);
  f.api.drain = async ({ from }) => ({ points: [], next: from, error: 'start-failed' });
  now += 2000;
  await f.tick();
  assert.equal(recorder.state.status, 'error');
  assert.equal(recorder.state.error, startFailure);
  assert.equal(f.tick(), undefined);
  assert.equal(f.listeners.size, 0);
  now += 10_000;
  assert.equal(recorder.stop().durationSec, 2);
});

test('이어서 기록 요청이 거절되면 시작을 눌러도 모은 두 점이 남고 종료로 저장할 수 있다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  let now = 10_000;
  const recorder = createRecorder({ geo, now: () => now });
  recorder.start();
  await wait();
  f.buffer.push({ lat: 37, lon: 127, acc: 5, t: 10_000 }, { lat: 37.00004, lon: 127, acc: 5, t: 11_000 });
  now += 2000;
  await f.tick();
  recorder.pause();
  const points = recorder.state.points.slice();
  const durationSec = recorder.state.durationSec;
  now += 60_000;
  f.api.continueRun = async () => { throw new Error('failed'); };
  recorder.resume();
  await wait();
  assert.equal(recorder.state.status, 'error');
  assert.match(recorder.state.error, /종료를 길게 누르면 지금까지 기록을 저장해요\./);
  assert.equal(points.length, 2);
  recorder.start();
  assert.equal(recorder.state.status, 'error');
  assert.deepEqual(recorder.state.points, points);
  assert.equal(recorder.state.durationSec, durationSec);
  now += 10_000;
  await recorder.flush();
  const stopped = recorder.stop();
  assert.deepEqual(stopped, { points, durationSec, elapsedSec: durationSec, autoPauses: [] });
  assert.ok(prepareRoute(stopped.points).totalM > 4);
});

test('안드로이드 쪽: 앞 단계 서비스(위치 종류)·권한·플러그인 등록이 갖춰져 있고, 백그라운드 위치 권한은 쓰지 않는다', () => {
  const manifest = read('mobile/android/app/src/main/AndroidManifest.xml');
  for (const part of ['FOREGROUND_SERVICE"', 'FOREGROUND_SERVICE_LOCATION', 'POST_NOTIFICATIONS', 'android:name=".RuneeTrackService"', 'android:foregroundServiceType="location"']) assert.ok(manifest.includes(part), part);
  assert.ok(!manifest.includes('ACCESS_BACKGROUND_LOCATION'));
  assert.ok(read('mobile/android/app/src/main/java/app/runee/game/MainActivity.java').includes('registerPlugin(RuneeTrackPlugin.class)'));
  const service = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackService.java');
  assert.ok(service.includes('FOREGROUND_SERVICE_TYPE_LOCATION') && service.includes('GPS_PROVIDER'));
  assert.ok(read('app/run/index.js').includes('nativeGeo() ?? null'));
  assert.ok(read('app/run/lib/recorder.js').includes('geo?.background'));
});

test('이어 달리기는 서비스에 "이어서"로 요청하고 이미 가져간 점 다음부터 읽는다. 남은 달리기 찾기·저장 뒤 지우기', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  const found = await geo.recover();
  assert.equal(found.id, 'gps-1');
  f.buffer.push({ lat: 1, lon: 1, acc: 5, t: 1 }, { lat: 2, lon: 2, acc: 5, t: 2 });   // 서비스가 파일에서 되살린 점들
  const got = [];
  geo.watchPosition(p => got.push(p), () => {}, { continueRun: true });
  await wait();
  assert.ok(f.calls.includes('continue') && !f.calls.includes('start'));
  f.buffer.push({ lat: 37.0002, lon: 127, acc: 5, t: 3 });
  await f.tick(); await wait();
  assert.deepEqual(got.map(p => p.timestamp), [3]);   // 복구로 이미 받은 2개는 다시 안 준다
  await geo.discard();
  assert.ok(f.calls.includes('discard'));
});

test('새 달리기는 달리기 번호와 시작 시각을 서비스에 넘기고, 정지·종료 직전 flush가 남은 점을 가져온다', async () => {
  const f = fakeEnv();
  const geo = nativeGeo(f.env);
  const got = [];
  const id = geo.watchPosition(p => got.push(p), () => {}, { runId: 'gps-9', startedAt: '2026-11-24T07:00:00+09:00' });
  await wait();
  assert.deepEqual(f.calls.start, { id: 'gps-9', startedAt: '2026-11-24T07:00:00+09:00', provider: 'auto', kmVibrate: true });
  f.buffer.push({ lat: 37, lon: 127, acc: 5, t: 10 });
  await geo.flush(id);
  assert.equal(got.length, 1);
});

test('서비스는 점을 파일에 이어 쓰고 START_STICKY로 되살아나며, 남은 달리기·배터리 확인이 있다', () => {
  const service = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackService.java');
  for (const part of ['START_STICKY', 'current.jsonl', 'restoreFromFile', 'ACTION_CONTINUE', '"type\":\"pause\"', 'VISIBILITY_PUBLIC', 'distanceM']) assert.ok(service.includes(part), part);
  const plugin = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackPlugin.java');
  for (const part of ['recover', 'discard', 'continueRun', 'batteryStatus', 'openBatterySettings', 'isIgnoringBatteryOptimizations']) assert.ok(plugin.includes(part), part);
  assert.ok(!plugin.includes('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'));   // 배터리 예외를 강제로 요청하지 않는다
});

const TRACK_JAVA = 'mobile/android/app/src/main/java/app/runee/game/';

function sourceBetween(source, first, next) {
  const start = source.indexOf(first);
  const end = source.indexOf(next, start + first.length);
  assert.ok(start >= 0 && end > start, `${first}부터 ${next}까지`);
  return source.slice(start, end);
}

test('밀린 위치는 같은 요청 번호의 완료·시간 초과 중 먼저 온 쪽에서 한 번만 마친다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const flush = sourceBetween(service, 'boolean flushNow(Runnable done)', 'private void registerScreen()');
  assert.match(flush, /SDK_INT < 31[\s\S]*?handler\.post\(done\);\s*return false;/);
  assert.match(flush, /int code = \+\+nextFlushCode;[\s\S]*?requestFlush\(LocationManager\.FUSED_PROVIDER, this, code\)/);
  assert.match(flush, /catch \(RuntimeException e\) \{\s*pendingFlushes\.remove\(code\);\s*handler\.post\(done\);/);
  assert.match(flush, /postDelayed\(\(\) -> finishFlush\(code\), WAIT_MS\)/);
  assert.match(flush, /onFlushComplete\(int requestCode\) \{\s*finishFlush\(requestCode\);/);
  assert.match(flush, /if \(done == null\) return;\s*pendingFlushes\.remove\(requestCode\);\s*done\.run\(\);/);
  assert.match(service, /ACTION_SCREEN_ON\.equals\(action\)[\s\S]*?flushNow\([^)]*::reapplyBatching\)/);
  assert.match(service, /pendingFlushes\.size\(\) > 0\) return;\s*try \{ requestUpdates\(\);/);

  const plugin = read(TRACK_JAVA + 'RuneeTrackPlugin.java');
  assert.match(plugin, /flushAndWait\(RuneeTrackService\.WAIT_MS\);[\s\S]*?RuneeTrackService\.since\(from\)/);
  assert.doesNotMatch(plugin, /Thread\.sleep/);
  assert.match(service, /WAIT_MS = 3000L/);
  assert.match(service, /flushAndWait\(long timeoutMs\) \{\s*if \(Looper\.myLooper\(\) == Looper\.getMainLooper\(\)\) return false;/);
});

test('일시 정지와 종료는 요청 시각까지의 점을 쓰고 밀린 점을 받은 뒤 정리한다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const pause = sourceBetween(service, 'private void pause(long now)', 'private void stop(long now)');
  const stop = sourceBetween(service, 'private void stop(long now)', 'private void finishBoundary(');
  assert.match(pause, /pausedSince = now;\s*writeLine[^\n]+pause[^\n]+\n[\s\S]*?flushNow\([\s\S]*?finishBoundary\(false\)/);
  assert.match(stop, /stoppedAt = now;[\s\S]*?writeLine[^\n]+end[^\n]+now[^\n]*\n\s*flushNow\([\s\S]*?finishBoundary\(true\)/);
  assert.doesNotMatch(stop.slice(stop.indexOf('flushNow(')), /writeLine/);
  assert.match(stop, /afterBoundaryFlush\.clear\(\);\s*if \(stoppedAt > 0\) return;/);
  assert.doesNotMatch(stop, /sendStartResult/);
  const readFile = sourceBetween(service, 'static JSONObject readFile(', 'public int onStartCommand(');
  assert.match(readFile, /type\.equals\("end"\)[^\n]+events\.put\(o\)[^\n]+\n\s*else if \(o\.has\("lat"\)\) points\.put\(o\);/);
  assert.match(service, /if \(stopping \|\| afterBoundaryFlush\.isEmpty\(\)\) stopUpdates\(\);/);
  assert.match(service, /\(paused && time > pausedSince\) \|\| \(stoppedAt > 0 && time > stoppedAt\)/);
  assert.doesNotMatch(sourceBetween(service, 'private void stopUpdates()', 'private void pause('), /flushNow/);
});

test('서비스 시작 결과를 요청마다 기다리고 위치 등록에 실패하면 이전 파일을 보존한다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const command = sourceBetween(service, 'public int onStartCommand', 'private boolean beginRun(');
  assert.match(command, /try \{\s*showForeground\(\);[\s\S]*?catch \(RuntimeException \| IOException e\) \{\s*return failStart\(intent, "start-failed"\);/);
  const start = sourceBetween(service, 'private boolean beginRun(', 'private int failStart(');
  assert.match(start, /startUpdates\(\);\s*if \("denied"\.equals\(error\) \|\| "start-failed"\.equals\(error\)\)[\s\S]*?return false;[\s\S]*?Files\.deleteIfExists\(file\.toPath\(\)\);/);
  const failure = sourceBetween(service, 'private int failStart(', 'private void showForeground()');
  assert.match(failure, /error = reason;\s*sendStartResult\(intent, reason\);\s*stopSelf\(\);\s*return START_NOT_STICKY;/);
  assert.doesNotMatch(failure, /delete/);
  const updates = sourceBetween(service, 'private void startUpdates()', 'private void stopUpdates()');
  assert.match(updates, /catch \(SecurityException e\) \{\s*error = "denied";\s*\} catch \(RuntimeException e\) \{\s*error = "start-failed";/);

  const plugin = read(TRACK_JAVA + 'RuneeTrackPlugin.java');
  assert.match(plugin, /sendStart\(RuneeTrackService\.ACTION_START, call\)/);
  assert.match(plugin, /sendStart\(RuneeTrackService\.ACTION_CONTINUE, call\)/);
  assert.match(plugin, /new ResultReceiver\([\s\S]*?if \(!send\(intent, call\)\) return;[\s\S]*?await\(done, START_WAIT_MS\)/);
  const startWait = Number(plugin.match(/\bSTART_WAIT_MS = (\d+)L/)?.[1]);
  const flushWait = Number(service.match(/\bWAIT_MS = (\d+)L/)?.[1]);
  assert.ok(startWait > flushWait);
  assert.match(plugin, /"start-failed"\.equals\(status\) \|\| "denied"\.equals\(status\) \|\| "unresolved"\.equals\(status\)\) call\.reject\(status\);\s*else call\.resolve\(\)/);
  assert.match(plugin, /lastError\(\);\s*if \(error != null\) result\.put\("error", error\)/);
});

test('원본은 백업 제외 폴더로 안전하게 옮긴다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const migration = sourceBetween(service, 'File trackFile(Context context)', 'static boolean hasUnresolved(');
  assert.match(migration, /new File\(context\.getNoBackupFilesDir\(\), "track"\)/);
  assert.match(migration, /!target\.exists\(\) && old\.renameTo\(target\)/);
  assert.match(migration, /Files\.copy\(old\.toPath\(\), copy\.toPath\(\),[\s\S]*?if \(!copy\.renameTo\(target\)\) throw new IOException\(\);[\s\S]*?old\.delete\(\);/);
  assert.match(service, /f = trackFile\(context\);\s*\} catch \(IOException e\) \{\s*f = legacyTrackFile\(context\);/);
});

test('서비스는 정지 표시가 없는 파일에 이어 달릴 때만 마지막 점 시각의 정지를 남긴다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const start = sourceBetween(service, 'private boolean beginRun(', 'private int failStart(');
  assert.match(start, /if \(!fresh && running && !paused\) \{[\s\S]*?return true;\s*\}[\s\S]*?else restoreFromFile\(\);/);
  assert.match(start, /openWriter\(\);\s*if \(pausedSince == 0\) \{[\s\S]*?long lastPoint = POINTS\.isEmpty\(\) \? startMs : \(long\) POINTS\.get\(POINTS\.size\(\) - 1\)\[3\];[\s\S]*?writeLine[^\n]+pause[^\n]*\n\s*\}\s*recordResume\(now\);/);
});

test('서비스 복구는 종료도 정지로 읽고 정지 시작보다 뒤인 첫 점에서 알림 거리를 끊는다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const restore = sourceBetween(service, 'private void restoreFromFile()', 'private void openWriter()');
  assert.match(restore, /type\.equals\("pause"\) \|\| type\.equals\("end"\)\) \{\s*if \(from == 0\) from = e\.optLong\("ts"\);/);
  assert.match(restore, /type\.equals\("resume"\)\) \{[\s\S]*?if \(from == 0\) continue;\s*pauseStarts\.add\(from\);\s*pausedAccumMs \+= e\.optLong\("ts"\) - from;\s*from = 0;/);
  assert.match(restore, /row\[3\] > pauseStarts\.get\(pauseIndex\)\) \{\s*lastAccepted = null;\s*pauseIndex\+\+;\s*\}\s*countDistance\(row, false\);/);
});

test('서비스는 새 파일에 시작 줄을 못 쓰면 시작 실패를 보낸다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const start = sourceBetween(service, 'private boolean beginRun(', 'private int failStart(');
  assert.match(start, /writeLine[^\n]+start[^\n]*\n\s*if \(writer == null \|\| "failed"\.equals\(error\)\) \{\s*failStart\(intent, "start-failed"\);\s*return false;/);
});

test('이어 달리기: 정지 표시 없이 꺼진 기록은 마지막 점과 마지막 재개 중 늦은 시각부터 쉰 것으로 남기고, 재개 줄을 못 쓰면 시작 실패를 보낸다', () => {
  const service = read(TRACK_JAVA + 'RuneeTrackService.java');
  const begin = sourceBetween(service, 'private boolean beginRun(', 'private int failStart(');
  assert.ok(begin.includes('pausedSince = Math.max(lastPoint, lastResumeTs)'));
  const afterResume = begin.slice(begin.indexOf('recordResume(now);'));
  assert.match(afterResume, /^recordResume\(now\);\s*if \(writer == null \|\| "failed"\.equals\(error\)\) \{[^}]*failStart\(intent, "start-failed"\);/);
  const restore = sourceBetween(service, 'private void restoreFromFile()', 'private void openWriter()');
  assert.ok(restore.includes('lastResumeTs = 0;') && restore.includes('lastResumeTs = Math.max(lastResumeTs'));
});

test('기록 화면을 떠나도 저장할 점이 남은 오류 상태는 지우지 않는다', () => {
  const run = read('app/run/index.js');
  assert.ok(/const savable = recorder\.state\.status === 'error' && recorder\.hasPoints;\s*if \(!\['recording', 'paused'\]\.includes\(recorder\.state\.status\) && !savable\)/.test(run));
});

test('km 시험은 안드로이드 플러그인 또는 웹의 같은 두 번 패턴을 쓴다', async () => {
  const patterns = [];
  assert.equal(await testKmVibrate({ navigator: { vibrate: pattern => { patterns.push(pattern); return true; } } }), true);
  assert.deepEqual(patterns, [[150, 120, 150]]);
  const calls = [];
  const Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'android',
    registerPlugin: name => ({ async testKmVibrate() { calls.push(name); return { requested: true }; } }),
  };
  assert.equal(await testKmVibrate({ Capacitor }), true);
  assert.deepEqual(calls, ['RuneeTrack']);
  const plugin = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackPlugin.java');
  const service = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackService.java');
  assert.match(plugin, /void testKmVibrate\(PluginCall call\) [\s\S]*?RuneeTrackService\.vibrateKm\(getContext\(\)\)/);
  assert.match(service, /if \(kmVibrate && !paused && stoppedAt == 0\) vibrateKm\(this\)/);
  assert.match(service, /VibrationAttributes\.createForUsage\(VibrationAttributes\.USAGE_MEDIA\)/);
});
