import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { totalKm } from '../badges.js';
import { grantGifts } from '../gift-grant.js';
import { make as makeGoals, weekStats } from '../goals.js';
import { rebuildStoredBody, stageWithLookFloor } from '../growth-profile.js';
import { mergeRuns } from '../health-import.js';
import { myRecords } from '../long-goals.js';
import { migrate, STORE_VERSION } from '../migrate.js';
import { deleteRun } from '../run-delete.js';
import { runHistoryForGrowth } from '../run-growth-replay.js';
import { consolidateStore } from '../run-merge.js';

const at = (day, time = '21:00') => new Date(day + 'T' + time + ':00+09:00');
const first = '2026-12-07', second = '2026-12-14';
const update = at('2026-12-17'), close = at('2026-12-22');
const run = (id, start, min = 10, extra) => ({
  id, startedAt: start + ':00+09:00', durationSec: min * 60, distanceM: min * 150, applied: true, ...extra,
});
const pending = r => ({ ...r, applied: false, pending: true });
const wed = run('수', '2026-12-09T18:00');
const walk = run('걷기', '2026-12-13T23:50', 10, { activity: 'walk' });
const mon = run('월', '2026-12-14T00:05');
const tue = run('화', '2026-12-15T18:00');

function account(runs = [], day = first, storeVersion = STORE_VERSION) {
  const joinedAt = at(day, '09:00').toISOString();
  const data = { app: { onboarded: true, storeVersion }, runs, profile: { joinedAt, userId: 'runner' },
    character: { name: '새벽', stage: 1 }, gifts: { since: joinedAt, entries: [] } };
  const s = {
    get: (key, fallback) => structuredClone(data[key] ?? fallback),
    set(key, value) { if (value === undefined) delete data[key]; else data[key] = structuredClone(value); },
    keys: () => Object.keys(data),
    transaction(fn) { return fn(this); },
  };
  makeGoals(s).setTarget({ type: 'days', n: 2 }, new Date(joinedAt));
  return s;
}
function restore(backup, now = close) {
  const s = account();
  restoreBackup(s, engine, readBackup(JSON.stringify(backup)), { now });
  return s;
}
const apply = (s, r, now = close) => applyRunToStore(s, engine, r.id, { now });
const append = (s, ...runs) => s.set('runs', [...s.get('runs'), ...runs]);
const weekly = s => s.get('gifts').entries.filter(e => e.kind === 'weekly');
const weeks = s => weekly(s).map(e => e.key);

// 3.3에서 주간 선물을 열 때는 기록 번호와 정산 날짜 목록을 남기지 않았다.
function paidBackup(runs, runIds) {
  const s = account(runs);
  grantGifts(s, engine, { now: update });
  assert.deepEqual(weeks(s), [second]);
  const b = makeBackup(s, { now: update });
  const paid = b.data.gifts.entries.find(e => e.kind === 'weekly');
  if (runIds === undefined) delete paid.runIds;
  else paid.runIds = runIds;
  return b;
}

test('⑤ 옛 원장에 쓴 월요일이 일요일 워치 기록으로 합쳐져도 선물은 하나다', () => {
  const s = restore(paidBackup([wed, mon, tue]), update);
  const paid = weekly(s)[0];
  append(s, pending(run('워치', '2026-12-13T23:59', 20, { source: 'health' })));
  assert.deepEqual(consolidateStore(s).merged, [{ id: mon.id, into: '워치' }]);
  grantGifts(s, engine, { now: update });
  assert.deepEqual(weeks(s), [second]);
  assert.deepEqual(weekly(s)[0].items, paid.items);
});

test('⑥ 화·수로 뒷주를 채운 옛 원장은 늦게 온 월요일을 앞 주에 쓸 수 있다', () => {
  const s = restore(paidBackup([wed, tue, run('다음수', '2026-12-16T18:00')]), update);
  append(s, pending(walk), pending(mon));
  apply(s, walk, update);
  apply(s, mon, update);
  assert.deepEqual(weeks(s), [second, first]);
});

