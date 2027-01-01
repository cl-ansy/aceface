import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { assetBytes } from "@/lib/assets";
import {
  BLACKJACK_ASSETS,
  loadingPercentageAtom,
  pageAssetsAtom,
  recordLoadedBytes,
  resetLoadedBytes,
} from "@/scene/common/loaders/loadingProgress";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";
import { CHIPS_MODEL_PATH } from "@/scene/common/meshes/gltf/chipsModel";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import { TABLE_MODEL_PATH } from "@/scene/common/meshes/gltf/tableModel";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";
import { atomStore } from "@/state/store";

const TOTAL_BYTES =
  assetBytes(TABLE_MODEL_PATH) +
  assetBytes(CHIPS_MODEL_PATH) +
  assetBytes(CARD_TEXTURE_PATH) +
  assetBytes(CHIP_TEXTURE_PATH);

function percentage(): number {
  return atomStore.get(loadingPercentageAtom);
}

beforeEach(() => {
  resetLoadedBytes();
});

afterEach(() => {
  atomStore.set(pageAssetsAtom, BLACKJACK_ASSETS);
});

describe("loadingPercentageAtom", () => {
  it("weighs each file by its bytes", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, assetBytes(TABLE_MODEL_PATH));

    expect(percentage()).toBeCloseTo(
      (assetBytes(TABLE_MODEL_PATH) / TOTAL_BYTES) * 100,
    );
  });

  it("takes a file's latest count in place of its last one", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, 1_000_000);
    recordLoadedBytes(TABLE_MODEL_PATH, 2_000_000);

    expect(percentage()).toBeCloseTo((2_000_000 / TOTAL_BYTES) * 100);
  });

  it("doesn't drop when another file starts", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, assetBytes(TABLE_MODEL_PATH));
    const before = percentage();

    recordLoadedBytes(CHIP_TEXTURE_PATH, 1);

    expect(percentage()).toBeGreaterThan(before);
  });

  it("reaches 100 once every file is in", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, assetBytes(TABLE_MODEL_PATH));
    recordLoadedBytes(CHIPS_MODEL_PATH, assetBytes(CHIPS_MODEL_PATH));
    recordLoadedBytes(CARD_TEXTURE_PATH, assetBytes(CARD_TEXTURE_PATH));
    recordLoadedBytes(CHIP_TEXTURE_PATH, assetBytes(CHIP_TEXTURE_PATH));

    expect(percentage()).toBeCloseTo(100);
  });

  it("reaches 100 on another table's own files", () => {
    atomStore.set(pageAssetsAtom, [ROULETTE_MODEL_PATH]);

    recordLoadedBytes(ROULETTE_MODEL_PATH, assetBytes(ROULETTE_MODEL_PATH));

    expect(percentage()).toBeCloseTo(100);
  });
});
