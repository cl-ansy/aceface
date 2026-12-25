import { useEffect, useMemo } from "react";

import { disposeChipInstances } from "@/scene/blackjack/pieces/chipInstances";
import { createFloatInstances } from "@/scene/blackjack/pieces/floatInstances";
import { rackFloat } from "@/scene/blackjack/pieces/rack";
import { useChipTexture } from "@/scene/blackjack/pieces/useChipTexture";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The dealer's rack, filled. It never moves, so it sits outside the timeline. */
export default function RackFloat() {
  // Before the model, which suspends: after it, the chips would only start
  // loading once the GLB is in.
  const texture = useChipTexture();
  const { chip, floatChip } = useTableModel();
  const instances = useMemo(
    () => createFloatInstances(rackFloat(), { chip, floatChip }, texture),
    [chip, floatChip, texture],
  );
  useEffect(
    () => () => {
      disposeChipInstances(instances.ends);
      disposeChipInstances(instances.inner);
    },
    [instances],
  );

  return (
    <>
      <primitive object={instances.ends.mesh} dispose={null} />
      <primitive object={instances.inner.mesh} dispose={null} />
    </>
  );
}
