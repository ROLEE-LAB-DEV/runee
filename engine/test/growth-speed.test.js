// 생성기 제거와 기록 재사용 뒤에도 분 조각의 모양과 날짜 판정이 그대로인지 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { giftDays, officialEntry, power, rebuildBody, weeklyStreak } from '../index.js';
import { clearGrowthCache } from '../lib/growth.js';
import { growthPower } from '../lib/ladder.js';
import { growthRun, growthSessions, minuteProfile, readRun } from '../lib/runs.js';

const run = { id: 'a', startedAt: '2026-06-07T16:00:00Z', durationSec: 1800, distanceM: 5400 };
const options = { now: '2026-06-08T06:00:00Z' };

test('고강도 한도를 걸치는 심박 조각은 앞부터 나누고 남은 시간에는 unordered 키가 없다', () => {
  const parts = [
    readRun({ ...run, durationSec: 1170, distanceM: 3510 }),
    readRun({ ...run, id: 'b', durationSec: 30, distanceM: 30, activity: 'walk' }),
    readRun({ ...run, id: 'c', durationSec: 60, distanceM: 180, zones: [0, 0, .75, 0, 0] }),
  ];
  const minutes = [];
  minuteProfile({ parts }, 2.5, true).forEachMinute((minute) => minutes.push(minute));
  assert.equal(minutes.length, 24);
  assert.deepStrictEqual(minutes.slice(-5), [
    { zone: 4, loadZone: 4, fraction: .5, running: true, advancesPhase: true, paceFast: .5 },
    { zone: 0, loadZone: 0, fraction: .5, running: false, advancesPhase: false, paceFast: 0 },
    { zone: 2, loadZone: 4, fraction: .5, running: true, advancesPhase: true, paceFast: .25, unordered: true },
    { zone: 2, loadZone: 2, fraction: .25, running: true, advancesPhase: true, paceFast: .125, unordered: true },
    { zone: 2, loadZone: 2, fraction: .25, running: true, advancesPhase: true, paceFast: .125 },
  ]);
  const keys = ['zone', 'loadZone', 'fraction', 'running', 'advancesPhase', 'paceFast'];
  assert.deepStrictEqual(Object.keys(minutes.at(-2)), [...keys, 'unordered']);
  assert.deepStrictEqual(Object.keys(minutes.at(-1)), keys);
});

test('바깥 기록만 얼린 뒤 심박이나 경로 점을 고치면 새 값으로 센다', () => {
  const zones = [30, 0, 0, 0, 0];
  const list = [Object.freeze({ ...run, zones })];
  const before = rebuildBody(list, options);
  zones[0] = 0;
  zones[4] = 30;
  const changed = rebuildBody(list, options);
  assert.notDeepStrictEqual(before, changed);
  clearGrowthCache();
  assert.deepStrictEqual(changed, rebuildBody(list, options));
  zones[4] = -1;
  assert.throws(() => rebuildBody(list, options), /Invalid run zones/);

  const route = Object.freeze([{ lat: 37, lon: 127, t: 0 }, { lat: 37.05, lon: 127, t: 1800 }]);
  list[0] = Object.freeze({ ...run, route });
  assert.deepStrictEqual(giftDays(list, options), ['2026-06-08']);
  route[1].lat = 37;
  assert.deepStrictEqual(giftDays(list, options), []);
});

test('같은 기록의 시간대·마감·가입·목록 변화와 반환한 선물 배열 수정을 구분한다', () => {
  const list = [Object.freeze({ ...run })];
  const utc = { ...options, utcOffsetMinutes: 0 };
  assert.deepStrictEqual(giftDays(list, utc), ['2026-06-07']);
  assert.equal(weeklyStreak(list, utc).thisWeekRan, false);
  const gifts = giftDays(list, options);
  assert.deepStrictEqual(gifts, ['2026-06-08']);
  gifts.pop();
  assert.deepStrictEqual(giftDays(list, options), ['2026-06-08']);
  assert.equal(weeklyStreak(list, options).thisWeekRan, true);
  assert.equal(officialEntry(list, { now: run.startedAt }).open, false);
  assert.equal(officialEntry(list, options).open, true);
  assert.equal(officialEntry(list, { ...options, profile: { joinedAt: options.now } }).open, false);
  assert.equal(officialEntry(list, options).open, true);
  list[0] = Object.freeze({ ...run, activity: 'walk' });
  assert.equal(officialEntry(list, options).open, false);
});

