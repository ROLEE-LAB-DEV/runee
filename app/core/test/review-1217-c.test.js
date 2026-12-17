import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../../../engine/index.js';
import { applyRunToStore } from '../app.js';
import { makeBackup, readBackup, restoreBackup } from '../backup.js';
import { grantGifts, fillWeeklyRunIds } from '../gift-grant.js';
import { make as goals } from '../goals.js';
import { rebuildStoredBody, lookProgressShown, stageWithLookFloor } from '../growth-profile.js';
import { deleteRun } from '../run-delete.js';
import { consolidateStore } from '../run-merge.js';

const at = day => new Date(day + 'T21:00:00+09:00');
const first = '2026-12-07', second = '2026-12-14', third = '2026-12-21';
const paid = at('2026-12-15'), now = at('2026-12-17'), close = at('2026-12-22');
const run = (id, start, minutes = 10, extra) => ({
  id, startedAt: start + ':00+09:00', durationSec: minutes * 60, distanceM: minutes * 150, applied: true, ...extra,
});
const wed = run('wed', '2026-12-09T18:00'), mon = run('mon', '2026-12-14T00:05'), tue = run('tue', '2026-12-15T18:00');
const walk = run('walk', '2026-12-13T23:50', 10, { activity: 'walk' });
const watch = (day, minutes) => run(day, day + 'T23:59', minutes,
  { source: 'health', recordingMethod: 'active', applied: false, pending: true });
