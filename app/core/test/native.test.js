// 안드로이드 감싸기 1차(2026-11-21): 폰 기능 다리(native.js)와 헬스 커넥트 기록 가져오기(health-import.js).
// 실제 폰에서 도는 것은 시험하지 못하므로 감싸기가 넣어 주는 window.Capacitor를 가짜로 만들어 호출 모양과 변환을 확인한다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as native from '../native.js';
import * as health from '../health.js';
import { mergeRuns, toRun, importHealthRuns } from '../health-import.js';
import { recordingMethod } from '../health.js';
import { isRecordedRun } from '../run-eligibility.js';

function fakeCapacitor(plugins, { isNative = true } = {}) {
  const calls = [];
  const proxy = name => new Proxy({}, { get: (_, method) => async (...args) => {
    calls.push([name, method, ...args]);
    const fn = plugins[name]?.[method];
    if (!fn) throw new Error(`no ${name}.${method}`);
    return fn(...args);
  } });
  return { env: { Capacitor: { isNativePlatform: () => isNative, getPlatform: () => (isNative ? 'android' : 'web'), registerPlugin: proxy } }, calls };
}

const workout = (over = {}) => ({
  workoutType: 'running', duration: 1800, totalDistance: 5000,
  startDate: '2026-11-10T21:00:00.000Z', endDate: '2026-11-10T21:30:00.000Z', platformId: 'abc-123', sourceName: 'Fit', ...over,
});

test('웹(감싸기 밖)에서는 폰 기능이 꺼져 있고 웹 방식을 쓰라고 알린다', async () => {
  assert.equal(native.isNative({}), false);
  assert.equal(native.isNative(fakeCapacitor({}, { isNative: false }).env), false);
  assert.equal(await native.shareFiles([{ name: 'a.png' }], { env: {} }), null);
  assert.equal(await native.location.status({}), 'unknown');
  assert.deepEqual(await health.health.readRuns({}), []);
  assert.equal((await health.health.available({})).available, false);
});

test('공유: 파일을 캐시에 쓴 뒤 시스템 공유 창으로 보낸다', async () => {
  const { env, calls } = fakeCapacitor({
    Filesystem: { writeFile: async o => ({ uri: 'file:///cache/' + o.path }) },
    Share: { share: async () => ({}) },
  });
  const out = await native.shareFiles([{ name: 'runee 5.2km?.png' }], { title: '제목', env, toBase64: async () => 'QUJD' });
  assert.deepEqual(out, { ok: true, method: 'native-share' });
  const write = calls.find(c => c[1] === 'writeFile')[2];
  assert.equal(write.directory, 'CACHE');
  assert.equal(write.data, 'QUJD');
  assert.match(write.path, /^share\/\d+-0-runee 5\.2km_\.png$/);
  assert.deepEqual(calls.find(c => c[1] === 'share')[2].files, ['file:///cache/' + write.path]);
});

test('공유: 사용자가 창을 닫으면 ok:false, 다른 오류면 null(웹 방식으로 물러남)', async () => {
  const mk = err => fakeCapacitor({ Filesystem: { writeFile: async () => ({ uri: 'u' }) }, Share: { share: async () => { throw new Error(err); } } }).env;
  assert.deepEqual(await native.shareFiles([{ name: 'a' }], { env: mk('Share canceled'), toBase64: async () => '' }), { ok: false, method: 'native-share' });
  assert.equal(await native.shareFiles([{ name: 'a' }], { env: mk('boom'), toBase64: async () => '' }), null);
});

test('위치 권한: 허용·거부·묻기 전을 돌려준다', async () => {
  const mk = (check, request) => fakeCapacitor({ Geolocation: { checkPermissions: async () => ({ location: check }), requestPermissions: async () => ({ location: request }) } }).env;
  assert.equal(await native.location.status(mk('prompt', 'granted')), 'prompt');
  assert.equal(await native.location.request(mk('prompt', 'granted')), 'granted');
  assert.equal(await native.location.request(mk('prompt', 'denied')), 'denied');
});

