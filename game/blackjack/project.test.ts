import { describe, expect, it } from "vitest";

import { applyClientEvent, publicView } from "./project.ts";
import { comparableView } from "./testing/projection.ts";
import { runScenario, startTable } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";
import { redactEvent, viewFor } from "./view.ts";

describe.each(loadScenarios())("the projection over $id", ({ cases }) => {
  it.each(cases)(
    "matches the reducer's view after every step: $variant",
    (scenarioCase) => {
      let projected = publicView(
        viewFor(startTable(scenarioCase), "spectator"),
      );
      let steps = 0;

      runScenario(scenarioCase, ({ state, events }) => {
        projected = events.map(redactEvent).reduce(applyClientEvent, projected);
        steps += 1;

        expect(comparableView(projected), `after step ${steps}`).toStrictEqual(
          comparableView(publicView(viewFor(state, "spectator"))),
        );
      });
    },
  );
});