test('성장용 달리기 힘은 장비 없이 세 코스를 센 공개 함수와 마지막 자리까지 같다', () => {
  for (const values of [[-0, 0, 0, 0, 0], [11, 12, 10, 12, 10], [100, 1, 100, 1, 99.9], [24.721, 33.3, 19.97, 20, 22]]) {
    const [cardio, tempo, endurance, sprint, legs] = values;
    assert.equal(growthPower(values), power({ cardio, tempo, endurance, sprint, legs }));
  }
});

test('심박 접근자는 한 번만 읽고, 나중에 접근자나 상속값으로 바뀐 칸도 기억하지 않는다', () => {
  const zones = [1, 2, 3, 4, 5];
  const frozen = Object.freeze({ ...run, zones });
  const original = growthRun(frozen, 0);
  let reads = 0;
  Object.defineProperty(zones, 0, { configurable: true, get: () => ++reads });
  for (const input of [frozen, frozen, { ...frozen }]) {
    const before = reads;
    const part = growthRun(input, 0);
    assert.equal(reads, before + 1);
    assert.equal(part.zones[0], reads);
    assert.notStrictEqual(part, original);
    assert.ok(!Object.isFrozen(part));
  }
  delete zones[0];
  const proto = Object.assign(Object.create(Array.prototype), { 0: 1 });
  Object.setPrototypeOf(zones, proto);
  assert.notStrictEqual(growthRun(frozen, 0), original);
  proto[0] = 7;
  assert.equal(growthRun(frozen, 0).zones[0], 7);
});

test('앱처럼 매번 새로 만든 기록과 심박도 내용이 같으면 같은 기록과 세션을 쓴다', () => {
  const route = Object.freeze([{ lat: 37, lon: 127, t: 0 }, { lat: 37.05, lon: 127, t: 1800 }].map(Object.freeze));
  const growthRoute = Object.freeze({ v: 1, td: Object.freeze([0, 0, 1800, 5000]) });
  for (const input of [{ route }, { growthRoute }, {}]) {
    for (const zones of [[0, 60, 0, 0, 0], { z1: 0, z2: 60 }]) {
      const fresh = () => ({ ...run, ...input, zones: structuredClone(zones) });
      const first = growthRun(fresh(), 0);
      const sessions = growthSessions([first], Infinity);
      assert.ok(Object.isFrozen(first) && Object.isFrozen(first.zones));
      assert.equal(first.zones[1], 30);
      const next = growthRun(fresh(), 0);
      assert.strictEqual(next, first);
      assert.strictEqual(growthRun(Object.freeze(fresh()), 0), first);
      assert.strictEqual(growthSessions([next], Infinity), sessions);
      const changed = fresh();
      changed.zones[Array.isArray(zones) ? 1 : 'z2'] = 61;
      const other = growthRun(changed, 0);
      assert.notStrictEqual(other, first);
      assert.deepStrictEqual(other, readRun(changed, { offset: 0 }));
      assert.strictEqual(growthRun(fresh(), 0), first);
    }
  }
});

