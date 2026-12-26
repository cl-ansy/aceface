import { describe, expect, it } from "vitest";

import { SPOTS } from "@aceface/engine/roulette";

import { payoutText, spotName } from "@/scene/roulette/hud/spotText";

function spotOf(spotId: string) {
  const spot = SPOTS.find(({ id }) => id === spotId);
  if (spot === undefined) {
    throw new Error(`No spot ${spotId}`);
  }
  return spot;
}

describe("spotText", () => {
  it.each([
    ["00", "00", "35 to 1"],
    ["17-20", "17 and 20", "17 to 1"],
    ["0-00-2", "0, 00 and 2", "11 to 1"],
    ["17-18-20-21", "17, 18, 20 and 21", "8 to 1"],
    ["4-5-6-7-8-9", "4 to 9", "5 to 1"],
    ["dozen2", "2nd dozen", "2 to 1"],
    ["column3", "3rd column", "2 to 1"],
    ["low", "1 to 18", "1 to 1"],
  ])("calls %s %s, at %s", (id, name, payout) => {
    const spot = spotOf(id);

    expect([spotName(spot), payoutText(spot)]).toEqual([name, payout]);
  });

  it("never gives two spots one name", () => {
    expect(new Set(SPOTS.map(spotName)).size).toBe(SPOTS.length);
  });
});
