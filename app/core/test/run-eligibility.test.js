import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { readRun } from '../../../engine/lib/runs.js';
import { addRunOnce, buildRun } from '../../run/lib/geo.js';
import { parseRouteFile } from '../../run/lib/gpx.js';
import { runDisplayDistanceM, runTiming } from '../../run/lib/auto-pause.js';
import { displayRunTiming } from '../fast-baseline.js';
import { mergeRuns } from '../health-import.js';
import { applyRunToStore, start } from '../app.js';
import { shareDays, totalKm } from '../badges.js';
import { weekStats } from '../goals.js';
import { rebuildFromRuns } from '../growth-profile.js';
import { weekStamps } from '../record-summary.js';
import { engineRuns, growthCategory, isRecordedRun, isTooShortRun, isWaitingRun } from '../run-eligibility.js';
import { store } from '../store.js';

const now = new Date('2026-12-02T12:00:00+09:00');
const profile = { joinedAt: '2026-11-30T07:00:00+09:00' };
const run = (distanceM, durationSec) => ({
  id: String(distanceM), startedAt: '2026-12-02T07:00:00+09:00', source: 'gps', distanceM, durationSec,
});

test('아주 짧은 기록은 거리와 달린 시간 중 하나만 기준에 못 미쳐도 성장에서 빠진다', () => {
  for (const short of [run(12, 72), run(350, 110), run(299, 120)]) {
    assert.equal(isTooShortRun(short), true);
    assert.equal(growthCategory(short), 'short');
    assert.equal(isRecordedRun(short), false);
    assert.equal(isWaitingRun(short), false);
  }
  for (const normal of [run(320, 130), run(300, 120)]) {
    assert.equal(isTooShortRun(normal), false);
    assert.equal(isWaitingRun(normal), true);
  }
  assert.equal(isTooShortRun({ ...run(12, 72), source: 'sample' }), false);
});

test('5m GPX도 이름과 길을 저장할 수 있고 성장 대상에서는 빠진다', () => {
  const parsed = parseRouteFile('short.gpx', `<gpx><trk><name>짧은 길</name><trkseg>
    <trkpt lat="37" lon="127"><time>2026-12-01T22:00:00Z</time></trkpt>
    <trkpt lat="37.000045" lon="127"><time>2026-12-01T22:03:00Z</time></trkpt>
  </trkseg></trk></gpx>`);
  assert.equal(parsed.ok, true);
  const saved = buildRun(parsed);
  assert.equal(Math.round(saved.distanceM), 5);
  assert.equal(saved.route.length, 2);
  assert.equal(growthCategory(saved), 'short');
});

test('자동 멈춤은 새 기록의 저장 시간과 옛 기록의 다시 잰 이동 시간을 쓴다', () => {
  const points = Array.from({ length: 561 }, (_, t) => ({
    lat: 18 + (t - Math.max(0, Math.min(t - 100, 60))) * 4 / 111_195, lon: -48, t,
  }));
  const old = { ...run(2000, 560), route: points, recordingMethod: 'active' };
  assert.equal(runTiming(old, { autoPause: true }).movingSec, 500);
  assert.equal(isTooShortRun(old, { autoPause: true }), false);
  const saved = { ...run(360, 90), elapsedSec: 210, autoPauses: [{ from: 60, to: 180 }] };
  assert.equal(runTiming(saved).movingSec, 90);
  assert.equal(isTooShortRun(saved), true);
  assert.equal(isTooShortRun(saved, { autoPause: false }), true);
});

