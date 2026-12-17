import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { applyRunToStore, settleOnStart } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { evaluate } from '../badges.js';
import { grantGifts } from '../gift-grant.js';
import { make as makeGoals, weekStats } from '../goals.js';
import { engineOptions, rebuildFromRuns, rebuildStoredBody } from '../growth-profile.js';
import { mergeRuns, toRun } from '../health-import.js';
import { baselineOf } from '../past-runs.js';
import { runTotals, weekOf, weekStamps } from '../record-summary.js';
import { confirmRunDeletion, deleteRun } from '../run-delete.js';
import { addRunOnce, buildRun } from '../../run/lib/geo.js';
import { orderedShareRuns, runOrdinal } from '../../run/lib/share-rules.js';
import { weekNth } from '../../run/lib/share-details.js';
import { store } from '../store.js';
import { make as makeWallet } from '../wallet.js';
import { RUN_DELETE } from '../../copy/run-delete.js';
import { health, LOCATION, SETTINGS_PERMISSIONS as PERMISSIONS } from '../../copy/permission-text.js';

const now = new Date('2026-11-26T12:00:00+09:00');
const joinedAt = '2026-11-23T09:00:00+09:00';
const runAt = (day, overrides = {}) => ({
  id: 'run-' + day, source: 'health', activity: 'run',
  startedAt: '2026-11-' + day + 'T07:00:00+09:00',
  durationSec: 1800, distanceM: 5000, ...overrides,
});
const file = () => ({
  source: 'gpx', title: '한강 비밀 코스', place: '출발 장소',
  startedAt: runAt(24).startedAt, activity: 'run',
  points: [{ lat: 37.5, lon: 127, t: 0, ele: 12 },
    { lat: 37.517, lon: 127.0042, t: 690, ele: 34 },
    { lat: 37.5348, lon: 126.9961, t: 1330, ele: 22 },
    { lat: 37.5489, lon: 127.012, t: 2220, ele: 76 }],
});
const watch = (platformId, day = 24) => ({
  platformId, startedAt: runAt(day).startedAt, durationSec: 1800, distanceM: 5000,
  workoutType: 'running', avgHeartRate: 155,
});

function seed(t, runs, extra = {}) {
  store.clearAll();
  t.after(() => store.clearAll());
  for (const [key, value] of Object.entries({
    app: { onboarded: true }, profile: { joinedAt, userId: 'run-delete-test' },
    character: { name: '생활 러너', stage: 1 }, runs,
    gifts: { since: joinedAt, entries: [] }, ...extra,
  })) store.set(key, value);
}

test('지우기 확인을 열어도 자료가 남고 지우기를 눌렀을 때만 반영 대기를 없앤다', t => {
  const run = toRun(watch('pending'));
  seed(t, [{ ...run, pending: true, avgHeartRate: 155 }], {
    certs: [{ id: 'cert', runId: run.id }],
  });
  let sheet, closed = 0, confirmed = 0;
  const toasts = [];
  const ctx = { store, toast: text => toasts.push(text), ui: {
    h: (_tag, _attrs, message) => message,
    sheet: options => { sheet = options; return () => { closed++; }; },
  } };
  const cancel = confirmRunDeletion(ctx, run.id, () => { confirmed++; });
  assert.equal(sheet.title, '이 달리기를 지울까요?');
  assert.match(sheet.body.join(' '), /지난 인증.*성장.*땀방울.*선물.*배지.*되돌릴 수 없어요/);
  assert.deepEqual(sheet.actions.map(({ label, cls }) => [label, cls]), [
    ['취소', 'primary'], ['지우기', 'danger'],
  ]);
  cancel();
  assert.equal(store.get('runs').length, 1);
  assert.equal(store.get('deletedRuns'), null);
  assert.equal(confirmed, 0);
  confirmRunDeletion(ctx, run.id, () => { confirmed++; });
  sheet.actions[1].onclick();
  assert.equal(closed, 2);
  assert.equal(confirmed, 1);
  assert.deepEqual(toasts, [RUN_DELETE.done]);
  assert.deepEqual(store.get('runs'), []);
  assert.deepEqual(store.get('certs'), []);
  const [marker] = store.get('deletedRuns');
  assert.deepEqual(Object.keys(marker).sort(), ['deleted', 'deletedAt', 'id']);
  assert.equal(applyRunToStore(store, engine, run.id), null);
  assert.equal(mergeRuns(store, [watch('pending')], { now }).added, 0);
  assert.equal(deleteRun(store, run.id, now), false);
});

