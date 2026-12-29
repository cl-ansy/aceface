import { describe, expect, it } from "vitest";

import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { MATTE_CARD_SPECULAR } from "@/scene/common/meshes/cardLayer";
import { createShoeStack } from "@/scene/common/meshes/shoeStack";
import { cardModelStandIn } from "@/scene/common/meshes/testing";

function paperReflections(isMatte?: boolean) {
  const { blocks } = createShoeStack(
    1,
    cardGeometry(cardModelStandIn()),
    isMatte,
  );
  return new Set(
    blocks.flatMap(({ mesh }) =>
      mesh.material.map((material) =>
        "specularIntensity" in material ? material.specularIntensity : null,
      ),
    ),
  );
}

describe("createShoeStack", () => {
  it("reflects less on matte cards", () => {
    expect(paperReflections(true)).toEqual(new Set([MATTE_CARD_SPECULAR]));
  });

  it("isn't matte by default", () => {
    expect(paperReflections()).toEqual(new Set([null]));
  });
});
