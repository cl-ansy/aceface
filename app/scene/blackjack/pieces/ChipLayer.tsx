import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import { DynamicDrawUsage } from "three";

import type { ChipInstances } from "@/scene/blackjack/pieces/chipInstances";
import {
  createChipInstances,
  disposeChipInstances,
} from "@/scene/blackjack/pieces/chipInstances";
import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { useChipTexture } from "@/scene/blackjack/pieces/useChipTexture";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import {
  createFeltShadows,
  disposeFeltShadows,
} from "@/scene/common/meshes/feltShadow";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The table's chips and the shadows their stacks throw on the felt. */
export type ChipLayerInstances = {
  readonly chips: ChipInstances;
  readonly shadows: FeltShadows;
};

/** Every wagered chip and its shadow, drawn as two instanced meshes. It renders once; TablePlayer moves the chips. */
export default function ChipLayer({ ref }: { ref: Ref<ChipLayerInstances> }) {
  // Before the model, which suspends: after it, the chips would only start
  // loading once the GLB is in.
  const texture = useChipTexture();
  const { chip, chipShadow } = useTableModel();
  const instances = useMemo(() => {
    const created = createChipInstances(chip, texture, CHIP_CAPACITY);
    created.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    created.layers.setUsage(DynamicDrawUsage);
    created.mesh.count = 0;
    // As with the cards: the bounds three computes once would be wrong as
    // soon as a chip moves.
    created.mesh.frustumCulled = false;
    created.mesh.castShadow = true;
    return {
      chips: created,
      shadows: createFeltShadows(chipShadow, CHIP_CAPACITY),
    };
  }, [chip, chipShadow, texture]);
  useImperativeHandle(ref, () => instances, [instances]);
  useEffect(
    () => () => {
      disposeChipInstances(instances.chips);
      disposeFeltShadows(instances.shadows);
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
