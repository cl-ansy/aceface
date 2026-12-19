import TableMesh from "@/scene/common/meshes/TableMesh";
import { InstanceProvider } from "@/scene/common/meshes/gltf/InstanceProvider";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";

// TableMesh sits beside InstanceProvider, not inside it, so the GLB and the
// card textures load at the same time.
export default function BlackjackScene() {
  return (
    <>
      <TableMesh />
      <InstanceProvider>
        <BlackjackGameManager />
      </InstanceProvider>
    </>
  );
}
