// 사람 시험 전 묶음 가 (2026-11-21): 폰 내려받기, 겹치는 기록 합치기, 오류 모음·진단 파일, 저장 한도.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveJson } from '../save-json.js';
import { consolidate, overlapShare, compareKeep, consolidateStore } from '../run-merge.js';
import { mergeRuns, importHealthRuns } from '../health-import.js';
import { logError, readErrors, MAX_ERRORS, ERROR_KEY } from '../error-log.js';
import { buildDiagnostics, healthSummary, parseUserAgent } from '../diagnostics.js';
import { buildLabel } from '../build-info.js';
import { slimRoute } from '../../run/lib/route-slim.js';
import { addRunOnce } from '../../run/lib/geo.js';
import { store as realStore, STORAGE_LIMIT_CHARS } from '../store.js';

const memStore = (init = {}) => {
  const values = { ...init };
  return { values, get: (k, fb = null) => (values[k] === undefined ? fb : JSON.parse(JSON.stringify(values[k]))), set: (k, v) => { values[k] = JSON.parse(JSON.stringify(v)); }, keys: () => Object.keys(values) };
};
const iso = (min, base = '2026-11-10T06:00:00+09:00') => new Date(Date.parse(base) + min * 60000).toISOString();
const run = (id, startMin, minutes, over = {}) => ({ id, startedAt: iso(startMin), durationSec: minutes * 60, distanceM: minutes * 170, source: 'health', route: null, applied: false, ...over });
const route = n => Array.from({ length: n }, (_, i) => ({ lat: 37.5 + i * 1e-4, lon: 127 + i * 1e-4, t: i }));

// ───────── 1. 폰에서 내려받기(공유 창) ─────────
function fakeNative(over = {}) {
  const calls = [];
  const proxy = name => new Proxy({}, { get: (_, method) => async arg => { calls.push([name, method, arg]); return over[name]?.[method]?.(arg) ?? (method === 'writeFile' ? { uri: 'file:///c/' + arg.path } : {}); } });
  return { env: { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: proxy } }, calls };
}

test('내려받기: 폰 앱이면 공유 창으로 보내고(저장 위치 안내), 닫으면 ok:false', async () => {
  const { env, calls } = fakeNative();
  const out = await saveJson('runee-백업-2026-11-21.json', '{"a":1}', { title: 'runee 백업', env, toBase64: async () => 'e30=' });
  assert.equal(out.method, 'native-share');
  assert.equal(out.ok, true);
  assert.match(out.hint, /저장할 곳/);
  const share = calls.find(c => c[1] === 'share')[2];
  assert.equal(share.files.length, 1);
  assert.match(calls.find(c => c[1] === 'writeFile')[2].path, /runee-백업-2026-11-21\.json$/);
  const closed = fakeNative({ Share: { share: async () => { throw new Error('Share canceled'); } } });
  assert.equal((await saveJson('a.json', '{}', { env: closed.env, toBase64: async () => '' })).ok, false);
});

// ───────── 2. 겹치는 기록 합치기 ─────────
test('합치기 기준: 겹친 시간이 짧은 쪽의 50% 이상이면 같은 달리기', () => {
  assert.equal(overlapShare(run('a', 0, 30), run('b', 0, 30)), 1);
  assert.equal(overlapShare(run('a', 0, 30), run('b', 15, 30)), 0.5);
  assert.ok(overlapShare(run('a', 0, 30), run('b', 16, 30)) < 0.5);
  assert.equal(overlapShare(run('a', 0, 30), run('b', 300, 30)), 0);   // 같은 날 따로 달린 두 번
  assert.equal(overlapShare(run('a', 0, 30), run('b', 5, 10)), 1);      // 짧은 쪽이 긴 쪽 안에 들어감
});

