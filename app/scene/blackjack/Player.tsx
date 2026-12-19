import { memo } from "react";
import { useAtomValue } from "jotai";

import type { SeatNumber } from "@game/blackjack/rules";
import type { CardName } from "@game/cards";

import CardMesh from "@/scene/common/meshes/CardMesh";
import { getCardSpring } from "@/lib/animations";
import { seatCardsAtom } from "@/state/blackjackAtoms";

type PlayerProps = {
  seat: SeatNumber;
};

function Card({
  index,
  name,
  seat,
}: {
  index: number;
  name: CardName;
  seat: number;
}) {
  const spring = getCardSpring(index + 1, seat);
  return <CardMesh name={name} spring={spring} />;
}

const MemoizedCard = memo(Card);

/** Split hands stack in one spot until phase 6 lays them out. */
export default function Player({ seat }: PlayerProps) {
  const hands = useAtomValue(seatCardsAtom(seat));

  return (
    <>
      {hands?.map((cards, handIndex) =>
        cards.map((name, index) => (
          <MemoizedCard
            key={`${handIndex}-${index}`}
            index={index}
            name={name}
            seat={seat}
          />
        )),
      )}
    </>
  );
}
