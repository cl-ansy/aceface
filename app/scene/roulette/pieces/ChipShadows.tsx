import { useEffect, useLayoutEffect, useMemo } from "react";
import { invalidate } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { SPOTS } from "@aceface/engine/roulette";

import {
  createFeltShadows,
  disposeFeltShadows,
} from "@/scene/common/meshes/feltShadow";
import { useChipsModel } from "@/scene/common/meshes/gltf/useChipsModel";
import { writeChipShadows } from "@/scene/roulette/pieces/chipInstances";
import { layoutChipsAtom } from "@/scene/roulette/pieces/layoutChips";

/** The shadow under each stack on the layout. It waits for the chip's model alone, while Chips waits for its texture, so the two files load side by side. */
export default function ChipShadows() {
  const { chipShadow } = useChipsModel();
  const { chips } = useAtomValue(layoutChipsAtom);
  const shadows = useMemo(
    () => createFeltShadows(chipShadow, SPOTS.length),
    [chipShadow],
  );
  useEffect(() => () => disposeFeltShadows(shadows), [shadows]);
  useLayoutEffect(() => {
    writeChipShadows(shadows, chips);
    invalidate();
  }, [shadows, chips]);

  return <primitive object={shadows.mesh} dispose={null} />;
}
