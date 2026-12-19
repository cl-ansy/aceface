import { useAtomValue } from "jotai";

import type { SeatNumber } from "@game/blackjack/rules";

import CardMesh from "@/scene/common/meshes/CardMesh";
import { getHandPositionBySeat } from "@/lib/animations";
import { TABLE_HEIGHT } from "@/lib/constants";
import { seatCardsAtom } from "@/state/blackjackAtoms";

// Each card sits this far above the one under it, so a hand's cards don't z-fight.
const CARD_STACK_STEP = 0.01;
const CARD_YAW = 0;

type PlayerProps = {
  seat: SeatNumber;
};

/** Split hands stack in one spot until the layout gives them their own. */
export default function Player({ seat }: PlayerProps) {
  const hands = useAtomValue(seatCardsAtom(seat));
  const { x, z } = getHandPositionBySeat(seat);

  return (
    <>
      {hands?.map((cards, handIndex) =>
        cards.map((name, index) => (
          <CardMesh
            key={`${handIndex}-${index}`}
            name={name}
            position={[x, TABLE_HEIGHT + (index + 1) * CARD_STACK_STEP, z]}
            yaw={CARD_YAW}
          />
        )),
      )}
    </>
  );
}
