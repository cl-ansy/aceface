import { describe, expect, it } from "vitest";

import { CARD_NAMES, cardTexturePath } from "@/scene/common/meshes/cards";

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
