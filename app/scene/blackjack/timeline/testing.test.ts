import { describe, expect, it } from "vitest";

import { pursePose } from "@/scene/blackjack/pieces/layout";
import { trayPose } from "@/scene/blackjack/pieces/rack";
import type { Move } from "@/scene/blackjack/timeline/moves";
import { rackCrowding } from "@/scene/blackjack/timeline/testing";
import { CHIP_MS } from "@/scene/blackjack/timeline/timing";
import { easeInOutCubic } from "@/scene/blackjack/timeline/tracks";
import { chipLayerIndex } from "@/scene/common/meshes/chipModel";

const SEAT = 3;
const DENOMINATION = 25;

/** A payout that starts at the purse and goes back into the rack's first place for its value. */
function payoutBackIntoTheRack(seed: string): Move {
  return {
    kind: "pass",
    piece: "chip",
    seed,
    from: pursePose(SEAT, 0),
    delayMs: 0,
    path: () => [
      {
        to: trayPose(DENOMINATION, 0),
        durationMs: CHIP_MS,
        easing: easeInOutCubic,
      },
    ],
    layer: chipLayerIndex(DENOMINATION),
    layerChange: null,
  };
}

describe("rackCrowding", () => {
  it("finds two payouts going back into one rack place at once", () => {
    const moves = [payoutBackIntoTheRack("a"), payoutBackIntoTheRack("b")];

    expect(rackCrowding(moves, new Map())).toEqual(["pass 0 with pass 1"]);
  });
});
