import { describe, expect, it } from "vitest";
import { Box3 } from "three";

import { createShoeStack } from "@/scene/common/meshes/shoeStack";
import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { cardModelStandIn } from "@/scene/common/meshes/testing";

const ANISOTROPY = 1;

describe("createShoeStack", () => {
  it("stands the cut card's ends past the cards', clear of their plane", () => {
    const { blocks, cutCard } = createShoeStack(
      ANISOTROPY,
      cardGeometry(cardModelStandIn()),
    );

    const cardEnd = Math.max(
      ...blocks.map(({ mesh }) => new Box3().setFromObject(mesh).max.z),
    );
    const cutCardEnd = new Box3().setFromObject(cutCard).max.z;

    expect(cutCardEnd).toBeGreaterThan(cardEnd);
  });
});
