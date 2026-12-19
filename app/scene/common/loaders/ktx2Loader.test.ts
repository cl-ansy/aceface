import { afterEach, describe, expect, it, vi } from "vitest";
import { CompressedTexture, RGBA_ASTC_4x4_Format } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

import { AnisotropicKtx2Loader } from "@/scene/common/loaders/ktx2Loader";

const ANISOTROPY = 16;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AnisotropicKtx2Loader", () => {
  it("gives each texture it loads its anisotropy", async () => {
    vi.spyOn(KTX2Loader.prototype, "load").mockImplementation(
      (_url, onLoad) => {
        onLoad(new CompressedTexture([], 1, 1, RGBA_ASTC_4x4_Format));
      },
    );
    const loader = new AnisotropicKtx2Loader();
    loader.anisotropy = ANISOTROPY;

    const texture = await loader.loadAsync("/assets/cards/HA.ktx2");

    expect(texture.anisotropy).toBe(ANISOTROPY);
  });
});
