import { describe, expect, it } from "vitest";

import {
  CHIP_DENOMINATIONS,
  chipMeshName,
  chipStack,
  MAX_CHIPS_PER_STACK,
} from "@/scene/blackjack/chips";
import { CHIP_MESHES } from "@/scene/common/meshes/gltf/tableModel";

describe("chipStack", () => {
  it("breaks the credits largest first", () => {
    expect(chipStack(1250)).toEqual([10, 1, 1]);
  });

  it("draws no chip for a fraction of a credit", () => {
    expect(chipStack(150)).toEqual([1]);
  });

  it("stops at the most chips a stack shows", () => {
    expect(chipStack(100_000_000)).toHaveLength(MAX_CHIPS_PER_STACK);
  });
});

describe("chipMeshName", () => {
  it("names a mesh the table model loads for every denomination", () => {
    expect(CHIP_DENOMINATIONS.map(chipMeshName).toSorted()).toEqual(
      CHIP_MESHES.toSorted(),
    );
  });
});