test('반영된 파일의 좌표와 딸린 자료를 지운 뒤 같은 능력치로 다시 열고 다음 성장도 이어 간다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const run = { ...buildRun(file()), avgHeartRate: 154, sourceName: '앱 이름', device: '폰 이름',
    runCadenceShare: 0.83, zones: { z1: 4, z2: 14, z3: 10, z4: 6, z5: 3, note: 'raw-note' } };
  const previous = runAt(23, { applied: true });
  const next = runAt(25);
  seed(t, [previous, run], {
    cards: [{ id: 'card', runId: run.id }],
    certs: [{ id: 'cert', runId: run.id }],
    runLooks: { [run.id]: { stage: 1 }, [previous.id]: { stage: 1 } },
    scenes: { byRun: { [run.id]: '밤', [previous.id]: '아침' } },
  });
  const result = applyRunToStore(store, engine, run.id);
  assert.ok(result.sweat > 0);
  assert.ok(result.gifts.length > 0);
  rebuildStoredBody(store, engine, now);
  const body = store.get('body');
  const rewards = Object.fromEntries(['gifts', 'inventory', 'wallet', 'badges'].map(key => [key, store.get(key)]));
  assert.equal(deleteRun(store, run.id, now), true);
  assert.deepEqual(store.get('runs'), [previous]);
  for (const key of ['cards', 'certs']) assert.deepEqual(store.get(key), []);
  // 지운 기록의 성장 줄은 빠지고 단계 오름(첫 달리기 2단계, 2026-12-09)만 날짜와 함께 남는다
  assert.ok((store.get('history') ?? []).every(entry => !entry.runId && entry.stageUp && Object.keys(entry).sort().join() === 'at,stageUp'));
  assert.equal(store.get('app').lastRun, undefined);
  assert.deepEqual(Object.keys(store.get('runLooks')), [previous.id]);
  assert.deepEqual(Object.keys(store.get('scenes').byRun), [previous.id]);
  const [marker] = store.get('deletedRuns');
  assert.equal(marker.deleted, true);
  assert.equal(marker.pace.v, 2);
  assert.ok(marker.pace.d);
  assert.deepEqual(marker.zones, [4, 14, 10, 6, 3]);
  for (const field of ['route', 'title', 'place', 'avgHeartRate', 'device', 'sourceName', 'runCadenceShare']) {
    assert.ok(!Object.hasOwn(marker, field), field);
  }
  const saved = JSON.stringify(marker);
  assert.doesNotMatch(saved, /37\.5|127\.0|한강|출발 장소/);
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), body);
  assert.equal(engine.stageOf(store.get('body')), engine.stageOf(body));
  assert.deepEqual(addRunOnce(store, buildRun(file())), { added: false, deleted: true });
  assert.deepEqual(mergeRuns(store, [watch('same-run-from-watch')], { now }).ids, []);
  assert.equal(applyRunToStore(store, engine, run.id), null);
  settleOnStart(store, now, engine);
  // 앱을 열면 시험용 판의 테스터 기념품(core/tester.js, 첫 시험 패치)이 새로 들어온다. 기록 지우기와 상관없는 것이라 빼고 견준다
  const withoutTester = (key, value) => key === 'inventory' ? value.filter(item => item.source !== 'tester') : value;
  for (const [key, value] of Object.entries(rewards)) assert.deepEqual(withoutTester(key, store.get(key)), value, key);

  const expected = engine.displayStats(engine.applyRun(body, next, [previous, run], engineOptions(store.get('profile'))).body);
  store.set('runs', [previous, next]);
  applyRunToStore(store, engine, next.id);
  assert.deepEqual(engine.displayStats(store.get('body')), expected);
});

