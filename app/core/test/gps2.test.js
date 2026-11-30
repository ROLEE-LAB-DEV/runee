// GPS 2차 (2026-11-24): 퓨즈드 위치·화면 꺼짐 묶음 받기·헬스 커넥트 경로 읽기
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { nativeGeo } from '../native-track.js';
import { routeOf } from '../health.js';
import { toRun, mergeRuns } from '../health-import.js';

const ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '..');
const read = f => readFileSync(join(ROOT, f), 'utf8');
const SERVICE = 'mobile/android/app/src/main/java/app/runee/game/RuneeTrackService.java';

test('서비스: 안드로이드 12+는 퓨즈드(높은 정확도·1초), 없으면 GPS. 새 패키지 없이 플랫폼 API만 쓴다', () => {
  const s = read(SERVICE);
  for (const part of ['FUSED_PROVIDER', 'LocationRequest.Builder(1000L)', 'QUALITY_HIGH_ACCURACY', 'SDK_INT < 31', 'GPS_PROVIDER']) assert.ok(s.includes(part), part);
  assert.ok(!/play-services-location|FusedLocationProviderClient/.test(s + read('mobile/android/app/build.gradle')));
});

test('서비스: 화면이 꺼지면 10초까지 묶어 받고, 켜질 때·정지·종료 때 밀린 점을 바로 받는다(점 간격은 1초 그대로)', () => {
  const s = read(SERVICE);
  for (const part of ['ACTION_SCREEN_OFF', 'ACTION_SCREEN_ON', 'setMaxUpdateDelayMillis(screenOff ? SCREEN_OFF_BATCH_MS : 0L)', 'SCREEN_OFF_BATCH_MS = 10000L', 'requestFlush', 'onLocationChanged(List<Location> locations)', 'unregisterReceiver']) assert.ok(s.includes(part), part);
  // 정지·종료는 밀린 점을 다 받은 뒤(onFlushComplete 또는 3초) 등록을 푼다(2026-11-30 달리기 안정화 1)
  assert.ok(s.includes('onFlushComplete(int requestCode)') && /private void stop\(long now\) \{[\s\S]*?flushNow\(/.test(s));
  assert.ok(s.includes('current.jsonl') && s.includes('START_STICKY'));   // 파일 이어 쓰기·알림 갱신은 그대로
  const plugin = read('mobile/android/app/src/main/java/app/runee/game/RuneeTrackPlugin.java');
  assert.ok(plugin.includes('RuneeTrackService.flushAndWait(') && plugin.includes('"provider"'));
});

test('위치 방식 스위치: 자동/GPS만이 서비스까지 가고, 서비스가 쓰는 방식을 돌려받는다', async () => {
  const calls = [];
  const api = {
    async start(o) { calls.push(['start', o.provider]); }, async continueRun(o) { calls.push(['continue', o.provider]); },
    async drain(o) { calls.push(['drain', Boolean(o.flush)]); return { points: [], next: 0, provider: 'fused' }; }, async stop() {},
  };
  const env = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => api }, document: { hidden: false, addEventListener() {}, removeEventListener() {} }, timers: { setInterval: () => 1, clearInterval() {} } };
  const geo = nativeGeo(env);
  assert.equal(geo.provider, 'auto');
  geo.provider = 'gps';
  const id = geo.watchPosition(() => {}, () => {}, { runId: 'r', startedAt: 's' });
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(calls[0], ['start', 'gps']);
  await geo.flush(id);
  assert.ok(calls.some(c => c[0] === 'drain' && c[1] === true));
  assert.equal(geo.lastProvider, 'fused');
  assert.ok(read('app/screens/settings.js').includes('locationModeSection') && read('app/run/index.js').includes('sharedGeo.provider'));
});

const route = Array.from({ length: 40 }, (_, i) => ({ lat: 37 + i * 0.00003, lon: 127, t: 1_000_000 + i * 2000, acc: 6, ele: 20 + i * 0.1 }));

