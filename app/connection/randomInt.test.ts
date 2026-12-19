import { describe, expect, it } from "vitest";

import { createRandomInt } from "@/connection/randomInt";
import type { GetRandomValues } from "@/connection/randomInt";

const UINT32_MAX = 2 ** 32 - 1;

/** Hands out `values` in order, one per draw. */
function stubRandomValues(values: ReadonlyArray<number>): GetRandomValues {
  const queue = [...values];
  return (array) => {
    array[0] = queue.shift() ?? 0;
    return array;
  };
}

describe("createRandomInt", () => {
  it("redraws a value in the biased tail", () => {
    // 2^32 leaves 1 over a multiple of 3, so UINT32_MAX is the tail.
    const randomInt = createRandomInt(stubRandomValues([UINT32_MAX, 5]));

    expect(randomInt(3)).toBe(2);
  });

  it.each([0, 2.5, Number.NaN, 2 ** 32 + 1])(
    "refuses a bound of %s",
    (bound) => {
      const randomInt = createRandomInt(stubRandomValues([0]));

      expect(() => randomInt(bound)).toThrow(RangeError);
    },
  );

  it("refuses a source that returns no values", () => {
    const randomInt = createRandomInt(() => new Uint32Array(0));

    expect(() => randomInt(3)).toThrow("returned no values");
  });

  it("returns values below the bound", () => {
    const draws = [0, 6, 7, 1_000_000];
    const randomInt = createRandomInt(stubRandomValues(draws));

    const results = draws.map(() => randomInt(7));

    expect(results.every((result) => result < 7)).toBe(true);
  });
});
