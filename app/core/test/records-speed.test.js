import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayRunTiming, listTimings } from '../fast-baseline.js';
import { countedDayFor } from '../run-days.js';
import { recordDay } from '../kst.js';
import { firstRunByPart } from '../../../engine/lib/runs.js';

const run = (id, day, speed = 3) => ({
  id: String(id), applied: true, source: 'health',
  startedAt: new Date(Date.UTC(2026, 0, 1 + day, 9)).toISOString(),
  durationSec: 1200, distanceM: speed * 1200,
  route: Array.from({ length: 121 }, (_, i) => ({
    lat: speed * i * 10 / 111195, lon: 0, t: i * 10,
  })),
});

function compare(runs, visible) {
  let reads = 0;
  const store = { get(key) { if (key === 'runs') { reads++; return runs; } } };
  const timings = listTimings(visible, store);
  const count = reads;
  for (const item of visible) assert.deepEqual(timings.get(item), displayRunTiming(item, store), item.id);
  return { timings, count };
}

test('내 기록 목록은 같은 과거를 한 번 읽고, 각 시점의 개인 기준은 개별 조회와 같다', () => {
  const runs = Array.from({ length: 40 }, (_, i) => run(i, i * 3, i % 6 ? 3 : 5.6));
  const visible = [runs[36], runs[0], runs[6], runs[4], runs[12], runs[39]];
  const { count, timings } = compare(runs, visible);
  assert.equal(count, 1);
  assert.equal(timings.get(runs[0]).recomputed, false);
  assert.equal(timings.get(runs[6]).recomputed, true);
  runs.splice(1, 5);
  assert.equal(compare(runs, visible).timings.get(visible[2]).recomputed, false);
});

test('이어 달리기 중간, 겹침, 같은 번호, 잘못된 날짜, 새 기록도 개별 조회와 같다', () => {
  const runs = Array.from({ length: 12 }, (_, i) => run(i, i));
  runs[8].startedAt = new Date(Date.parse(runs[7].startedAt) + 1500000).toISOString();
  runs.push({ ...run(12, 12), fastRule: 'fs1' }, { ...run(13, 13), startedAt: '잘못된 날짜' });
  compare(runs, runs.toReversed());
  runs.push({ ...run(14, 5), durationSec: 1300 });
  compare(runs, runs);
  runs.push(run(2, 10));
  compare(runs, runs);
});

test('날짜 간격이 크거나 자정을 넘겨 이어 달려도 엔진과 같은 첫날을 쓴다', () => {
  const runs = Array.from({ length: 8 }, (_, i) => run(i, i * 3));
  function check(items) {
    const first = firstRunByPart(items);
    const dayOf = countedDayFor(items);
    for (const r of items) assert.equal(dayOf(r), recordDay(first.get(r) ?? r));
  }
  check(runs);
  check(runs.toReversed());
  runs[2].startedAt = '2026-01-07T23:35:00+09:00';
  runs[3].startedAt = '2026-01-08T00:10:00+09:00';
  check(runs);
  check(runs.toReversed());
  check([runs[3], ...runs.toSpliced(3, 1)]);
});
