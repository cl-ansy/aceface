import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, Group, Mesh } from "three";

import {
  CARD_SIDES,
  cardGeometry,
  cardGeometryAt,
} from "@/scene/common/meshes/cardGeometry";
import { CARD_THICKNESS } from "@/scene/common/meshes/cards";
import { cardModelStandIn } from "@/scene/common/meshes/testing";

const INT16_MAX = 32_767;
const NODE_SCALE = 3;
const SHOE_DEPTH = 1;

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
  return new Mesh(geometry);
}

describe("cardGeometry", () => {
  it("makes a group per side, face, back and edge in order", () => {
    const geometry = cardGeometry(cardModelStandIn());

    expect(geometry.groups.map(({ materialIndex }) => materialIndex)).toEqual([
      0, 1, 2,
    ]);
  });

  it("applies the node's transform past the quantized range", () => {
    const card = new Group();
    for (let side = 0; side < CARD_SIDES; side++) {
      card.add(quantizedSide());
    }
    card.scale.setScalar(NODE_SCALE);

    const geometry = cardGeometry(card);
    geometry.computeBoundingBox();

    expect(geometry.boundingBox?.max.x).toBeCloseTo(NODE_SCALE);
  });

  it("throws for a model without three sides", () => {
    const card = new Group().add(quantizedSide());

    expect(() => cardGeometry(card)).toThrow("not its face, back and edge");
  });
});

describe("cardGeometryAt", () => {
  it("makes the card as thick as asked", () => {
    const geometry = cardGeometryAt(
      cardGeometry(cardModelStandIn()),
      SHOE_DEPTH,
    );
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;

    expect((box?.max.y ?? 0) - (box?.min.y ?? 0)).toBeCloseTo(SHOE_DEPTH);
  });

  it("leaves the card it scales alone", () => {
    const card = cardGeometry(cardModelStandIn());
    cardGeometryAt(card, SHOE_DEPTH);
    card.computeBoundingBox();
    const box = card.boundingBox;

    expect((box?.max.y ?? 0) - (box?.min.y ?? 0)).toBeCloseTo(CARD_THICKNESS);
  });
});
