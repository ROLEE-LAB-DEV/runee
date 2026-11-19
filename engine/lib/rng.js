const encoder = new TextEncoder();

/** @param {string} value */
function fnv1a32(value) {
  let hash = 0x811c9dc5;
  for (const byte of encoder.encode(value)) hash = Math.imul(hash ^ byte, 0x01000193);
  return hash >>> 0;
}

/** @param {string} key @returns {() => number} */
export function seededRandom(key) {
  let state = fnv1a32(key);
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** @param {number} seed */
export function validateSeed(seed) {
  if (!Number.isSafeInteger(seed) || seed < 0) throw new RangeError('Invalid race seed');
}
