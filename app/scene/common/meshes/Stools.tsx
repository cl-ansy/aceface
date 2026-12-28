import { Instance, Instances } from "@react-three/drei";

import { stoolPlacement, TABLE } from "@/lib/table";
import { useTableModel } from "@/scene/common/meshes/gltf/useTableModel";
import OutlineMesh from "@/scene/dev/looks/OutlineMesh";
import { useLookMaterial, useLookOutline } from "@/scene/dev/looks/useLook";

// One draw call for all seven. Each Instance takes the stool node's own
// transform, which holds meshopt's dequantization, inside its seat's placement.
export default function Stools() {
  const { stool } = useTableModel();
  const material = useLookMaterial(stool);
  const outline = useLookOutline(stool);

  return (
    <Instances
      geometry={stool.geometry}
      material={material}
      limit={TABLE.cupHolders.length}
      castShadow
      receiveShadow
    >
      {TABLE.cupHolders.map((cupHolder, index) => {
        const { x, z, rotationY } = stoolPlacement(cupHolder);
        return (
          <group key={index} position={[x, 0, z]} rotation-y={rotationY}>
            <Instance
              position={stool.position}
              quaternion={stool.quaternion}
              scale={stool.scale}
            />
            {outline && <OutlineMesh outline={outline} />}
          </group>
        );
      })}
    </Instances>
  );
}
