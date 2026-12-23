import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { blackjack } from "./game.ts";
import type { TableState } from "./state.ts";

// A table as a Durable Object stored it mid-round. It stands for the tables
// already out there, so a change to TableState never regenerates it.
const STORED_TABLE = new URL("testing/storedTable.json", import.meta.url);

function loadStoredTable(): TableState {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the claim under test
  return JSON.parse(readFileSync(STORED_TABLE, "utf8")) as TableState;
}

/** Lets every turn in the round run out, as the table's alarm would. */
function playedOut(start: TableState) {
  let state = start;
  const results = [];
  while (state.round !== null) {
    if (state.nextDeadline === null) {
      throw new Error("The round has no timer to play it out");
    }
    const { id, at } = state.nextDeadline;
    const result = blackjack.applyIntent(
      state,
      { type: "timerExpired", deadlineId: id },
      at,
      (cards) => cards,
    );
    if (result.kind === "rejected") {
      throw new Error(`The timer was refused: ${result.reason}`);
    }
    results.push(...result.events.map(blackjack.roundResult));
    state = result.state;
  }
  return { state, round: results.find((result) => result !== null) };
}

describe("a table stored mid-round", () => {
  it("settles its round with the current code", () => {
    const { round } = playedOut(loadStoredTable());

    // Seat 1 wins with 19 and loses its insurance, and seat 3 loses both
    // halves of a split. Seat 5 left, and loses with 17 to the dealer's 18.
    expect(round?.seats).toEqual([
      { seat: 1, netCents: 500 },
      { seat: 3, netCents: -2000 },
      { seat: 5, netCents: -1000 },
    ]);
  });

  it("takes a hit from the turn it was stored in, and none from before", () => {
    const stored = loadStoredTable();

    const late = [stored.seq - 1, stored.seq].map((seq) =>
      blackjack.isLate(stored, { type: "hit" }, seq),
    );

    expect(late).toEqual([true, false]);
  });

  it("refuses a bet from before its round once that's over", () => {
    const stored = loadStoredTable();
    const { state } = playedOut(stored);

    const late = [stored.seq, state.seq].map((seq) =>
      blackjack.isLate(state, { type: "bet", amountCents: 1000 }, seq),
    );

    expect(late).toEqual([true, false]);
  });

  it("pays the seats still held", () => {
    const { state } = playedOut(loadStoredTable());

    expect(blackjack.viewFor(state, []).seats).toMatchObject({
      1: { balanceCents: 100_500 },
      3: { balanceCents: 98_000 },
      7: { balanceCents: 100_000 },
    });
  });
});
