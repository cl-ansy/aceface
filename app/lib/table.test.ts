import { describe, expect, it } from "vitest";

import { SEAT_COUNT } from "@game/blackjack/rules";
import type { TablePoint } from "@/lib/table";
import {
  BETTING_BOXES,
  boxPlacement,
  CUP_HOLDERS,
  stoolPlacement,
} from "@/lib/table";

const CENTRE_CUP_HOLDER = { x: 0, z: 4.84 };
const FIRST_BASE_CUP_HOLDER = { x: 9.29, z: -4.19 };

function xs(points: ReadonlyArray<TablePoint>): Array<number> {
  return points.map((point) => point.x);
}

describe("BETTING_BOXES", () => {
  it("has a box for every seat", () => {
    expect(BETTING_BOXES).toHaveLength(SEAT_COUNT);
  });

  it("runs from the dealer's left to their right", () => {
    expect(xs(BETTING_BOXES)).toEqual(
      xs(BETTING_BOXES).toSorted((a, b) => b - a),
    );
  });
});

describe("CUP_HOLDERS", () => {
  it("has a cup holder for every seat", () => {
    expect(CUP_HOLDERS).toHaveLength(SEAT_COUNT);
  });

  it("runs from the dealer's left to their right", () => {
    expect(xs(CUP_HOLDERS)).toEqual(xs(CUP_HOLDERS).toSorted((a, b) => b - a));
  });
});

describe("stoolPlacement", () => {
  it("puts the centre seat's stool straight out from its cup holder", () => {
    const stool = stoolPlacement(CENTRE_CUP_HOLDER);

    expect([stool.x, stool.z > CENTRE_CUP_HOLDER.z]).toEqual([0, true]);
  });

  it("leaves the centre seat's stool unturned", () => {
    expect(stoolPlacement(CENTRE_CUP_HOLDER).rotationY).toBeCloseTo(0);
  });

  it("puts first base's stool outside the table on the shoe's side", () => {
    const stool = stoolPlacement(FIRST_BASE_CUP_HOLDER);

    expect(stool.x).toBeGreaterThan(FIRST_BASE_CUP_HOLDER.x);
  });
});

describe("boxPlacement", () => {
  it("leaves the centre box unturned", () => {
    expect(boxPlacement({ x: 0, z: 0.99 }).rotationY).toBeCloseTo(0);
  });

  it("turns first base's box toward the shoe's side", () => {
    expect(boxPlacement({ x: 5.24, z: -1.33 }).rotationY).toBeGreaterThan(0);
  });
});
