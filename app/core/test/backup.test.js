import assert from 'node:assert/strict';
import { growthReplayOf } from '../run-growth-replay.js';
import { test } from 'node:test';
import * as engine from '../../../engine/index.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { grantGifts } from '../gift-grant.js';
import { markSeen } from '../gifts.js';
import { rebuildFromRuns, rebuildStoredBody } from '../growth-profile.js';
import { STORE_VERSION } from '../migrate.js';
import { EMPTY_STATE } from '../sample.js';
import { store } from '../store.js';

const now = new Date('2026-11-20T12:00:00+09:00');
const joinedAt = '2026-11-19T07:00:00+09:00';
const run = {
  id: 'morning', startedAt: '2026-11-20T07:00:00+09:00',
  durationSec: 1800, distanceM: 5000, source: 'gps', activity: 'run', applied: true,
  route: [{ lat: 37.5, lon: 127, t: 0 }, { lat: 37.545, lon: 127, t: 1800 }],
};
const untimedRun = {
  ...run, id: 'untimed', source: 'gpx', durationSec: null, applied: false,
  route: run.route.map(point => ({ ...point, t: null })),
};
const dump = () => Object.fromEntries(store.keys().map(key => [key, store.get(key)]));
const load = data => {
  store.clearAll();
  for (const [key, value] of Object.entries(data)) store.set(key, value);
};

function withStorage(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  const backend = {
    writes: 0,
    heads: 0,
    failWrites: false,
    get length() { return values.size; },
    key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (this.failWrites) throw new Error('quota exceeded');
      this.writes++;
      if (key === 'runee.v2.head') this.heads++;   // 저장 칸을 나눈 뒤(2026-12-13) 확정은 목차 쓰기 한 번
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

function runnerState() {
  return {
    ...EMPTY_STATE,
    app: { ...EMPTY_STATE.app, onboarded: true },
    character: { id: 'me', name: '새벽바람', stage: 1, equipped: {} },
    profile: { joinedAt, userId: 'runner-one' },
    runs: [run, untimedRun],
    gifts: { since: joinedAt, entries: [] },
    badges: { earned: { first: joinedAt }, revealed: ['first'] },
    contestLog: [{ id: 'race-1', endedAt: joinedAt }],
    wallet: { ...EMPTY_STATE.wallet, sweat: 23 },
    skins: { frame: 'none', theme: 'default' },
    scenes: { morning: { id: 'first' } },
  };
}

for (const includeRoute of [true, false]) {
  test(`백업 왕복: 경로 ${includeRoute ? '포함' : '제외'}, 모든 키 교체`, t => {
    const backend = withStorage(t);
    load(runnerState());
    rebuildStoredBody(store, engine, now);
    const original = dump();
    const options = includeRoute ? { includeRoute, now } : { now };
    const backup = readBackup(JSON.stringify(makeBackup(store, options)));
    assert.equal(backup.storeVersion, STORE_VERSION);
    assert.equal(backup.createdAt, now.toISOString());
    assert.equal(backup.appVersion, 'v0');
    assert.deepEqual(store.get('runs'), original.runs);
    load({ ...EMPTY_STATE, onboardingDraft: { stepId: 'name' }, dev: { petsPhase2: true } });
    const heads = backend.heads;
    restoreBackup(store, engine, backup, { now });
    assert.equal(backend.heads - heads, 1);   // 한 번에 확정(바뀐 칸들을 쓰고 목차를 한 번 바꾼다)
    if (includeRoute) {
      assert.deepEqual(dump(), original);
    } else {
      const runs = original.runs.map(record => ({ ...record, route: null,
        ...(record.durationSec && { pace: growthReplayOf(record).pace }) }));
      const body = rebuildFromRuns(engine, runs, original.profile, now);
      assert.deepEqual(dump(), { ...original, runs, body });
    }
  });
}

test('1판 백업을 옮기고 옛 몸을 기록으로 다시 만든다', t => {
  withStorage(t);
  load({ ...runnerState(), app: { onboarded: true }, body: { condition: 62 }, gifts: null });
  const backup = readBackup(JSON.stringify(makeBackup(store, { now })));
  assert.equal(backup.storeVersion, 1);
  load(EMPTY_STATE);
  restoreBackup(store, engine, backup, { now });
  assert.equal(store.get('app').storeVersion, STORE_VERSION);
  assert.deepEqual(store.get('body'), rebuildFromRuns(engine, store.get('runs'), store.get('profile'), now));
  assert.deepEqual(store.get('gifts'), { since: now.toISOString(), entries: [] });
});

test('더 새 판, 깨진 파일, 다른 JSON, 잘못된 기록을 거절한다', t => {
  withStorage(t);
  load(runnerState());
  const before = dump();
  const backup = makeBackup(store, { now });
  const newer = { ...backup, storeVersion: STORE_VERSION + 1 };
  assert.throws(() => readBackup(JSON.stringify(newer)), /더 새로운 버전의 앱에서 만든 백업이에요/);
  assert.throws(() => restoreBackup(store, engine, newer, { now }), /더 새로운 버전의 앱에서 만든 백업이에요/);
  for (const json of ['{', '[]', '{"runs":[]}', JSON.stringify({
    ...backup, data: { ...backup.data, runs: [null] },
  })]) {
    assert.throws(() => readBackup(json), /읽지 못했어요/);
    assert.deepEqual(dump(), before);
  }
});

test('몸 계산 또는 저장이 중단되면 기존 자료와 구독 상태는 그대로다', t => {
  const backend = withStorage(t);
  load(runnerState());
  const backup = makeBackup(store, { now });
  load({ ...EMPTY_STATE, onboardingDraft: { stepId: 'name' } });
  const before = dump();
  let notifications = 0;
  t.after(store.subscribe('*', () => notifications++));
  const brokenEngine = { ...engine, rebuildBody() { throw new Error('rebuild error'); } };
  assert.throws(() => restoreBackup(store, brokenEngine, backup, { now }), /rebuild error/);
  assert.deepEqual(dump(), before);
  backend.failWrites = true;
  assert.throws(() => restoreBackup(store, engine, backup, { now }), /quota exceeded/);
  assert.deepEqual(dump(), before);
  assert.equal(notifications, 0);
});

test('복원한 선물 원장을 보고 같은 날 선물을 다시 주지 않는다', t => {
  withStorage(t);
  load(runnerState());
  const entries = store.transaction(draft => grantGifts(draft, engine, { now }));
  assert.equal(entries.length, 1);
  markSeen(store, entries);
  const backup = readBackup(JSON.stringify(makeBackup(store, { now })));
  load(EMPTY_STATE);
  restoreBackup(store, engine, backup, { now });
  assert.deepEqual(store.get('gifts'), backup.data.gifts);
  assert.deepEqual(store.get('wallet'), backup.data.wallet);
  assert.deepEqual(store.transaction(draft => grantGifts(draft, engine, { now })), []);
  assert.deepEqual(store.get('gifts'), backup.data.gifts);
  assert.deepEqual(store.get('wallet'), backup.data.wallet);
});

test('새 모습 그림 자동 받기 끄기(settings.bodyPackAuto)는 백업·복원에 함께 들어간다', t => {
  withStorage(t);
  load({ ...runnerState(), settings: { bodyPackAuto: false, sound: true } });
  rebuildStoredBody(store, engine, now);
  const backup = readBackup(JSON.stringify(makeBackup(store, { now })));
  load(EMPTY_STATE);
  restoreBackup(store, engine, backup, { now });
  assert.equal(store.get('settings').bodyPackAuto, false);
  assert.equal(store.get('settings').sound, true);
});
