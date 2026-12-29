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

/** The cards behind the shoe's front one, and a shuffle's piles. It renders once; TablePlayer sizes it. */
export default function ShoeStack({
  ref,
  isMatte = false,
}: {
  readonly ref: Ref<ShoeStackParts>;
  readonly isMatte?: boolean;
}) {
  const anisotropy = useThree((state) =>
    state.gl.capabilities.getMaxAnisotropy(),
  );
  const { card } = useTableModel();
  const stack = useMemo(
    () => createShoeStack(anisotropy, cardGeometry(card), isMatte),
    [anisotropy, card, isMatte],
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