test('기록을 지운 뒤 이번 주·이번 달·누적·목표·배지와 인증 순번에서 같은 한 건이 빠진다', t => {
  const runs = [runAt(23, { applied: true }), runAt(24, { applied: true }), runAt(25, { applied: true })];
  seed(t, runs, { badges: { earned: { 'badge-km-50': { at: joinedAt } }, revealed: ['badge-km-50'] } });
  const goals = makeGoals(store, makeWallet(store));
  goals.setTarget({ type: 'days', n: 3 }, now);
  assert.equal(goals.status(runs, now).met, true);
  deleteRun(store, runs[1].id, now);
  const visible = store.get('runs');
  const week = weekOf(now, visible);
  assert.equal(week.reduce((sum, day) => sum + day.meters, 0), 10_000);
  assert.deepEqual(weekStamps(visible, now), [true, false, true, false, false, false, false]);
  assert.deepEqual(runTotals(visible, now), { monthDistance: 10_000, monthCount: 2, totalDistance: 10_000, totalSeconds: 3600 });
  assert.deepEqual(weekStats(visible, '2026-11-23'), { days: 2, minutes: 60 });
  assert.equal(goals.status(visible, now).days, weekStamps(visible, now).filter(Boolean).length);
  assert.equal(goals.status(visible, now).met, true);
  assert.equal(evaluate(store).find(badge => badge.id === 'badge-km-50').now, 10);
  assert.ok(store.get('badges').earned['badge-km-50']);
  assert.deepEqual(orderedShareRuns(visible).map(run => run.id), [runs[0].id, runs[2].id]);
  assert.equal(runOrdinal(visible, runs[2].id, joinedAt), 2);
  assert.equal(weekNth(visible, runs[2]), 2);

  const settledAt = new Date('2026-12-01T00:00:00+09:00');
  assert.equal(goals.settle(visible, settledAt), 1);
  assert.equal(goals.settle(visible, settledAt), 0);
  const achieved = goals.read();
  assert.equal(achieved.achieved, 1);
  assert.deepEqual(achieved.pending, [{ no: 1, grade: 1 }]);
  deleteRun(store, runs[0].id, settledAt);
  assert.deepEqual(goals.read(), achieved);
});

test('받았던 날의 기록을 지워도 같은 주에 네 번째 선물이 나오지 않는다', t => {
  const runs = [23, 24, 25, 26].map(day => runAt(day, { applied: true }));
  seed(t, runs);
  assert.equal(grantGifts(store, engine, { now }).length, 3);
  const rewards = store.get('gifts');
  deleteRun(store, runs[0].id, now);
  assert.deepEqual(grantGifts(store, engine, { now }), []);
  assert.deepEqual(store.get('gifts'), rewards);
});

test('가입 전 기록은 개인 기준과 다섯 능력치를 유지하고 목록에서 빠진다. 견본은 다시 열 수 있다', t => {
  const past = {
    ...toRun(watch('before-join', 22)), past: true, place: '출발 장소',
    route: [0, 1, 2, 3].map(i => ({ lat: 37.5 + i * 0.02, lon: 127, t: i * 600, hr: 155 })),
    zones: [0, 0, 0, 0, 30], climbM: 100,
  };
  const applied = runAt(23, { applied: true });
  const sample = { ...runAt(24), id: 'sample-do-it', source: 'sample' };
  seed(t, [past, applied, sample]);
  rebuildStoredBody(store, engine, now);
  const stats = engine.displayStats(store.get('body'));
  const baseline = baselineOf(store, engine, now);
  assert.equal(baseline.count, 1);
  assert.notDeepEqual(engine.displayStats(rebuildFromRuns(engine, [applied], store.get('profile'), now)), stats);

  let confirmation;
  confirmRunDeletion({ store, ui: {
    h: (_tag, _attrs, message) => message,
    sheet: options => { confirmation = options; return () => {}; },
  } }, past.id, () => {});
  assert.ok(confirmation.body.includes(RUN_DELETE.keepRewards));
  assert.doesNotMatch(confirmation.body.join(' '), /기준이 바뀌|능력치도 다시 계산/);

  assert.equal(deleteRun(store, past.id, now), true);
  assert.deepEqual(store.get('runs'), [applied, sample]);
  assert.deepEqual(orderedShareRuns(store.get('runs')).map(run => run.id), [applied.id]);
  const [marker] = store.get('deletedRuns');
  assert.equal(marker.past, true);
  assert.equal(marker.pace.v, 2);
  assert.ok(marker.pace.d);
  for (const key of ['applied', 'route', 'place', 'avgHeartRate', 'zones', 'climbM']) {
    assert.ok(!Object.hasOwn(marker, key), key);
  }
  const backup = readBackup(JSON.stringify(makeBackup(store, { now, includeRoute: true })));
  store.clearAll();
  restoreBackup(store, engine, backup, { now });
  assert.deepEqual(baselineOf(store, engine, now), baseline);
  assert.deepEqual(engine.displayStats(store.get('body')), stats);
  assert.equal(mergeRuns(store, [watch('before-join', 22)], { now }).added, 0);
  assert.equal(deleteRun(store, sample.id, now), true);
  assert.equal(store.get('deletedRuns').length, 1);
  assert.equal(addRunOnce(store, sample).added, true);
});

