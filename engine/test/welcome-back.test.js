import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRun } from '../index.js';

const run = (id, startedAt) => ({ id, startedAt, durationSec: 1800, distanceM: 5000, zones: null, source: 'gps' });

test('첫 기록 알림은 정말 처음일 때만, 오래 쉬었다 돌아오면 오랜만 알림', () => {
  const first = applyRun(undefined, run('a', '2026-11-18T06:30:00+09:00'), []);
  assert.ok(first.notices.some((n) => n.key === 'first-record'));
  assert.ok(!first.notices.some((n) => n.key === 'welcome-back'));

  const old = [run('o1', '2026-08-01T06:30:00+09:00'), run('o2', '2026-08-03T06:30:00+09:00'), run('o3', '2026-08-05T06:30:00+09:00')];
  const back = applyRun(undefined, run('b', '2026-11-18T06:30:00+09:00'), old);
  assert.ok(!back.notices.some((n) => n.key === 'first-record'));
  assert.ok(back.notices.some((n) => n.key === 'welcome-back'));
  for (const n of back.notices) assert.ok(!/부상|위험|측정|근력/.test(n.text));
});
