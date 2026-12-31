import { useEffect, useImperativeHandle, useMemo } from "react";
import type { Ref } from "react";
import { useThree } from "@react-three/fiber";

import { cardGeometry } from "@/scene/common/meshes/cardGeometry";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import type { ShoeStackParts } from "@/scene/common/meshes/shoeStack";
import {
  createShoeStack,
  disposeShoeStack,
} from "@/scene/common/meshes/shoeStack";

/** The cards behind the shoe's front one, a shuffle's piles and the discards. It renders once; TablePlayer sizes it. */
export default function ShoeStack({
  ref,
}: {
  readonly ref: Ref<ShoeStackParts>;
}) {
  const anisotropy = useThree((state) =>
    state.gl.capabilities.getMaxAnisotropy(),
  );
  const { card } = useTableModel();
  const stack = useMemo(
    () => createShoeStack(anisotropy, cardGeometry(card)),
    [anisotropy, card],
  );
  useImperativeHandle(ref, () => stack, [stack]);
  useEffect(
    () => () => {
      disposeShoeStack(stack);
    },
    [stack],
  );

  return (
    <>
      {stack.blocks.map(({ mesh }) => (
        <primitive key={mesh.uuid} object={mesh} dispose={null} />
      ))}
      <primitive object={stack.cutCard} dispose={null} />
    </>
  );
}
