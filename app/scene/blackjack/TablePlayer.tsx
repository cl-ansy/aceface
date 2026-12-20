import { useCallback, useRef } from "react";
import { Matrix4 } from "three";
import { useFrame } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import CardLayer from "@/scene/blackjack/CardLayer";
import ChipLayer from "@/scene/blackjack/ChipLayer";
import type { ChipInstances } from "@/scene/blackjack/ChipLayer";
import { HIDDEN_MATRIX, poseMatrix } from "@/scene/blackjack/poseMatrix";
import ShoeStack from "@/scene/blackjack/ShoeStack";
import {
  cardsUnderCut,
  cutCardMatrix,
  shoeStackMatrix,
} from "@/scene/blackjack/shoeStackBody";
import type {
  InstanceFrame,
  Timeline,
} from "@/scene/blackjack/timeline/timeline";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import type { ShoeStackParts } from "@/scene/common/meshes/shoeStack";
import { timelineAtom } from "@/state/blackjackAtoms";

const matrix = new Matrix4();

function drawCard({ mesh, layers }: CardInstances, frame: InstanceFrame) {
  mesh.setMatrixAt(
    frame.slot,
    frame.visible
      ? poseMatrix(frame.pose, frame.jitter, matrix)
      : HIDDEN_MATRIX,
  );
  layers.setX(frame.slot, frame.layer);
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;
}

// A slot draws in its denomination's mesh and nothing in the others, since
// a freed slot can come back as another denomination.
function drawChip(
  { meshes, nodeMatrices }: ChipInstances,
  frame: InstanceFrame,
) {
  const nodeMatrix = nodeMatrices[frame.layer];
  const chipMatrix =
    frame.visible && nodeMatrix
      ? poseMatrix(frame.pose, frame.jitter, matrix).multiply(nodeMatrix)
      : HIDDEN_MATRIX;
  meshes.forEach((mesh, layer) => {
    mesh.setMatrixAt(
      frame.slot,
      layer === frame.layer ? chipMatrix : HIDDEN_MATRIX,
    );
    mesh.instanceMatrix.needsUpdate = true;
  });
}

/**
 * Fills the shoe behind its front card with the cards the display shows, so
 * it shortens from the back as each deal lands, with the cut card in it
 * until the display says it's out.
 */
function drawShoeStack(
  timeline: Timeline,
  { mesh, edges, cutCard }: ShoeStackParts,
) {
  const view = timeline.displayed();
  const remaining = view?.shoe.remaining ?? 0;
  const cardsBehind = remaining - 1;
  mesh.visible = cardsBehind > 0;
  if (cardsBehind > 0) {
    shoeStackMatrix(cardsBehind, mesh.matrix);
    mesh.matrixWorldNeedsUpdate = true;
    edges.repeat.y = cardsBehind;
  }
  const cardsUnder = view && cardsUnderCut(view);
  cutCard.visible = cardsUnder !== null;
  if (cardsUnder !== null) {
    cutCardMatrix(remaining - cardsUnder, cutCard.matrix);
    cutCard.matrixWorldNeedsUpdate = true;
  }
}

/** Writes what changed in the last advance to the card and chip meshes. */
function drawFrame(
  timeline: Timeline,
  cards: CardInstances,
  chips: ChipInstances,
) {
  for (const frame of timeline.changedInstances()) {
    if (frame.piece === "card") {
      drawCard(cards, frame);
    } else {
      drawChip(chips, frame);
    }
  }
  cards.mesh.count = timeline.slotCount("card");
  for (const mesh of chips.meshes) {
    mesh.count = timeline.slotCount("chip");
  }
}

/** Plays the timeline: the one frame callback that moves everything on the table. */
function PlayTimeline({ timeline }: { timeline: Timeline }) {
  const cards = useRef<CardInstances | null>(null);
  const chips = useRef<ChipInstances | null>(null);
  const stack = useRef<ShoeStackParts>(null);
  const cardsRef = useCallback(
    (instances: CardInstances | null) => {
      cards.current = instances;
      if (instances) {
        timeline.redrawAll();
      }
    },
    [timeline],
  );
  const chipsRef = useCallback(
    (instances: ChipInstances | null) => {
      chips.current = instances;
      if (instances) {
        timeline.redrawAll();
      }
    },
    [timeline],
  );

  useFrame(({ invalidate }) => {
    if (cards.current === null || chips.current === null) {
      return;
    }
    const moving = timeline.advance(performance.now());
    drawFrame(timeline, cards.current, chips.current);
    if (stack.current) {
      drawShoeStack(timeline, stack.current);
    }
    if (moving) {
      invalidate();
    }
  });

  return (
    <>
      <CardLayer ref={cardsRef} />
      <ChipLayer ref={chipsRef} />
      <ShoeStack ref={stack} />
    </>
  );
}

export default function TablePlayer() {
  const timeline = useAtomValue(timelineAtom);
  return timeline && <PlayTimeline timeline={timeline} />;
}
