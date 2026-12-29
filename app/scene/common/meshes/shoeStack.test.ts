import { expect, it } from "vitest";

import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { CARD_SPECULAR } from "@/scene/common/meshes/cardLayer";
import { createShoeStack } from "@/scene/common/meshes/shoeStack";
import { cardModelStandIn } from "@/scene/common/meshes/testing";

function paperReflections() {
  const { blocks } = createShoeStack(1, cardGeometry(cardModelStandIn()));
  return new Set(
    blocks.flatMap(({ mesh }) =>
      mesh.material.map((material) =>
        "specularIntensity" in material ? material.specularIntensity : null,
      ),
    ),
  );
}

it("the shoe reflects as little as the cards in front of it", () => {
  expect(paperReflections()).toEqual(new Set([CARD_SPECULAR]));
});
