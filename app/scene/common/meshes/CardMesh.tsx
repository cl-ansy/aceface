import type { CardTextureName } from "@/scene/common/meshes/cards";
import { MeshInstance } from "@/scene/common/meshes/gltf/InstanceProvider";

type CardMeshProps = {
  name: CardTextureName;
  position: readonly [x: number, y: number, z: number];
  yaw: number;
};

export default function CardMesh({ name, position, yaw }: CardMeshProps) {
  return <MeshInstance name={name} position={position} rotation-y={yaw} />;
}
