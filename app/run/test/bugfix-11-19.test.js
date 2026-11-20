import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as screens from '../index.js';
import * as skins from '../lib/skins.js';

test('7. 예전 틀과 테마 ID는 선택 복원과 보유 판정에 모두 쓰인다', () => {
  const inventory = [{ id: 'frame-cherry' }, { id: 'frame-night' }];
  const expected = { frame: 'frame-cherry-s', theme: 'frame-night-s' };
  assert.deepEqual(skins.resolveSkins({ frame: 'frame-cherry', theme: 'frame-night' }, inventory), expected);
  assert.deepEqual(skins.resolveSkins(expected, inventory), expected);
  assert.deepEqual([...skins.ownedSkinIds(inventory)], Object.values(expected));
});

test('12. 목록 진입은 원본 기록을 한 번 읽고 필요한 경우에만 고친 기록을 저장한다', () => {
  let reads = 0;
  const writes = [];
  const runs = Array.from({ length: 200 }, (_, i) => ({ id: `${i}`, source: 'gps',
    startedAt: new Date(i * 120000).toISOString(), durationSec: 60, route: [{ lat: 1, lon: 1 }] }));
  const read = () => { reads++; return structuredClone(runs); };
  const store = { get: read, set: (key, value) => writes.push([key, value]) };
  assert.equal(screens.latestRuns(store)[0].id, '199');
  assert.equal(reads, 1);
  assert.deepEqual(writes, []);
  runs.push({ id: 'future', source: 'sample', startedAt: '2099-01-01T00:00:00Z', durationSec: 60 });
  assert.equal(screens.latestRuns(store)[0].id, 'future');
  assert.equal(reads, 2);
  assert.equal(writes.length, 1);
  assert.ok(Date.parse(writes[0][1].at(-1).startedAt) < Date.now());
});

test('12. 지도 재생에서는 인벤토리를 반복해서 읽지 않고 변경과 화면 닫기에 반응한다', () => {
  const values = { skins: { theme: 'frame-night' }, inventory: [{ id: 'frame-night' }] };
  const listeners = new Map();
  const reads = [];
  const store = { get(key) { reads.push(key); return values[key]; }, subscribe(key, fn) {
    listeners.set(key, fn); return () => listeners.delete(key);
  } };
  const controller = new AbortController();
  const current = skins.watchMapTheme(store, controller.signal);
  for (let frame = 0; frame < 100; frame++) assert.equal(current(), 'night');
  assert.deepEqual(reads, ['skins', 'inventory']);
  listeners.get('inventory')([]);
  assert.equal(current(), null);
  listeners.get('skins')({ theme: 'default' });
  assert.deepEqual(reads, ['skins', 'inventory']);
  controller.abort();
  assert.equal(listeners.size, 0);
});
