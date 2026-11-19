import type { Seed } from './types.ts';

// CPython random.Random: MT19937 with init_by_array for integer seeds.
const STATE_SIZE = 624;
const PERIOD_OFFSET = 397;
const MATRIX = 0x9908b0df;
const HIGH_BIT = 0x80000000;
const LOW_BITS = 0x7fffffff;

export class PythonRandom {
  private readonly state = new Uint32Array(STATE_SIZE);
  private index = STATE_SIZE;

  constructor(seed: Seed) {
    if (typeof seed === 'number' && !Number.isSafeInteger(seed)) {
      throw new RangeError('Use a safe integer or bigint seed');
    }
    let remaining = BigInt(seed);
    if (remaining < 0n) remaining = -remaining;
    const key: number[] = [];
    do {
      key.push(Number(remaining & 0xffffffffn));
      remaining >>= 32n;
    } while (remaining > 0n);

    const state = this.state;
    state[0] = 19650218;
    for (let i = 1; i < STATE_SIZE; i++) {
      state[i] = Math.imul(1812433253, state[i - 1] ^ (state[i - 1] >>> 30)) + i;
    }
    let i = 1;
    let j = 0;
    for (let k = Math.max(STATE_SIZE, key.length); k > 0; k--) {
      state[i] = (state[i] ^ Math.imul(state[i - 1] ^ (state[i - 1] >>> 30), 1664525)) + key[j] + j;
      if (++i >= STATE_SIZE) {
        state[0] = state[STATE_SIZE - 1];
        i = 1;
      }
      if (++j >= key.length) j = 0;
    }
    for (let k = STATE_SIZE - 1; k > 0; k--) {
      state[i] = (state[i] ^ Math.imul(state[i - 1] ^ (state[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= STATE_SIZE) {
        state[0] = state[STATE_SIZE - 1];
        i = 1;
      }
    }
    state[0] = HIGH_BIT;
  }

  private uint32(): number {
    const state = this.state;
    if (this.index === STATE_SIZE) {
      for (let i = 0; i < STATE_SIZE; i++) {
        const mixed = (state[i] & HIGH_BIT) | (state[(i + 1) % STATE_SIZE] & LOW_BITS);
        state[i] = state[(i + PERIOD_OFFSET) % STATE_SIZE] ^ (mixed >>> 1) ^ ((mixed & 1) ? MATRIX : 0);
      }
      this.index = 0;
    }
    let word = state[this.index++];
    word ^= word >>> 11;
    word ^= (word << 7) & 0x9d2c5680;
    word ^= (word << 15) & 0xefc60000;
    word ^= word >>> 18;
    return word >>> 0;
  }

  random(): number {
    const high = this.uint32() >>> 5;
    const low = this.uint32() >>> 6;
    return (high * 67108864 + low) / 9007199254740992;
  }

  uniform(min: number, max: number): number {
    return min + (max - min) * this.random();
  }

  shuffle<T>(items: T[]): void {
    for (let i = items.length - 1; i > 0; i--) {
      const limit = i + 1;
      const bits = 32 - Math.clz32(limit);
      let j: number;
      do {
        j = this.uint32() >>> (32 - bits);
      } while (j >= limit);
      [items[i], items[j]] = [items[j], items[i]];
    }
  }
}