const append = (s, ...runs) => s.set('runs', [...s.get('runs'), ...runs]);
const weekly = s => s.get('gifts').entries.filter(e => e.kind === 'weekly');
const weeks = s => weekly(s).map(e => e.key);
const grant = (s, date = now) => grantGifts(s, engine, { now: date });
const apply = (s, r, date = now) => {
  append(s, { ...r, applied: false, pending: true });
  return applyRunToStore(s, engine, r.id, { now: date });
};
function account(runs = [], day = first, target = { type: 'days', n: 2 }) {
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
function restore(b, date = now) {
  const s = account();
  restoreBackup(s, engine, readBackup(JSON.stringify(b)), { now: date });
  return s;
}
function old(runs = [wed, mon, tue], target) {
  const s = account(runs, first, target);
  grant(s, paid);
  assert.deepEqual(weeks(s), [second]);
  const gifts = s.get('gifts');
  delete gifts.entries.find(e => e.kind === 'weekly').runIds;
  s.set('gifts', gifts);
  return s;
}

test('① 지운 화요일도 뒷주에 이미 쓴 달리기다', () => {
  const s = old();
  deleteRun(s, tue.id, now);
  const saved = restore(makeBackup(s));
  apply(saved, walk);
  assert.deepEqual(weeks(saved), [second]);
  assert.deepEqual(new Set(weekly(saved)[0].runIds), new Set(['mon', 'tue']));
});

test('② 워치로 합쳐 30분이 25분이 돼도 뒷주에 쓴 기록을 또 주지 않는다', () => {
  const s = old([run('wed', '2026-12-09T18:00', 40), run('mon', '2026-12-14T00:05', 30),
    run('tue', '2026-12-15T18:00', 30)], { type: 'minutes', n: 60 });
  append(s, watch('2026-12-13', 25));
  assert.equal(consolidateStore(s).merged[0].id, 'mon');
  grant(s);
  assert.deepEqual(weeks(s), [second]);
  const [entry] = weekly(s);
  assert.ok(entry.runIds.includes('mon'));
  assert.deepEqual(weekly(restore(makeBackup(s))), [entry]);
});

test('③ 지급 뒤 반영한 월요일 새벽은 저장 순서와 무관하게 앞 주에 쓸 수 있다', () => {
  const s = old([wed, run('evening', '2026-12-14T18:00'), tue]);
  append(s, { ...mon, appliedAt: at('2026-12-16').toISOString() });
  const b = makeBackup(s);
  const results = [b.data.runs, b.data.runs.toReversed()].map(runs => {
    const saved = restore({ ...b, data: { ...b.data, runs } });
    apply(saved, walk);
    return [weeks(saved), weekly(saved)[0].runIds];
  });
  assert.deepEqual(results, Array(2).fill([[second, first], ['evening', 'tue']]));
});

for (const kind of ['걷기', '워치']) test('④ 세 주에 두 날씩 서로 다른 묶음을 쓴다 · ' + kind, () => {
  const date = at('2026-12-29');
  const s = account([wed, mon, tue, run('mon2', third + 'T00:05'), run('tue2', '2026-12-22T18:00'),
    run('wed2', '2026-12-23T18:00')]);
  assert.equal(goals(s).settle(s.get('runs'), date), 2);
  if (kind === '걷기') append(s, walk, run('walk2', '2026-12-20T23:50', 10, { activity: 'walk' }));
  else {
    append(s, watch('2026-12-13', 20), watch('2026-12-20', 20));
    assert.equal(consolidateStore(s).merged.length, 2);
  }
  grant(s, date);
  assert.deepEqual(weeks(s), [first, second, third]);
  const ids = weekly(s).flatMap(e => e.runIds);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(grant(s, date), []);
});

for (const ids of [[null], [' '], [0], ['tue'], ['mon', 'tue']]) {
  test('⑤ 원장에 남은 번호를 실제 달리기와 대조한다 · ' + JSON.stringify(ids), () => {
    const b = makeBackup(old());
    b.data.gifts.entries.find(e => e.kind === 'weekly').runIds = ids;
    const s = restore(b);
    apply(s, walk);
    assert.deepEqual(weeks(s), [second]);
    assert.deepEqual(new Set(weekly(s)[0].runIds), new Set(['mon', 'tue']));
  });
}

for (const missing of [true, false]) test('⑥ 달성을 설명하지 못하는 정산 목록 · ' + (missing ? '누락' : '없는 번호'), () => {
  const s = account([walk, { ...mon, applied: false, pending: true }, run('later', second + 'T00:25'), tue]);
  assert.equal(goals(s).settle(s.get('runs'), close), 1);
  const b = makeBackup(s);
  const days = b.data.goals.giftDaysByWeek[second];
  if (missing) days.splice(days.findIndex(([id]) => id === 'tue'), 1);
  else days.find(([id]) => id === 'tue')[0] = '없음';
  const saved = restore(b, close);
  applyRunToStore(saved, engine, mon.id, { now: close });
  assert.deepEqual(weeks(saved), [second]);
});

for (const bad of [{ mergedFrom: [null] }, { mergedFrom: {} }, { aliases: {} }]) {
  test('⑦ 잘못된 합치기 정보는 건너뛴다 · ' + JSON.stringify(bad), () => {
    const b = makeBackup(old());
    Object.assign(b.data.runs[1], bad);
    const s = restore(b);
    apply(s, walk);
    assert.deepEqual(weeks(s), [second]);
    assert.ok(deleteRun(s, mon.id, now));
  });
}

function winter(stageFloor, lookFloor, date = '2026-04-03') {
  const s = account([run('winter', '2026-01-01T19:00')], '2026-01-01');
  s.set('character', { name: '새벽', stageFloor, lookFloor, stage: lookFloor?.stage ?? stageFloor, stageEngine: 'runee-engine/3.3' });
  return restore(makeBackup(s), at(date));
}
const stage = (s, day) => {
  rebuildStoredBody(s, engine, at(day));
  return s.get('character').stage;
};
const back = (s, day) => apply(s, run(day, day + 'T19:00', 20), at(day));

for (const [legacy, updated] of [[7, 6], [3, 7]]) test('⑧ 두 바닥에서 복귀 첫 도장에 한 단계 · ' + updated, () => {
  const s = winter(legacy, { stage: updated, day: '2026-04-03' });
  assert.equal(s.get('character').stage, updated);
  assert.equal(stage(s, '2026-04-23'), updated - 1);
  const result = back(s, '2026-04-24');
  assert.equal(stage(s, '2026-04-24'), updated);
  assert.equal(result.stageUp?.back, true);
  assert.equal(stageWithLookFloor(engine, s.get('body'), s.get('character'), s.get('runs'), s.get('profile'), at('2026-04-24')), updated);
});

test('⑨ 옛 바닥의 3배 진척이 결과와 다음 모습 양쪽에 남는다', () => {
  const s = winter(7, undefined, '2026-04-02');
  const values = ['03', '05', '07', '09'].map(d => {
    const { look } = back(s, '2026-04-' + d);
    const shown = lookProgressShown(engine, s.get('body'), s.get('character'));
    assert.equal(look.toNext, shown.toNext);
    return [look.stage, look.toNext];
  });
  assert.deepEqual(values, [[5, 2.9], [5, 1.9], [5, 0.7], [6, 3.8]]);
});

test('⑩ 잘못된 업데이트 날짜가 쉼을 막지 않는다', () => {
  const s = winter(7, { stage: 7, day: 'bad' });
  assert.deepEqual([s.get('character').stage, stage(s, '2027-01-01')], [4, 1]);
  assert.equal(s.get('character').lookFloor, undefined);
});

const count = result => result.notices.filter(n => n.code === 'first-record').length;
const early = run('early', second + 'T19:00', 20);
test('⑪ 가입 전 기록과 지운 성장 0 기록 뒤 첫 성장에 알린다', () => {
  const s = account([run('past', '2026-12-05T19:00', 20, { applied: false, past: true })]);
  const slow = run('slow', '2026-12-12T19:00', 20, { distanceM: 1000 });
  const zero = apply(s, slow, at('2026-12-12'));
  assert.ok(Object.values(zero.gains).every(n => n === 0));
  deleteRun(s, slow.id, at('2026-12-13'));
  assert.deepEqual([count(zero), count(apply(s, early, at(second)))], [0, 1]);
});

test('⑫ 성장 내역이 없는 옛 백업도 이미 받은 첫 알림을 반복하지 않는다', () => {
  const s = account();
  const later = apply(s, run('late', '2026-12-15T19:00', 30), paid);
  const b = makeBackup(s);
  delete b.data.history;
  assert.ok(b.data.wallet.runRewardIds.includes('late'));
  assert.deepEqual([count(later), count(apply(restore(b), early))], [1, 0]);
});

test('⑬ 600건·156주 원장을 채울 때 매주 전체 기록의 날짜를 읽지 않는다', () => {
  const start = '2023-12-18';
  const day = d => new Date(Date.parse(start) + d * 86400000).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 156 }, (_, i) => i * 7);
  const runs = weeks.flatMap((d, i) => (i % 6 === 0 && i < 144 ? [0, 2, 4] : [0, 2, 4, 6])
    .map(n => run(String(d + n), day(d + n) + 'T19:00', 30)));
  assert.equal(runs.length, 600);
  const s = account(runs, start);
  const entries = weeks.flatMap(d => [...[0, 2, 4].map(n => ({ kind: 'daily', key: day(d + n), items: [] })),
    { kind: 'weekly', key: day(d), items: [], openedAt: at(day(d + 6)).toISOString() }]);
  s.set('gifts', { ...s.get('gifts'), entries });
  // 실행 시간 대신 날짜를 꺼낸 횟수를 세면 다른 시험과 함께 돌려도 같은 기준이다.
  let reads = 0;
  const watched = runs.map(r => ({ ...r, get startedAt() { reads++; return r.startedAt; } }));
  const get = s.get;
  s.get = (key, fallback) => key === 'runs' ? watched : get(key, fallback);
  fillWeeklyRunIds(s);
  assert.equal(weekly(s).filter(e => e.runIds?.length === 2).length, 156);
  assert.ok(reads < 50 * runs.length, '시작 시각 조회 ' + reads + '회');
});

