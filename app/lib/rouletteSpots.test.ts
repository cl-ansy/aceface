import { describe, expect, it } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";

import { pocketBox, spotAt, spotPoint, spotToward } from "@/lib/rouletteSpots";
import type { LayoutDirection } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";

const { layout } = ROULETTE_TABLE;

const TO_BOXES: LayoutDirection = { x: 1, z: 0 };
const TO_ZEROS: LayoutDirection = { x: -1, z: 0 };
const TO_PLAYERS: LayoutDirection = { x: 0, z: 1 };
const TO_DEALER: LayoutDirection = { x: 0, z: -1 };
const DIRECTIONS = [TO_BOXES, TO_ZEROS, TO_PLAYERS, TO_DEALER];

/** The spot this far across 17's box, from the zeros and from the dealer. */
function spotIn17(acrossX: number, acrossZ: number): string | undefined {
  const { minX, maxX, minZ, maxZ } = pocketBox("17");
  return spotAt({
    x: minX + (maxX - minX) * acrossX,
    z: minZ + (maxZ - minZ) * acrossZ,
  })?.id;
}

describe("where a spot's chips stand", () => {
  it("is a place of its own for every spot", () => {
    const places = SPOTS.map(({ id }) => JSON.stringify(spotPoint(id)));

    expect(new Set(places).size).toBe(SPOTS.length);
  });

  it("is where a tap gives that spot back", () => {
    expect(SPOTS.map(({ id }) => spotAt(spotPoint(id))?.id)).toEqual(
      SPOTS.map(({ id }) => id),
    );
  });

  it("runs along the zeros' line in the order of its numbers", () => {
    const [line = 0] = layout.streetXs;
    const onLine = SPOTS.filter(({ id }) => spotPoint(id).x === line);

    expect(
      onLine
        .toSorted((a, b) => spotPoint(b.id).z - spotPoint(a.id).z)
        .map(({ id }) => id),
    ).toEqual(["0-1", "0-1-2", "0-2", "0-00-2", "00-2", "00-2-3", "00-3"]);
  });
});

describe("the spot under a tap", () => {
  it.each([
    { place: "its middle", x: 0.5, z: 0.5, id: "17" },
    { place: "just inside its middle half", x: 0.27, z: 0.73, id: "17" },
    { place: "the zeros' side", x: 0.1, z: 0.5, id: "14-17" },
    { place: "the 2:1 side", x: 0.9, z: 0.5, id: "17-20" },
    { place: "the dealer's side", x: 0.5, z: 0.1, id: "17-18" },
    { place: "the players' side", x: 0.5, z: 0.9, id: "16-17" },
    { place: "one corner", x: 0.9, z: 0.1, id: "17-18-20-21" },
    { place: "the corner across", x: 0.1, z: 0.9, id: "13-14-16-17" },
  ])("is $id at $place of 17", ({ x, z, id }) => {
    expect(spotIn17(x, z)).toBe(id);
  });

  it("is the street on both sides of its line", () => {
    const { x, z } = spotPoint("16-17-18");
    const sides = [z - 0.04, z + 0.04].map(
      (near) => spotAt({ x, z: near })?.id,
    );

    expect(sides).toEqual(["16-17-18", "16-17-18"]);
  });

  it("is the dozen right up to the street's half of the gap", () => {
    const { x } = spotPoint("dozen2");

    expect(spotAt({ x, z: layout.dozens.minZ - 0.01 })?.id).toBe("dozen2");
  });

  it("is a zero in the point of its box", () => {
    const { z } = spotPoint("00");

    expect(spotAt({ x: layout.zeros.minX - 0.1, z })?.id).toBe("00");
  });

  it.each([
    { place: "past the 2:1 boxes", x: layout.columnBetsMaxX + 0.1, z: 0 },
    { place: "past the zeros", x: layout.zeros.minX - 0.3, z: 0 },
    { place: "on the dealer's side", x: 4, z: -1.1 },
    { place: "on the players' side", x: 4, z: layout.evenMoney.maxZ + 0.1 },
    { place: "beside the first dozen", x: 0, z: layout.dozens.maxZ },
    { place: "under the 2:1 boxes", x: 8, z: layout.dozens.maxZ },
  ])("is none $place", ({ x, z }) => {
    expect(spotAt({ x, z })).toBeNull();
  });
});

describe("the next spot over", () => {
  it.each([
    { way: "the 2:1 boxes", direction: TO_BOXES, id: "17-20" },
    { way: "the zeros", direction: TO_ZEROS, id: "14-17" },
    { way: "the dealer", direction: TO_DEALER, id: "17-18" },
    { way: "the players", direction: TO_PLAYERS, id: "16-17" },
  ])("from 17 toward $way is $id", ({ direction, id }) => {
    expect(spotToward("17", direction)?.id).toBe(id);
  });

  it("is none past the edge", () => {
    expect(spotToward("column1", TO_BOXES)).toBeNull();
  });

  it.each(["17", "0", "high"])("leads from %s to every spot", (start) => {
    const reached = new Set([start]);
    // A set takes what's added while it's walked.
    for (const id of reached) {
      for (const direction of DIRECTIONS) {
        const next = spotToward(id, direction);
        if (next !== null) {
          reached.add(next.id);
        }
      }
    }

    expect(reached.size).toBe(SPOTS.length);
  });
});
