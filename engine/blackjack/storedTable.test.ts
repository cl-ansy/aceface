import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { blackjack } from "./game.ts";
import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import { createTableRules } from "./rules.ts";
import type { TableState } from "./state.ts";
import type { StoredTable } from "./storedTable.ts";

// Tables as a Durable Object stored them: mid-round on a split, between
// rounds, on a round's last turn, and mid-round with its decisions recorded,
// all four with a balance on each seat, and mid-round with balances apart from
// the seats and a new player in a seat whose last player's hand is still in.
// They stand for the tables already out there, so a change to TableState never
// regenerates them.
const MID_ROUND = "storedTable.json";
const BETWEEN_ROUNDS = "storedBetweenRounds.json";
const LAST_TURN = "storedLastTurn.json";
const WITH_DECISIONS = "storedWithDecisions.json";
const WITH_BALANCES = "storedWithBalances.json";

const BET_CENTS = 1000;

/** Swaps each card with itself, so a shuffle leaves them in order. */
const keepOrder = (bound: number) => bound - 1;

function readStoredTable(fileName: string): StoredTable {
  const file = new URL(`testing/${fileName}`, import.meta.url);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the claim under test
  return JSON.parse(readFileSync(file, "utf8")) as StoredTable;
}

/** The table as the Worker loads it. */
function loadStoredTable(fileName: string): TableState {
  return blackjack.withTimeLimits(
    readStoredTable(fileName),
    createTableRules(),
  );
}

function applied(
  state: TableState,
  intent: Exclude<TableIntent, { type: "shuffle" }>,
  now: number,
) {
  const result = blackjack.applyIntent(state, intent, now, keepOrder);
  if (result.kind === "rejected") {
    throw new Error(`${intent.type} was refused: ${result.reason}`);
  }
  return result;
}

function runningTimer({ nextDeadline }: TableState) {
  if (nextDeadline === null) {
    throw new Error("The table has no timer running");
  }
  return nextDeadline;
}

/** Lets the table's timer run out, as its alarm would. */
function timedOut(state: TableState) {
  const { id, at } = runningTimer(state);
  return applied(state, { type: "timerExpired", deadlineId: id }, at);
}

function endedRound(events: ReadonlyArray<TableEvent>) {
  return events.map(blackjack.roundResult).find((result) => result !== null);
}

/** Lets every turn in the round run out. */
function playedOut(start: TableState) {
  let state = start;
  const events: Array<TableEvent> = [];
  while (state.round !== null) {
    const result = timedOut(state);
    events.push(...result.events);
    state = result.state;
  }
  return { state, round: endedRound(events) };
}

/** Seats 1 and 3 bet, which deals only if nobody else is seated. */
function withBets(start: TableState): TableState {
  let state = start;
  for (const seat of [1, 3] as const) {
    const { at } = runningTimer(state);
    state = applied(
      state,
      { type: "bet", seat, amountCents: BET_CENTS },
      at,
    ).state;
  }
  return state;
}

/** The table stored between rounds, played through two more. */
function nextTwoRounds() {
  const stored = loadStoredTable(BETWEEN_ROUNDS);
  const first = playedOut(timedOut(withBets(stored)).state);
  const second = playedOut(withBets(first.state));
  return { first, second };
}

describe("a table stored mid-round", () => {
  it("settles its round with the current code", () => {
    const { round } = playedOut(loadStoredTable(MID_ROUND));

    // Seat 1 wins with 19 and loses its insurance, and seat 3 loses both
    // halves of a split. Seat 5 left, and loses with 17 to the dealer's 18.
    expect(round?.seats).toMatchObject([
      { seat: 1, netCents: 500 },
      { seat: 3, netCents: -2000 },
      { seat: 5, netCents: -1000 },
    ]);
  });

  it("has no hands or shoe to record, since it was dealt before they were kept", () => {
    const { round } = playedOut(loadStoredTable(MID_ROUND));

    expect(round).toMatchObject({ hands: [], shoe: null });
  });

  it("takes a hit from the turn it was stored in, and none from before", () => {
    const stored = loadStoredTable(MID_ROUND);

    const late = [stored.seq - 1, stored.seq].map((seq) =>
      blackjack.isLate(stored, { type: "hit" }, seq),
    );

    expect(late).toEqual([true, false]);
  });

  it("refuses a bet from before its round once that's over", () => {
    const stored = loadStoredTable(MID_ROUND);
    const { state } = playedOut(stored);

    const late = [stored.seq, state.seq].map((seq) =>
      blackjack.isLate(state, { type: "bet", amountCents: 1000 }, seq),
    );

    expect(late).toEqual([true, false]);
  });

  it("pays the seats still held", () => {
    const { state } = playedOut(loadStoredTable(MID_ROUND));

    expect(blackjack.viewFor(state, []).seats).toMatchObject({
      1: { balanceCents: 100_500 },
      3: { balanceCents: 98_000 },
      7: { balanceCents: 100_000 },
    });
  });
});

describe("a table stored with a balance on each seat", () => {
  it("keeps what each player has", () => {
    const { seats } = blackjack.viewFor(loadStoredTable(MID_ROUND), []);

    expect(seats).toMatchObject({
      1: { balanceCents: 98_500 },
      3: { balanceCents: 98_000 },
      7: { balanceCents: 100_000 },
    });
  });

  it("takes a new player with a balance of their own", () => {
    const stored = loadStoredTable(BETWEEN_ROUNDS);

    const { state } = applied(
      stored,
      { type: "join", seat: 2, balanceCents: 5000 },
      runningTimer(stored).at,
    );

    const { 2: joined, ...others } = blackjack.viewFor(state, []).seats;
    expect(joined?.balanceCents).toBe(5000);
    expect(others).toEqual(blackjack.viewFor(stored, []).seats);
  });
});

