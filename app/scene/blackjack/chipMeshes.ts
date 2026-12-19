import type { Mesh } from "three";
import { Matrix4 } from "three";

import { CHIP_DENOMINATIONS, chipMeshName } from "@/scene/blackjack/chips";

/** The model's chip meshes in CHIP_DENOMINATIONS order, so a chip's layer picks its mesh. */
export function chipsByLayer(
  chips: ReadonlyMap<string, Mesh>,
): ReadonlyArray<Mesh> {
  return CHIP_DENOMINATIONS.map((denomination) => {
    const chip = chips.get(chipMeshName(denomination));
    if (chip === undefined) {
      throw new Error(`The table model has no ${chipMeshName(denomination)}`);
    }
    return chip;
  });
}

/** A chip node's transform, which holds meshopt's dequantization. */
export function nodeMatrix(chip: Mesh): Matrix4 {
  return new Matrix4().compose(chip.position, chip.quaternion, chip.scale);
}