test('헬스 커넥트: 읽기 권한만 요청하고(쓰기 없음), 필수는 달린 기록·거리, 심박은 선택', async () => {
  const { env, calls } = fakeCapacitor({ Health: {
    requestAuthorization: async o => ({ readAuthorized: o.read.filter(t => t !== 'heartRate'), readDenied: [], writeAuthorized: [], writeDenied: [], historyAccessAuthorized: true }),
    checkAuthorization: async () => ({ readAuthorized: ['workouts'], readDenied: ['distance'], writeAuthorized: [], writeDenied: [] }),
  } });
  const got = await health.health.request(env, { heartRate: true });
  assert.equal(got.required, true);
  assert.equal(got.heartRate, false);          // 심박만 거부해도 필수는 허용
  assert.equal(got.history, true);
  const req = calls.find(c => c[1] === 'requestAuthorization')[2];
  assert.deepEqual(req.read, ['workouts', 'distance', 'heartRate']);
  assert.deepEqual(req.write, []);
  assert.equal(req.requestHistoryAccess, true);
  const st = await health.health.status(env);
  assert.equal(st.required, false);            // distance 거부 → 필수 미충족
});

test('헬스 커넥트: 지난 8주를 쪽 단위로 읽고 달리기만 거른다(거리가 없으면 거리 기록을 합산)', async () => {
  const pages = [
    { workouts: [workout(), workout({ workoutType: 'walking', platformId: 'w' })], anchor: 'p2' },
    { workouts: [workout({ platformId: 'no-dist', totalDistance: undefined, startDate: '2026-11-12T21:00:00.000Z', endDate: '2026-11-12T21:30:00.000Z' })] },
  ];
  const { env, calls } = fakeCapacitor({ Health: {
    queryWorkouts: async o => (o.anchor ? pages[1] : pages[0]),
    readSamples: async o => ({ samples: o.dataType === 'distance' ? [{ value: 3000 }, { value: 2100 }] : [{ value: 150 }, { value: 160 }] }),
  } });
  const now = Date.parse('2026-11-20T00:00:00Z');
  const runs = await health.health.readRuns(env, { weeks: 8, now });
  assert.equal(runs.length, 2);
  assert.equal(runs[0].distanceM, 5000);
  assert.equal(runs[1].distanceM, 5100);
  assert.equal(runs[0].avgHeartRate, 155);
  const first = calls.find(c => c[1] === 'queryWorkouts')[2];
  assert.equal(Date.parse(first.endDate) - Date.parse(first.startDate), 8 * 7 * 86_400_000);
});

test('가져오기: 시간·거리가 없는 기록은 버리고, 같은 기록을 두 번 가져와도 한 번만 들어간다', () => {
  const items = [
    { platformId: 'abc-123', workoutType: 'running', startedAt: '2026-11-10T21:00:00.000Z', durationSec: 1800, distanceM: 5000, sourceName: 'Fit' },
    { platformId: 'tm', workoutType: 'runningTreadmill', startedAt: '2026-11-11T21:00:00.000Z', durationSec: 1200, distanceM: 3000 },
    { platformId: 'short', workoutType: 'running', startedAt: '2026-11-12T21:00:00.000Z', durationSec: 30, distanceM: 5 },
    { platformId: 'bad', workoutType: 'running', startedAt: 'x', durationSec: 1800, distanceM: 5000 },
  ];
  const values = { app: { onboarded: true }, profile: { joinedAt: '2026-01-01T00:00:00.000Z' } };   // 가입한 뒤에 달린 기록들
  const store = { get: (k, fb) => values[k] ?? fb, set: (k, v) => { values[k] = v; } };
  const first = mergeRuns(store, items);
  assert.equal(first.added, 3);
  assert.equal(first.skipped, 1);
  const again = mergeRuns(store, items);
  assert.equal(again.added, 0);
  assert.equal(values.runs.length, 3);
  const [run, tm, short] = values.runs;
  assert.equal(short.distanceM, 5);
  assert.equal(isRecordedRun(short), false);
  assert.ok(!first.ids.includes(short.id));
  assert.equal(run.source, 'health');
  assert.equal(run.activity, 'run');
  assert.equal(tm.activity, 'treadmill');
  assert.equal(run.route, null);
  assert.equal(run.applied, false);
  assert.equal(run.durationSec, 1800);
  assert.equal(isRecordedRun(run), true);
  assert.equal(toRun(items[0]).id, run.id);   // 같은 입력은 같은 id
});

