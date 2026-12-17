// 저장 칸 나누기와 옛 형식 옮기기(2026-12-13, briefs/개발-오래쓴사람-속도.md)
import assert from 'node:assert/strict';
import { readRun, summaryValues } from '../../../engine/lib/runs.js';
import { growthReplayOf, growthRun } from '../run-growth-replay.js';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { clearGrowthCache } from '../../../engine/lib/growth.js';
import { store, STORAGE_LIMIT_CHARS } from '../store.js';
import { nextRun, oldHealthRuns, oldPaceSlots } from './legacy-pace.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { rebuildFromRuns, rebuildStoredBody, runsKey } from '../growth-profile.js';
import { deleteRun } from '../run-delete.js';
import { consolidateStore } from '../run-merge.js';
import { EMPTY_STATE } from '../sample.js';

/** 쓰기를 세고, 정한 번째 쓰기부터 실패시킬 수 있는 가짜 localStorage */
function withStorage(t, init = {}) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map(Object.entries(init));
  const backend = {
    values, log: [], peak: 0, failAfter: Infinity, limit: Infinity,
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.log.length >= this.failAfter) { const e = new Error('quota exceeded'); e.name = 'QuotaExceededError'; throw e; }
      const used = [...values].reduce((n, [k, v]) => n + (k === key ? 0 : k.length + v.length), 0);
      const needed = used + key.length + String(value).length;
      this.peak = Math.max(this.peak, needed);
      if (needed > this.limit) { const e = new Error('quota exceeded'); e.name = 'QuotaExceededError'; throw e; }
      this.log.push(key);
      values.set(key, String(value));
    },
    removeItem: key => values.delete(key),
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: backend });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return backend;
}

const route = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ lat: 37.5 + i * 0.0003, lon: 127 + i * 0.0002, t: i * 30, ...(i % 3 === 0 && { ele: 20 + i }), ...extra }));
const run = (day, month = '03', more = {}) => ({ id: `r-${month}-${day}`, startedAt: `2027-${month}-${String(day).padStart(2, '0')}T07:00:00+09:00`,
  durationSec: 1800, distanceM: 5000, source: 'health', applied: true, route: route(8 + day), ...more });
const slotNames = backend => [...backend.values.keys()].filter(k => k.startsWith('runee.v2.')).sort();
const keySlot = (backend, key) => [...backend.values.keys()].find(k => k.startsWith(`runee.v2.k.${key}~`));

test('칸 나누기: 달린 길은 달마다 따로, 작은 값을 고치면 큰 칸은 다시 쓰지 않는다', t => {
  const backend = withStorage(t);
  const runs = [run(1), run(2), run(5, '04'), { ...run(6, '04'), route: null }];
  store.set('runs', runs);
  store.set('wallet', { sweat: 5 });
  const head = JSON.parse(backend.values.get('runee.v2.head'));
  assert.deepEqual(Object.keys(head.routes).sort(), ['2027-03', '2027-04']);
  assert.doesNotMatch(backend.values.get(keySlot(backend, 'runs')), /"lat"/, '기록 칸에는 길이 없다');
  assert.deepEqual(store.get('runs'), runs, '읽으면 처음 넣은 값과 같다(순서·이름표까지)');
  assert.equal(JSON.stringify(store.get('runs')), JSON.stringify(runs));
  // 작은 값 고치기: 지갑 칸과 목차만 쓴다
  backend.log.length = 0;
  store.update('wallet', w => ({ ...w, sweat: 6 }));
  assert.deepEqual(backend.log.map(k => k.replace(/~.*/, '')), ['runee.v2.k.wallet', 'runee.v2.head']);
  // 기록 하나 더하기(5월): 기록 칸·5월 길 칸·목차만. 3·4월 길 칸은 그대로
  backend.log.length = 0;
  const before = store.get('runs');
  store.set('runs', [...before, run(3, '05')]);
  assert.deepEqual(backend.log.map(k => k.replace(/~.*/, '')), ['runee.v2.k.runs', 'runee.v2.r.2027-05', 'runee.v2.head']);
  // 옛 칸은 지워지고 목차가 가리키는 칸만 남는다
  const live = JSON.parse(backend.values.get('runee.v2.head'));
  assert.equal(slotNames(backend).length, 1 + Object.keys(live.keys).length + Object.keys(live.routes).length);
});