test('헬스 커넥트 경로: 경로가 있으면 길이 달린 기록에 들어가 미니맵을 열고, 없거나 점이 모자라면 길 없이 넣는다', () => {
  assert.equal(routeOf({ route: [{ lat: 1, lon: 1, t: 1 }] }), null);
  assert.equal(routeOf({}), null);
  const base = { startedAt: new Date(1_000_000).toISOString(), endedAt: new Date(1_080_000).toISOString(), durationSec: 80, distanceM: 130, workoutType: 'running', platformId: 'abc-1' };
  const withRoute = toRun({ ...base, routePoints: routeOf({ route }) });
  assert.ok(withRoute.route?.length >= 3);
  const without = toRun(base);
  assert.equal(without.route, null);
  assert.equal(withRoute.id, without.id);   // 같은 달리기는 같은 번호
});

test('전에 길 없이 가져온 기록은 다음에 경로 권한을 주고 가져오면 길이 채워진다', () => {
  const data = new Map();
  const store = { get: (k, f) => data.get(k) ?? f, set: (k, v) => data.set(k, v) };
  const base = { startedAt: new Date(1_000_000).toISOString(), endedAt: new Date(1_080_000).toISOString(), durationSec: 80, distanceM: 130, workoutType: 'running', platformId: 'abc-2' };
  mergeRuns(store, [base]);
  assert.equal(store.get('runs')[0].route, null);
  const r = mergeRuns(store, [{ ...base, routePoints: routeOf({ route }) }]);
  assert.ok(store.get('runs')[0].route?.length >= 3);
  assert.equal(store.get('runs').length, 1);
  assert.ok(r.updated >= 1);
});

test('안드로이드·플러그인 고침: 경로 읽기 권한(선택)을 14+에서만 요청하고, 경로를 payload.route로 싣고, 고침 해시가 맞다', async () => {
  assert.ok(read('mobile/android/app/src/main/AndroidManifest.xml').includes('health.READ_EXERCISE_ROUTES'));
  const patch = read('mobile/patches/HealthManager.kt');
  for (const part of ['ROUTE_PERMISSION', 'SDK_INT >= 34', 'ExerciseRouteResult.Data', 'payload.put("route"', 'exerciseRouteResult']) assert.ok(patch.includes(part), part);
  const { createHash } = await import('node:crypto');
  const manifest = JSON.parse(read('mobile/patches/manifest.json'));
  const sha = createHash('sha256').update(readFileSync(join(ROOT, 'mobile/patches/HealthManager.kt'))).digest('hex');
  assert.equal(manifest.files[0].patchedSha256, sha);
});

// ── 코드 검수 56 (2026-11-25) ──
test('실제 Capacitor 플러그인 객체는 .then 조회에도 함수를 돌려준다: 그래도 시작 → 첫 점 → 종료까지 간다', async () => {
  const calls = [];
  const buffer = [];
  const real = {
    async start() { calls.push('start'); },
    async drain({ from }) { calls.push('drain'); return { points: buffer.slice(from), next: buffer.length, running: true }; },
    async stop() { calls.push('stop'); },
  };
  // Capacitor 프록시처럼: 어떤 이름을 조회해도 메서드를 만들어 준다(then 포함). await 하면 영영 끝나지 않는다.
  const thenable = new Proxy({}, { get: (_, name) => (name === 'then' ? () => new Promise(() => {}) : real[name]) });
  const env = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => thenable }, document: { hidden: false, addEventListener() {}, removeEventListener() {} }, timers: { setInterval: f => { env.tick = f; return 1; }, clearInterval() {} } };
  const geo = nativeGeo(env);
  const got = [];
  const id = geo.watchPosition(p => got.push(p), () => assert.fail('오류 없음'), { runId: 'r1', startedAt: 's' });
  await new Promise(r => setTimeout(r, 20));
  assert.ok(calls.includes('start'), '시작 호출이 플러그인까지 간다');
  buffer.push({ lat: 37, lon: 127, acc: 5, t: 1 });
  await env.tick(); await new Promise(r => setTimeout(r, 20));
  assert.equal(got.length, 1);
  geo.clearWatch(id); await new Promise(r => setTimeout(r, 20));
  assert.ok(calls.includes('stop'));
});