test('가져오기: 처음 설정을 마친 뒤에는 오래된 기록부터 성장에 반영한다', async () => {
  const values = { app: { onboarded: true }, profile: { joinedAt: '2026-01-01T00:00:00.000Z' } };
  const store = { get: (k, fb) => values[k] ?? fb, set: (k, v) => { values[k] = v; } };
  const order = [];
  const ctx = { store, applyRun: id => { order.push(id); return {}; } };
  const { env } = fakeCapacitor({ Health: {
    queryWorkouts: async () => ({ workouts: [workout({ platformId: 'late', startDate: '2026-11-15T21:00:00.000Z', endDate: '2026-11-15T21:30:00.000Z' }), workout({ platformId: 'early' })] }),
    readSamples: async () => ({ samples: [] }),
  } });
  const out = await importHealthRuns(ctx, { env });
  assert.equal(out.added, 2);
  assert.equal(out.applied, 2);
  assert.deepEqual(order.map(id => id.replace('health-', '')), ['early', 'late']);
  // 처음 설정 중에 읽은 기록은 모두 가입 전의 것이다: 성장에 반영하지 않고 내 기준으로만 둔다(past)
  values.app = { onboarded: false };
  values.profile = undefined;
  values.runs = [];
  order.length = 0;
  const during = await importHealthRuns(ctx, { env });
  assert.equal(during.applied, 0);
  assert.equal(order.length, 0);
  assert.equal(during.past, 2);
  assert.deepEqual(during.ids, []);
  assert.ok(values.runs.every(run => run.past === true && !run.applied && !isRecordedRun(run)));
  // 가입한 뒤에 다시 읽어도 가입 전 기록은 그대로 past이고, 반영 대상이 아니다
  values.app = { onboarded: true };
  values.profile = { joinedAt: new Date().toISOString() };
  const later = await importHealthRuns(ctx, { env });
  assert.equal(later.applied, 0);
  assert.equal(order.length, 0);
  assert.ok(values.runs.every(run => run.past === true));
});

test('가져오기: 읽기가 실패하면 { error }를 돌려주고 저장된 기록은 그대로다', async () => {
  const values = { runs: [{ id: 'keep' }] };
  const store = { get: (k, fb) => values[k] ?? fb, set: (k, v) => { values[k] = v; } };
  const { env } = fakeCapacitor({ Health: { queryWorkouts: async () => { throw new Error('denied'); } } });
  const out = await importHealthRuns({ store }, { env });
  assert.match(out.error, /denied/);
  assert.deepEqual(values.runs, [{ id: 'keep' }]);
});

test('기본 다리에 registerPlugin이 없으면 @capacitor/core 단독판을 불러 온 뒤 쓴다', async () => {
  let loaded = 0;
  const bridgeOnly = { isNativePlatform: () => true, toNative() {} };
  const env = {
    Capacitor: bridgeOnly,
    loadCore: c => { loaded++; c.registerPlugin = name => ({ checkPermissions: async () => ({ location: name === 'Geolocation' ? 'granted' : 'denied' }) }); return c; },
  };
  assert.equal(await native.location.status(env), 'granted');
  assert.equal(await native.location.status(env), 'granted');
  assert.equal(loaded, 1);   // 한 번만 불러 온다
});

const iosEnv = plugins => { const f = fakeCapacitor(plugins); f.env.Capacitor.getPlatform = () => 'ios'; return f; };

test('플랫폼 이름으로 갈라지는 것: 영상 형식·저장 안내·건강 저장소 이름은 native.js가 준다', () => {
  const android = fakeCapacitor({}).env;
  const ios = iosEnv({}).env;
  assert.deepEqual(native.videoFormats(android), ['mp4', 'webm']);
  assert.deepEqual(native.videoFormats(ios), ['mp4']);            // 아이폰은 MP4만
  assert.deepEqual(native.videoFormats({}), ['mp4', 'webm']);     // 웹
  assert.equal(native.healthStoreName(android), '헬스 커넥트');
  assert.equal(native.healthStoreName(ios), '건강 앱');
  assert.equal(native.healthReadsHidden(ios), true);
  assert.equal(native.healthReadsHidden(android), false);
});

const saveSharePlugins = {
  Filesystem: { writeFile: async ({ path }) => ({ uri: `file:///cache/${path}` }) },
  Share: { share: async () => ({}) },
};

