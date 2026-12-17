import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { BackupError, makeBackup, readBackup, restoreBackup } from '../backup.js';
import { displayRunTiming } from '../fast-baseline.js';
import { mergeRuns } from '../health-import.js';
import { bodyInputKey, rebuildStoredBody } from '../growth-profile.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { growthRun } from '../run-growth-replay.js';
import { runTotals, weekStamps } from '../record-summary.js';
import { make as makeGoals, weekStats } from '../goals.js';
import { myRecords } from '../long-goals.js';
import { stampDays } from '../milestones.js';
import { totalKm } from '../badges.js';
import { deleteRun } from '../run-delete.js';
import * as labels from '../labels.js';
import { mount } from '../../screens/records.js';
import { ranRecently } from '../../game/lib/data.js';
import { runDisplayDistanceM } from '../../run/lib/auto-pause.js';
import { monthForRun, shareWeek } from '../../run/lib/share-history.js';
import { numberText, formatDistance } from '../../run/lib/share-templates.js';

const now = new Date('2026-12-12T11:00:00Z');
const watch = { platformId: 'late', startedAt: '2026-12-12T10:00:00Z', durationSec: 1200, distanceM: 4400, recordingMethod: 'active' };
const notice = '기록이 바뀌었어요. 받은 성장은 그대로예요.';
const noop = () => {};

function withRoute(item = watch, runningSec = 1000) {
  const routePoints = [];
  for (let t = 0; t <= item.durationSec; t += 5) {
    const meters = Math.min(t, runningSec) * 3 + Math.max(0, t - runningSec) * 7;
    routePoints.push({ lat: 37 + meters / 111195.0802335, lon: 127, ts: Date.parse(item.startedAt) + t * 1000, acc: 5 });
  }
  return { ...item, routePoints };
}

function account(item = watch, apply = true) {
  const joinedAt = '2026-12-07T01:00:00Z';
  const data = { app: { onboarded: true, storeVersion: STORE_VERSION }, runs: [], profile: { joinedAt, userId: 'runner' },
    character: { name: '새벽', stage: 1 }, gifts: { since: joinedAt, entries: [] } };
  const store = {
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set(key, value) { if (value === undefined) delete data[key]; else data[key] = structuredClone(value); },
    transaction(fn) { return fn(this); }, keys: () => Object.keys(data), subscribe: () => noop,
  };
  const { ids } = mergeRuns(store, [item], { now });
  if (apply) assert.ok(applyRunToStore(store, engine, ids[0], { now })?.sweat > 0);
  return store;
}

const saved = store => store.get('runs')[0];
const rewards = store => ['body', 'character', 'wallet', 'gifts', 'history', 'inventory', 'badges', 'goals'].map(k => store.get(k));

// 내 기록 목록에서 실제로 첫 줄을 눌러 상세 창의 문구를 읽는다.
function screen(store) {
  let detail, row;
  function h(tag, attrs, ...kids) {
    const node = { dataset: {}, setAttribute: noop, closest: () => ({ addEventListener: noop }),
      replaceChildren(...items) { this.kids = items.flat().filter(x => x != null && x !== false); } };
    node.replaceChildren(...kids);
    if (attrs?.class === 'records-row-action') row = { node, click: attrs.onclick };
    return node;
  }
  const texts = node => node.kids ? node.kids.flatMap(texts) : [node];
  const ui = { h, loadCss: noop, icon: noop, badge: noop, header: noop, note: noop, button: () => h('button'),
    sheet(options) { detail = options.body; return noop; } };
  const root = h('main');
  const view = mount(root, { store, labels, ui, memo: { get: () => 'runs' } });
  row.click({ currentTarget: row.node });
  view.unmount();
  assert.ok(!texts(root).includes(notice));
  return { row: texts(row.node), detail: texts(detail) };
}

test('㉳ 반영 뒤 차량 구간을 빼면 상세·목록·이번 달·누적·인증이 같고 받은 보상은 그대로다', t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const store = account();
  const before = rewards(store);
  assert.ok(store.get('gifts').entries.length);
  assert.deepEqual(mergeRuns(store, [withRoute()]).ids, []);
  const run = saved(store);
  const totals = runTotals([run], now);
  assert.equal(Math.round(totals.totalDistance), 3000);
  assert.equal(runDisplayDistanceM(run, displayRunTiming(run, store)), totals.totalDistance);
  assert.equal(totals.monthDistance, run.distanceM);
  assert.equal(totals.totalSeconds, 1000);
  assert.deepEqual(run.fastSegments, [{ from: 1000, to: 1200 }]);
  const { row, detail } = screen(store);
  const line = row.find(s => s.startsWith(labels.km(totals.totalDistance) + ' · '));
  assert.ok(line && detail.includes(line));
  assert.deepEqual(detail.filter(s => s === notice), [notice]);
  assert.equal(numberText({ run }).distance, formatDistance(totals.totalDistance));
  assert.equal(monthForRun(store, run).meters, totals.totalDistance);
  assert.equal(myRecords([run]).longestKm, 3);
  assert.deepEqual(rewards(store), before);
  assert.equal(mergeRuns(store, [withRoute()]).updated, 0);
  assert.deepEqual(saved(store), run);
});

