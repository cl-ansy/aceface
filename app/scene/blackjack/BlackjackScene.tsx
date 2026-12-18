import TableMesh from "@/scene/common/meshes/TableMesh";
import { InstanceProvider } from "@/scene/common/meshes/gltf/InstanceProvider";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";

export default function BlackjackScene() {
  return (
    <>
      <InstanceProvider>
        <TableMesh />
        <BlackjackGameManager />
      </InstanceProvider>
    </>
  );
}
