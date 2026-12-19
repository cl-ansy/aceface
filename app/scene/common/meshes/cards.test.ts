import { describe, expect, it } from "vitest";

import { HIDDEN_CARD } from "@game/blackjack/view";
import { DECK } from "@game/cards";

import {
  BACK_LAYER,
  CARD_BACK,
  CARD_NAMES,
  cardLayerIndex,
  cardTexturePath,
} from "@/scene/common/meshes/cards";

const PUBLIC_DIR = "/public";
const cardFiles = Object.keys(import.meta.glob("/public/assets/cards/*"));

describe("card textures", () => {
  it("holds exactly one file per name in the deck plus the back", () => {
    const expected = CARD_NAMES.map(
      (name) => PUBLIC_DIR + cardTexturePath(name),
    );

    expect(cardFiles.toSorted()).toEqual(expected.toSorted());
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
