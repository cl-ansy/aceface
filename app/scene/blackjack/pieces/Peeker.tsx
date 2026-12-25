import { useEffect, useMemo } from "react";
import { Matrix4 } from "three";

import { TABLE } from "@/lib/table";
import {
  createFeltShadows,
  disposeFeltShadows,
  FELT_SHADOW_LIFT,
} from "@/scene/common/meshes/feltShadow";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";

/** The peeker the dealer slides their two cards into to read the hole card, and its shadow. It never moves or changes, so it sits outside the timeline. */
export default function Peeker() {
  const { peeker, peekerShadow } = useTableModel();
  const { x, z } = TABLE.peeker;
  const shadow = useMemo(() => {
    const created = createFeltShadows(peekerShadow, 1);
    created.mesh.setMatrixAt(
      0,
      new Matrix4()
        .makeTranslation(x, TABLE.feltY + FELT_SHADOW_LIFT, z)
        .multiply(created.nodeMatrix),
    );
    created.strengths.setX(0, 1);
    created.mesh.count = 1;
    return created;
  }, [peekerShadow, x, z]);
  useEffect(() => () => disposeFeltShadows(shadow), [shadow]);

  return (
    <>
      <group position={[x, TABLE.feltY, z]}>
        <group
          position={peeker.node.position}
          quaternion={peeker.node.quaternion}
          scale={peeker.node.scale}
        >
          {peeker.meshes.map((mesh) => (
            <mesh
              key={mesh.name}
              geometry={mesh.geometry}
              material={mesh.material}
              castShadow
              receiveShadow
            />
          ))}
        </group>
      </group>
      <primitive object={shadow.mesh} dispose={null} />
    </>
  );
}
