import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { useChipTexture } from "@/scene/blackjack/pieces/useChipTexture";
import type { ChipLayerInstances } from "@/scene/common/meshes/chipLayer";
import {
  createChipLayer,
  disposeChipLayer,
} from "@/scene/common/meshes/chipLayer";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** Every wagered chip and its shadow, drawn as two instanced meshes. It renders once; TablePlayer moves the chips. */
export default function ChipLayer({ ref }: { ref: Ref<ChipLayerInstances> }) {
  // Before the model, which suspends: after it, the chips would only start
  // loading once the GLB is in.
  const texture = useChipTexture();
  const { chip, chipShadow } = useTableModel();
  const instances = useMemo(
    () => createChipLayer(chip, chipShadow, texture, CHIP_CAPACITY),
    [chip, chipShadow, texture],
  );
  useImperativeHandle(ref, () => instances, [instances]);
  useEffect(
    () => () => {
      disposeChipLayer(instances);
    },
    [instances],
  );

  return (
    <>
      <primitive object={instances.chips.mesh} dispose={null} />
      <primitive object={instances.shadows.mesh} dispose={null} />
    </>
  );
}
