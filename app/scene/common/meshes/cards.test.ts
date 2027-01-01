import { describe, expect, it } from "vitest";
import { z } from "zod";

import { HIDDEN_CARD } from "@aceface/engine/blackjack";
import { DECK } from "@aceface/engine";

import { ASSET_PATHS, assetPath } from "@/lib/assets";
import { readAsset, readAssetText } from "@/lib/testing/readAsset";
import {
  BACK_LAYER,
  CARD_BACK,
  CARD_NAMES,
  CARD_TEXTURE_PATH,
  cardLayerIndex,
} from "@/scene/common/meshes/cards";

const LAYER_COUNT_OFFSET = 32;

const CARD_LIST_PATH = assetPath("cards/cards.json");

describe("the card texture", () => {
  it("is the only card file beside its layer list", () => {
    const cardFiles = ASSET_PATHS.filter((path) => path.includes("/cards/"));

    expect(cardFiles.toSorted()).toEqual(
      [CARD_LIST_PATH, CARD_TEXTURE_PATH].toSorted(),
    );
  });

  it("lists its layers in CARD_NAMES order", async () => {
    expect(
      z
        .array(z.string())
        .parse(JSON.parse(await readAssetText(CARD_LIST_PATH))),
    ).toEqual(CARD_NAMES);
  });

  it("has a layer for every name", async () => {
    const view = new DataView((await readAsset(CARD_TEXTURE_PATH)).buffer);

    expect(view.getUint32(LAYER_COUNT_OFFSET, true)).toBe(CARD_NAMES.length);
  });
});

describe("cardLayerIndex", () => {
  it("gives a card its place in the deck", () => {
    expect(cardLayerIndex("S7")).toBe(DECK.indexOf("S7"));
  });

  it("gives the back the layer after the deck", () => {
    expect(cardLayerIndex(CARD_BACK)).toBe(BACK_LAYER);
  });

  it("gives a hidden card the back's layer", () => {
    expect(cardLayerIndex(HIDDEN_CARD)).toBe(BACK_LAYER);
  });
});
