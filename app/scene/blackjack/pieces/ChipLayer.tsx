import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import type { ChipLayerInstances } from "@/scene/common/meshes/chipLayer";
import {
  createChipLayer,
  disposeChipLayer,
} from "@/scene/common/meshes/chipLayer";
import { useChipsModel } from "@/scene/common/meshes/gltf/useChipsModel";
import { useChipTexture } from "@/scene/common/meshes/useChipTexture";

/** Every wagered chip and its shadow, drawn as two instanced meshes. It renders once; TablePlayer moves the chips. */
export default function ChipLayer({
  ref,
  isGlowing = true,
}: {
  readonly ref: Ref<ChipLayerInstances>;
  readonly isGlowing?: boolean;
}) {
  // Each of these suspends until its file is in. RackFloat asks for them the
  // other way round, so neither file waits for the other.
  const texture = useChipTexture();
  const { chip, chipShadow } = useChipsModel();
  const instances = useMemo(
    () => createChipLayer(chip, chipShadow, texture, CHIP_CAPACITY, isGlowing),
    [chip, chipShadow, texture, isGlowing],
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