test('앱 시작 시 기존 ap1 및 fs1 기록의 원본 값과 새 필드를 덮어쓰지 않는다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const readyToRender = new Error('화면 초기화에 도달함');
  const globals = {
    window: { addEventListener() {} },
    location: { search: '' },
    document: { get body() { throw readyToRender; } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  t.after(() => { store.clearAll(); delete globalThis.__runeeErrorLog; });
  store.clearAll();
  const old = { ...run(1200, 400), recordingMethod: 'active', applied: false,
    elapsedSec: 2300, autoPauseRule: 'ap1', autoPauses: [{ from: 400, to: 2300 }],
    route: [[0, 0], [100, 300], [300, 900], [400, 1190], [630, 1200], [2300, 1200]]
      .map(([t, meters]) => ({ lat: 18 + meters / 111_195, lon: -48, t })) };
  store.set('app', { onboarded: true });
  store.set('profile', profile);
  const fast = { ...old, id: 'new-fast-run', startedAt: '2026-12-02T09:00:00+09:00',
    elapsedSec: 2420, rawDistanceM: 3000, fastRule: 'fs1', fastSegments: [{ from: 2300, to: 2420 }],
    fastSec: 120, fastDistanceM: 1800 };
  store.set('runs', [old, fast]);
  await assert.rejects(start(), error => error === readyToRender);
  assert.deepEqual(store.get('runs'), [old, fast]);
});

test('GPX의 초를 정규화하고 같은 파일을 다시 넣어도 저장 거리와 빠른 구간을 유지한다', t => {
  store.clearAll();
  t.after(() => store.clearAll());
  const began = Date.parse('2026-12-02T00:00:00Z');
  const points = Array.from({ length: 401 }, (_, t) => {
    const metres = Math.min(300, t) * 3.5 + Math.max(0, t - 300) * 10;
    return `<trkpt lat="${metres / 111195.08}" lon="0"><time>${new Date(began + t * 1000).toISOString()}</time>
      <extensions><cad>${t < 300 ? 170 : 0}</cad></extensions></trkpt>`;
  });
  const parsed = parseRouteFile('synthetic.gpx', '<gpx><trk><trkseg>' + points.join('') + '</trkseg></trk></gpx>');
  assert.equal(parsed.ok, true);
  const input = { ...parsed, source: 'gpx', startedAt: new Date(began).toISOString() };
  const saved = addRunOnce(store, buildRun(input)).run;
  assert.deepEqual(saved.fastSegments, [{ from: 300, to: 400 }]);
  assert.equal(saved.fastRule, 'fs1');
  assert.equal(saved.elapsedSec, 400);
  assert.equal(saved.durationSec, 300);
  assert.equal(Math.round(saved.distanceM), 1050);
  assert.equal(Math.round(saved.rawDistanceM), 2050);
  assert.equal(saved.runCadenceShare, 1);
  const copy = addRunOnce(store, buildRun({ ...input, fastLimit: 20 }));
  assert.equal(copy.added, false);
  assert.deepEqual(store.get('runs'), [saved]);

  let engineInput;
  const result = applyRunToStore(store, { ...engine, applyRun(body, input, recent, options) {
    engineInput = readRun(input);
    return engine.applyRun(body, input, recent, options);
  } }, saved.id);
  assert.ok(result && !result.pending);
  assert.equal(engineInput.seconds, 300);
  assert.equal(Math.round(engineInput.distance), 1050);
  const [after] = store.get('runs');
  assert.ok(Number.isFinite(Date.parse(after.appliedAt)), '반영 시각(행사 판정, A16 2-4)을 적는다');
  assert.deepEqual(after, { ...saved, applied: true, appliedAt: after.appliedAt, gearWorn: after.gearWorn });
  assert.deepEqual(Object.keys(after.gearWorn), ['shoes', 'top', 'accessory'], '그날 낀 장비를 기록에 적는다(2026-12-12)');
});

test('헬스 커넥트는 처음 저장할 때만 빠른 구간을 빼고 옛 기록은 화면에서만 다시 계산한다', t => {
  store.clearAll();
  t.after(() => store.clearAll());
  const startedAt = '2026-12-02T00:00:00Z';
  const points = Array.from({ length: 401 }, (_, t) => ({
    lat: (Math.min(300, t) * 3.5 + Math.max(0, t - 300) * 15) / 111195.08, lon: 0, t,
  }));
  const item = { startedAt, durationSec: 400, distanceM: 2550, platformId: 'synthetic', workoutType: 'running',
    routePoints: points.map(({ lat, lon, t }) => ({ lat, lon, acc: 5, ts: Date.parse(startedAt) + t * 1000 })) };
  assert.equal(mergeRuns(store, [item], { now }).added, 1);
  const [saved] = store.get('runs');
  assert.deepEqual(saved.fastSegments, [{ from: 300, to: 400 }]);
  assert.equal(saved.fastRule, 'fs1');
  assert.equal(saved.elapsedSec, 400);
  assert.equal(saved.durationSec, 300);
  assert.equal(Math.round(saved.distanceM), 1050);
  assert.equal(saved.rawDistanceM, 2550);
  assert.equal(mergeRuns(store, [{ ...item, routePoints: null }], { now }).skipped, 1);
  assert.deepEqual(store.get('runs'), [saved]);

  const legacy = { id: saved.id, startedAt, source: 'health', distanceM: 2550, durationSec: 400, route: points };
  store.set('runs', [legacy]);
  const timing = displayRunTiming(legacy, store);
  assert.equal(timing.movingSec, 300);
  assert.equal(Math.round(runDisplayDistanceM(legacy, timing)), 1050);
  assert.equal(runTiming(legacy).movingSec, 400);
  assert.equal(mergeRuns(store, [item], { now }).skipped, 1);
  assert.deepEqual(store.get('runs'), [legacy]);
});

test('저장한 짧은 기록은 성장과 보상을 건드리지 않고, 주간 집계에서도 빠진다', t => {
  const short = run(12, 72);
  const nearStamp = run(1900, 550);
  store.clearAll();
  t.after(() => store.clearAll());
  for (const [key, value] of Object.entries({ runs: [short], profile })) store.set(key, value);
  const forbidden = { applyRun() { assert.fail('성장 계산을 부르면 안 된다'); } };
  assert.equal(applyRunToStore(store, forbidden, short.id), null);
  assert.deepEqual(store.get('runs'), [short]);
  for (const key of ['body', 'wallet', 'gifts', 'badges', 'pets', 'history']) assert.equal(store.get(key), null);
  assert.deepEqual(engineRuns([short, { ...short, past: true }]), []);
  assert.deepEqual(weekStamps([short, nearStamp], now), Array(7).fill(false));
  assert.deepEqual(weekStats([short, nearStamp], '2026-11-30'), { days: 0, minutes: 9 });
  assert.equal(weekStamps([run(2000, 600), short], now)[2], true);
  const certs = [{ runId: short.id, at: short.startedAt }];
  assert.equal(shareDays(certs, [short]), 0);
  assert.equal(shareDays(certs, [{ ...short, applied: true }]), 1);
});

test('이미 반영한 짧은 기록은 엔진 재구성과 반영 기록 집계에서 계속 센다', () => {
  const applied = { ...run(350, 110), applied: true };
  assert.equal(isTooShortRun(applied), true);
  assert.equal(isRecordedRun(applied), true);
  assert.equal(growthCategory(applied), 'applied');
  assert.deepEqual(engineRuns([applied]), [applied]);
  assert.equal(totalKm([applied]), 0.35);
  assert.deepEqual(weekStats([applied], '2026-11-30'), { days: 0, minutes: 1 });   // 110초: 분은 내림(2026-12-17 버그 사냥 3-4)
  const body = rebuildFromRuns(engine, [applied], profile, now);
  assert.notDeepEqual(body, rebuildFromRuns(engine, [], profile, now));
  assert.deepEqual(rebuildFromRuns(engine, [applied, run(12, 72)], profile, now), body);
});