test('㉳ 엔진 판 변경·저장판 옮기기·두 백업 복원·삭제 뒤에도 경로 없는 첫 입력으로 몸을 센다', () => {
  const store = account();
  const body = store.get('body'), stage = store.get('character').stage;
  const key = bodyInputKey(store, engine, now);
  mergeRuns(store, [withRoute()]);
  assert.equal(bodyInputKey(store, engine, now), key);
  store.set('character', { ...store.get('character'), stageEngine: 'old' });
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), body);
  assert.equal(store.get('character').stage, stage);
  for (const includeRoute of [false, true]) {
    const backup = readBackup(JSON.stringify(makeBackup(store, { includeRoute, now })));
    const run = backup.data.runs[0];
    assert.equal(Boolean(run.route), includeRoute);
    assert.equal(run.pace, undefined);
    if (!includeRoute) assert.doesNotMatch(JSON.stringify(run), /"(lat|lon)"/);
    const restored = account(watch, false);
    restoreBackup(restored, engine, backup, { now });
    assert.deepEqual(restored.get('body'), body);
    assert.equal(restored.get('character').stage, stage);
    assert.equal(Math.round(saved(restored).distanceM), 3000);
    assert.ok(screen(restored).detail.includes(notice));
    mergeRuns(restored, [withRoute()]);
    restored.set('app', { ...restored.get('app'), storeVersion: STORE_VERSION - 1 });
    assert.ok(migrate(restored, engine, { now }));
    assert.deepEqual(restored.get('body'), body);
    deleteRun(restored, run.id, now);
    rebuildStoredBody(restored, engine, now);
    assert.deepEqual(restored.get('body'), body);
  }
});

test('㉳ 반영 전 경로 보충은 처음부터 경로가 있던 기록과 같다', () => {
  const store = account(watch, false);
  mergeRuns(store, [withRoute()]);
  assert.deepEqual(saved(store), saved(account(withRoute(), false)));
  assert.ok(!screen(store).detail.includes(notice));
});

test('㉳ 처음부터 경로가 있거나 끝내 없으면 기록과 안내가 바뀌지 않는다', () => {
  for (const item of [watch, withRoute()]) {
    const store = account(item);
    const run = saved(store);
    assert.equal(mergeRuns(store, [item]).updated, 0);
    assert.deepEqual(saved(store), run);
    assert.ok(!screen(store).detail.includes(notice));
  }
});

test('㉳ 합계가 같아도 뒤늦게 붙은 경로는 성장에 쓰지 않고 안내를 생략한다', () => {
  const item = { ...watch, distanceM: 3600 };
  const store = account(item);
  mergeRuns(store, [withRoute(item, 1200)]);
  assert.ok(saved(store).route.length);
  assert.ok(!screen(store).detail.includes(notice));
  assert.ok(growthRun(saved(store)).route === null);
});

test('㉳ 표시 시간이 10분 아래로 줄어도 도장·주간 목표·배지는 첫 값으로 센다', () => {
  const item = { ...watch, durationSec: 700, distanceM: 2900 };
  const store = account(item);
  const streak = shareWeek(store, now).streak;
  mergeRuns(store, [withRoute(item, 500)]);
  const runs = store.get('runs');
  assert.equal(runs[0].durationSec, 500);
  assert.equal(weekStamps(runs, now).filter(Boolean).length, 1);
  assert.equal(stampDays(runs), 1);
  assert.equal(ranRecently({ store, engine }, now.toISOString()), true);
  assert.equal(shareWeek(store, now).streak, streak);
  assert.deepEqual(weekStats(runs, '2026-12-07'), { days: 1, minutes: 11 });
  assert.equal(totalKm(runs), 2.9);
});

test('㉳ 경로를 받은 뒤 끝난 주를 정산해도 처음 채운 60분은 한 번만 인정한다', () => {
  const store = account();
  const goals = makeGoals(store);
  goals.setTarget({ type: 'minutes', n: 60 }, now);
  const other = { ...saved(store), id: 'other', startedAt: '2026-12-11T10:00:00Z', durationSec: 2400, distanceM: 6500 };
  store.set('runs', [saved(store), other]);
  mergeRuns(store, [withRoute()]);
  const runs = store.get('runs');
  const after = new Date('2026-12-15T10:00:00Z');
  assert.equal(goals.status(runs, now).minutes, 60);
  assert.equal(goals.settle(runs, after), 1);
  assert.equal(goals.settle(runs, after), 0);
});

test('㉳ 처음부터 길이 있던 워치의 기본 백업에 길을 다시 채워도 원래 구간을 쓴다', () => {
  const store = account(withRoute());
  const body = store.get('body');
  const backup = makeBackup(store, { now });
  assert.equal(backup.data.runs[0].pace.v, 2);
  restoreBackup(store, engine, backup, { now });
  mergeRuns(store, [withRoute()]);
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), body);
  assert.ok(!screen(store).detail.includes(notice));
});

test('㉳ 1m 미만 차이는 알리지 않고 시간만 바뀌면 알린다', () => {
  const item = { ...watch, distanceM: 3600 };
  for (const [distanceM, durationSec, changed] of [[3599.5, 1200, false], [3600, 1201, true]]) {
    const store = account(item);
    store.set('runs', [{ ...saved(store), distanceM, durationSec }]);
    mergeRuns(store, [withRoute(item, 1200)]);
    assert.equal(screen(store).detail.includes(notice), changed);
  }
});

test('㉳ 백업의 첫 성장 입력에는 거리와 시간만 허용한다', () => {
  const store = account();
  mergeRuns(store, [withRoute()]);
  const backup = makeBackup(store, { now });
  const first = backup.data.runs[0].growthBeforeRoute;
  assert.deepEqual(first, { distanceM: 4400, durationSec: 1200 });
  for (const bad of [{ ...first, lat: 37 }, { ...first, durationSec: null }, { ...first, distanceM: -1 }]) {
    backup.data.runs[0].growthBeforeRoute = bad;
    assert.throws(() => readBackup(JSON.stringify(backup)), BackupError);
  }
});
