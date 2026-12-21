import { describe, expect, it } from "vitest";

import { isSubsequence, runScenario } from "./testing/scenarioRunner.ts";
import type { RoundExpect, ScenarioCase } from "./testing/scenarioRunner.ts";
import { loadScenarios } from "./testing/scenarios.ts";

function expectedRounds(
  scenarioCase: ScenarioCase,
): ReadonlyArray<RoundExpect> | null {
  const { rounds, dealer, hands, insurance } = scenarioCase.expect;
  if (rounds) {
    return rounds;
  }
  if (dealer && hands) {
    return [{ dealer, hands, insurance }];
  }
  return null;
}

describe.each(loadScenarios())("$id", ({ cases }) => {
  it.each(cases)("$variant", (scenarioCase) => {
    const outcome = runScenario(scenarioCase);
    const { expect: expected } = scenarioCase;

    const rounds = expectedRounds(scenarioCase);
    if (rounds) {
      const actualRounds = expected.rounds
        ? outcome.rounds
        : outcome.rounds.slice(-1);
      expect(actualRounds).toEqual(
        rounds.map((round) => ({ ...round, insurance: round.insurance ?? {} })),
      );
    }
    for (const [seat, balanceCents] of Object.entries(expected.balances)) {
      expect(outcome.balances[seat], `seat ${seat} balance`).toBe(balanceCents);
    }
    if (expected.seated) {
      expect(outcome.seated).toEqual(expected.seated);
    }
    expect(outcome.rejects).toEqual(expected.rejects ?? []);
    expect(
      isSubsequence(expected.events, outcome.eventTypes),
      `events ${JSON.stringify(expected.events)} in ${JSON.stringify(outcome.eventTypes)}`,
    ).toBe(true);
  });
});
