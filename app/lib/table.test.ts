import { describe, expect, it } from "vitest";

import { SEAT_COUNT } from "@game/blackjack/rules";
import type { TablePoint } from "@/lib/table";
import {
  boxPlacement,
  DEFAULT_TABLE,
  stoolPlacement,
  TABLE,
  tableChoice,
} from "@/lib/table";

const CENTRE_SEAT = 3;
const FIRST_BASE = 0;
const CENTRE_CUP_HOLDER = TABLE.cupHolders[CENTRE_SEAT]!;
const FIRST_BASE_CUP_HOLDER = TABLE.cupHolders[FIRST_BASE]!;

function xs(points: ReadonlyArray<TablePoint>): Array<number> {
  return points.map((point) => point.x);
}

describe("bettingBoxes", () => {
  it("has a box for every seat", () => {
    expect(TABLE.bettingBoxes).toHaveLength(SEAT_COUNT);
  });

  it("runs from the dealer's left to their right", () => {
    expect(xs(TABLE.bettingBoxes)).toEqual(
      xs(TABLE.bettingBoxes).toSorted((a, b) => b - a),
    );
  });
});

describe("cupHolders", () => {
  it("has a cup holder for every seat", () => {
    expect(TABLE.cupHolders).toHaveLength(SEAT_COUNT);
  });

  it("runs from the dealer's left to their right", () => {
    expect(xs(TABLE.cupHolders)).toEqual(
      xs(TABLE.cupHolders).toSorted((a, b) => b - a),
    );
  });
});

describe("stoolPlacement", () => {
  it("puts the centre seat's stool on the line out from the rail centre through its cup holder", () => {
    const stool = stoolPlacement(CENTRE_CUP_HOLDER);

    expect(
      Math.atan2(stool.x - TABLE.railCentre.x, stool.z - TABLE.railCentre.z),
    ).toBeCloseTo(
      Math.atan2(
        CENTRE_CUP_HOLDER.x - TABLE.railCentre.x,
        CENTRE_CUP_HOLDER.z - TABLE.railCentre.z,
      ),
    );
  });

  it("puts the centre seat's stool past its cup holder", () => {
    expect(stoolPlacement(CENTRE_CUP_HOLDER).z).toBeGreaterThan(
      CENTRE_CUP_HOLDER.z,
    );
  });

  it("leaves the centre seat's stool unturned", () => {
    expect(stoolPlacement(CENTRE_CUP_HOLDER).rotationY).toBeCloseTo(0);
  });

  it("puts first base's stool outside the table on the shoe's side", () => {
    const stool = stoolPlacement(FIRST_BASE_CUP_HOLDER);

    expect(stool.x).toBeGreaterThan(FIRST_BASE_CUP_HOLDER.x);
  });
});

describe("tableChoice", () => {
  it("reads the old table", () => {
    expect(tableChoice("?table=old")).toBe("old");
  });

  it("reads the new table", () => {
    expect(tableChoice("?stats&table=new")).toBe("new");
  });

  it("falls back to the default without the param", () => {
    expect(tableChoice("?stats")).toBe(DEFAULT_TABLE);
  });

  it("falls back to the default for a table it doesn't know", () => {
    expect(tableChoice("?table=green")).toBe(DEFAULT_TABLE);
  });
});

describe("boxPlacement", () => {
  it("leaves the centre box unturned", () => {
    expect(
      boxPlacement(TABLE.bettingBoxes[CENTRE_SEAT]!).rotationY,
    ).toBeCloseTo(0);
  });

  it("turns first base's box toward the shoe's side", () => {
    expect(
      boxPlacement(TABLE.bettingBoxes[FIRST_BASE]!).rotationY,
    ).toBeGreaterThan(0);
  });
});
