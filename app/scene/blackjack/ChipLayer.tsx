import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import type { Mesh } from "three";
import { DynamicDrawUsage, InstancedMesh, Matrix4 } from "three";

import {
  CHIP_CAPACITY,
  CHIP_DENOMINATIONS,
  chipMeshName,
} from "@/scene/blackjack/chips";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** What the chip layer's frame writes: per denomination, a mesh and its node's transform. */
export type ChipInstances = {
  readonly meshes: ReadonlyArray<InstancedMesh>;
  /** Each chip node's transform, which holds meshopt's dequantization. */
  readonly nodeMatrices: ReadonlyArray<Matrix4>;
};

/** The model's chip meshes in CHIP_DENOMINATIONS order, so a chip's layer picks its mesh. */
function chipsByLayer(chips: ReadonlyMap<string, Mesh>): ReadonlyArray<Mesh> {
  return CHIP_DENOMINATIONS.map((denomination) => {
    const chip = chips.get(chipMeshName(denomination));
    if (chip === undefined) {
      throw new Error(`The table model has no ${chipMeshName(denomination)}`);
    }
    return chip;
  });
}

function createChipInstances(chips: ReadonlyArray<Mesh>): ChipInstances {
  const meshes = chips.map((chip) => {
    const mesh = new InstancedMesh(chip.geometry, chip.material, CHIP_CAPACITY);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    // As with the cards: the bounds three computes once would be wrong as
    // soon as a chip moves.
    mesh.frustumCulled = false;
    return mesh;
  });
  const nodeMatrices = chips.map((chip) =>
    new Matrix4().compose(chip.position, chip.quaternion, chip.scale),
  );
  return { meshes, nodeMatrices };
}

/** Every wagered chip, one instanced mesh per denomination. It renders once; TablePlayer moves the chips. */
export default function ChipLayer({ ref }: { ref: Ref<ChipInstances> }) {
  const { chips } = useTableModel();
  const instances = useMemo(
    () => createChipInstances(chipsByLayer(chips)),
    [chips],
  );
  useImperativeHandle(ref, () => instances, [instances]);
  // The geometry and material belong to the loaded model, so only the
  // instance buffers go.
  useEffect(
    () => () => {
      for (const mesh of instances.meshes) {
        mesh.dispose();
      }
    },
    [instances],
  );

  return instances.meshes.map((mesh, index) => (
    <primitive key={index} object={mesh} dispose={null} />
  ));
}
