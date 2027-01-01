import { describe, expect, it } from "vitest";
import { z } from "zod";

import { assetPath } from "@/lib/assets";
import { CHIP_DENOMINATIONS } from "@/lib/chips";
import { readAsset, readAssetText } from "@/lib/testing/readAsset";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";

// The KTX2 header: a 12-byte identifier, then uint32 fields vkFormat,
// typeSize, pixelWidth, pixelHeight, pixelDepth and layerCount.
const LAYER_COUNT_OFFSET = 32;

describe("the chip texture", () => {
  it("lists its layers in CHIP_DENOMINATIONS order", async () => {
    expect(
      z
        .array(z.number())
        .parse(JSON.parse(await readAssetText(assetPath("chips/chips.json")))),
    ).toEqual(CHIP_DENOMINATIONS);
  });

  it("has a layer for every value", async () => {
    const view = new DataView((await readAsset(CHIP_TEXTURE_PATH)).buffer);

    expect(view.getUint32(LAYER_COUNT_OFFSET, true)).toBe(
      CHIP_DENOMINATIONS.length,
    );
  });
});