describe("a table stored between rounds", () => {
  it("keeps its rules but for the time limits", () => {
    const { rules } = loadStoredTable(BETWEEN_ROUNDS);

    // A new rule is added here with what tables did before it existed.
    expect(rules).toEqual({
      deckCount: 1,
      penetration: 0.5,
      dealerHitsSoft17: false,
      doubleOn: "anyTwo",
      doubleAfterSplit: true,
      maxSplitHands: 3,
      resplitAces: false,
      hitSplitAces: false,
      surrender: "late",
      minBetCents: 100,
      maxBetCents: null,
      bettingWindowMs: 20_000,
      insuranceWindowMs: 15_000,
      turnTimeoutMs: 25_000,
    });
  });

  it("shows its last round with no time, since it ended before that was kept", () => {
    const view = blackjack.viewFor(loadStoredTable(BETWEEN_ROUNDS), []);

    expect(view).toMatchObject({
      lastRound: expect.anything(),
      lastRoundEndedAt: null,
    });
  });

  it("plays the next two rounds", () => {
    const { first, second } = nextTwoRounds();

    // Seat 1 has 18 and seat 3 has 20 to the dealer's 19. Then, from the new
    // shoe, seat 1 has 7 and seat 3 has 9 to another 19.
    expect([first.round?.seats, second.round?.seats]).toMatchObject([
      [
        { seat: 1, netCents: -1000 },
        { seat: 3, netCents: 1000 },
      ],
      [
        { seat: 1, netCents: -1000 },
        { seat: 3, netCents: -1000 },
      ],
    ]);
  });

  it("shuffles once the cut card is out", () => {
    const { first } = nextTwoRounds();

    expect(first.state.shoe.dealt).toBe(0);
  });

  it("releases the seat that misses its third window", () => {
    const { events } = timedOut(withBets(loadStoredTable(BETWEEN_ROUNDS)));

    expect(events.filter(({ type }) => type === "seatReleased")).toMatchObject([
      { seat: 7, balanceCents: 100_000 },
    ]);
  });

  it("releases everyone left when the idle timer runs out", () => {
    const { second } = nextTwoRounds();

    expect(timedOut(second.state).events).toMatchObject([
      { type: "seatReleased", seat: 1, balanceCents: 97_500 },
      { type: "seatReleased", seat: 3, balanceCents: 102_000 },
    ]);
  });

  it("refuses a bet from before betting opened", () => {
    const stored = loadStoredTable(BETWEEN_ROUNDS);

    const late = [56, 57].map((seq) =>
      blackjack.isLate(stored, { type: "bet", amountCents: BET_CENTS }, seq),
    );

    expect(late).toEqual([true, false]);
  });
});

describe("a table stored on a round's last turn", () => {
  it("settles the hands already played when the last one busts", () => {
    const stored = loadStoredTable(LAST_TURN);

    const { events } = applied(
      stored,
      { type: "hit", seat: 7 },
      runningTimer(stored).at,
    );

    // Seat 7 busts on 24, and the dealer draws to 20. Seat 1 has a doubled 21,
    // seat 3 a natural and seat 5 a 17.
    expect(endedRound(events)?.seats).toMatchObject([
      { seat: 1, netCents: 2000 },
      { seat: 3, netCents: 1500 },
      { seat: 5, netCents: -1000 },
      { seat: 7, netCents: -1000 },
    ]);
  });
});

describe("a table stored with its round's decisions", () => {
  it("settles its round", () => {
    const { round } = playedOut(loadStoredTable(WITH_DECISIONS));

    // Seat 1 beats the dealer's 18 with 19 and loses its insurance, seat 3
    // wins with 19, and seat 5 runs out of time on 14.
    expect(round?.seats).toMatchObject([
      { seat: 1, netCents: 500 },
      { seat: 3, netCents: 1000 },
      { seat: 5, netCents: -1000 },
    ]);
  });

  it("records basic strategy's pick for the moves made before and after", () => {
    const { round } = playedOut(loadStoredTable(WITH_DECISIONS));

    // Seat 3 hit a 17, and seat 5's turn is the only one played here.
    expect(round?.hands).toMatchObject([
      { seat: 1, moves: "IS", basicMoves: "NS" },
      { seat: 3, moves: "NHHS", basicMoves: "NHSS" },
      { seat: 5, moves: "NS", basicMoves: "NH" },
    ]);
  });
});

describe("a table stored with balances apart from its seats", () => {
  it("loads as it was stored", () => {
    expect(loadStoredTable(WITH_BALANCES)).toEqual(
      readStoredTable(WITH_BALANCES),
    );
  });

  // The dealer draws to 19. Seat 1 has a doubled 20 and seat 5 runs out of
  // time on 16. Seat 3's 20 is its last player's.
  it("pays the players still seated for their own hands", () => {
    const { state } = playedOut(loadStoredTable(WITH_BALANCES));

    expect(blackjack.viewFor(state, []).seats).toMatchObject({
      1: { balanceCents: 102_000 },
      3: { balanceCents: 50_000 },
      5: { balanceCents: 99_000 },
    });
  });

  it("pays the player who left for theirs", () => {
    const { events } = timedOut(loadStoredTable(WITH_BALANCES));

    expect(events.map(blackjack.walletChange).filter(Boolean)).toEqual([
      { kind: "settlement", seat: 3, cents: 2000 },
    ]);
  });
});
