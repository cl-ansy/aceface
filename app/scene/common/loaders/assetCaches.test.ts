import { describe, expect, it } from "vitest";
import { preload, suspend } from "suspend-react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import {
  CARD_TEXTURE_KEY,
  CHIP_TEXTURE_KEY,
  clearAssetCaches,
} from "@/scene/common/loaders/assetCaches";
import {
  loadingPercentageAtom,
  recordLoadedBytes,
} from "@/scene/common/loaders/loadingProgress";
import { TABLE_MODEL_PATH } from "@/scene/common/meshes/gltf/tableModel";
import { atomStore } from "@/state/store";

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

// suspend throws a promise when it starts a load, and the cached error when
// the last load failed.
function startsNewLoad(render: () => void): boolean {
  try {
    render();
  } catch (error) {
    return typeof error === "object" && error !== null && "then" in error;
  }
  return false;
}

describe("clearAssetCaches", () => {
  it("lets the card texture load again after a failure", async () => {
    const keys = [CARD_TEXTURE_KEY];
    preload(() => Promise.reject(new Error("503")), keys);
    await settle();

    clearAssetCaches();

    expect(startsNewLoad(() => suspend(() => Promise.resolve(), keys))).toBe(
      true,
    );
  });

  it("lets the chip texture load again after a failure", async () => {
    const keys = [CHIP_TEXTURE_KEY];
    preload(() => Promise.reject(new Error("503")), keys);
    await settle();

    clearAssetCaches();

    expect(startsNewLoad(() => suspend(() => Promise.resolve(), keys))).toBe(
      true,
    );
  });

  // These are the keys R3F's useLoader caches a load under.
  it("lets the table model load again after a failure", async () => {
    const keys = [GLTFLoader, TABLE_MODEL_PATH];
    preload(() => Promise.reject(new Error("503")), keys);
    await settle();

    clearAssetCaches();

    expect(startsNewLoad(() => suspend(() => Promise.resolve(), keys))).toBe(
      true,
    );
  });

  it("starts the loading bar over", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, 1_000_000);

    clearAssetCaches();

    expect(atomStore.get(loadingPercentageAtom)).toBe(0);
  });
});
