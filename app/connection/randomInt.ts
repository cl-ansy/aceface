import type { RandomInt } from "@aceface/engine";

const UINT32_RANGE = 2 ** 32;

export type GetRandomValues = (
  array: Uint32Array<ArrayBuffer>,
) => Uint32Array<ArrayBuffer>;

/**
 * Draws 32-bit values and redraws any in the tail past the largest multiple
 * of the bound, so every result is equally likely.
 */
export function createRandomInt(getRandomValues: GetRandomValues): RandomInt {
  const buffer = new Uint32Array(1);
  return (bound) => {
    if (!Number.isInteger(bound) || bound < 1 || bound > UINT32_RANGE) {
      throw new RangeError(`No random int below ${bound}`);
    }
    const limit = UINT32_RANGE - (UINT32_RANGE % bound);
    for (;;) {
      const [value] = getRandomValues(buffer);
      if (value === undefined) {
        throw new Error("getRandomValues returned no values");
      }
      if (value < limit) {
        return value % bound;
      }
    }
  };
}
