import { describe, expect, it } from "vitest";

import { isBehindWall, LOBBY } from "@/lib/lobby";

const TURNS = [
  { turn: "unturned", rotationY: 0, outward: { x: 0, z: -1 } },
  { turn: "half turned", rotationY: Math.PI, outward: { x: 0, z: 1 } },
  { turn: "quarter turned", rotationY: Math.PI / 2, outward: { x: -1, z: 0 } },
];

describe.each(TURNS)("the wall of a bay $turn", ({ rotationY, outward }) => {
  const bay = { x: 26, z: 5, rotationY };
  const out = (distance: number) => ({
    x: bay.x + outward.x * distance,
    z: bay.z + outward.z * distance,
  });

  it("has a point past it behind it", () => {
    expect(isBehindWall(bay, out(LOBBY.bayDepth + 1))).toBe(true);
  });

  it("has a point short of it in front", () => {
    expect(isBehindWall(bay, out(LOBBY.bayDepth - 1))).toBe(false);
  });

  it("has a point far across the aisle in front", () => {
    expect(isBehindWall(bay, out(-60))).toBe(false);
  });
});