test('칸 나누기: 받은 값은 고쳐도 저장값이 그대로, 길은 얼린 같은 배열을 함께 쓴다', t => {
  withStorage(t);
  const input = [run(1)];
  store.set('runs', input);
  input[0].route[0].lat = 0;   // 넣은 쪽이 나중에 고쳐도
  input[0].distanceM = 1;
  const a = store.get('runs');
  assert.equal(a[0].route[0].lat, 37.5);
  assert.equal(a[0].distanceM, 5000);
  a[0].distanceM = 2;           // 받은 쪽이 고쳐도
  assert.equal(store.get('runs')[0].distanceM, 5000);
  assert.ok(Object.isFrozen(a[0].route) && Object.isFrozen(a[0].route[0]));
  assert.throws(() => { 'use strict'; a[0].route.push({}); }, TypeError);
  assert.equal(store.get('runs')[0].route, a[0].route, '다시 읽어도 같은 길 배열');
  // 길 배열을 그대로 둔 채 다시 저장하면 길 칸을 다시 쓰지 않는다
  const backend = globalThis.localStorage;
  backend.log.length = 0;
  store.set('runs', a.map(r => ({ ...r, applied: false })));
  assert.deepEqual(backend.log.map(k => k.replace(/~.*/, '')), ['runee.v2.k.runs', 'runee.v2.head']);
});

test('칸 나누기: 점마다 이름표가 달라도(높이·끊김 표시·undefined 값) 그대로 되돌린다', t => {
  withStorage(t);
  const odd = [{ lat: 1, lon: 2, t: 0 }, { lat: 1.5, lon: 2.5, t: 10, ele: 3, segBreak: true }, { t: 20, lon: 3, lat: 2, skip: undefined }, { lat: 2.5, lon: 3.5, t: null, nested: { a: [1, 2] } }];
  const runs = [{ ...run(1), route: odd }, { ...run(2), id: 'same' }, { ...run(3), id: 'same' }];   // 같은 id가 둘이면 길을 기록 안에 둔다
  store.set('runs', runs);
  assert.equal(JSON.stringify(store.get('runs')), JSON.stringify(runs));
});

test('칸 나누기: 쓰다가 저장 공간이 모자라면 앞 자료가 그대로이고, 새 칸은 남지 않고, 알린다', t => {
  const backend = withStorage(t);
  const events = [];
  globalThis.dispatchEvent = e => events.push(e.type);
  t.after(() => { delete globalThis.dispatchEvent; });
  store.set('runs', [run(1)]);
  store.set('wallet', { sweat: 1 });
  const slots = slotNames(backend);
  backend.failAfter = backend.log.length + 1;   // 기록 칸은 쓰고, 다음 칸(길 칸)에서 실패
  assert.throws(() => store.transaction(d => { d.set('runs', [...d.get('runs'), run(2, '06')]); d.set('wallet', { sweat: 9 }); }), /quota/);
  assert.ok(events.includes('runee:storage-full'));
  backend.failAfter = Infinity;
  assert.deepEqual(slotNames(backend), slots, '새로 쓴 칸은 지웠다');
  assert.equal(store.get('runs').length, 1);
  assert.equal(store.get('wallet').sweat, 1);
});

test('칸 나누기: 목차가 가리키지 않는 칸(꺼지기 전에 쓴 찌꺼기)은 다음에 열 때 지운다', t => {
  const backend = withStorage(t);
  store.set('settings', { sound: true });
  backend.values.set('runee.v2.k.settings~old', '{"sound":false}');
  backend.values.set('runee.v2.r.2027-01~zzz', '{}');
  withStorage(t, Object.fromEntries(backend.values));   // 앱을 다시 연 것과 같다(다른 저장소)
  assert.deepEqual(store.get('settings'), { sound: true });
  assert.deepEqual(slotNames(globalThis.localStorage).filter(k => /old|zzz/.test(k)), []);
});

