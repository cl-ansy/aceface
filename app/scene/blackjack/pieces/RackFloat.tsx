import { useEffect, useMemo } from "react";

import { disposeChipInstances } from "@/scene/common/meshes/chipInstances";
import { createFloatInstances } from "@/scene/blackjack/pieces/floatInstances";
import { rackFloat } from "@/scene/blackjack/pieces/rack";
import { useChipsModel } from "@/scene/common/meshes/gltf/useChipsModel";
import { useChipTexture } from "@/scene/common/meshes/useChipTexture";

/** The dealer's rack, filled. It never moves, so it sits outside the timeline. */
export default function RackFloat({
  isGlowing = true,
}: {
  readonly isGlowing?: boolean;
}) {
  // Each of these suspends until its file is in. ChipLayer asks for them the
  // other way round, so neither file waits for the other.
  const { chip, floatChip } = useChipsModel();
  const texture = useChipTexture();
  const instances = useMemo(
    () =>
      createFloatInstances(
        rackFloat(),
        { chip, floatChip },
        texture,
        isGlowing,
      ),
    [chip, floatChip, texture, isGlowing],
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
