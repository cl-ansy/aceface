import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebGLRenderer } from "three";
import { CompressedTexture, FileLoader, RGBA_ASTC_4x4_Format } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

import cardDataUrl from "/public/assets/cards/cards.ktx2?inline";
import {
  AnisotropicKtx2Loader,
  getKtx2Loader,
  resetKtx2Loader,
} from "@/scene/common/loaders/ktx2Loader";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";

const ANISOTROPY = 16;
const TRANSCODER_BINARY = "basis_transcoder.wasm";

// detectSupport reads only the renderer's extensions, and getKtx2Loader its
// capabilities, so a fake with those two stands in for a WebGL context.
function isRendererFake(value: object): value is WebGLRenderer {
  return "extensions" in value && "capabilities" in value;
}

function rendererFake(): WebGLRenderer {
  const fake = {
    extensions: { has: () => false },
    capabilities: { getMaxAnisotropy: () => ANISOTROPY },
  };
  if (!isRendererFake(fake)) {
    throw new Error("The renderer fake lacks extensions or capabilities");
  }
  return fake;
}

function cardBytes(): ArrayBuffer {
  const base64 = cardDataUrl.slice(cardDataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer;
}

// Serves the card file and fails every transcoder fetch, returning the
// transcoder files requested.
function failTranscoderFetches(): Array<string> {
  const requested: Array<string> = [];
  vi.spyOn(FileLoader.prototype, "load").mockImplementation(
    (url, onLoad, _onProgress, onError) => {
      if (url === CARD_TEXTURE_PATH) {
        onLoad?.(cardBytes());
        return;
      }
      requested.push(url);
      onError?.(new Error("503"));
    },
  );
  return requested;
}

afterEach(() => {
  resetKtx2Loader();
  vi.restoreAllMocks();
});

describe("AnisotropicKtx2Loader", () => {
  // GLTFLoader parses a texture embedded in a GLB without calling load().
  it("gives a texture it parses its anisotropy", () => {
    vi.spyOn(KTX2Loader.prototype, "parse").mockImplementation(
      (_buffer, onLoad) => {
        onLoad?.(new CompressedTexture([], 1, 1, RGBA_ASTC_4x4_Format));
      },
    );
    const loader = new AnisotropicKtx2Loader();
    loader.anisotropy = ANISOTROPY;
    let parsed: CompressedTexture | undefined;

    loader.parse(new ArrayBuffer(0), (texture) => {
      parsed = texture;
    });

    expect(parsed?.anisotropy).toBe(ANISOTROPY);
  });
});

describe("resetKtx2Loader", () => {
  it("fetches the transcoder again after a failed fetch", async () => {
    const requested = failTranscoderFetches();
    await getKtx2Loader(rendererFake())
      .loadAsync(CARD_TEXTURE_PATH)
      .catch(() => undefined);

    resetKtx2Loader();
    await getKtx2Loader(rendererFake())
      .loadAsync(CARD_TEXTURE_PATH)
      .catch(() => undefined);

    expect(requested.filter((url) => url === TRANSCODER_BINARY)).toHaveLength(
      2,
    );
  });
});
