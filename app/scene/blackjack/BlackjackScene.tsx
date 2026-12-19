import Stools from "@/scene/common/meshes/Stools";
import TableMesh from "@/scene/common/meshes/TableMesh";
import BlackjackGameManager from "@/scene/blackjack/BlackjackGameManager";
import RackFloat from "@/scene/blackjack/RackFloat";

export default function BlackjackScene() {
  return (
    <>
      <TableMesh />
      <Stools />
      <RackFloat />
      <BlackjackGameManager />
    </>
  );
}
