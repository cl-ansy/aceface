import { afterEach, describe, expect, it } from "vitest";
import { clear, peek, preload, suspend } from "suspend-react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { fakeLobby } from "@/connection/testing/fakeLobby";
import { clearAssetCaches } from "@/scene/common/loaders/assetCaches";
import {
  loadingPercentageAtom,
  recordLoadedBytes,
} from "@/scene/common/loaders/loadingProgress";
import { CARD_TEXTURE_PATH } from "@/scene/common/meshes/cards";
import { CHIP_TEXTURE_PATH } from "@/scene/common/meshes/chipModel";
import { CHIPS_MODEL_PATH } from "@/scene/common/meshes/gltf/chipsModel";
import { ROULETTE_MODEL_PATH } from "@/scene/common/meshes/gltf/rouletteModel";
import { TABLE_MODEL_PATH } from "@/scene/common/meshes/gltf/tableModel";
import { ROOM_MODEL_PATH } from "@/scene/common/room/roomModel";
import { LOBBY_ASSETS } from "@/scene/lobby/lobbyModels";
import { lobbyConnectionAtom } from "@/state/lobby";
import { hasLobbySceneFailedAtom } from "@/state/lobbyScene";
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

afterEach(() => {
  clear();
  atomStore.set(lobbyConnectionAtom, null);
  atomStore.set(hasLobbySceneFailedAtom, false);
});

describe("clearAssetCaches", () => {
  it("lets an asset it doesn't name load again after a failure", async () => {
    const keys = ["an-asset-added-later"];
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

  it("keeps the room and the low tables of the lobby behind the one that failed", async () => {
    atomStore.set(lobbyConnectionAtom, fakeLobby().connection);
    const keys = LOBBY_ASSETS.map((path) => [GLTFLoader, path]);
    for (const lobbyFile of keys) {
      preload(() => Promise.resolve("a lobby file"), lobbyFile);
    }
    await settle();

    clearAssetCaches();

    expect(keys.map((lobbyFile) => peek(lobbyFile))).toEqual([
      "a lobby file",
      "a lobby file",
      "a lobby file",
    ]);
  });

  it("lets the room load again round a table once the 3D lobby has failed", async () => {
    atomStore.set(lobbyConnectionAtom, fakeLobby().connection);
    atomStore.set(hasLobbySceneFailedAtom, true);
    const keys = [GLTFLoader, ROOM_MODEL_PATH];
    preload(() => Promise.reject(new Error("503")), keys);
    await settle();

    clearAssetCaches();

    expect(startsNewLoad(() => suspend(() => Promise.resolve(), keys))).toBe(
      true,
    );
  });

  it.each([
    ["blackjack's model", [GLTFLoader, TABLE_MODEL_PATH]],
    ["roulette's model", [GLTFLoader, ROULETTE_MODEL_PATH]],
    ["the chips", [GLTFLoader, CHIPS_MODEL_PATH]],
    ["the chips' colours", [CHIP_TEXTURE_PATH]],
    ["the cards", [CARD_TEXTURE_PATH]],
  ])("lets %s load again in a lobby", async (_name, keys) => {
    atomStore.set(lobbyConnectionAtom, fakeLobby().connection);
    preload(() => Promise.reject(new Error("503")), keys);
    await settle();

    clearAssetCaches();

    expect(startsNewLoad(() => suspend(() => Promise.resolve(), keys))).toBe(
      true,
    );
  });
});
