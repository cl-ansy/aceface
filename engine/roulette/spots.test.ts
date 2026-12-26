import { describe, expect, it } from "vitest";

import { spotCreditCents, SPOTS } from "./spots.ts";
import type { SpotKind } from "./spots.ts";
import { POCKETS } from "./wheel.ts";

const STAKE_CENTS = 3800;
const TWO_POCKETS_CENTS = 7600;

/** The published count of each bet on a double-zero layout, and what it pays to 1. */
const PUBLISHED: ReadonlyArray<{
  kind: SpotKind;
  count: number;
  odds: number;
}> = [
  { kind: "straight", count: 38, odds: 35 },
  { kind: "split", count: 62, odds: 17 },
  { kind: "street", count: 15, odds: 11 },
  { kind: "corner", count: 22, odds: 8 },
  { kind: "sixLine", count: 11, odds: 5 },
  { kind: "dozen", count: 3, odds: 2 },
  { kind: "column", count: 3, odds: 2 },
  { kind: "evenMoney", count: 6, odds: 1 },
];

function spotsOf(kind: SpotKind) {
  return SPOTS.filter((spot) => spot.kind === kind);
}

function pocketsOf(spotId: string) {
  return SPOTS.find(({ id }) => id === spotId)?.pockets;
}

describe("the spots", () => {
  it.each(PUBLISHED)("have $count of $kind", ({ kind, count }) => {
    expect(spotsOf(kind)).toHaveLength(count);
  });

  it("never repeat an id", () => {
    expect(new Set(SPOTS.map(({ id }) => id)).size).toBe(SPOTS.length);
  });

  it("have no five-number bet", () => {
    expect(SPOTS.filter(({ pockets }) => pockets.length === 5)).toEqual([]);
  });

  it.each([
    ["17-18", ["17", "18"]],
    ["17-20", ["17", "20"]],
    ["00-2-3", ["00", "2", "3"]],
    ["16-17-19-20", ["16", "17", "19", "20"]],
    ["31-32-33-34-35-36", ["31", "32", "33", "34", "35", "36"]],
    [
      "dozen2",
      ["13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24"],
    ],
    [
      "column3",
      ["3", "6", "9", "12", "15", "18", "21", "24", "27", "30", "33", "36"],
    ],
  ])("cover their numbers: %s", (spotId, pockets) => {
    expect(pocketsOf(spotId)).toEqual(pockets);
  });

  it("have none across the edge of the layout", () => {
    expect(pocketsOf("3-4")).toBeUndefined();
  });
});

describe("spotCreditCents", () => {
  it.each(PUBLISHED)("pays a $kind $odds to 1", ({ kind, odds }) => {
    const credits = spotsOf(kind).flatMap(({ id, pockets }) =>
      pockets.map((pocket) => spotCreditCents(id, STAKE_CENTS, pocket)),
    );

    expect(new Set(credits)).toEqual(new Set([STAKE_CENTS * (odds + 1)]));
  });

  it.each(["0", "00"] as const)("loses every outside bet to %s", (pocket) => {
    const outside = SPOTS.filter(({ kind }) =>
      ["dozen", "column", "evenMoney"].includes(kind),
    );

    const credits = outside.map(({ id }) =>
      spotCreditCents(id, STAKE_CENTS, pocket),
    );

    expect(credits.every((credit) => credit === 0)).toBe(true);
  });

  it("keeps a 5.26% edge on every spot", () => {
    const losses = SPOTS.map(({ id }) =>
      POCKETS.reduce(
        (lost, pocket) =>
          lost + STAKE_CENTS - spotCreditCents(id, STAKE_CENTS, pocket),
        0,
      ),
    );

    // Two of the 38 pockets' stakes: 2 / 38 is 5.26%.
    expect(new Set(losses)).toEqual(new Set([TWO_POCKETS_CENTS]));
  });
});
