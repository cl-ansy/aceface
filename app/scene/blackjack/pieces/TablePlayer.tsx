import { useCallback, useRef } from "react";
import { Matrix4 } from "three";
import { useFrame } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/pieces/cardBow";
import CardLayer from "@/scene/blackjack/pieces/CardLayer";
import {
  cardShadowMatrix,
  cardShadowStrength,
} from "@/scene/blackjack/pieces/cardShadow";
import ChipLayer from "@/scene/blackjack/pieces/ChipLayer";
import {
  chipShadowMatrix,
  chipShadowStrength,
} from "@/scene/common/meshes/chipShadow";
import { HIDDEN_MATRIX, poseMatrix } from "@/scene/common/meshes/poseMatrix";
import { CHIP_REST_Y } from "@/scene/blackjack/pieces/layout";
import ShoeStack from "@/scene/blackjack/pieces/ShoeStack";
import {
  blockMatrix,
  cutCardMatrix,
  standingShoe,
} from "@/scene/blackjack/pieces/shoeStackBody";
import { useSceneMounted } from "@/scene/common/timeline/useSceneMounted";
import type { InstanceFrame } from "@/scene/common/timeline/instancePool";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import { setCardBow } from "@/scene/common/meshes/cardLayer";
import type { ChipLayerInstances } from "@/scene/common/meshes/chipLayer";
import type { FeltShadows } from "@/scene/common/meshes/feltShadow";
import type { ShoeStackParts } from "@/scene/common/meshes/shoeStack";
import { timelineAtom } from "@/state/blackjackAtoms";

const matrix = new Matrix4();

function drawShadow(
  { mesh, strengths, nodeMatrix }: FeltShadows,
  frame: InstanceFrame,
  strengthOf: typeof cardShadowStrength,
  matrixOf: typeof cardShadowMatrix,
) {
  const strength = frame.visible ? strengthOf(frame.pose) : 0;
  mesh.setMatrixAt(
    frame.slot,
    strength > 0
      ? matrixOf(frame.pose, frame.jitter, nodeMatrix, matrix)
      : HIDDEN_MATRIX,
  );
  strengths.setX(frame.slot, strength);
  mesh.instanceMatrix.needsUpdate = true;
  strengths.needsUpdate = true;
}

function drawCard(
  { mesh, layers, shadows }: CardInstances,
  frame: InstanceFrame,
) {
  mesh.setMatrixAt(
    frame.slot,
    frame.visible
      ? poseMatrix(frame.pose, frame.jitter, matrix)
      : HIDDEN_MATRIX,
  );
  layers.setX(frame.slot, frame.layer);
  setCardBow(mesh, frame.slot, cardBow(frame.pose));
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;

  drawShadow(shadows, frame, cardShadowStrength, cardShadowMatrix);
}

const feltChipShadowStrength: typeof cardShadowStrength = (pose) =>
  chipShadowStrength(pose, TABLE.feltY, CHIP_REST_Y);

const feltChipShadowMatrix: typeof cardShadowMatrix = (
  pose,
  jitter,
  nodeMatrix,
  target,
) => chipShadowMatrix(pose, jitter, TABLE.feltY, nodeMatrix, target);

function drawChip(
  { chips: { mesh, layers, nodeMatrix }, shadows }: ChipLayerInstances,
  frame: InstanceFrame,
) {
  mesh.setMatrixAt(
    frame.slot,
    frame.visible
      ? poseMatrix(frame.pose, frame.jitter, matrix).multiply(nodeMatrix)
      : HIDDEN_MATRIX,
  );
  layers.setX(frame.slot, frame.layer);
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;
  drawShadow(shadows, frame, feltChipShadowStrength, feltChipShadowMatrix);
}

/**
 * Fills the shoe behind its front card with the cards the display shows, so
 * it shortens from the back as each deal lands, with the cut card in it
 * until the display says it's out. A shuffle draws its piles instead.
 */
function drawShoeStack(
  timeline: Timeline,
  { blocks, cutCard }: ShoeStackParts,
) {
  const body = timeline.shuffle() ?? standingShoe(timeline.displayed());
  for (const [index, { mesh, edges }] of blocks.entries()) {
    const block = body.blocks[index] ?? null;
    // The front card is one of the card layer's.
    mesh.visible = block !== null && block.cards > 1;
    if (block !== null && mesh.visible) {
      blockMatrix(block, mesh.matrix);
      mesh.matrixWorldNeedsUpdate = true;
      edges.repeat.y = block.cards - 1;
    }
  }
  cutCard.visible = body.cutCard !== null;
  if (body.cutCard !== null) {
    cutCardMatrix(body.cutCard, cutCard.matrix);
    cutCard.matrixWorldNeedsUpdate = true;
  }
}

/** Writes what changed in the last advance to the card and chip meshes. */
function drawFrame(
  timeline: Timeline,
  cards: CardInstances,
  chips: ChipLayerInstances,
) {
  for (const frame of timeline.changedInstances()) {
    if (frame.piece === "card") {
      drawCard(cards, frame);
    } else {
      drawChip(chips, frame);
    }
  }
  cards.mesh.count = timeline.slotCount("card");
  cards.shadows.mesh.count = cards.mesh.count;
  chips.chips.mesh.count = timeline.slotCount("chip");
  chips.shadows.mesh.count = chips.chips.mesh.count;
}

/** Plays the timeline: the one frame callback that moves everything on the table. */
function PlayTimeline({ timeline }: { timeline: Timeline }) {
  useSceneMounted(timeline);
  const cards = useRef<CardInstances | null>(null);
  const chips = useRef<ChipLayerInstances | null>(null);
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
    (instances: ChipLayerInstances | null) => {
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