test('④ 번호가 없는 두 주도 가운데 주가 양쪽 월요일 중 하나를 양보한다', () => {
  const s = account([mon, tue, run('mon2', third + 'T00:05'), run('tue2', '2026-12-22T18:00')]);
  grant(s, close);
  const gifts = s.get('gifts');
  for (const entry of gifts.entries) delete entry.runIds;
  append(s, walk, run('walk2', '2026-12-20T23:50', 10, { activity: 'walk' }));
  for (const entries of [gifts.entries, gifts.entries.toReversed()]) {
    s.set('gifts', { ...gifts, entries });
    fillWeeklyRunIds(s);
    for (const entry of weekly(s)) {
      assert.ok(entry.runIds?.includes(entry.key === second ? 'mon' : 'mon2'));
    }
  }
});

test('⑦ 삭제 요약과 반영 기록에서 잘못된 원소만 거른다', () => {
  const s = old();
  deleteRun(s, 'tue', now);
  const b = makeBackup(s);
  b.data.deletedRuns[0].aliases = [0, null, ' ', '옛번호'];
  b.data.runs[1].mergedFrom = [null, { id: 0 }, { id: '원본' }];
  const saved = restore(b);
  assert.deepEqual(saved.get('deletedRuns')[0].aliases, ['옛번호']);
  assert.deepEqual(saved.get('runs')[1].mergedFrom, [{ id: '원본' }]);
  assert.ok(weekly(saved)[0].runIds.includes('옛번호'));
});

