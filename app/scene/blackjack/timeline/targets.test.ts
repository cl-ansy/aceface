import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import { parseScenario } from "@aceface/engine/blackjack/testing";

import { buildReplay } from "@/dev/replay";
import type { PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import type { Pose } from "@/scene/common/meshes/pose";
import { choreograph } from "@/scene/blackjack/timeline/choreography";
import type { Move } from "@/scene/blackjack/timeline/moves";
import { layoutSteps } from "@/scene/blackjack/timeline/testing";
import { finalPose } from "@/scene/common/timeline/tracks";

const SCENARIO_PATH = /^\/docs\/scenarios\/(.+)\.json$/;

const SCENARIOS = Object.entries(
  import.meta.glob<string>("/docs/scenarios/*.json", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, json]) =>
  parseScenario(JSON.parse(json), SCENARIO_PATH.exec(path)?.[1] ?? path),
);

function isSamePose(a: Pose, b: Pose): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.z === b.z &&
    a.yaw === b.yaw &&
    a.roll === b.roll &&
    a.pitch === b.pitch
  );
}

/**
 * The pieces whose paths end anywhere but exactly where the layout rests
 * them. A leaving or passing piece has no place in the layout to end on.
 */
function offTarget(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  return moves.flatMap((move) => {
    if (move.kind !== "enter" && move.kind !== "move") {
      return [];
    }
    const from =
      move.kind === "enter" ? move.from : current.get(move.key)?.pose;
    const target = next.get(move.key)?.pose;
    if (from === undefined || target === undefined) {
      return [`${move.key} has no place`];
    }
    const end = finalPose({ from, segments: move.path(from) });
    return isSamePose(end, target) ? [] : [move.key];
  });
}

/** The pieces new to the layout, or changed in it, that nothing brings there. */
function unmoved(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const brought = new Set(
    moves.flatMap((move) =>
      move.kind === "enter" || move.kind === "move" ? [move.key] : [],
    ),
  );
  return [...next].flatMap(([key, target]) => {
    const resting = current.get(key);
    const isInPlace =
      resting !== undefined &&
      resting.layer === target.layer &&
      isSamePose(resting.pose, target.pose);
    return isInPlace || brought.has(key) ? [] : [key];
  });
}

describe.each(SCENARIOS)("moves over $id", (scenario) => {
  const variants = scenario.cases.map(({ variant }) => variant);

  /** What `find` finds in each event of a variant, with the event's type. */
  function found(variant: string, find: typeof offTarget) {
    const replay = buildReplay(scenario, variant);
    return layoutSteps(
      publicView(replay.snapshot),
      replay.steps.flatMap(({ events }) => events),
    ).flatMap(({ event, current, next }) =>
      find(choreograph(event, current, next).moves, current, next).map(
        (key) => `${key} on ${event.type}`,
      ),
    );
  }

  it.each(variants)(
    "end exactly where the layout rests their pieces in %s",
    (variant) => {
      expect(found(variant, offTarget)).toEqual([]);
    },
  );

  it.each(variants)(
    "bring every piece the layout adds or changes in %s",
    (variant) => {
      expect(found(variant, unmoved)).toEqual([]);
    },
  );
});