test('합치기: 앱 GPS 기록과 헬스 커넥트 기록 → 경로가 있는 GPS 쪽을 남긴다', () => {
  const gps = run('gps-1', 0, 30, { source: 'gps', route: route(5), recordingMethod: 'active' });
  const hc = run('health-1', 1, 29, { sourceName: '삼성 헬스', recordingMethod: 'auto', applied: true });
  const out = consolidate([hc, gps]);
  assert.deepEqual(out.runs.map(r => r.id), ['gps-1']);
  assert.deepEqual(out.merged, [{ id: 'health-1', into: 'gps-1' }]);
  assert.equal(out.runs[0].mergedFrom[0].sourceName, '삼성 헬스');
  assert.equal(out.runs[0].applied, true);   // 진 쪽이 이미 성장에 반영됐으면 이어받아 두 번 반영하지 않는다
});

test('합치기: 삼성 헬스와 Strava가 같은 달리기를 둘 다 쓴 경우 → 기록 방식이 확실한 쪽, 같으면 더 긴 쪽', () => {
  const samsung = run('health-s', 0, 30, { sourceName: 'Samsung Health', recordingMethod: 'active' });
  const strava = run('health-v', 0, 31, { sourceName: 'Strava', recordingMethod: 'unknown' });
  assert.equal(consolidate([strava, samsung]).runs[0].id, 'health-s');
  const a = run('health-a', 0, 30, { recordingMethod: 'auto' }), b = run('health-b', 0, 32, { recordingMethod: 'auto' });
  assert.equal(consolidate([a, b]).runs[0].id, 'health-b');
  assert.ok(compareKeep(run('m', 0, 60, { recordingMethod: 'manual' }), run('u', 0, 10)) > 0);  // 손 입력은 더 길어도 진다
});

test('합치기: 같은 날 안 겹치는 두 번은 둘 다 남고, 세 개가 겹치면 하나만 남는다', () => {
  const morning = run('m', 0, 30), evening = run('e', 600, 30);
  assert.equal(consolidate([morning, evening]).changed, false);
  const three = consolidate([run('x', 0, 30, { source: 'gps', route: route(4) }), run('y', 2, 30), run('z', 4, 30, { sourceName: 'Strava' })]);
  assert.deepEqual(three.runs.map(r => r.id), ['x']);
  assert.equal(three.runs[0].mergedFrom.length, 2);
});

test('가져오기: GPS 기록이 있는 날 헬스 커넥트 기록이 겹치면 합치고, 다시 가져와도 되살아나지 않는다', () => {
  const store = memStore({ app: { onboarded: true }, profile: { joinedAt: '2026-01-01T00:00:00.000Z' }, runs: [run('gps-1', 0, 30, { source: 'gps', route: route(4), recordingMethod: 'active', applied: true })] });
  const item = (id, startMin, minutes, name) => ({ platformId: id, workoutType: 'running', startedAt: iso(startMin), durationSec: minutes * 60, distanceM: minutes * 170, sourceName: name, recordingMethod: 'auto' });
  const items = [item('hc-1', 1, 29, '삼성 헬스'), item('hc-2', 2, 28, 'Strava'), item('hc-3', 600, 20, '삼성 헬스')];
  const first = mergeRuns(store, items);
  assert.equal(first.merged, 2);
  assert.equal(first.added, 1);                              // 저녁에 따로 달린 한 번만 새로 들어온다
  assert.equal(first.ids.length, 1);
  assert.deepEqual(store.values.runs.map(r => r.id).sort(), [first.ids[0], 'gps-1'].sort());
  assert.equal(store.values.runs.find(r => r.id === 'gps-1').mergedFrom.length, 2);
  const again = mergeRuns(store, items);
  assert.equal(again.added, 0);
  assert.equal(again.merged, 0);
  assert.equal(store.values.runs.length, 2);
});

test('가져오기: 합쳐진 기록은 성장 반영에 한 번만 쓰인다', async () => {
  const store = memStore({ app: { onboarded: true }, profile: { joinedAt: '2026-01-01T00:00:00.000Z' } });
  const applied = [];
  const ctx = { store, applyRun: id => { applied.push(id); const runs = store.get('runs'); store.set('runs', runs.map(r => (r.id === id ? { ...r, applied: true } : r))); return {}; } };
  const w = (id, method, name) => ({ platformId: id, workoutType: 'running', startDate: iso(0), endDate: iso(30), duration: 1800, totalDistance: 5000, sourceName: name, recordingMethod: method });
  const { env } = fakeNative({ Health: { queryWorkouts: async () => ({ workouts: [w('s', 'active', 'Samsung Health'), w('v', 'unknown', 'Strava')] }), readSamples: async () => ({ samples: [] }) } });
  const out = await importHealthRuns(ctx, { env });
  assert.equal(out.added, 1);
  assert.equal(out.merged, 1);
  assert.equal(applied.length, 1);
});

