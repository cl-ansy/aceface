import type { SeatNumber } from "@game/blackjack/rules";

import Player from "@/scene/blackjack/Player";
import { TableHud } from "@/scene/blackjack/TableHud";
import ShoeMesh from "@/scene/common/meshes/ShoeMesh";

/** The seats `getHandPositionBySeat` has positions for. */
const RENDERED_SEATS: ReadonlyArray<SeatNumber> = [1, 2, 3, 4, 5];

export default function BlackjackGameManager() {
  return (
    <>
      <TableHud />
      <ShoeMesh />
      {RENDERED_SEATS.map((seat) => (
        <Player key={seat} seat={seat} />
      ))}
    </>
  );
}
