import { describe, expect, it } from "vitest";
import { z } from "zod";

import chipList from "/public/assets/chips/chips.json?raw";
import chipTexture from "/public/assets/chips/chips.ktx2?inline";

import { CHIP_DENOMINATIONS } from "@/lib/chips";

// The KTX2 header: a 12-byte identifier, then uint32 fields vkFormat,
// typeSize, pixelWidth, pixelHeight, pixelDepth and layerCount.
const LAYER_COUNT_OFFSET = 32;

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