test('내용 열쇠는 각 입력값과 시간대, 자료형, 없는 칸과 undefined, NaN과 -0을 구별한다', () => {
  const variants = [{}, { id: 'b' }, { startedAt: '2026-06-07T16:00:01Z' }, { durationSec: 1801 },
    { distanceM: 5401 }, { climbM: 0 }, { climbM: -0 }, { elevGainM: 0 }, { source: 'manual' },
    { recordingMethod: 'manual' }, { activity: 'run' }, { runCadenceShare: .5 }, { utcOffsetMinutes: 0 },
    { source: NaN }, { source: 'NaN' }, { source: 1 }, { source: '1' }, { source: null }, { source: undefined },
    { zones: [0, 1, 0, 0, 0] }, { zones: [-0, 1, 0, 0, 0] }, { zones: { z2: 1 } }, { zones: { z1: 0, z2: 1 } },
    { zones: null }, { zones: undefined }, { route: null }, { route: undefined }, { growthRoute: null },
    { route: Object.freeze([]) }, { route: Object.freeze([]) },
    { growthRoute: Object.freeze({ v: 1, td: null }) }, { growthRoute: Object.freeze({ v: 1, td: null }) }];
  const parts = variants.map((v) => growthRun({ ...run, ...v }, 0));
  assert.equal(new Set(parts).size, variants.length);
  for (const [i, v] of variants.entries()) {
    assert.strictEqual(growthRun({ ...run, ...v }, 0), parts[i]);
    assert.deepStrictEqual(parts[i], readRun({ ...run, ...v }, { offset: 0 }));
  }
  assert.notStrictEqual(growthRun({ ...run }, -0), parts[0]);
  assert.notStrictEqual(growthRun({ ...run }, 3600000), parts[0]);
  assert.throws(() => growthRun({ ...run, distanceM: NaN }, 0), RangeError);
});

test('접근자나 상속값이 있는 기록과 고칠 수 있는 길은 내용으로도 찾지 않는다', () => {
  const custom = Object.assign(Object.create({ source: 'health' }), run);
  for (const input of [custom, { ...run, get distanceM() { return run.distanceM; } },
    { ...run, get extra() { return 1; } }, { ...run, zones: { get z1() { return 2; } } },
    { ...run, route: [] }, { ...run, growthRoute: { v: 1, td: null } }]) {
    Object.freeze(input);
    const part = growthRun(input, 0);
    assert.notStrictEqual(growthRun(input, 0), part);
    assert.ok(!Object.isFrozen(part));
  }
});

test('세션 기억은 호출한 쪽에서 기록 배열을 고쳐도 앞선 목록과 비교한다', () => {
  const records = [growthRun(run, 0), growthRun({ ...run, id: 'b', startedAt: '2026-06-08T16:00:00Z' }, 0)];
  assert.equal(growthSessions(records, Infinity).length, 2);
  records[1] = growthRun({ ...run, source: 'manual' }, 0);
  assert.equal(growthSessions(records, Infinity).length, 1);
});

test('내용 기억 상한을 넘기거나 초기화하면 옛 기록은 다시 읽어 같은 값으로 센다', () => {
  clearGrowthCache();
  const first = growthRun({ ...run }, 0);
  for (let i = 0; i < 4096; i++) growthRun({ ...run, id: '한도' + i }, 0);
  const next = growthRun({ ...run }, 0);
  assert.notStrictEqual(next, first);
  assert.deepStrictEqual(next, first);
  assert.strictEqual(growthRun({ ...run }, 0), next);
  clearGrowthCache();
  assert.notStrictEqual(growthRun({ ...run }, 0), next);
});

test('선물 계산 뒤 가입 경계가 첫 기록과 같거나 기록 사이일 때도 새 계산과 같다', () => {
  const list = [run, { ...run, id: 'b', startedAt: '2026-06-08T02:00:00Z' }];
  for (const joinedAt of [run.startedAt, '2026-06-07T20:00:00Z', options.now]) {
    const joined = { ...options, profile: { joinedAt } };
    clearGrowthCache();
    const expected = rebuildBody(list, joined);
    clearGrowthCache();
    const gifts = giftDays(list, options);
    assert.deepStrictEqual(rebuildBody(list, joined), expected);
    assert.deepStrictEqual(giftDays(list, options), gifts);
  }
});
