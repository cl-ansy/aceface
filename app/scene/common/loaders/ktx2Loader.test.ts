import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { WebGLRenderer } from "three";
import { CompressedTexture, FileLoader, RGBA_ASTC_4x4_Format } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { peek, preload } from "suspend-react";

import cardDataUrl from "/public/assets/cards/cards.ktx2?inline";
import { fakeLobby } from "@/connection/testing/fakeLobby";
import { clearAssetCaches } from "@/scene/common/loaders/assetCaches";
import {
  AnisotropicKtx2Loader,
  getKtx2Loader,
  resetKtx2Loader,
} from "@/scene/common/loaders/ktx2Loader";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";
import { LOW_MODEL_PATHS } from "@/scene/lobby/lobbyModels";
import { lobbyConnectionAtom } from "@/state/lobby";
import { atomStore } from "@/state/store";

// The loader is kept in the module.
vi.hoisted(() => vi.resetModules());
afterAll(() => vi.resetModules());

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

  it("keeps a loader that may still be loading something", () => {
    const loader = getKtx2Loader(rendererFake());

    resetKtx2Loader();

    expect(getKtx2Loader(rendererFake())).toBe(loader);
  });
});

describe("clearAssetCaches", () => {
  // GLTFLoader gives a model no textures when they fail, and no error.
  it("loads the lobby's low tables again after a failed transcoder", async () => {
    atomStore.set(lobbyConnectionAtom, fakeLobby().connection);
    const keys = [GLTFLoader, LOW_MODEL_PATHS.blackjack];
    preload(() => Promise.resolve("a low table with no textures"), keys);
    failTranscoderFetches();
    await getKtx2Loader(rendererFake())
      .loadAsync(CARD_TEXTURE_PATH)
      .catch(() => undefined);

    clearAssetCaches();

    expect(peek(keys)).toBeUndefined();
  });
});
