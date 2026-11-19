import assert from 'node:assert/strict';
import test from 'node:test';
import { appliedGear, characterBand, gearAllocation, runRace } from '../src/race.ts';
import type { Checkpoint, RaceEvent, RaceOptions } from '../src/race.ts';
import type { RaceEntrant } from '../src/types.ts';
import { close, fixture } from './helpers.ts';

type RaceCase = {
  name: string; entrants: RaceEntrant[];
  options: Omit<RaceOptions, 'seed'> & { seed: string | number };
  expected: { times: number[]; order: string[]; checkpoints: Checkpoint[]; events: RaceEvent[] };
};

const cases = fixture<RaceCase>('race');
for (const scenario of cases) {
  test(`race / Python / ${scenario.name}`, () => {
    const options = { ...scenario.options, seed: BigInt(scenario.options.seed) };
    const actual = runRace(scenario.entrants, options);
    close(actual.times, scenario.expected.times);
    assert.deepEqual(actual.result.map(({ name }) => name), scenario.expected.order);
    assert.deepEqual(actual.replay.checkpoints, scenario.expected.checkpoints);
    assert.deepEqual(actual.replay.events, scenario.expected.events);
    assert.equal(actual.replay.format, 'runee-race-replay/0.1');
    assert.deepEqual(runRace(scenario.entrants, options), actual);
  });
}

test('race / Python fixtures exercise all replay events', () => {
  const eventTypes = new Set(cases.flatMap(({ expected }) => expected.events.map(({ type }) => type)));
  assert.deepEqual(eventTypes, new Set(['스퍼트 시작', '막힘', '탈진', '추월']));
});

test('race / gear caps, priority and bare division', () => {
  const gear = { shoes: [2, 0, 0, 0, 0], apparel: [0.5, 0.75, 0, 0, 0], pet: [0, 1, 1, 0, 0] } as const;
  assert.deepEqual(appliedGear(gear), [1.5, 1.5, 0, 0, 0]);
  assert.deepEqual(gearAllocation(gear).bySlot, {
    shoes: [1.5, 0, 0, 0, 0], apparel: [0, 0.75, 0, 0, 0], pet: [0, 0.75, 0, 0, 0],
  });
  const entrant = { name: 'test', strategy: '균형', stats: [50, 50, 50, 50, 50] } as const;
  const options = { distanceMeters: 5000, seed: 456 } as const;
  assert.deepEqual(runRace([{ ...entrant, gear }], options), runRace([entrant], options));
  assert.notDeepEqual(runRace([{ ...entrant, gear }], { ...options, division: 'open' }).times, runRace([entrant], options).times);
  assert.equal(characterBand([19.9, 19.9, 19.9, 19.9, 19.9]), 1);
  assert.equal(characterBand([20, 20, 20, 20, 20]), 2);
  assert.equal(characterBand([100, 100, 100, 100, 100]), 8);
});
