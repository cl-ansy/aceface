import { memo } from "react";
import { useAtomValue } from "jotai";

import type { SeatNumber } from "@game/blackjack/rules";

import CardMesh from "@/scene/common/meshes/CardMesh";
import { getCardSpring } from "@/lib/animations";
import { seatHandsAtom } from "@/state/blackjackAtoms";

type PlayerProps = {
  seat: SeatNumber;
};

function Card({
  index,
  name,
  seat,
}: {
  index: number;
  name: string;
  seat: number;
}) {
  const spring = getCardSpring(index + 1, seat);
  return <CardMesh name={name} spring={spring} />;
}

const MemoizedCard = memo(Card);

/** Split hands stack in one spot until phase 6 lays them out. */
export default function Player({ seat }: PlayerProps) {
  const hands = useAtomValue(seatHandsAtom(seat));

  return (
    <>
      {hands?.map((hand) =>
        hand.cards.map((name, index) => (
          <MemoizedCard
            key={`${hand.id}-${index}`}
            index={index}
            name={name}
            seat={seat}
          />
        )),
      )}
    </>
  );
}
