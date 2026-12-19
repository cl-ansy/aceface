import { describe, expect, it } from "vitest";

import { parseScenario } from "@game/blackjack/testing/scenarioRunner";

import { buildReplay } from "@/dev/replay";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";

// Steps arrive faster than they play, so pieces leaving overlap the next
// round's arriving, the way a busy table runs.
const STEP_GAP_MS = 200;
const FRAME_MS = 16;
const LATER_MS = 60_000;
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

describe.each(SCENARIOS)("the slots over $id", (scenario) => {
  it.each(scenario.cases.map(({ variant }) => variant))(
    "stay within the meshes' capacity in %s",
    (variant) => {
      const replay = buildReplay(scenario, variant);
      const errors: Array<unknown> = [];
      const timeline = createTimeline({
        onWake: () => undefined,
        onError: (error) => errors.push(error),
      });
      timeline.receive({ kind: "snapshot", view: replay.snapshot }, 0);

      let now = 0;
      for (const { view, events } of replay.steps) {
        timeline.receive({ kind: "update", view, events }, now);
        for (const end = now + STEP_GAP_MS; now < end; now += FRAME_MS) {
          timeline.advance(now);
        }
      }
      timeline.advance(now + LATER_MS);

      expect(errors).toEqual([]);
    },
  );
});
