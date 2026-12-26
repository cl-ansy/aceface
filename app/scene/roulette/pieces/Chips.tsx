import { useEffect, useLayoutEffect, useMemo } from "react";
import { Matrix4 } from "three";
import { invalidate } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { useChipsModel } from "@/scene/common/meshes/gltf/useChipsModel";
import { useChipTexture } from "@/scene/common/meshes/useChipTexture";
import {
  createPlayerChips,
  writePlayerChips,
} from "@/scene/roulette/pieces/chipInstances";
import { layoutChipsAtom } from "@/scene/roulette/pieces/layoutChips";

/** Every player's chips on the layout, each in its seat's color. */
export default function Chips() {
  const texture = useChipTexture();
  const { chip } = useChipsModel();
  const { chips } = useAtomValue(layoutChipsAtom);
  const mesh = useMemo(() => createPlayerChips(chip, texture), [chip, texture]);
  // The chip node's transform holds meshopt's dequantization.
  const nodeMatrix = useMemo(
    () => new Matrix4().compose(chip.position, chip.quaternion, chip.scale),
    [chip],
  );
  useEffect(
    () => () => {
      // The geometry is the model's, which outlives this.
      if (!Array.isArray(mesh.material)) {
        mesh.material.dispose();
      }
      mesh.dispose();
    },
    [mesh],
  );
  useLayoutEffect(() => {
    writePlayerChips(mesh, nodeMatrix, chips);
    invalidate();
  }, [mesh, nodeMatrix, chips]);

  return <primitive object={mesh} dispose={null} />;
}