// ───── 옛 형식 옮기기 ─────
const legacyState = () => ({
  app: { onboarded: true, storeVersion: 4 },
  character: { id: 'me', name: '옛러너', stage: 2, equipped: {} },
  runs: [run(1), run(9, '04'), { ...run(10, '04'), route: null }, { id: 'p1', startedAt: '2027-02-01T07:00:00+09:00', durationSec: 1500, distanceM: 4000, past: true, route: [] }],
  wallet: { sweat: 33 },
  settings: { uiStyle: 'cozy' },
});
/** 옛 앱이 남긴 모양: 거의 모두 한 칸(__transaction), 몇 개는 따로(runee.v1.<키>), 한 칸에서 지운 키(빈 배열) */
function legacyStorage(state) {
  const { certs, ...rest } = { ...state, certs: [{ id: 'c1', runId: 'r-03-1' }] };
  return {
    'runee.v1.__transaction': JSON.stringify({ ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, [v]])), gone: [] }),
    'runee.v1.certs': JSON.stringify(certs),
    'runee.v1.gone': JSON.stringify({ old: true }),   // 한 칸의 지움 표시에 가려진 옛 값
    'runee.bodyKey': 'abc',                           // 저장소 밖 칸은 그대로
  };
}

test('옮기기: 옛 한 칸 저장을 열면 칸을 나눠 옮기고, 값이 같고, 옛 칸은 지운다', t => {
  const state = legacyState();
  const backend = withStorage(t, legacyStorage(state));
  assert.deepEqual(store.keys().sort(), [...Object.keys(state), 'certs'].sort());
  for (const [key, value] of Object.entries(state)) assert.equal(JSON.stringify(store.get(key)), JSON.stringify(value), key);
  assert.deepEqual(store.get('certs'), [{ id: 'c1', runId: 'r-03-1' }]);
  assert.equal(store.get('gone'), null, '지움 표시는 그대로 지운 값');
  assert.deepEqual([...backend.values.keys()].filter(k => k.startsWith('runee.v1.')), []);
  assert.equal(backend.values.get('runee.bodyKey'), 'abc');
  assert.equal(JSON.parse(backend.values.get('runee.v2.head')).legacy, undefined, '지울 목록도 치웠다');
  // 옮긴 뒤 다시 열어도 같다
  withStorage(t, Object.fromEntries(backend.values));
  for (const [key, value] of Object.entries(state)) assert.equal(JSON.stringify(store.get(key)), JSON.stringify(value), '다시 연 뒤 ' + key);
});

test('옮기기: 쓰다가 실패하면 옛 칸을 그대로 두고 옛 방식으로 계속 돈다', t => {
  const state = legacyState();
  const init = legacyStorage(state);
  const backend = withStorage(t, init);
  backend.failAfter = 2;   // 새 칸 두 개를 쓰고 실패
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => { console.warn = warn; });
  assert.equal(store.get('wallet').sweat, 33);
  assert.deepEqual([...backend.values.keys()].filter(k => k.startsWith('runee.v2.')), [], '새 칸은 남기지 않는다');
  assert.equal(backend.values.get('runee.v1.__transaction'), init['runee.v1.__transaction'], '옛 칸 그대로');
  backend.failAfter = Infinity;
  store.set('wallet', { sweat: 40 });   // 옛 방식으로 저장
  assert.equal(JSON.parse(backend.values.get('runee.v1.__transaction')).wallet[0].sweat, 40);
  assert.equal(JSON.stringify(store.get('runs')), JSON.stringify(state.runs));
  // 다음에 열 때(공간이 생겼으면) 옮긴다
  withStorage(t, Object.fromEntries(backend.values));
  assert.equal(store.get('wallet').sweat, 40);
  assert.ok(globalThis.localStorage.values.has('runee.v2.head'));
  assert.equal(globalThis.localStorage.values.has('runee.v1.__transaction'), false);
});

test('옮기기: 저장 공간이 빠듯해 새 칸을 다 못 쓰면 옛 형식으로 계속(기록을 잃지 않는다)', t => {
  const state = legacyState();
  const init = legacyStorage(state);
  const used = Object.entries(init).reduce((n, [k, v]) => n + k.length + v.length, 0);
  const backend = withStorage(t, init);
  backend.limit = used + 300;
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => { console.warn = warn; });
  assert.equal(JSON.stringify(store.get('runs')), JSON.stringify(state.runs));
  assert.equal(backend.values.has('runee.v2.head'), false);
});

test('옮기기: 읽지 못하는 옛 칸은 지우지 않고 남긴다', t => {
  const backend = withStorage(t, { 'runee.v1.app': JSON.stringify({ onboarded: false }), 'runee.v1.broken': '{not json' });
  assert.deepEqual(store.get('app'), { onboarded: false });
  assert.equal(backend.values.get('runee.v1.broken'), '{not json');
  assert.equal(backend.values.has('runee.v1.app'), false);
});

