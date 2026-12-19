import { useCallback, useRef } from "react";
import { Matrix4 } from "three";
import { useFrame } from "@react-three/fiber";
import { useAtomValue } from "jotai";

import CardLayer from "@/scene/blackjack/CardLayer";
import { HIDDEN_MATRIX, poseMatrix } from "@/scene/blackjack/poseMatrix";
import type { Timeline } from "@/scene/blackjack/timeline/timeline";
import type { CardInstances } from "@/scene/common/meshes/cardLayer";
import { timelineAtom } from "@/state/blackjackAtoms";

const matrix = new Matrix4();

function drawCards(timeline: Timeline, { mesh, layers }: CardInstances) {
  const changed = timeline.changedInstances();
  if (changed.length === 0) {
    return;
  }
  for (const frame of changed) {
    mesh.setMatrixAt(
      frame.slot,
      frame.visible
        ? poseMatrix(frame.pose, frame.jitter, matrix)
        : HIDDEN_MATRIX,
    );
    layers.setX(frame.slot, frame.layer);
  }
  mesh.instanceMatrix.needsUpdate = true;
  layers.needsUpdate = true;
  mesh.count = timeline.slotCount();
}

/** Plays the timeline: the one frame callback that moves everything on the table. */
function PlayTimeline({ timeline }: { timeline: Timeline }) {
  const cards = useRef<CardInstances | null>(null);
  const cardsRef = useCallback(
    (instances: CardInstances | null) => {
      cards.current = instances;
      if (instances) {
        timeline.redrawAll();
      }
    },
    [timeline],
  );

  useFrame(({ invalidate }) => {
    if (cards.current === null) {
      return;
    }
    const moving = timeline.advance(performance.now());
    drawCards(timeline, cards.current);
    if (moving) {
      invalidate();
    }
  });

  return <CardLayer ref={cardsRef} />;
}

export default function TablePlayer() {
  const timeline = useAtomValue(timelineAtom);
  return timeline && <PlayTimeline timeline={timeline} />;
}
