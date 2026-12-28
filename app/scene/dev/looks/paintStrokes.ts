/** Brightnesses from 0 to 255, `size` to a side, that repeat in both directions. */
export type StrokeTile = {
  readonly size: number;
  readonly pixels: Uint8Array;
};

const TILE_SIZE = 256;
const STROKES = 700;
const MIN_LENGTH = 40;
const MAX_LENGTH = 110;
const MIN_WIDTH = 7;
const MAX_WIDTH = 16;
// The shares of a stroke's length by which every bristle is down, and after which they lift off.
const TOUCHDOWN = 0.15;
const LIFT_OFF = 0.7;
// How far a stroke leans off the tile's x axis, as a slope.
const MAX_LEAN = 0.14;
const MID_TONE = 128;
const TONE_RANGE = 130;
const BRISTLE_RANGE = 60;
const MAX_TONE = 255;
const SEED = 7;

/** Numbers from 0 to 1, the same ones every time: https://en.wikipedia.org/wiki/Linear_congruential_generator. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

function wrap(value: number): number {
  return ((value % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
}

/** Brush strokes laid over each other along the tile's x axis, each in its own tone and streaked by its bristles. */
export function paintStrokes(): StrokeTile {
  const random = seededRandom(SEED);
  const between = (low: number, high: number) => low + random() * (high - low);
  const pixels = new Uint8Array(TILE_SIZE * TILE_SIZE).fill(MID_TONE);
  for (let stroke = 0; stroke < STROKES; stroke += 1) {
    const left = Math.floor(random() * TILE_SIZE);
    const top = Math.floor(random() * TILE_SIZE);
    const length = between(MIN_LENGTH, MAX_LENGTH);
    const lean = between(-MAX_LEAN, MAX_LEAN);
    const tone = MID_TONE + (random() - 0.5) * TONE_RANGE;
    const width = Math.round(between(MIN_WIDTH, MAX_WIDTH));
    for (let across = 0; across < width; across += 1) {
      const bristle = tone + (random() - 0.5) * BRISTLE_RANGE;
      // Each bristle has its own start and end, which frays the stroke.
      const start = between(0, length * TOUCHDOWN);
      const end = between(length * LIFT_OFF, length);
      for (let along = Math.floor(start); along < end; along += 1) {
        const x = wrap(left + along);
        const y = wrap(top + across + Math.round(along * lean));
        pixels[y * TILE_SIZE + x] = Math.min(MAX_TONE, Math.max(0, bristle));
      }
    }
  }
  return { size: TILE_SIZE, pixels };
}