test('옮기기: 목차를 쓴 뒤 옛 칸을 지우기 전에 꺼졌으면, 다음에 열 때 마저 지운다', t => {
  const backend = withStorage(t);
  store.set('wallet', { sweat: 2 });
  const head = JSON.parse(backend.values.get('runee.v2.head'));
  backend.values.set('runee.v2.head', JSON.stringify({ ...head, legacy: ['runee.v1.__transaction'] }));
  backend.values.set('runee.v1.__transaction', JSON.stringify({ wallet: [{ sweat: 1 }] }));
  withStorage(t, Object.fromEntries(backend.values));
  assert.equal(store.get('wallet').sweat, 2);
  assert.equal(globalThis.localStorage.values.has('runee.v1.__transaction'), false);
  assert.equal(JSON.parse(globalThis.localStorage.values.get('runee.v2.head')).legacy, undefined);
});

test('자료 지우기(계정 삭제): 목차·칸·옛 칸·runee 칸을 모두 지운다', t => {
  const backend = withStorage(t, { ...legacyStorage(legacyState()), other: 'keep' });
  store.get('app');
  store.set('runs', [run(2)]);
  store.clearAll();
  assert.deepEqual([...backend.values.keys()], ['other']);
  assert.equal(store.get('runs'), null);
  assert.deepEqual(store.keys(), []);
});

test('백업: 옛 형식 저장에서 만든 백업 파일(경로 포함·제외)을 새 형식에 되살리면 같다', t => {
  const joinedAt = '2027-02-20T09:00:00+09:00';
  const state = { ...EMPTY_STATE, ...legacyState(), profile: { joinedAt }, gifts: { since: joinedAt, entries: [] } };
  withStorage(t, Object.fromEntries(Object.entries(state).map(([k, v]) => [`runee.v1.${k}`, JSON.stringify(v)])));
  const now = new Date('2027-04-20T12:00:00+09:00');
  rebuildStoredBody(store, engine, now);
  const original = Object.fromEntries(store.keys().map(key => [key, store.get(key)]));
  const withRoute = JSON.stringify(makeBackup(store, { includeRoute: true, now }));
  const noRoute = JSON.stringify(makeBackup(store, { now }));
  assert.match(withRoute, /"lat"/);
  assert.doesNotMatch(noRoute, /"lat"/, '경로를 빼면 백업에 길이 없다(전과 같음)');
  withStorage(t);
  restoreBackup(store, engine, readBackup(withRoute), { now });
  assert.equal(JSON.stringify(Object.fromEntries(store.keys().map(key => [key, store.get(key)]))), JSON.stringify(original));
  withStorage(t);
  restoreBackup(store, engine, readBackup(noRoute), { now });
  assert.deepEqual(store.get('runs'), original.runs.map(r => ({ ...r, route: null,
    ...(r.route?.length && { pace: growthReplayOf(r).pace }) })));
});

// ───── 기록 지우기·합치기 뒤 엔진의 쌓은 값 ─────
test('기록을 지우거나 합친 뒤의 몸은 쌓은 값 없이 처음부터 센 몸과 같다', t => {
  withStorage(t);
  const joinedAt = '2027-02-20T09:00:00+09:00';
  const now = new Date('2027-04-30T22:00:00+09:00');
  const runs = Array.from({ length: 24 }, (_, i) => run(1 + (i % 28), i < 12 ? '03' : '04', { id: `r${i}`, activity: 'run', distanceM: 4000 + i * 150 }));
  for (const [k, v] of Object.entries({ ...EMPTY_STATE, app: { ...EMPTY_STATE.app, onboarded: true }, character: { id: 'me', name: '러너', stage: 1, equipped: {} },
    profile: { joinedAt }, runs, gifts: { since: joinedAt, entries: [] } })) store.set(k, v);
  const fresh = () => { clearGrowthCache(); return rebuildFromRuns(engine, store.get('runs').concat(store.get('deletedRuns') ?? []), store.get('profile'), now); };
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), fresh());
  // 가운데 기록 지우기(성장 몫은 따로 남긴 값으로 계속 센다)
  rebuildStoredBody(store, engine, now);
  assert.equal(deleteRun(store, 'r7', now), true);
  rebuildStoredBody(store, engine, now);
  const afterDelete = store.get('body');
  clearGrowthCache();
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), afterDelete, '지운 뒤: 쌓은 값 = 처음부터');
  // 같은 달리기가 두 기기에서 들어와 겹친 기록을 합치기
  store.set('runs', [...store.get('runs'), { ...run(20, '04'), id: 'dup', startedAt: '2027-04-20T07:01:00+09:00', source: 'gpx', route: null, applied: true }]);
  rebuildStoredBody(store, engine, now);
  consolidateStore(store);
  rebuildStoredBody(store, engine, now);
  const afterMerge = store.get('body');
  clearGrowthCache();
  rebuildStoredBody(store, engine, now);
  assert.deepEqual(store.get('body'), afterMerge, '합친 뒤: 쌓은 값 = 처음부터');
});

