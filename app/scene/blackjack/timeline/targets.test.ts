import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";
import { parseScenario } from "@aceface/engine/blackjack/testing";

import { buildReplay } from "@/dev/replay";
import type { PieceKey, PieceTarget } from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import { choreograph } from "@/scene/blackjack/timeline/choreography";
import type { Move } from "@/scene/blackjack/timeline/choreography";
import { layoutSteps } from "@/scene/blackjack/timeline/testing";
import { finalPose } from "@/scene/blackjack/timeline/tracks";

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

describe.each(SCENARIOS)("moves over $id", (scenario) => {
  it.each(scenario.cases.map(({ variant }) => variant))(
    "end exactly where the layout rests their pieces in %s",
    (variant) => {
      const replay = buildReplay(scenario, variant);
      const steps = layoutSteps(
        publicView(replay.snapshot),
        replay.steps.flatMap(({ events }) => events),
      );

      const missed = steps.flatMap(({ event, current, next }) =>
        offTarget(choreograph(event, current, next).moves, current, next).map(
          (key) => `${key} on ${event.type}`,
        ),
      );

      expect(missed).toEqual([]);
    },
  );
});
