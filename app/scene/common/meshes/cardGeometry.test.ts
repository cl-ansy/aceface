import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
} from "three";

import { CARD_SIDES, cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { cardModelStandIn, withBow } from "@/scene/common/meshes/testing";

const INT16_MAX = 32_767;

/** One triangle with int16 positions at full range, as meshopt quantizes them. */
function quantizedSide(): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Int16Array([INT16_MAX, 0, 0, 0, INT16_MAX, 0, 0, 0, INT16_MAX]),
      3,
      true,
    ),
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
  );
  geometry.setAttribute(
    "uv",
    new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2),
  );
  geometry.setIndex([0, 1, 2]);
  return new Mesh(withBow(geometry));
}

describe("cardGeometry", () => {
  it("makes a group per side, face, back and edge in order", () => {
    const geometry = cardGeometry(cardModelStandIn());

    expect(geometry.groups.map(({ materialIndex }) => materialIndex)).toEqual([
      0, 1, 2,
    ]);
  });

  it("throws for a model with no bow", () => {
    const card = new Group();
    for (let side = 0; side < CARD_SIDES; side++) {
      card.add(new Mesh(new BoxGeometry()));
    }

    expect(() => cardGeometry(card)).toThrow("no bow");
  });

  it("throws for a model without three sides", () => {
    const card = new Group().add(quantizedSide());

    expect(() => cardGeometry(card)).toThrow("not its face, back and edge");
  });
});