test('옛 배열·v:1과 v:2는 같은 계산과 열쇠를 쓰고 중간 구간이 바뀌면 열쇠도 바뀐다', () => {
  const base = run(1, '03', { route: null });
  const pace = [[-0, 0], [0, 0], [500.125, 1200], [500.125, 0], [1800, 3800]];
  const old = { v: 1, td: ['-0', ...pace.flat().slice(1)] };
  const current = engine.growthRoute({ growthRoute: old });
  const expected = { ...base, growthRoute: current };
  for (const value of [pace, old, current]) {
    const restored = growthRun({ ...base, pace: value });
    assert.equal(restored.growthRoute.v, 2);
    assert.deepEqual(readRun(restored).edges, readRun(expected).edges);
    assert.deepEqual(engine.rebuildBody([restored]), engine.rebuildBody([expected]));
    assert.equal(runsKey([restored]), runsKey([expected]));
  }
  const original = { ...base, growthRoute: Object.freeze(old) };
  assert.equal(runsKey([original]), runsKey([expected]));
  assert.equal(runsKey([{ ...base, growthRoute: { t: current.t, v: 2, d: current.d } }]), runsKey([expected]));
  old.td[5]++;
  assert.notEqual(runsKey([original]), runsKey([expected]));
  assert.notEqual(runsKey([{ ...base, growthRoute: engine.growthRoute(original) }]), runsKey([expected]));
});

test('옛 구간 800건 뒤에 한 건을 더해도 500만 자 안에서 기록 본문과 목차만 쓴다', t => {
  const backend = withStorage(t, oldPaceSlots());
  backend.limit = STORAGE_LIMIT_CHARS;
  const before = store.usage().chars;
  const runs = store.get('runs');
  assert.equal(new Set(runs.map(r => r.pace.d)).size, 800);
  store.set('runs', [...runs, nextRun]);
  assert.deepEqual(backend.log, [keySlot(backend, 'runs'), 'runee.v2.head']);
  const body = keySlot(backend, 'runs');
  assert.ok(backend.peak <= before + body.length + backend.getItem(body).length + 2, '목차의 꼬리표 길이 차이만 허용');
  assert.ok(backend.peak <= STORAGE_LIMIT_CHARS);
  const reopened = withStorage(t, Object.fromEntries(backend.values));
  assert.equal(store.get('runs').length, 801);
  assert.deepEqual(store.get('runs').at(-1), nextRun);
  assert.deepEqual(store.get('runs')[0].pace, runs[0].pace);
  assert.equal(reopened.log.length, 0);
});

test('옛 한 칸 800건과 새 칸이 함께 안 들어가면 원본을 두고 제자리에서 801번째를 저장한다', t => {
  const key = 'runee.v1.__transaction';
  const raw = JSON.stringify({ runs: [oldHealthRuns()] });
  const backend = withStorage(t, { [key]: raw });
  backend.limit = STORAGE_LIMIT_CHARS;
  const runs = store.get('runs');
  assert.deepEqual(backend.log, []);
  assert.equal(backend.getItem(key), raw);
  store.transaction(draft => draft.set('runs', [...runs, nextRun]));
  assert.deepEqual(backend.log, [key]);
  assert.ok(backend.peak <= STORAGE_LIMIT_CHARS);
  const reopened = withStorage(t, Object.fromEntries(backend.values));
  reopened.limit = STORAGE_LIMIT_CHARS;
  const saved = store.get('runs');
  assert.equal(saved.length, 801);
  assert.deepEqual(saved.at(-1), nextRun);
  assert.deepEqual(summaryValues(saved[0].pace), runs[0].pace.flat());
  assert.ok(reopened.getItem('runee.v2.head'));
});

