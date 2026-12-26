import { describe, expect, it } from "vitest";

import { runScenario } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";

describe("the scenarios", () => {
  it.each(loadScenarios())("$id: $title", (scenario) => {
    const outcome = runScenario(scenario);
    const { rounds, balances, seated, rejects, events } = scenario.expect;

    expect(outcome).toEqual({
      rounds,
      balances,
      seated: seated ?? outcome.seated,
      rejects: rejects ?? [],
      eventTypes: events ?? outcome.eventTypes,
      unusedDraws: [],
    });
  });
});
