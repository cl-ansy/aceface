import { useEffect, useMemo } from "react";
import type { Mesh } from "three";
import { InstancedMesh, Matrix4 } from "three";

import { chipsByLayer, nodeMatrix } from "@/scene/blackjack/chipMeshes";
import { chipLayerIndex } from "@/scene/blackjack/chips";
import { rackFloat } from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

const matrix = new Matrix4();

/** One instanced mesh per denomination holding that denomination's float chips. */
function createFloat(chips: ReadonlyArray<Mesh>): ReadonlyArray<InstancedMesh> {
  const float = rackFloat();
  return chips.map((chip, layer) => {
    const placed = float.filter(
      ({ denomination }) => chipLayerIndex(denomination) === layer,
    );
    const mesh = new InstancedMesh(chip.geometry, chip.material, placed.length);
    const node = nodeMatrix(chip);
    placed.forEach(({ pose }, index) => {
      mesh.setMatrixAt(
        index,
        poseMatrix(pose, NO_JITTER, matrix).multiply(node),
      );
    });
    mesh.computeBoundingSphere();
    return mesh;
  });
}

/** The dealer's rack, filled. It never moves, so it sits outside the timeline. */
export default function RackFloat() {
  const { chips } = useTableModel();
  const meshes = useMemo(() => createFloat(chipsByLayer(chips)), [chips]);
  // The geometry and material belong to the loaded model, so only the
  // instance buffers go.
  useEffect(
    () => () => {
      for (const mesh of meshes) {
        mesh.dispose();
      }
    },
    [meshes],
  );

  return meshes.map((mesh, index) => (
    <primitive key={index} object={mesh} dispose={null} />
  ));
}