test('합쳐진 헬스 커넥트 원본 id와 뒤늦게 읽힌 경로가 삭제한 기록을 되살리지 않는다', t => {
  const original = watch('from-watch');
  const run = { ...toRun(original), applied: true, mergedFrom: [{ id: 'health-from-phone' }] };
  seed(t, [run], { mergedRuns: [{ id: 'health-from-other', into: 'health-from-phone' }] });
  deleteRun(store, run.id, now);
  const routePoints = Array.from({ length: 40 }, (_, i) => ({
    lat: 37 + i * 0.00003, lon: 127, ts: Date.parse(original.startedAt) + i * 2000, acc: 6,
  }));
  assert.ok(toRun({ ...original, routePoints }).route?.length);
  const result = mergeRuns(store, [
    { ...original, routePoints },
    watch('from-phone', 25),
    watch('from-other', 26),
  ], { now });
  assert.equal(result.skipped, 3);
  assert.equal(result.updated, 0);
  assert.deepEqual(store.get('runs'), []);
  assert.deepEqual(store.get('wallet').runRewardIds.sort(), ['health-from-other', 'health-from-phone', 'health-from-watch']);
});

test('경로 포함 여부와 관계없이 백업에서 삭제 표시, 중복 차단, 성장과 보상이 돌아온다', t => {
  const item = watch('pending-backup', 25);
  const run = { ...buildRun(file()), applied: true };
  seed(t, [run, toRun(item)], { wallet: { sweat: 36, runRewardIds: [run.id] } });
  rebuildStoredBody(store, engine, now);
  const stats = engine.displayStats(store.get('body'));
  deleteRun(store, run.id, now);
  deleteRun(store, toRun(item).id, now);
  const marker = store.get('deletedRuns');
  for (const includeRoute of [false, true]) {
    const backup = readBackup(JSON.stringify(makeBackup(store, { now, includeRoute })));
    store.clearAll();
    restoreBackup(store, engine, backup, { now });
    assert.deepEqual(store.get('runs'), []);
    assert.deepEqual(store.get('deletedRuns'), marker);
    assert.deepEqual(engine.displayStats(store.get('body')), stats);
    assert.equal(makeWallet(store).total(), 36);
    assert.equal(mergeRuns(store, [item], { now }).added, 0);
    assert.equal(addRunOnce(store, buildRun(file())).deleted, true);
  }
});

test('권한 안내는 직접 기록과 워치 가져오기에 필요한 권한과 안드로이드 기록 알림을 설명한다', () => {
  assert.match(PERMISSIONS.locationNeeded, /직접 기록하려면 위치가 필요.*워치 기록만 가져오면 없어도/);
  assert.ok(LOCATION.notice.includes(PERMISSIONS.locationNeeded));
  assert.match(PERMISSIONS.healthNeeded, /워치 기록을 가져올 때 필요/);
  assert.ok(health('헬스 커넥트').notice.includes(PERMISSIONS.healthNeeded));
  assert.match(PERMISSIONS.notifications[1], /안드로이드.*기록하는 동안.*시간과 거리.*기록을 끝내면/);
  assert.match(PERMISSIONS.keepUsing, /선택 권한을 거부해도 앱을 계속/);
});
