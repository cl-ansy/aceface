import { describe, expect, it } from "vitest";

import { POCKETS as ENGINE_POCKETS } from "@aceface/engine/roulette";

import { pocketAngle, ROULETTE_TABLE } from "@/lib/rouletteTable";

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

  it("has the pockets the engine draws from", () => {
    expect(wheel.pockets.toSorted()).toEqual(ENGINE_POCKETS.toSorted());
  });

  it("lists each pocket once", () => {
    expect(wheel.pockets).toHaveLength(POCKETS);
  });

  it("puts each odd number across from the next even one, and 0 from 00", () => {
    const across = wheel.pockets
      .slice(0, POCKETS / 2)
      .map((pocket, index) =>
        [pocket, wheel.pockets[index + POCKETS / 2]].toSorted(
          (a, b) => Number(a) - Number(b),
        ),
      )
      .toSorted(([a], [b]) => Number(a) - Number(b));
    const oddThenEven = Array.from({ length: POCKETS / 2 - 1 }, (_, index) => [
      String(index * 2 + 1),
      String(index * 2 + 2),
    ]);

    expect(across).toEqual([["0", "00"], ...oddThenEven]);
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

describe("pocketAngle", () => {
  it("is the first pocket's own angle", () => {
    expect(pocketAngle("0")).toBe(wheel.firstPocketAngle);
  });

  it("goes down by a pocket's width clockwise from above", () => {
    expect(pocketAngle("0") - pocketAngle("28")).toBeCloseTo(
      (2 * Math.PI) / POCKETS,
    );
  });
});
