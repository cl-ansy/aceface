import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import { DynamicDrawUsage } from "three";

import type { ChipInstances } from "@/scene/blackjack/chipInstances";
import {
  createChipInstances,
  disposeChipInstances,
} from "@/scene/blackjack/chipInstances";
import { CHIP_CAPACITY } from "@/scene/blackjack/chips";
import { useChipTexture } from "@/scene/blackjack/useChipTexture";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** Every wagered chip, drawn as one instanced mesh. It renders once; TablePlayer moves the chips. */
export default function ChipLayer({ ref }: { ref: Ref<ChipInstances> }) {
  const { chip } = useTableModel();
  const texture = useChipTexture();
  const instances = useMemo(() => {
    const created = createChipInstances(chip, texture, CHIP_CAPACITY);
    created.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    created.layers.setUsage(DynamicDrawUsage);
    created.mesh.count = 0;
    // As with the cards: the bounds three computes once would be wrong as
    // soon as a chip moves.
    created.mesh.frustumCulled = false;
    return created;
  }, [chip, texture]);
  useImperativeHandle(ref, () => instances, [instances]);
  useEffect(
    () => () => {
      disposeChipInstances(instances);
    },
    [instances],
  );

  return <primitive object={instances.mesh} dispose={null} />;
}
