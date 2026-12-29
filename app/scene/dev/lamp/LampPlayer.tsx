import { useCallback, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import CardLayer from "@/scene/blackjack/pieces/CardLayer";
import ChipLayer from "@/scene/blackjack/pieces/ChipLayer";
import { drawCard, drawChip } from "@/scene/blackjack/pieces/drawPieces";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import type { ChipLayerInstances } from "@/scene/common/meshes/chipLayer";
import { motionAtom } from "@/scene/dev/lamp/lampAtoms";
import { DEALT, slidingPieces, withSliding } from "@/scene/dev/lamp/lampPieces";

/** A tab left for a while comes back where it was, not a leg further on. */
const LONGEST_STEP_S = 0.1;

/** The cards and chips on the felt, and the few that slide over it. */
export function LampPlayer({
  isGlowing,
  isMatte,
}: {
  readonly isGlowing: boolean;
  readonly isMatte: boolean;
}) {
  const motion = useAtomValue(motionAtom);
  const requestFrame = useThree((state) => state.invalidate);
  const cards = useRef<CardInstances | null>(null);
  const chips = useRef<ChipLayerInstances | null>(null);
  const seconds = useRef(0);
  const cardsRef = useCallback(
    (instances: CardInstances | null) => {
      cards.current = instances;
      requestFrame();
    },
    [requestFrame],
  );
  const chipsRef = useCallback(
    (instances: ChipLayerInstances | null) => {
      chips.current = instances;
      requestFrame();
    },
    [requestFrame],
  );

  useFrame(({ invalidate }, delta) => {
    if (cards.current === null || chips.current === null) {
      return;
    }
    if (motion === "moving") {
      seconds.current += Math.min(delta, LONGEST_STEP_S);
      invalidate();
    }
    const pieces =
      motion === "none" ? DEALT : withSliding(slidingPieces(seconds.current));
    for (const frame of pieces.cards) {
      drawCard(cards.current, frame);
    }
    for (const frame of pieces.chips) {
      drawChip(chips.current, frame);
    }
    cards.current.mesh.count = pieces.cards.length;
    cards.current.shadows.mesh.count = pieces.cards.length;
    chips.current.chips.mesh.count = pieces.chips.length;
    chips.current.shadows.mesh.count = pieces.chips.length;
  });

  return (
    <>
      <CardLayer ref={cardsRef} isGlowing={isGlowing} isMatte={isMatte} />
      <ChipLayer ref={chipsRef} isGlowing={isGlowing} />
    </>
  );
}
