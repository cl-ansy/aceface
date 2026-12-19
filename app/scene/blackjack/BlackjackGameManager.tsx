import TablePlayer from "@/scene/blackjack/TablePlayer";
import { TableHud } from "@/scene/blackjack/TableHud";

export default function BlackjackGameManager() {
  return (
    <>
      <TableHud />
      <TablePlayer />
    </>
  );
}