test('월별 옛 구간은 바뀐 달만 v:2로 쓰고 삭제 기록과 백업에도 v:2를 쓴다', t => {
  const base = run(1, '03', { route: null });
  const pairs = [[0, 0], [30.125, 60.12345678901234], [1800, 4900]];
  const old = { v: 1, td: pairs.flat() };
  const expected = engine.growthRoute({ growthRoute: old });
  const key = 'runee.v2.r.p.2027-03~old';
  for (const packed of [{ raw: pairs }, old]) {
    const backend = withStorage(t, {
      'runee.v2.head': JSON.stringify({ v: 2, keys: { runs: 'old' }, routes: { 'p.2027-03': 'old' } }),
      'runee.v2.k.runs~old': JSON.stringify([{ ...base, pace: '@p:2027-03:' + base.id }]),
      [key]: JSON.stringify({ [base.id]: packed }),
    });
    const [record] = store.get('runs');
    assert.deepEqual(growthRun(record).growthRoute, expected);
    store.set('runs', [record]);
    assert.deepEqual(JSON.parse(backend.getItem(key))[base.id], packed);
    assert.deepEqual(makeBackup(store).data.runs[0].pace, expected);
    store.set('runs', [record, run(2, '03', { route: null, pace: [[0, 0], [900, 2400]] })]);
    assert.equal(backend.getItem(key), null);
    const slot = slotNames(backend).find(name => name.startsWith('runee.v2.r.p.'));
    assert.deepEqual(JSON.parse(backend.getItem(slot))[base.id], expected);
    assert.ok(Object.isFrozen(store.get('runs')[0].pace));
    store.set('deletedRuns', [{ ...base, id: 'gone', deleted: true, deletedAt: base.startedAt, pace: old }]);
    const deleted = JSON.parse(backend.getItem(keySlot(backend, 'deletedRuns')));
    assert.deepEqual(deleted[0].pace, expected);
    assert.deepEqual(makeBackup(store).data.deletedRuns[0].pace, expected);
  }
});

test('v:1 백업과 옛 숫자 쌍을 복원하고 v:2로 다시 열어도 시각과 거리가 같다', t => {
  withStorage(t);
  const base = run(1, '03', { route: null });
  const old = { v: 1, td: ['-0', 0, 20.001, 44.44444444444444, 1800, 4900] };
  store.set('app', EMPTY_STATE.app);
  store.set('runs', [base]);
  const backup = makeBackup(store);
  for (const field of ['pace', 'growthRoute']) {
    backup.data.runs = [{ ...base, [field]: old }];
    restoreBackup(store, engine, readBackup(JSON.stringify(backup)));
    const summary = store.get('runs')[0][field];
    assert.equal(summary.v, 2);
    assert.deepEqual(summaryValues(summary), [-0, ...old.td.slice(1)]);
    const next = makeBackup(store, { includeRoute: true });
    assert.deepEqual(next.data.runs[0][field], summary);
    for (const bad of [{ v: 9 }, { ...summary, t: '!' }, { ...summary, d: 'AAAA' }]) {
      next.data.runs[0][field] = bad;
      assert.throws(() => readBackup(JSON.stringify(next)), /읽지 못했어요/);
    }
  }
  backup.data.runs = [{ ...base, pace: [[0, 0], [1800, 5000]] }];
  restoreBackup(store, engine, backup);
  assert.equal(store.get('runs')[0].pace.v, 2);
  assert.deepEqual(summaryValues(store.get('runs')[0].pace), [0, 0, 1800, 5000]);
});

test('백업에서 growthRoute만 되살린 서로 다른 GPX 두 건은 시작할 때 합치지 않는다', t => {
  withStorage(t);
  store.set('app', EMPTY_STATE.app);
  const backup = makeBackup(store);
  backup.data.runs = [3000, 4000].map((distanceM, i) => ({
    id: i ? 'b' : 'a', source: 'gpx', applied: true, route: null, startedAt: '2026-12-12T10:0' + i + ':00Z',
    durationSec: 1200, distanceM, growthRoute: { v: 1, td: [0, 0, 1200, distanceM] },
  }));
  restoreBackup(store, engine, readBackup(JSON.stringify(backup)));
  consolidateStore(store);
  assert.deepEqual(store.get('runs').map(r => [r.id, r.growthRoute.v]), [['a', 2], ['b', 2]]);
});
