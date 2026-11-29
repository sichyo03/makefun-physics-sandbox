// A tiny seeded random number generator (xorshift32): the same seed always gives the same
// stream, which is what makes the screenshot scenes repeatable frame for frame.

export function createRandom(seed) {
  let state = (seed | 0) || 0x9e3779b9;
  return function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state |= 0;
    return (state >>> 0) / 4294967296;
  };
}

/** A float in [min, max) from the given generator. */
export function range(random, min, max) {
  return min + random() * (max - min);
}
