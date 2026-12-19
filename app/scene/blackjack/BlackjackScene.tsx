import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";

export default function BlackjackScene() {
  return (
    <>
      <TableMesh />
      <Stools />
      <BlackjackGameManager />
    </>
  );
}
