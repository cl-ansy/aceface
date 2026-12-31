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

/** Its clear walls are drawn over the contact shadows on the felt, its own included. */
const HOLDER_RENDER_ORDER = 1;

function isSeeThrough({ material }: Mesh): boolean {
  return !Array.isArray(material) && material.transparent;
}

/** The holder the used cards stack up in, and its shadow. It never moves, so it sits outside the timeline, which has the pile. */
export default function DiscardHolder() {
  const { discardHolder, discardHolderShadow } = useTableModel();
  const { x, z, rotationY } = TABLE.discardSpot;
  const feltShadow = useMemo(() => {
    const created = createFeltShadows(discardHolderShadow, 1);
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
  }, [discardHolderShadow, x, z, rotationY]);
  useEffect(() => () => disposeFeltShadows(feltShadow), [feltShadow]);

  return (
    <>
      <group position={[x, TABLE.feltY, z]} rotation-y={rotationY}>
        <group
          position={discardHolder.node.position}
          quaternion={discardHolder.node.quaternion}
          scale={discardHolder.node.scale}
        >
          {discardHolder.meshes.map((mesh) => (
            <mesh
              key={mesh.name}
              geometry={mesh.geometry}
              material={mesh.material}
              // A clear wall's shadow would be as dark as a solid one's.
              castShadow={!isSeeThrough(mesh)}
              receiveShadow
              renderOrder={HOLDER_RENDER_ORDER}
            />
          ))}
        </group>
      </group>
      <primitive object={feltShadow.mesh} dispose={null} />
    </>
  );
}
