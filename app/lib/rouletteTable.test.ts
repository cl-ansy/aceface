import { describe, expect, it } from "vitest";

import { ROULETTE_TABLE } from "@/lib/rouletteTable";

const POCKETS = 38;
// A line on each side of the 12 streets and of the 3 columns.
const STREET_LINES = 13;
const COLUMN_LINES = 4;

const { felt, layout, wheel } = ROULETTE_TABLE;

function ascending(values: ReadonlyArray<number>): Array<number> {
  return [...new Set(values)].toSorted((a, b) => a - b);
}

describe("ROULETTE_TABLE", () => {
  it("has 38 different pockets", () => {
    expect(new Set(wheel.pockets).size).toBe(POCKETS);
  });

  it("lists each pocket once", () => {
    expect(wheel.pockets).toHaveLength(POCKETS);
  });

  it("has a line on each side of every street", () => {
    expect(layout.streetXs).toHaveLength(STREET_LINES);
  });

  it("runs its street lines away from the zeros", () => {
    expect(layout.streetXs).toEqual(ascending(layout.streetXs));
  });

  it("has a line on each side of every column", () => {
    expect(layout.columnZs).toHaveLength(COLUMN_LINES);
  });

  it("runs its column lines from the dealer's side", () => {
    expect(layout.columnZs).toEqual(ascending(layout.columnZs));
  });

  it("keeps the layout's length inside the felt", () => {
    const xs = [felt.minX, layout.zeros.minX, layout.columnBetsMaxX, felt.maxX];

    expect(xs).toEqual(ascending(xs));
  });

  it("keeps the layout's width inside the felt", () => {
    const zs = [
      felt.minZ,
      ...layout.columnZs,
      layout.evenMoney.maxZ,
      felt.maxZ,
    ];

    expect(zs).toEqual(ascending(zs));
  });
});
