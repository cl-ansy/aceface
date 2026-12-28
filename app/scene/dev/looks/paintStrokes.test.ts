import { describe, expect, it } from "vitest";

import type { StrokeTile } from "@/scene/dev/looks/paintStrokes";
import { paintStrokes } from "@/scene/dev/looks/paintStrokes";

/** The mean step in tone from each pixel of a column to its neighbour in the next, wrapping at the tile's edge. */
function stepAfterColumn({ size, pixels }: StrokeTile, column: number): number {
  const steps = Array.from({ length: size }, (_, row) =>
    Math.abs(
      (pixels[row * size + column] ?? 0) -
        (pixels[row * size + ((column + 1) % size)] ?? 0),
    ),
  );
  return steps.reduce((sum, step) => sum + step, 0) / size;
}

/** The mean step in tone from each pixel to the one `offset` further on in the tile. */
function meanStep({ pixels }: StrokeTile, offset: number): number {
  const total = pixels.reduce(
    (sum, tone, index) =>
      sum + Math.abs(tone - (pixels[(index + offset) % pixels.length] ?? 0)),
    0,
  );
  return total / pixels.length;
}

describe("paintStrokes", () => {
  it("fills a square tile", () => {
    const { size, pixels } = paintStrokes();

    expect(pixels).toHaveLength(size * size);
  });

  it("paints the same strokes every time", () => {
    expect(paintStrokes().pixels).toEqual(paintStrokes().pixels);
  });

  it("changes tone less along a stroke than across it", () => {
    const tile = paintStrokes();

    expect(meanStep(tile, 1)).toBeLessThan(meanStep(tile, tile.size) / 2);
  });

  it("meets itself with no seam", () => {
    const tile = paintStrokes();
    const inner = Array.from({ length: tile.size - 1 }, (_, column) =>
      stepAfterColumn(tile, column),
    );

    expect(stepAfterColumn(tile, tile.size - 1)).toBeLessThanOrEqual(
      Math.max(...inner),
    );
  });
});
