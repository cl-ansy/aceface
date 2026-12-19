import { MeshInstance as Card } from "@/scene/common/meshes/gltf/InstanceProvider";

import { getShoePosition } from "@/lib/animations";
import { CARD_BACK } from "@/scene/common/meshes/cards";

export default function ShoeMesh() {
  const {
    shoePositionX,
    shoePositionY,
    shoePositionZ,
    shoeRotationY,
    shoeRotationZ,
  } = getShoePosition();

  return (
    <Card
      name={CARD_BACK}
      position-x={shoePositionX}
      position-y={shoePositionY}
      position-z={shoePositionZ}
      rotation-y={shoeRotationY}
      rotation-z={shoeRotationZ}
    />
  );
}