test('⑧ 업데이트 바닥만 있어도 긴 쉼 뒤 3배로 되찾는다', () => {
  const s = winter(undefined, { stage: 7, day: '2026-01-01' }, '2026-04-02');
  assert.equal(s.get('character').stage, 4);
  const first = back(s, '2026-04-03');
  assert.equal(first.stageUp.back, true);
  assert.deepEqual([first.look.stage, first.look.rate, first.look.toNext], [5, 3, 2.9]);
  back(s, '2026-04-05');
  const saved = restore(makeBackup(s), at('2026-04-05'));
  const next = back(saved, '2026-04-07');
  assert.equal(next.look.toNext, 0.7);
  assert.ok(next.look.fraction > 0.8);
});

test('⑩ 달력에 없는 날짜와 객체도 바닥으로 쓰지 않는다', () => {
  for (const day of ['2026-02-30', {}, { toString: 1 }]) {
    const s = winter(7, { stage: 7, day });
    assert.equal(s.get('character').stage, 4);
    assert.equal(s.get('character').lookFloor, undefined);
  }
});

test('⑧ 업데이트 뒤 1단계까지 쉬어도 복귀 진척이 끊기지 않는다', () => {
  const s = winter(undefined, { stage: 7, day: '2026-01-01' }, '2026-06-04');
  assert.equal(s.get('character').stage, 1);
  const result = back(s, '2026-06-05');
  assert.equal(result.stageUp?.back, true);
  assert.equal(result.look.rate, 3);
  assert.ok(result.look.toNext < 1.2);
});

test('⑬ 원본이 사라진 156주도 재시도할 때 해당 주 안에서만 찾는다', () => {
  const start = '2023-12-18';
  const day = i => new Date(Date.parse(start) + i * 7 * 86400000).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 156 }, (_, i) => day(i));
  const s = account([], start);
  s.set('gifts', { ...s.get('gifts'), entries: weeks.map(key => ({ kind: 'weekly', key, items: [] })) });
  let reads = 0;
  const runs = weeks.map(key => ({ ...run(key, key + 'T19:00'), get startedAt() {
    reads++;
    return key + 'T19:00:00+09:00';
  } }));
  const get = s.get;
  s.get = (key, fallback) => key === 'runs' ? runs : get(key, fallback);
  fillWeeklyRunIds(s);
  reads = 0;
  fillWeeklyRunIds(s);
  assert.ok(reads < 50 * runs.length, '시작 시각 조회 ' + reads + '회');
  assert.ok(weekly(s).every(e => e.runIds === undefined));
});
