import { describe, expect, it } from "vitest";
import { z } from "zod";

import chipList from "/public/assets/chips/chips.json?raw";
import chipTexture from "/public/assets/chips/chips.ktx2?inline";

import {
  CHIP_DENOMINATIONS,
  chipStack,
  MAX_CHIPS_PER_STACK,
  MAX_PURSE_CHIPS,
  purseRuns,
} from "@/scene/blackjack/chips";

// The KTX2 header: a 12-byte identifier, then uint32 fields vkFormat,
// typeSize, pixelWidth, pixelHeight, pixelDepth and layerCount.
const LAYER_COUNT_OFFSET = 32;

describe("chipStack", () => {
  it("breaks the credits largest first", () => {
    expect(chipStack(1250)).toEqual([10, 1, 1]);
  });

  it("draws no chip for a fraction of a credit", () => {
    expect(chipStack(150)).toEqual([1]);
  });

  it("stops at the most chips a stack shows", () => {
    expect(chipStack(100_000_000)).toHaveLength(MAX_CHIPS_PER_STACK);
  });
});

function bytesOf(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

describe("the chip texture", () => {
  it("lists its layers in CHIP_DENOMINATIONS order", () => {
    expect(z.array(z.number()).parse(JSON.parse(chipList))).toEqual(
      CHIP_DENOMINATIONS,
    );
  });

  it("has a layer for every value", () => {
    const view = new DataView(bytesOf(chipTexture).buffer);

    expect(view.getUint32(LAYER_COUNT_OFFSET, true)).toBe(
      CHIP_DENOMINATIONS.length,
    );
  });
});

describe("purseRuns", () => {
  it("breaks the credits largest first", () => {
    expect(purseRuns(98_800)).toEqual([
      { denomination: 50, chips: 19 },
      { denomination: 25, chips: 1 },
      { denomination: 10, chips: 1 },
      { denomination: 1, chips: 3 },
    ]);
  });

  it("stops at the most chips a purse shows", () => {
    const chips = purseRuns(100_000_000).reduce(
      (total, run) => total + run.chips,
      0,
    );

    expect(chips).toBe(MAX_PURSE_CHIPS);
  });
});
