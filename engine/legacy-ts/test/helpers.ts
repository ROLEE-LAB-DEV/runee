import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export function fixture<T>(name: string): T[] {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
}

export function close(actual: unknown, expected: unknown, path = 'result'): void {
  if (typeof expected === 'number') {
    assert.equal(typeof actual, 'number', path);
    const tolerance = Math.max(1e-9, Math.abs(expected) * 1e-11);
    assert.ok(Math.abs((actual as number) - expected) <= tolerance, `${path}: ${actual} vs Python ${expected}`);
  } else if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), path);
    assert.equal(actual.length, expected.length, path);
    expected.forEach((value, i) => close(actual[i], value, `${path}[${i}]`));
  } else if (expected !== null && typeof expected === 'object') {
    assert.ok(actual !== null && typeof actual === 'object', path);
    for (const [key, value] of Object.entries(expected)) {
      close((actual as Record<string, unknown>)[key], value, `${path}.${key}`);
    }
  } else {
    assert.equal(actual, expected, path);
  }
}