test('안드로이드 갤러리 저장: 이미지와 영상 한 파일씩 보내고 초까지 파일 이름에 넣는다', async () => {
  const { env, calls } = fakeCapacitor({
    ...saveSharePlugins,
    RuneeGallery: { saveToGallery: async () => ({ ok: true, uri: 'content://media/1' }) },
  });
  for (const [ext, type, mimeType] of [
    ['png', 'image/png', 'image/png'],
    ['gif', 'image/gif', 'image/gif'],
    ['mp4', 'video/mp4;codecs=avc1.42e01e', 'video/mp4'],
    ['webm', 'video/webm;codecs=vp9', 'video/webm'],
  ]) {
    calls.length = 0;
    const file = new File([Uint8Array.of(137, 80, 78, 71)], `인증.${ext}`, { type });
    const saved = await native.saveFile(file, {
      env, toBase64: async value => Buffer.from(await value.arrayBuffer()).toString('base64'),
    });
    assert.deepEqual(saved, { ok: true, method: 'gallery', hint: '갤러리에 저장했어요' });
    assert.equal(calls.length, 1);
    const [[plugin, method, args]] = calls;
    assert.equal(plugin, 'RuneeGallery');
    assert.equal(method, 'saveToGallery');
    assert.equal(args.mimeType, mimeType);
    assert.equal(args.data, 'iVBORw==');
    assert.match(args.fileName, new RegExp(`^인증-\\d{8}-\\d{6}\\.${ext}$`));
  }
});

test('안드로이드 갤러리가 없거나 지원하지 않거나 저장에 실패하면 공유 창을 연다', async t => {
  const file = new File(['인증'], '인증.png', { type: 'image/png' });
  for (const [label, gallery] of [
    ['플러그인 없음', {}],
    ['구형 안드로이드', { RuneeGallery: { saveToGallery: async () => ({ supported: false }) } }],
    ['저장 오류', { RuneeGallery: { saveToGallery: async () => { throw new Error('쓰기 실패'); } } }],
  ]) {
    await t.test(label, async () => {
      const { env, calls } = fakeCapacitor({ ...saveSharePlugins, ...gallery });
      if (!gallery.RuneeGallery) env.Capacitor.isPluginAvailable = name => name !== 'RuneeGallery';
      const saved = await native.saveFile(file, { env, toBase64: async () => 'QUJD' });
      assert.deepEqual(saved, { ok: true, method: 'share', hint: '공유 창에서 저장할 곳을 골라 주세요.' });
      const methods = [...(gallery.RuneeGallery ? ['saveToGallery'] : []), 'writeFile', 'share'];
      assert.deepEqual(calls.map(call => call[1]), methods);
      assert.equal(calls.at(-2)[2].data, 'QUJD');
    });
  }
});

test('아이폰과 안드로이드 백업은 공유 창으로 보내고 웹은 내려받기로 돌려보낸다', async () => {
  const ios = iosEnv(saveSharePlugins);
  const png = { name: 'a.png', type: 'image/png' };
  const saved = await native.saveFile(png, { env: ios.env, toBase64: async () => 'QUJD' });
  assert.equal(saved.method, 'share');
  assert.match(saved.hint, /이미지 저장/);
  assert.deepEqual(ios.calls.map(call => call[1]), ['writeFile', 'share']);
  const android = fakeCapacitor(saveSharePlugins);
  const backup = { name: 'a.json', type: 'application/json' };
  assert.equal((await native.saveFile(backup, { env: android.env, toBase64: async () => 'QUJD' })).method, 'share');
  assert.deepEqual(android.calls.map(call => call[1]), ['writeFile', 'share']);
  assert.equal(await native.saveFile(png, { env: {} }), null);
});

test('아이폰 건강: 과거 접근을 요청하지 않고, 허용 여부를 알 수 없으면 required가 null', async () => {
  const { env, calls } = iosEnv({ Health: { requestAuthorization: async () => ({ readAuthorized: [], readDenied: [], writeAuthorized: [], writeDenied: [] }), checkAuthorization: async () => ({ readAuthorized: [] }) } });
  const got = await health.health.request(env, { history: true });
  assert.equal(got.required, null);
  assert.equal('requestHistoryAccess' in calls.find(c => c[1] === 'requestAuthorization')[2], false);
  assert.equal((await health.health.status(env)).required, null);
});

test('권한 문구는 한 곳(copy/permission-text.js)에서 오고, iOS Info.plist 세 칸이 그 문구와 같다', async () => {
  const T = await import('../../copy/permission-text.js');
  const { readFileSync, existsSync } = await import('node:fs');
  assert.match(T.health(T.STORE_NAME.ios).short, /건강 앱/);
  assert.match(T.health(T.STORE_NAME.android).ask, /헬스 커넥트/);
  const plist = new URL('../../../mobile/ios/App/App/Info.plist', import.meta.url);
  if (!existsSync(plist)) return;   // mobile 폴더가 없는 사본에서는 건너뛴다
  const text = readFileSync(plist, 'utf8');
  for (const s of [T.health(T.STORE_NAME.ios).short, T.LOCATION.short, T.PHOTO.short]) assert.ok(text.includes(s), s);
});

