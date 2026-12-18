import { describe, expect, it } from "vitest";

import {
  isSubsequence,
  loadScenarios,
  runScenario,
} from "./testing/scenarios.ts";
import type { RoundExpect, ScenarioCase } from "./testing/scenarios.ts";

const PENDING_SCENARIOS: ReadonlySet<string> = new Set([
  "bet-above-maximum",
  "bet-below-minimum",
  "bet-change-and-withdraw",
  "bet-over-balance",
  "betting-closes-when-all-bet",
  "blackjack-against-low-card",
  "blackjack-against-ten-peek-clears",
  "blackjack-pays-750-on-five",
  "both-blackjack-push",
  "bust-loses-when-dealer-busts",
  "cut-card-mid-round",
  "dealer-blackjack-insurance-declined",
  "dealer-blackjack-insurance-even-money",
  "dealer-blackjack-ten-up",
  "dealer-bust-pays-every-live-hand",
  "dealer-draws-to-17",
  "dealer-multi-card-soft-17",
  "dealer-soft-17",
  "deal-order-skips-empty-seats",
  "double-after-split",
  "double-on-eleven",
  "double-on-soft-18",
  "double-refused-short-balance",
  "double-then-bust",
  "even-money-taken-no-dealer-blackjack",
  "hand-at-21-stands",
  "hit-split-aces",
  "insurance-lost-play-continues",
  "insurance-window-timeout",
  "join-mid-round-dealt-next-round",
  "late-surrender-against-ten",
  "new-round-after-settlement",
  "no-live-hands-dealer-draws-nothing",
  "one-deck-shoe-runs-out",
  "out-of-turn-intent-refused",
  "player-leaves-mid-hand",
  "resplit-aces",
  "seat-released-after-three-missed-windows",
  "seat-without-bet-sits-out",
  "split-21-is-not-blackjack",
  "split-aces-one-card",
  "split-refused-short-balance",
  "split-to-limit",
  "split-unlike-tens",
  "surrender-refused-after-hit",
  "surrender-refused-on-split-hand",
  "surrender-unavailable-on-dealer-blackjack",
  "turn-timeout-stands",
]);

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

describe.each(loadScenarios())("$id", ({ id, cases }) => {
  const test = PENDING_SCENARIOS.has(id) ? it.skip : it;

  test.each(cases)("$variant", (scenarioCase) => {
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
