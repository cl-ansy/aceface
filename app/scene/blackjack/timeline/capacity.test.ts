import { describe, expect, it } from "vitest";

import type { PlayerAction } from "@game/blackjack/intents";
import { SEAT_NUMBERS } from "@game/blackjack/rules";
import type { SeatNumber } from "@game/blackjack/rules";
import { parseScenario } from "@game/blackjack/testing/scenarioRunner";
import type { CardName } from "@game/cards";

import type { TableMessage } from "@/connection/TableConnection";
import { buildReplay } from "@/dev/replay";
import { messageTable } from "@/scene/blackjack/timeline/testing";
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

/** Plays the messages through a timeline a step apart and returns what it reported. */
function playThrough(
  snapshot: TableMessage,
  updates: ReadonlyArray<TableMessage>,
): ReadonlyArray<unknown> {
  const errors: Array<unknown> = [];
  const timeline = createTimeline({
    onWake: () => undefined,
    onError: (error) => errors.push(error),
  });
  timeline.receive(snapshot, 0);
  let now = 0;
  for (const update of updates) {
    timeline.receive(update, now);
    for (const end = now + STEP_GAP_MS; now < end; now += FRAME_MS) {
      timeline.advance(now);
    }
  }
  timeline.advance(now + LATER_MS);
  return errors;
}

describe.each(SCENARIOS)("the slots over $id", (scenario) => {
  it.each(scenario.cases.map(({ variant }) => variant))(
    "stay within the meshes' capacity in %s",
    (variant) => {
      const replay = buildReplay(scenario, variant);

      const errors = playThrough(
        { kind: "snapshot", view: replay.snapshot },
        replay.steps.map(({ view, events }) => ({
          kind: "update",
          view,
          events,
        })),
      );

      expect(errors).toEqual([]);
    },
  );
});

// Every seat bets 99 credits, eight chips, and starts with 2,000, enough
// for a purse of 40 chips and every stake the round asks for.
const FULL_BET_CENTS = 9900;
const FULL_BALANCE_CENTS = 200_000;
const FULL_SPLIT_HANDS = 3;
const TENS: ReadonlyArray<CardName> = ["ST", "HJ", "DQ", "CK"];
const TWOS: ReadonlyArray<CardName> = ["S2", "H2", "D2", "C2"];
const EIGHTS: ReadonlyArray<CardName> = ["S8", "H8", "D8", "C8"];

function cycle(cards: ReadonlyArray<CardName>): () => CardName {
  let next = 0;
  return () => {
    const card = cards[next % cards.length];
    next += 1;
    if (card === undefined) {
      throw new Error("No cards to cycle");
    }
    return card;
  };
}

/**
 * Every seat is dealt a pair of tens against the dealer's ace and 5. Each
 * splits a ten onto its first hand to three hands, draws a 2 to each hand,
 * doubles it onto an 8 for 20, and wins when the dealer draws two tens and
 * busts.
 */
function fullTableShoe(): ReadonlyArray<CardName> {
  const ten = cycle(TENS);
  const two = cycle(TWOS);
  const eight = cycle(EIGHTS);
  const firstCards = SEAT_NUMBERS.map(() => ten());
  const secondCards = SEAT_NUMBERS.map(() => ten());
  const play = SEAT_NUMBERS.flatMap(() => [
    ten(),
    ...Array.from({ length: FULL_SPLIT_HANDS }, () => [two(), eight()]).flat(),
  ]);
  return [...firstCards, "HA", ...secondCards, "C5", ...play, ten(), ten()];
}

/** A full table playing one round of every seat splitting, doubling and insuring. */
function fullTableRound() {
  const table = messageTable(SEAT_NUMBERS, fullTableShoe(), {
    rules: { deckCount: 8, maxSplitHands: FULL_SPLIT_HANDS },
    balanceCents: FULL_BALANCE_CENTS,
  });
  const snapshot = table.snapshot();
  const everySeat = (actions: ReadonlyArray<PlayerAction>) =>
    SEAT_NUMBERS.flatMap((seat: SeatNumber) =>
      actions.map((action) => table.act(action, seat)),
    );
  const updates = [
    ...everySeat([{ type: "bet", amountCents: FULL_BET_CENTS }]),
    ...everySeat([{ type: "insurance", take: true }]),
    ...everySeat([
      { type: "split" },
      { type: "split" },
      { type: "double" },
      { type: "double" },
      { type: "double" },
    ]),
  ];
  const wins = updates
    .flatMap((update) => (update.kind === "update" ? update.events : []))
    .filter((event) => event.type === "handSettled" && event.result === "win");
  if (wins.length !== SEAT_NUMBERS.length * FULL_SPLIT_HANDS) {
    throw new Error(`The round settled ${wins.length} wins, not every hand`);
  }
  return { snapshot, updates };
}

describe("a full table", () => {
  it("stays within the meshes' capacity when every seat splits, doubles and insures", () => {
    const { snapshot, updates } = fullTableRound();

    expect(playThrough(snapshot, updates)).toEqual([]);
  });
});
