import assert from 'node:assert/strict';
import test from 'node:test';
import {
  recentBest5k, registrationBand, runCombinedContest, runRecordContest, simulationAgeGrading, skillBand,
} from '../src/contests.ts';
import type { CombinedEntrant, CombinedOptions, ContestWorkout, RecordEntrant } from '../src/contests.ts';
import { close, fixture } from './helpers.ts';

type CombinedCase = {
  name: string; entrants: CombinedEntrant[]; options: CombinedOptions;
  expected: { entrants: { name: string; score: number; delaySeconds: number }[]; order: string[]; realOrder: string[] }[];
};

for (const scenario of fixture<CombinedCase>('combined')) {
  test(`combined / Python / ${scenario.name}`, () => {
    const result = runCombinedContest(scenario.entrants, scenario.options);
    assert.equal(result.heats.length, scenario.expected.length);
    for (const [i, heat] of result.heats.entries()) {
      close(heat.entrants, scenario.expected[i].entrants, `heat ${i}`);
      assert.deepEqual(heat.finish.map(({ name }) => name), scenario.expected[i].order);
      assert.deepEqual(heat.realRanking.map(({ name }) => name), scenario.expected[i].realOrder);
      heat.finish.forEach(({ rank }, i) => assert.equal(rank, i + 1));
      if (scenario.options.method === 'handicap') {
        assert.deepEqual(heat.replay.result.map(({ name }) => name), scenario.expected[i].order);
      }
    }
  });
}

type RecordCase = {
  name: string; entrants: RecordEntrant[];
  expected: { absolute: object[]; adjusted: object[] };
};

const recordOptions = {
  distanceMeters: 5000, opensSeconds: 1000, closesSeconds: 10000, ageGrading: simulationAgeGrading,
} as const;

for (const scenario of fixture<RecordCase>('record')) {
  test(`record / Python / ${scenario.name}`, () => {
    const result = runRecordContest(scenario.entrants, recordOptions);
    close(result.absolute, scenario.expected.absolute);
    close(result.adjusted, scenario.expected.adjusted);
    result.adjusted.forEach(({ rank }, i) => assert.equal(rank, i + 1));
  });
}

test('contests / 90-day registration, promotion and demotion after slower records', () => {
  const data = [{ day: 9, adjustedSeconds: 1000 }, { day: 10, adjustedSeconds: 1510 }, { day: 80, adjustedSeconds: 1560 }];
  assert.equal(recentBest5k(100, data), 1510);
  assert.equal(skillBand([1400, 1500], 1510, 1390), 1);
  assert.equal(skillBand([1400, 1500], 1390, 1580), 1);
  assert.equal(skillBand([1400, 1500]), 'provisional');
  assert.equal(registrationBand([1400, 1500], 100, data.slice(0, 2), 1), 1);
  assert.equal(registrationBand([1400, 1500], 100, data.slice(0, 2), 1, 28), 3);
  assert.equal(registrationBand([1400, 1500], 100, data, 1), 3);
});

test('combined / fixed bands merge small fields and tiny contests keep scores', () => {
  const entrants: CombinedEntrant[] = Array.from({ length: 9 }, (_, i) => ({
    name: `C${i}`, stats: [35, 40, 45, 38, 42], strategy: '균형',
    adjustedSeconds: 1100 + i * 100, registered5kSeconds: 1100 + i * 100,
  }));
  const result = runCombinedContest(entrants, { seed: 42, bandCutoffsSeconds: [1500, 1800] });
  assert.deepEqual(result.heats.map(({ band, entrants }) => [band, entrants.length]), [[1, 9]]);
  const small = runCombinedContest(entrants.slice(0, 3), { seed: 42 });
  assert.equal(small.ranked, false);
  assert.deepEqual(small.heats[0].finish.map(({ rank }) => rank), [null, null, null]);
});

test('combined / stored band prevents demotion and missing routes cannot place', () => {
  const entrants: CombinedEntrant[] = Array.from({ length: 8 }, (_, i) => ({
    name: `runner-${i}`, stats: [50, 50, 50, 50, 50], strategy: '균형',
    adjustedSeconds: i < 4 ? 1300 + i * 60 : 2000 + i * 60,
    registered5kSeconds: 2000 + i * 60, registeredBand: i === 3 ? 1 : 2,
    routeVerified: i !== 0,
  }));
  const { heats } = runCombinedContest(entrants, { seed: 4, bandCutoffsSeconds: [1450] });
  assert.deepEqual(heats.map(({ band, entrants }) => [band, entrants.length]), [[1, 4], [2, 4]]);
  assert.equal(heats[0].finish[0].name, 'runner-0');
  assert.deepEqual(heats[0].finish.map(({ podium }) => podium), [null, 1, 2, 3]);
});

test('record / best eligible record, route verification, holds and age table', () => {
  const base: ContestWorkout = {
    id: 'valid', startSeconds: 1200, receivedSeconds: 6000, elapsedSeconds: 1700,
    distanceMeters: 5000, source: 'health', route: { verified: true },
  };
  const entry = (name: string, workouts: ContestWorkout[], age = 35): RecordEntrant => ({
    name, age, sex: 'male', workouts,
  });
  const result = runRecordContest([
    entry('route missing', [{ ...base, route: undefined, elapsedSeconds: 1400 }]),
    entry('exact', [
      { ...base, id: 'fast-manual', source: 'manual', elapsedSeconds: 1200 },
      { ...base, id: 'late', receivedSeconds: 96401, elapsedSeconds: 1250 },
      { ...base, id: 'at-grace', receivedSeconds: 96400, distanceMeters: 6000, distanceTimes: { 5000: 1500 } },
    ]),
    entry('estimated', [{ ...base, distanceMeters: 6250, elapsedSeconds: 2000 }]),
    entry('route checked', [
      { ...base, id: 'held', kmSplitSeconds: [149], elapsedSeconds: 1300 },
      { ...base, id: 'jump', route: { verified: true, segments: [
        { meters: 99, seconds: 1, fromAccuracyMeters: 15, toAccuracyMeters: 10 },
      ] } },
      { ...base, id: 'bad distance', route: { verified: true, distanceMeters: 5600 } },
      { ...base, route: { verified: true, segments: [
        { meters: 20, seconds: 1, fromAccuracyMeters: 15, toAccuracyMeters: 10 },
      ] } },
    ], 60),
  ], { ...recordOptions, ageGrading: { version: 'sample-table', factor: ({ age }) => age === 60 ? 0.8 : 1 } });
  assert.deepEqual(result.absolute.map(({ name, seconds, podium, estimated }) => [name, seconds, podium, estimated]), [
    ['route missing', 1400, null, false], ['exact', 1500, 1, false],
    ['estimated', 1600, 2, true], ['route checked', 1700, 3, false],
  ]);
  assert.equal(result.adjusted[0].name, 'route checked');
  assert.equal(result.adjusted[0].adjustedSeconds, 1360);
  assert.equal(result.ageGradingVersion, 'sample-table');
  assert.deepEqual(result.held.map(({ reasons }) => reasons[0]), ['빠른 구간', '순간 이동', '경로 거리 차이']);
});

test('record / fewer than four valid entries becomes an unranked time trial', () => {
  const result = runRecordContest([{
    name: 'one', age: 33, sex: 'female',
    workouts: [{ id: 'one', startSeconds: 1200, receivedSeconds: 6000, elapsedSeconds: 1600, distanceMeters: 5000, source: 'health' }],
  }], recordOptions);
  assert.equal(result.ranked, false);
  assert.equal(result.adjusted[0].rank, null);
  assert.equal(result.adjusted[0].podium, null);
});