test('⑦ 옛 바닥이 있어도 업데이트 날에 지킨 7단계에서 지난 쉼을 또 빼지 않는다', () => {
  const s = account([run('겨울', '2026-01-01T19:00')], '2026-01-01');
  const day = '2026-04-03', now = at(day);
  rebuildStoredBody(s, engine, now);
  s.set('character', { name: '새벽', stage: 7, stageFloor: 3, stageEngine: 'runee-engine/3.3',
    lookFloor: { stage: 7, day } });
  const saved = restore(makeBackup(s, { now }), now);
  assert.equal(saved.get('character').stage, 7);
  assert.equal(stageWithLookFloor(engine, saved.get('body'), saved.get('character'),
    saved.get('runs'), saved.get('profile'), now), 7);
  rebuildStoredBody(saved, engine, now);
  assert.equal(saved.get('character').stage, 7);
  assert.deepEqual(saved.get('body'), s.get('body'));
});

for (const version of [2, 3]) {
  test('⑨ ' + version + '판 복원 직후와 직접 옮긴 직후 모두 가입 전 해외 기록은 기준용이다', () => {
    const s = account([{ ...wed, startedAt: '2026-12-10T00:20:00+11:00', utcOffsetMinutes: 660 }],
      '2026-12-10', version);
    const saved = restore(makeBackup(s));
    assert.ok(migrate(s, engine, { now: close }));
    for (const store of [saved, s]) {
      const runs = store.get('runs');
      assert.deepEqual([runs[0].past, weekStats(runs, first).days, totalKm(runs)], [true, 0, 0]);
    }
  });
}

const hasFirst = result => result.notices.some(n => n.code === 'first-record');
const early = pending(run('첫날', '2026-12-14T19:00', 20));

test('⑪ 지운 첫 기록과 1분 겹치는 대기 기록을 복원 뒤 반영해도 알림은 한 번이다', () => {
  const next = pending(run('뒤', '2026-12-14T19:19', 30));
  const s = account([early, next]);
  assert.equal(hasFirst(apply(s, early)), true);
  assert.ok(deleteRun(s, early.id, close));
  const b = makeBackup(s);
  assert.equal(hasFirst(apply(restore(b), next)), false);
  for (const row of b.data.deletedRuns) delete row.credited;
  assert.equal(hasFirst(apply(restore(b), next)), false);
});

test('⑫ 뒤의 걷기부터 반영해도 실제 첫 성장 때 알린다', () => {
  const slow = pending(run('느림', '2026-12-15T19:00', 20, { distanceM: 1000 }));
  const s = account([early, slow]);
  const result = apply(s, slow, at('2026-12-15'));
  assert.ok(Object.values(result.gains).every(n => n === 0));
  assert.deepEqual([hasFirst(result), hasFirst(apply(s, early, at('2026-12-16')))], [false, true]);
});

test('⑬ 주간 선물의 번호 목록이 [null]이면 옛 원장처럼 중복을 막는다', () => {
  const s = restore(paidBackup([wed, mon, tue], [null]), update);
  append(s, pending(walk));
  apply(s, walk, update);
  assert.deepEqual(weeks(s), [second]);
});

test('⑬ 정산 날짜 목록이 [null]이어도 이미 채운 월·화의 주간 선물을 준다', () => {
  const s = account([walk, pending(mon), run('월둘', '2026-12-14T00:25'), tue]);
  assert.equal(makeGoals(s).settle(s.get('runs'), close), 1);
  const b = makeBackup(s);
  b.data.goals.giftDaysByWeek[second] = [null];
  const saved = restore(b);
  apply(saved, mon);
  assert.deepEqual(weeks(saved), [second]);
});

test('⑭ 늦게 받은 워치 경로에서 차량 구간을 뺀 3km가 성장 화면 누적에도 3km다', () => {
  const s = account(), now = at('2026-12-12');
  const watch = { platformId: 'late', startedAt: '2026-12-12T10:00:00Z', durationSec: 1200,
    distanceM: 4400, recordingMethod: 'active' };
  const { ids } = mergeRuns(s, [watch], { now });
  assert.ok(applyRunToStore(s, engine, ids[0], { now }).sweat > 0);
  const routePoints = [];
  for (let t = 0; t <= 1200; t += 5) {
    const meters = Math.min(t, 1000) * 3 + Math.max(0, t - 1000) * 7;
    routePoints.push({ lat: 37 + meters / 111195.0802335, lon: 127, ts: Date.parse(watch.startedAt) + t * 1000, acc: 5 });
  }
  mergeRuns(s, [{ ...watch, routePoints }], { now });
  const runs = s.get('runs');
  assert.equal(Math.round(runs[0].distanceM), 3000);
  assert.equal(myRecords(runHistoryForGrowth(s), runs).km, 3);
});

