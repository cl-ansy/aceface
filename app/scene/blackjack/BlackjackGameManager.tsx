import type { SeatNumber } from "@game/blackjack/rules";

import Player from "@/scene/blackjack/Player";
import { PlayerUI } from "@/scene/blackjack/PlayerUI";
import ShoeMesh from "@/scene/common/meshes/ShoeMesh";

/** The seats `getHandPositionBySeat` has positions for. */
const RENDERED_SEATS: ReadonlyArray<SeatNumber> = [1, 2, 3, 4, 5];

export default function BlackjackGameManager() {
  return (
    <>
      <PlayerUI />
      <ShoeMesh />
      {RENDERED_SEATS.map((seat) => (
        <Player key={seat} seat={seat} />
      ))}
    </>
  );
}
