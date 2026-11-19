import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGrowth } from '../src/growth.ts';
import type { GrowthDay, GrowthInput, GrowthRun } from '../src/growth.ts';
import { close, fixture } from './helpers.ts';

for (const scenario of fixture<{ name: string; input: GrowthInput; expected: GrowthDay[] }>('growth')) {
  test(`growth / Python / ${scenario.name}`, () => {
    const days = calculateGrowth(scenario.input);
    for (const expected of scenario.expected) close(days[expected.day], expected, `day ${expected.day}`);
  });
}

test('growth / same day order, split and later arrival', () => {
  const a: GrowthRun = { day: 0, distanceKm: 8, climbMeters: 300, minutes: [10, 30, 20, 15, 5] };
  const b: GrowthRun = { day: 2, distanceKm: 7, minutes: [11, 20, 10, 30, 0] };
  const part: GrowthRun = { day: 0, distanceKm: 4, climbMeters: 150, minutes: [5, 15, 10, 7.5, 2.5] };
  const whole = calculateGrowth({ days: 8, runs: [a, b] });
  assert.deepEqual(calculateGrowth({ days: 8, runs: [b, part, part] }), whole);
  assert.deepEqual(calculateGrowth({ days: 8, runs: [part, b, part] }), whole);
  assert.notDeepEqual(calculateGrowth({ days: 8, runs: [b] }).at(-1)?.xp, whole.at(-1)?.xp);
});

test('growth / exclude manual, zero-minute and overlapping records', () => {
  const original: GrowthRun = { day: 0, distanceKm: 4, minutes: [0, 32, 0, 0, 0], interval: [10, 1930] };
  const duplicate: GrowthRun = { ...original, interval: [12, 1928], distanceKm: 25 };
  const adjacent: GrowthRun = { ...original, interval: [1930, 3850] };
  const excluded: GrowthRun[] = [
    { ...original, interval: [0, 4000], manual: true },
    { ...original, interval: [0, 4000], minutes: [0, 0, 0, 0, 0] },
    duplicate,
  ];
  assert.deepEqual(
    calculateGrowth({ days: 1, runs: [adjacent, ...excluded, original] }),
    calculateGrowth({ days: 1, runs: [original, adjacent] }),
  );
});

test('growth / distance cap uses previously recognized distance', () => {
  const runs: GrowthRun[] = Array.from({ length: 3 }, (_, day) => ({
    day, minutes: [0, 50, 0, 0, 0], distanceKm: 40,
  }));
  const result = calculateGrowth({ days: 3, runs });
  close(result.map((day) => day.recognizedDistanceKm), [5.5, 6.05, 6.655]);
});

test('growth / rest pauses form, never reduces mastery', () => {
  const result = calculateGrowth({
    days: 10, runs: [{ day: 2, minutes: [0, 35, 0, 0, 0], distanceKm: 5 }], restModeDays: [3, 4],
  });
  assert.deepEqual(result[4].dailyFormXp, result[2].dailyFormXp);
  assert.deepEqual(result[5].xp, result[4].xp);
  assert.ok(result[5].dailyFormXp[0] < result[4].dailyFormXp[0]);
  assert.ok(result[9].masteryAverage >= result[2].masteryAverage);
});
