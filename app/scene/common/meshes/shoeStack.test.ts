import { describe, expect, it } from "vitest";
import { Box3 } from "three";

import { createShoeStack } from "@/scene/common/meshes/shoeStack";

const ANISOTROPY = 1;

describe("createShoeStack", () => {
  it("stands the cut card's ends past the cards', clear of their plane", () => {
    const { mesh, cutCard } = createShoeStack(ANISOTROPY);

    const cardEnd = new Box3().setFromObject(mesh).max.z;
    const cutCardEnd = new Box3().setFromObject(cutCard).max.z;

    expect(cutCardEnd).toBeGreaterThan(cardEnd);
  });
});