test('⑤ 기기에서 먼저 합치면 원래 월요일 번호와 워치 번호를 함께 한 번만 적는다', () => {
  const s = account([wed, mon, tue]);
  s.set('gifts', paidBackup([wed, mon, tue]).data.gifts);
  append(s, pending(run('워치', '2026-12-13T23:59', 20, { source: 'health' })));
  consolidateStore(s);
  grantGifts(s, engine, { now: update });
  assert.deepEqual(weeks(s), [second]);
  const [paid] = weekly(s);
  assert.deepEqual(new Set(paid.runIds), new Set(['워치', mon.id, tue.id]));
  append(s, run('다음수', '2026-12-16T18:00'));
  grantGifts(s, engine, { now: update });
  assert.deepEqual(weekly(s), [paid]);
});

test('⑥ 이미 앞 주로 옮겨진 월요일도 화·수로 충분하면 옛 원장에 쓰지 않는다', () => {
  const next = run('다음수', '2026-12-16T18:00');
  const s = account([wed, walk, mon, tue, next]);
  s.set('gifts', paidBackup([wed, tue, next]).data.gifts);
  grantGifts(s, engine, { now: update });
  assert.deepEqual(weeks(s), [second, first]);
  assert.deepEqual(new Set(weekly(s)[0].runIds), new Set([tue.id, next.id]));
});

test('⑦ 옛 바닥의 숫자가 더 높아도 쉰 뒤에는 업데이트 바닥이 더 높을 수 있다', () => {
  const s = account([run('겨울', '2026-01-01T19:00')], '2026-01-01');
  const day = '2026-04-03';
  s.set('character', { name: '새벽', stage: 6, stageFloor: 7, stageEngine: engine.VERSION,
    lookFloor: { stage: 6, day } });
  rebuildStoredBody(s, engine, at(day));
  assert.equal(s.get('character').stage, 6);
  assert.deepEqual(s.get('character').lookFloor, { stage: 6, day });
  // 1월 1일 도장 뒤 112일째부터는 업데이트 이후에 찾아온 쉼 한 칸을 뺀다.
  rebuildStoredBody(s, engine, at('2026-04-23'));
  assert.equal(s.get('character').stage, 5);
});

test('⑪ 외형이 이미 열려 단계 상승이 없어도 지운 첫 성장의 인정 여부가 남는다', () => {
  const next = pending(run('뒤', '2026-12-14T19:19', 30));
  const s = account([early, next]);
  s.set('character', { name: '새벽', stage: 3, stageFloor: 3, stageEngine: engine.VERSION });
  assert.ok(hasFirst(apply(s, early)));
  deleteRun(s, early.id, close);
  assert.deepEqual(s.get('history'), []);
  assert.equal(s.get('deletedRuns')[0].credited, true);
  assert.equal(hasFirst(apply(restore(makeBackup(s)), next)), false);
});

test('⑬ 정상 번호와 잘못된 값이 섞여도 해당 주 목록 전체를 다시 센다', () => {
  const b = paidBackup([wed, mon, tue], [tue.id, {}]);
  const s = restore(b, update);
  assert.deepEqual(new Set(weekly(s)[0].runIds), new Set([mon.id, tue.id]));
  const settled = account([walk, pending(mon), run('월둘', '2026-12-14T00:25'), tue]);
  makeGoals(settled).settle(settled.get('runs'), close);
  const goals = settled.get('goals');
  goals.giftDaysByWeek[second] = [[tue.id, '2026-12-15'], ['월둘', {}]];
  settled.set('goals', goals);
  apply(settled, mon);
  assert.deepEqual(weeks(settled), [second]);
});
