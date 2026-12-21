import { describe, expect, it } from "vitest";
import { z } from "zod";

import cardList from "/public/assets/cards/cards.json?raw";
import cardTexture from "/public/assets/cards/cards.ktx2?inline";

import { HIDDEN_CARD } from "@aceface/engine/blackjack";
import { DECK } from "@aceface/engine";

import {
  BACK_LAYER,
  CARD_ART_HEIGHT,
  CARD_ART_WIDTH,
  CARD_BACK,
  CARD_NAMES,
  CARD_TEXTURE_PATH,
  cardLayerIndex,
} from "@/scene/common/meshes/cards";

// The KTX2 header: a 12-byte identifier, then uint32 fields vkFormat,
// typeSize, pixelWidth, pixelHeight, pixelDepth and layerCount.
const PIXEL_WIDTH_OFFSET = 20;
const PIXEL_HEIGHT_OFFSET = 24;
const LAYER_COUNT_OFFSET = 32;

const cardFiles = Object.keys(import.meta.glob("/public/assets/cards/*"));

function bytesOf(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

describe("the card texture", () => {
  it("is the only card file beside its layer list", () => {
    expect(cardFiles.toSorted()).toEqual([
      "/public/assets/cards/cards.json",
      "/public" + CARD_TEXTURE_PATH,
    ]);
  });

  it("lists its layers in CARD_NAMES order", () => {
    expect(z.array(z.string()).parse(JSON.parse(cardList))).toEqual(CARD_NAMES);
  });

  it("has a layer for every name", () => {
    const view = new DataView(bytesOf(cardTexture).buffer);

    expect(view.getUint32(LAYER_COUNT_OFFSET, true)).toBe(CARD_NAMES.length);
  });

  it("is CARD_ART_WIDTH by CARD_ART_HEIGHT", () => {
    const view = new DataView(bytesOf(cardTexture).buffer);

    expect([
      view.getUint32(PIXEL_WIDTH_OFFSET, true),
      view.getUint32(PIXEL_HEIGHT_OFFSET, true),
    ]).toEqual([CARD_ART_WIDTH, CARD_ART_HEIGHT]);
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