test('합치기: 이미 둘 다 저장된 옛 자료는 하나로 줄고, 인증·성장 기록은 남긴 기록을 가리킨다', () => {
  const store = memStore({ runs: [run('health-a', 0, 30, { applied: true, recordingMethod: 'auto' }), run('gps-b', 0, 30, { source: 'gps', route: route(3) })], certs: [{ id: 'c1', runId: 'health-a' }], history: [{ runId: 'health-a' }] });
  const { merged } = consolidateStore(store);
  assert.equal(merged.length, 1);
  assert.equal(store.values.certs[0].runId, 'gps-b');
  assert.equal(store.values.history[0].runId, 'gps-b');
  assert.deepEqual(store.values.mergedRuns, [{ id: 'health-a', into: 'gps-b' }]);
  assert.equal(store.values.runs[0].applied, true);
});

// ───────── 3. 오류 모음·진단 파일 ─────────
const fakeLocalStorage = (limit = Infinity) => {
  const map = new Map();
  return { map, get length() { return map.size; }, key: i => [...map.keys()][i], getItem: k => map.get(k) ?? null, removeItem: k => map.delete(k),
    setItem: (k, v) => { const size = [...map].reduce((n, [key, val]) => n + (key === k ? 0 : key.length + val.length), 0) + k.length + String(v).length; if (size > limit) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } map.set(k, String(v)); } };
};

test('오류 모음: 최근 200개까지만 두고, 길이를 줄여 저장한다', () => {
  const env = { localStorage: fakeLocalStorage() };
  for (let i = 0; i < 260; i++) logError(new Error('오류 ' + i), 'window-error', { env, now: new Date(2026, 10, 21, 0, 0, i) });
  const list = readErrors(env);
  assert.equal(list.length, MAX_ERRORS);
  assert.equal(list.at(-1).message, '오류 259');
  assert.equal(list[0].message, '오류 60');
  logError(new Error('x'.repeat(5000)), 'caught', { env });
  assert.ok(readErrors(env).at(-1).message.length <= 300);
  assert.ok(env.localStorage.getItem(ERROR_KEY).length < 130_000);
  assert.equal(logError('문자열 오류', 'promise-rejection', { env }), true);
  assert.equal(logError(new Error('저장소 없음'), 'x', { env: { localStorage: null } }), false);
});

