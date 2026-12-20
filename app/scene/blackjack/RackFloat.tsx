import { useEffect, useMemo } from "react";
import type { CompressedArrayTexture, Mesh } from "three";
import { Matrix4 } from "three";

import type { ChipInstances } from "@/scene/blackjack/chipInstances";
import {
  createChipInstances,
  disposeChipInstances,
} from "@/scene/blackjack/chipInstances";
import { chipLayerIndex } from "@/scene/blackjack/chips";
import { rackFloat } from "@/scene/blackjack/layout";
import { NO_JITTER } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { useChipTexture } from "@/scene/blackjack/useChipTexture";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

const matrix = new Matrix4();

function createFloat(
  chip: Mesh,
  texture: CompressedArrayTexture,
): ChipInstances {
  const float = rackFloat();
  const instances = createChipInstances(chip, texture, float.length);
  float.forEach(({ denomination, pose }, index) => {
    instances.mesh.setMatrixAt(
      index,
      poseMatrix(pose, NO_JITTER, matrix).multiply(instances.nodeMatrix),
    );
    instances.layers.setX(index, chipLayerIndex(denomination));
  });
  instances.mesh.computeBoundingSphere();
  return instances;
}

/** The dealer's rack, filled, as one instanced mesh. It never moves, so it sits outside the timeline. */
export default function RackFloat() {
  const { chip } = useTableModel();
  const texture = useChipTexture();
  const instances = useMemo(() => createFloat(chip, texture), [chip, texture]);
  useEffect(
    () => () => {
      disposeChipInstances(instances);
    },
    [instances],
  );

  return <primitive object={instances.mesh} dispose={null} />;
}