// ───────────── 기록 방식(손 입력 걸러내기, 2026-11-21) ─────────────
test('기록 방식: 안드로이드 recordingMethod와 아이폰 HKWasUserEntered를 엔진 값으로 바꾼다', () => {
  assert.equal(recordingMethod({ recordingMethod: 'manual' }), 'manual');
  assert.equal(recordingMethod({ recordingMethod: 'active' }), 'active');
  assert.equal(recordingMethod({ recordingMethod: 'auto' }), 'auto');
  assert.equal(recordingMethod({ recordingMethod: 'unknown' }), 'unknown');
  assert.equal(recordingMethod({ metadata: { HKWasUserEntered: '1' } }), 'manual');      // 아이폰: 손 입력 true
  assert.equal(recordingMethod({ metadata: { HKWasUserEntered: 'true' } }), 'manual');
  assert.equal(recordingMethod({ metadata: { HKWasUserEntered: '0' } }), 'active');
  assert.equal(recordingMethod({}), 'unknown');                                           // 값이 없으면 모름
  assert.equal(recordingMethod({ recordingMethod: '???' }), 'unknown');
});

test('기록 방식: readRuns가 방식을 싣고, 가져온 run에 들어가며, 손 입력은 엔진이 성장에서 뺀다', async () => {
  const w = (platformId, extra, hour) => ({ platformId, workoutType: 'running', startDate: `2026-11-1${hour}T21:00:00.000Z`, endDate: `2026-11-1${hour}T21:30:00.000Z`, duration: 1800, totalDistance: 5000, sourceName: 'Fit', ...extra });
  const { env } = fakeCapacitor({ Health: {
    queryWorkouts: async () => ({ workouts: [w('a', { recordingMethod: 'active' }, 1), w('b', { recordingMethod: 'manual' }, 2), w('c', { recordingMethod: 'auto' }, 3), w('d', { metadata: { HKWasUserEntered: '1' } }, 4), w('e', {}, 5)] }),
    readSamples: async () => ({ samples: [] }),
  } });
  const items = await health.health.readRuns(env, { weeks: 8, now: Date.parse('2026-11-20T00:00:00Z') });
  assert.deepEqual(items.map(i => i.recordingMethod), ['active', 'manual', 'auto', 'manual', 'unknown']);
  const values = {};
  const store = { get: (k, fb) => values[k] ?? fb, set: (k, v) => { values[k] = v; } };
  const out = mergeRuns(store, items);
  assert.equal(out.added, 5);
  assert.equal(out.manual, 2);
  assert.deepEqual(values.runs.map(r => r.recordingMethod), ['active', 'manual', 'auto', 'manual', 'unknown']);
});

test('기록 방식: 예전에 unknown으로 들어온 기록은 다시 가져올 때 방식이 채워지고, 이미 아는 값은 그대로다', () => {
  // x와 y는 시간이 겹치지 않게 다른 날로 둔다(겹치면 같은 달리기로 합쳐진다: prelaunch-a.test.js)
  const item = (id, method) => ({ platformId: id, workoutType: 'running', startedAt: id === 'y' ? '2026-11-11T21:00:00.000Z' : '2026-11-10T21:00:00.000Z', durationSec: 1800, distanceM: 5000, recordingMethod: method });
  const values = {};
  const store = { get: (k, fb) => values[k] ?? fb, set: (k, v) => { values[k] = v; } };
  mergeRuns(store, [item('x', 'unknown'), item('y', 'active')]);
  assert.deepEqual(values.runs.map(r => r.recordingMethod), ['unknown', 'active']);
  const again = mergeRuns(store, [item('x', 'manual'), item('y', 'manual')]);
  assert.equal(again.added, 0);
  assert.equal(again.updated, 1);
  assert.deepEqual(values.runs.map(r => r.recordingMethod), ['manual', 'active']);   // y는 이미 active라 바뀌지 않는다
  assert.equal(mergeRuns(store, [item('x', 'unknown')]).updated, 0);                  // unknown으로 되돌아가지 않는다
});
