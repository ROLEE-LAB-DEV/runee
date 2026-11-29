// 백그라운드 위치 기록 (2026-11-24): 폰 앱은 앞 단계 서비스가 모은 점을 어댑터가 기록기에 넘긴다. 서비스가 없으면 브라우저 위치 읽기로 그대로 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { nativeGeo } from '../native-track.js';

const ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');

function fakeEnv({ plugin = true, platform = 'android' } = {}) {
  const calls = [];
  const buffer = [];
  const api = {
    async start(o) { calls.push('start'); calls.start = o; },
    async continueRun() { calls.push('continue'); },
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
  return { env, calls, buffer, doc, listeners, browser, tick: () => tick?.() };
}
const wait = () => new Promise(r => setTimeout(r, 5));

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
  nativeGeo(f.env).watchPosition(() => {}, e => codes.push(e.code));
  await wait();
  assert.deepEqual(codes, [1]);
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
  assert.deepEqual(f.calls.start, { id: 'gps-9', startedAt: '2026-11-24T07:00:00+09:00', provider: 'auto' });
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
