import { afterEach, beforeEach, describe, expect, it } from "vitest";

import cardDataUrl from "/public/assets/cards/cards.ktx2?inline";
import chipDataUrl from "/public/assets/chips/chips.ktx2?inline";
import glbDataUrl from "/public/assets/models/Blackjack.glb?inline";
import chipsDataUrl from "/public/assets/models/Chips.glb?inline";
import rouletteDataUrl from "/public/assets/models/Roulette.glb?inline";
import {
  ASSET_BYTES,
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
  ASSET_BYTES[TABLE_MODEL_PATH] +
  ASSET_BYTES[CHIPS_MODEL_PATH] +
  ASSET_BYTES[CARD_TEXTURE_PATH] +
  ASSET_BYTES[CHIP_TEXTURE_PATH];

const BLACKJACK_ASSETS = atomStore.get(pageAssetsAtom);

function percentage(): number {
  return atomStore.get(loadingPercentageAtom);
}

function byteSize(dataUrl: string): number {
  return atob(dataUrl.slice(dataUrl.indexOf(",") + 1)).length;
}

beforeEach(() => {
  resetLoadedBytes();
});

afterEach(() => {
  atomStore.set(pageAssetsAtom, BLACKJACK_ASSETS);
});

describe("loadingPercentageAtom", () => {
  it("weighs each file by its bytes", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, ASSET_BYTES[TABLE_MODEL_PATH]);

    expect(percentage()).toBeCloseTo(
      (ASSET_BYTES[TABLE_MODEL_PATH] / TOTAL_BYTES) * 100,
    );
  });

  it("takes a file's latest count in place of its last one", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, 1_000_000);
    recordLoadedBytes(TABLE_MODEL_PATH, 2_000_000);

    expect(percentage()).toBeCloseTo((2_000_000 / TOTAL_BYTES) * 100);
  });

  it("doesn't drop when another file starts", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, ASSET_BYTES[TABLE_MODEL_PATH]);
    const before = percentage();

    recordLoadedBytes(CHIP_TEXTURE_PATH, 1);

    expect(percentage()).toBeGreaterThan(before);
  });

  it("reaches 100 once every file is in", () => {
    recordLoadedBytes(TABLE_MODEL_PATH, ASSET_BYTES[TABLE_MODEL_PATH]);
    recordLoadedBytes(CHIPS_MODEL_PATH, ASSET_BYTES[CHIPS_MODEL_PATH]);
    recordLoadedBytes(CARD_TEXTURE_PATH, ASSET_BYTES[CARD_TEXTURE_PATH]);
    recordLoadedBytes(CHIP_TEXTURE_PATH, ASSET_BYTES[CHIP_TEXTURE_PATH]);

    expect(percentage()).toBeCloseTo(100);
  });

  it("reaches 100 on another page's own files", () => {
    atomStore.set(pageAssetsAtom, [ROULETTE_MODEL_PATH]);

    recordLoadedBytes(ROULETTE_MODEL_PATH, ASSET_BYTES[ROULETTE_MODEL_PATH]);

    expect(percentage()).toBeCloseTo(100);
  });
});

describe("ASSET_BYTES", () => {
  it("matches the files in public/", () => {
    expect(ASSET_BYTES).toEqual({
      [TABLE_MODEL_PATH]: byteSize(glbDataUrl),
      [CHIPS_MODEL_PATH]: byteSize(chipsDataUrl),
      [ROULETTE_MODEL_PATH]: byteSize(rouletteDataUrl),
      [CARD_TEXTURE_PATH]: byteSize(cardDataUrl),
      [CHIP_TEXTURE_PATH]: byteSize(chipDataUrl),
    });
  });
});
