import { describe, expect, it } from "vitest";

import { actionSlots, offerFor } from "@/scene/blackjack/actions/actionSlots";

describe("actionSlots", () => {
  it("keeps Hit first and Surrender last whatever order the actions come in", () => {
    const order = actionSlots(["surrender", "double", "hit"]).map(
      ({ action }) => action,
    );

    expect(order).toEqual(["hit", "stand", "double", "split", "surrender"]);
  });

  it("disables the actions that aren't legal", () => {
    const enabled = actionSlots(["hit", "stand"]).map(({ enabled }) => enabled);

    expect(enabled).toEqual([true, true, false, false, false]);
  });

  it("keeps every slot when nothing is legal", () => {
    expect(actionSlots([])).toHaveLength(5);
  });
});

describe("offerFor", () => {
  it("finds insurance", () => {
    expect(offerFor(["insurance"])).toBe("insurance");
  });

  it("finds even money", () => {
    expect(offerFor(["evenMoney"])).toBe("evenMoney");
  });

  it("finds nothing while you play a hand", () => {
    expect(offerFor(["hit", "stand"])).toBeNull();
  });
});
