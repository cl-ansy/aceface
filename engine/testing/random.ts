const UINT32_RANGE = 2 ** 32;

export type Random = {
  readonly next: () => number;
  readonly int: (bound: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly flip: () => boolean;
  readonly pick: <T>(items: ReadonlyArray<T>) => T;
};

/** mulberry32: small, seedable and good enough to pick test moves. */
export function seededRandom(seed: number): Random {
  let current = seed >>> 0;
  const next = () => {
    current = (current + 0x6d_2b_79_f5) >>> 0;
    let mixed = current;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
  const int = (bound: number) => Math.floor(next() * bound);
  return {
    next,
    int,
    chance: (probability) => next() < probability,
    flip: () => next() < 0.5,
    pick: (items) => {
      const item = items[int(items.length)];
      if (item === undefined) {
        throw new Error("Can't pick from an empty list");
      }
      return item;
    },
  };
}