test('진단 파일: 빌드·기종·오류·헬스 요약은 있고, 건강 기록 내용·달린 길·이름은 없다', async () => {
  const env = { localStorage: fakeLocalStorage(), window: { innerWidth: 412, innerHeight: 915, devicePixelRatio: 2.6 },
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911N Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.71 Mobile Safari/537.36' },
    fetch: async () => ({ ok: true, json: async () => ({ versionCode: 29700000, versionName: '0.1.20261121', builtAt: '2026-11-21 19:00' }) }) };
  logError(new Error('화면 오류'), 'window-error', { env });
  const runs = [
    run('h1', 0, 30, { sourceName: 'Samsung Health', recordingMethod: 'active', distanceM: 5123, title: '비밀 코스', place: '우리집 앞' }),
    run('h2', 900, 20, { sourceName: 'Strava', recordingMethod: 'manual', mergedFrom: [{ id: 'q' }] }),
    run('g1', 1800, 20, { source: 'gps', route: route(4) }),
  ];
  const diag = await buildDiagnostics({ runs, env, now: new Date('2026-11-21T10:00:00Z') });
  assert.equal(diag.build.versionCode, 29700000);
  assert.deepEqual(diag.device.screen, { width: 412, height: 915, ratio: 2.6 });
  assert.equal(diag.device.model, 'SM-S911N');
  assert.equal(diag.device.android, '14');
  assert.equal(diag.device.webview, '126.0.6478.71');
  assert.equal(diag.errors.length, 1);
  assert.deepEqual(diag.health, { count: 2, byRecordingMethod: { active: 1, manual: 1 }, bySource: { 'Samsung Health': 1, Strava: 1 }, mergedDuplicates: 1 });
  const text = JSON.stringify(diag);
  for (const secret of ['비밀 코스', '우리집', '5123', '37.5', 'startedAt', '2026-11-10', 'distanceM', 'lat']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(parseUserAgent('Mozilla/5.0 (Linux; Android 10; K) Chrome/120.0.0.0 Mobile'), { android: '10', model: 'K', webview: '120.0.0.0', isWebView: false });
  assert.equal(buildLabel(null), '웹 판');
  assert.match(buildLabel(diag.build), /^빌드 29700000 · 0\.1\.20261121 · 2026-11-21 19:00$/);
  assert.equal(healthSummary([]).count, 0);
});

// ───────── 4. 저장 한도 ─────────
function longRun(i, points = 3600) {
  const pts = Array.from({ length: points }, (_, k) => {
    const a = (k / points) * Math.PI * 2 * 6;
    return { lat: 37.528301234567 + 0.0012 * Math.sin(a) + ((k * 7919) % 100) * 2e-7, lon: 126.934123456789 + 0.0016 * Math.cos(a) + ((k * 104729) % 100) * 2e-7, t: k, ele: 20.123456 + (k % 5) };
  });
  return { id: `gps-${i}`, startedAt: iso(i * 120, '2026-01-01T06:00:00+09:00'), durationSec: 3600, distanceM: 10000, source: 'gps', route: pts, applied: false, title: '한 시간' };
}

test('저장 한도: 1시간 GPS 기록(점 3,600개) 200개는 줄이지 않으면 한도를 크게 넘고, 줄이면 한도의 절반 안에 든다', () => {
  const raw = Array.from({ length: 200 }, (_, i) => longRun(i));
  const rawChars = JSON.stringify(raw).length;
  assert.ok(rawChars > STORAGE_LIMIT_CHARS * 5, `줄이기 전 ${rawChars}`);
  const slim = raw.map(r => ({ ...r, route: slimRoute(r.route) }));
  const slimChars = JSON.stringify(slim).length;
  assert.ok(slimChars < STORAGE_LIMIT_CHARS * 0.5, `줄인 뒤 ${slimChars}`);
  assert.ok(slim[0].route.length < 400 && slim[0].route.length >= 50);
  assert.deepEqual([slim[0].route[0].t, slim[0].route.at(-1).t], [0, 3599]);   // 시작·끝과 시각은 그대로
});

test('저장 한도: 기록 저장은 경로를 줄여 저장하고, 한도에 닿으면 알리고 이미 저장한 기록은 그대로다', () => {
  const ls = fakeLocalStorage(STORAGE_LIMIT_CHARS);
  const events = [];
  globalThis.localStorage = ls;
  globalThis.dispatchEvent = e => events.push(e.type);
  try {
    realStore.clearAll();
    for (let i = 0; i < 200; i++) { const out = addRunOnce(realStore, longRun(i)); assert.equal(out.added, true, out.error); }
    assert.equal(realStore.get('runs').length, 200);
    const usage = realStore.usage();
    assert.ok(usage.share < 0.5, `사용 ${usage.chars}`);
    assert.equal(usage.warn, false);
    // 이제 한도를 현재 사용량 바로 위로 줄인 기기: 저장은 실패하고, 알림이 가고, 이전 기록은 그대로
    const tight = fakeLocalStorage(usage.chars + 50);
    for (const [k, v] of ls.map) tight.map.set(k, v);
    globalThis.localStorage = tight;
    const before = realStore.get('runs').length;
    const out = addRunOnce(realStore, longRun(999));
    assert.equal(out.added, false);
    assert.match(out.error, /저장 공간/);
    assert.ok(events.includes('runee:storage-full'));
    assert.equal(realStore.get('runs').length, before);
  } finally {
    realStore.clearAll();
    delete globalThis.localStorage; delete globalThis.dispatchEvent;
  }
});
