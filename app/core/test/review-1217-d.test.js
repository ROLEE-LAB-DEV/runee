import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { fillWeeklyRunIds, grantGifts } from '../gift-grant.js';
import { make as goals } from '../goals.js';
import { rebuildFromRuns, rebuildStoredBody, stampDayList } from '../growth-profile.js';
import { consolidateStore } from '../run-merge.js';

const at = day => new Date(day + 'T21:00:00+09:00');
const first = '2026-12-07', second = '2026-12-14';
const paid = at('2026-12-15'), now = at('2026-12-18');
const run = (id, start, minutes = 10, extra) => ({
  id, startedAt: start + ':00+09:00', durationSec: minutes * 60, distanceM: minutes * 150, applied: true, ...extra,
});
const wed = run('wed', '2026-12-09T18:00'), mon = run('mon', second + 'T00:05'), tue = run('tue', '2026-12-15T18:00');
const walk = run('walk', '2026-12-13T23:50', 10, { activity: 'walk' });
const weekly = s => s.get('gifts').entries.filter(e => e.kind === 'weekly');
const weeks = s => weekly(s).map(e => e.key);
function account(runs = [], target = { type: 'days', n: 2 }, day = first) {
  const joinedAt = day + 'T09:00:00+09:00';
  const data = { app: { onboarded: true, storeVersion: 4 }, profile: { joinedAt, userId: 'runner' },
    runs, character: { name: '새벽', stage: 1 }, gifts: { since: joinedAt, entries: [] } };
  const s = {
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set(key, value) { if (value === undefined) delete data[key]; else data[key] = structuredClone(value); },
    keys: () => Object.keys(data),
    transaction(fn) { return fn(this); },
  };
  goals(s).setTarget(target, new Date(joinedAt));
  return s;
}
function apply(s, record, date = now) {
  s.set('runs', [...s.get('runs'), { ...record, applied: false, pending: true }]);
  const result = applyRunToStore(s, engine, record.id, { now: date });
  assert.ok(result && !result.pending);
  return result;
}
function restore(backup, date = now) {
  const s = account();
  restoreBackup(s, engine, readBackup(JSON.stringify(backup)), { now: date });
  return s;
}
function oldBackup() {
  const s = account([wed, mon, tue]);
  grantGifts(s, engine, { now: paid });
  assert.deepEqual(weeks(s), [second]);
  const b = makeBackup(s);
  delete b.data.gifts.entries.find(e => e.kind === 'weekly').runIds;
  return b;
}

for (const server of [false, true]) test('① 같은 작업의 반영과 지급 시각이 같다 · ' + (server ? '서버가 앞섬' : '폰'), () => {
  const s = account([wed, tue]);
  const stamp = new Date(+paid + (server ? 5000 : 0)).toISOString();
  if (server) s.set('inbox', { highWater: stamp });
  apply(s, mon, paid);
  assert.deepEqual([s.get('runs').at(-1).appliedAt, weekly(s)[0].openedAt], [stamp, stamp]);
});

for (const ms of [0, 1, 57, 100]) test('① 옛 원장에서 반영이 ' + ms + '밀리초 늦어도 주간 선물은 하나다', () => {
  const b = oldBackup();
  b.data.runs[1].appliedAt = new Date(+paid + ms).toISOString();
  const s = restore(b);
  apply(s, walk);
  assert.deepEqual(weeks(s), [second]);
  assert.deepEqual(weekly(s)[0].runIds, ['mon', 'tue']);
});

test('① 허용 폭을 넘겨 따로 반영한 월요일 새벽은 앞 주에 쓸 수 있다', () => {
  const b = oldBackup();
  b.data.runs[1].appliedAt = new Date(+paid + 101).toISOString();
  b.data.runs.push(run('evening', second + 'T18:00'));
  const s = restore(b);
  apply(s, walk);
  assert.deepEqual(weekly(s)[0].runIds, ['evening', 'tue']);
  assert.deepEqual(weeks(s), [second, first]);
});

for (const shorter of [false, true]) test('② 화요일 워치 30분과 수요일 30분으로 지급 · ' +
    (shorter ? '지급 뒤 수요일이 25분으로 줄어듦' : '그대로'), () => {
  const s = account([walk, mon, run('tue', '2026-12-15T18:00', 25)], { type: 'minutes', n: 60 });
  s.set('runs', [...s.get('runs'), run('watch', '2026-12-15T17:59', 30,
    { source: 'health', recordingMethod: 'active', applied: false, pending: true })]);
  assert.equal(consolidateStore(s).merged[0].into, 'watch');
  s.set('runs', [...s.get('runs'), run('wed2', '2026-12-16T19:00', 30)]);
  grantGifts(s, engine, { now: at('2026-12-16') });
  const [entry] = weekly(s);
  assert.equal(entry.key, second);
  assert.ok(!entry.runIds.includes('mon'));
  if (shorter) {
    s.set('runs', [...s.get('runs'), run('watch2', '2026-12-16T18:59', 25,
      { source: 'health', recordingMethod: 'active', applied: false, pending: true })]);
    assert.equal(consolidateStore(s).merged[0].into, 'watch2');
  }
  apply(s, run('late', '2026-12-09T18:00', 50));
  assert.deepEqual(weeks(s), [second, first]);
  assert.deepEqual(weekly(s)[0], entry);
  assert.ok(weekly(s)[1].runIds.includes('mon'));
  assert.deepEqual(grantGifts(s, engine, { now }), []);
  assert.deepEqual(weekly(restore(makeBackup(s))), weekly(s));
});

