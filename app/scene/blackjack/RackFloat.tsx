import { useEffect, useMemo } from "react";

import { disposeChipInstances } from "@/scene/blackjack/chipInstances";
import { createFloatInstances } from "@/scene/blackjack/floatInstances";
import { rackFloat } from "@/scene/blackjack/layout";
import { useChipTexture } from "@/scene/blackjack/useChipTexture";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The dealer's rack, filled. It never moves, so it sits outside the timeline. */
export default function RackFloat() {
  const { chip, floatChip } = useTableModel();
  const texture = useChipTexture();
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
