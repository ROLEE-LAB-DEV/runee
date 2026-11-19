import assert from 'node:assert/strict';
import test from 'node:test';
import { PythonRandom } from '../src/rng.ts';
import { fixture } from './helpers.ts';

type Sample = { seed: string; first: number[]; skip: number; next: number[]; shuffled: number[] };

for (const sample of fixture<Sample>('rng')) {
  test(`rng / Python / ${sample.seed}`, () => {
    const rng = new PythonRandom(BigInt(sample.seed));
    assert.deepEqual(sample.first.map(() => rng.random()), sample.first);
    for (let i = 0; i < sample.skip; i++) rng.random();
    assert.deepEqual(sample.next.map(() => rng.random()), sample.next);
    const deck = sample.shuffled.map((_, i) => i);
    rng.shuffle(deck);
    assert.deepEqual(deck, sample.shuffled);
  });
}