// engine-34의 같은 GPS 튐을 3.3에서 남긴 구간과 3.4로 다시 읽은 길로 각각 센다.
const jump = run('jump', '2026-12-01T08:00', 10, { source: 'health', activity: 'run', distanceM: 760,
  route: [0, 180, 360, 1860, 400, 580, 760].map((m, i) => ({ lat: 0, lon: m / 111195, t: i * 100 })) });
const pace33 = [
  [0, 0], [100, 179.9998812538385], [200, 179.9998812538385],
  [300, 499.9996701495514], [400, 459.9996965375873],
  [500, 179.99988125383857], [600, 179.99988125383848],
];
for (const stage of [3, 7]) test('③ 옛 바닥과 같은 ' + stage + '단계를 업데이트 당일과 복원 뒤에 지킨다', () => {
  const oct = run('oct', '2026-10-07T19:00');
  const date = at('2026-12-01');
  const s = account([oct, jump], undefined, '2026-10-01');
  const profile = s.get('profile');
  const old = [oct, { ...jump, route: null, pace: pace33 }];
  assert.deepEqual(stampDayList(engine, old, profile, date).stamps, ['2026-10-07', '2026-12-01']);
  assert.deepEqual(stampDayList(engine, s.get('runs'), profile, date).stamps, ['2026-10-07']);
  s.set('body', rebuildFromRuns(engine, old, profile, date));
  s.set('character', { name: '새벽', stage, stageFloor: stage, stageEngine: 'runee-engine/3.3' });
  const saved = restore(makeBackup(s, { includeRoute: true, now: date }), date);
  rebuildStoredBody(s, engine, date);
  assert.deepEqual([s, saved].map(store => store.get('character').stage), [stage, stage]);
  for (const [day, loss] of [['2026-12-01', 0], ['2026-12-15', 0], ['2026-12-16', 1], ['2027-01-06', 2]]) {
    rebuildStoredBody(saved, engine, at(day));
    assert.equal(saved.get('character').stage, stage - loss);
  }
  const result = apply(saved, run('back', '2027-01-07T19:00', 20), at('2027-01-07'));
  assert.equal(result.stageUp?.back, true);
  assert.equal(result.look.stage, stage - 1);
  assert.equal(result.look.rate, 3);
});

for (const field of ['openedAt', 'appliedAt', 'at', 'deletedAt']) test('④ 글자가 아닌 ' + field + '은 시각 없이 복원한다', () => {
  const b = oldBackup();
  const entry = b.data.gifts.entries.find(e => e.kind === 'weekly');
  const record = field === 'appliedAt' || field === 'deletedAt' ? b.data.runs[1] : entry;
  if (field === 'at') delete entry.openedAt;
  record[field] = { toString: 1 };
  const s = restore(b);
  const cleaned = record === entry ? weekly(s)[0] : s.get('runs')[1];
  assert.equal(cleaned[field], undefined);
  apply(s, walk);
  assert.deepEqual(weeks(s), [second]);
  assert.deepEqual(weekly(s)[0].runIds, ['mon', 'tue']);
});

test('④ 백업을 거치지 않아도 잘못된 지급 시각 대신 옛 시각을 쓴다', () => {
  const { data } = oldBackup();
  const entry = data.gifts.entries.find(e => e.kind === 'weekly');
  entry.at = entry.openedAt;
  entry.openedAt = { toString: 1 };
  data.runs[1].appliedAt = new Date(+paid + 1000).toISOString();
  const s = account([...data.runs, run('evening', second + 'T18:00', 10, { appliedAt: { toString: 1 } })]);
  s.set('gifts', data.gifts);
  fillWeeklyRunIds(s);
  assert.deepEqual(weekly(s)[0].runIds, ['evening', 'tue']);
});

test('④ 가입 시각이 깨진 백업도 시각이 빠진 백업과 같이 읽는다', () => {
  const b = oldBackup();
  b.data.profile.joinedAt = { toString: 1 };
  assert.equal(restore(b).get('profile').joinedAt, undefined);
  b.storeVersion = b.data.app.storeVersion = 1;
  b.data.profile.starterGrant = { at: { toString: 1 } };
  b.data.profile.onboarding = { completedAt: at(first).toISOString() };
  assert.equal(restore(b).get('profile').joinedAt, at(first).toISOString());
});
