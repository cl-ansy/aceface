import { useEffect, useMemo } from "react";
import { Matrix4 } from "three";
import type { Mesh } from "three";

import { TABLE } from "@/lib/table";
import {
  createFeltShadows,
  disposeFeltShadows,
  FELT_SHADOW_LIFT,
} from "@/scene/common/meshes/feltShadow";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import ModelMesh from "@/scene/common/meshes/ModelMesh";

/** The plastic goes over the contact shadows on the felt under it, its inside before its outside, or the inside can be drawn over the lid. */
const INNER_RENDER_ORDER = 1;
const OUTER_RENDER_ORDER = 2;

/** See-through plastic. Its shadow is the baked one, since a cast one would be as dark as a solid wall's. */
function Plastic({
  mesh: { geometry, material },
  renderOrder,
}: {
  readonly mesh: Mesh;
  readonly renderOrder: number;
}) {
  return (
    <mesh
      geometry={geometry}
      material={material}
      material-depthWrite={false}
      renderOrder={renderOrder}
    />
  );
}

/** The holder the used cards stack up in, and its shadow. It never moves, so it sits outside the timeline, which has the pile. */
export default function DiscardHolder() {
  const { base, inner, outer, shadow } = useTableModel().discardHolder;
  const { x, z, rotationY } = TABLE.discardSpot;
  const feltShadow = useMemo(() => {
    const created = createFeltShadows(shadow, 1);
    created.mesh.setMatrixAt(
      0,
      new Matrix4()
        .makeRotationY(rotationY)
        .setPosition(x, TABLE.feltY + FELT_SHADOW_LIFT, z)
        .multiply(created.nodeMatrix),
    );
    created.strengths.setX(0, 1);
    created.mesh.count = 1;
    return created;
  }, [shadow, x, z, rotationY]);
  useEffect(() => () => disposeFeltShadows(feltShadow), [feltShadow]);

  return (
    <>
      <group position={[x, TABLE.feltY, z]} rotation-y={rotationY}>
        <ModelMesh mesh={base} />
        <group
          position={inner.position}
          quaternion={inner.quaternion}
          scale={inner.scale}
        >
          <Plastic mesh={inner} renderOrder={INNER_RENDER_ORDER} />
        </group>
        <group
          position={outer.node.position}
          quaternion={outer.node.quaternion}
          scale={outer.node.scale}
        >
          {outer.meshes.map((mesh) => (
            <Plastic
              key={mesh.name}
              mesh={mesh}
              renderOrder={OUTER_RENDER_ORDER}
            />
          ))}
        </group>
      </group>
      <primitive object={feltShadow.mesh} dispose={null} />
    </>
  );
}
