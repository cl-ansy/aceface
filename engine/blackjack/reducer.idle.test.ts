import { describe, expect, it } from "vitest";

import { walletChange } from "./host.ts";
import { applyClientEvent, publicView } from "./project.ts";
import { IDLE_TABLE_MS, SEAT_NUMBERS } from "./rules.ts";
import type { TableState } from "./state.ts";
import {
  applied,
  eventTypes,
  seatedTable,
  START_BALANCE_CENTS,
} from "./testing/tables.ts";
import type { Step } from "./testing/tables.ts";
import { redactEvent, viewFor } from "./view.ts";

const NOW = 1_000_000;
const LATER = NOW + 60_000;
const BET_CENTS = 1000;
// Nobody has to draw: seats 1 and 2 get 20 and 18, and the dealer 17.
const NO_DRAWS = ["ST", "H9", "D7", "CT", "S9", "HK"] as const;
// One deck's cut card at the lowest penetration comes out by the third seven-seat round.
const ONE_DECK = { deckCount: 1, penetration: 0.5 } as const;
const MAX_ROUNDS = 5;

function bet(state: TableState, seat: 1 | 2, now = NOW): Step {
  return applied(state, { type: "bet", seat, amountCents: BET_CENTS }, now);
}

function expire(state: TableState, now?: number): Step {
  if (state.nextDeadline === null) {
    throw new Error("No deadline to expire");
  }
  return applied(
    state,
    { type: "timerExpired", deadlineId: state.nextDeadline.id },
    now ?? state.nextDeadline.at,
  );
}

function idleDeadline({ state, events }: Step, now: number) {
  const started = events.findLast(({ type }) => type !== "shuffleNeeded");
  return {
    id: started?.seq ?? state.seq,
    timer: "idle",
    at: now + IDLE_TABLE_MS,
  };
}

/** Both seats bet and stand, the last stand at LATER. */
function playedRound(): Step {
  let state = seatedTable([1, 2], { shoeTop: NO_DRAWS });
  state = bet(state, 1).state;
  state = bet(state, 2).state;
  state = applied(state, { type: "stand", seat: 1 }).state;
  return applied(state, { type: "stand", seat: 2 }, LATER);
}

/** The step that ends the round the cut card came out in, its shuffle still pending. */
function cutCardRound(): Step {
  let state = seatedTable(SEAT_NUMBERS, { rules: ONE_DECK });
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    for (const seat of SEAT_NUMBERS) {
      state = applied(state, {
        type: "bet",
        seat,
        amountCents: BET_CENTS,
      }).state;
    }
    while (state.round !== null) {
      const step = expire(state, LATER);
      state = step.state;
      if (state.pendingShuffle !== null && state.round === null) {
        return step;
      }
    }
  }
  throw new Error(`The cut card didn't come out in ${MAX_ROUNDS} rounds`);
}

/** Seat 1 opens a window and takes its bet back. */
function emptyWindow(): TableState {
  const opened = bet(seatedTable([1, 2]), 1).state;
  return applied(opened, { type: "withdrawBet", seat: 1 }, NOW).state;
}

describe("the idle deadline", () => {
  it("isn't set on a table with nobody seated", () => {
    expect(seatedTable([]).nextDeadline).toBeNull();
  });

  it("starts when a player sits down", () => {
    const step = applied(
      seatedTable([]),
      { type: "join", seat: 1, balanceCents: START_BALANCE_CENTS },
      NOW,
    );

    expect(step.state.nextDeadline).toEqual(idleDeadline(step, NOW));
  });

  it("starts again when another player sits down", () => {
    const step = applied(
      seatedTable([1]),
      { type: "join", seat: 2, balanceCents: START_BALANCE_CENTS },
      LATER,
    );

    expect(step.state.nextDeadline).toEqual(idleDeadline(step, LATER));
  });

  it("starts when a round ends", () => {
    const step = playedRound();

    expect(step.state.nextDeadline).toEqual(idleDeadline(step, LATER));
  });

  it("starts when a round ends with a shuffle pending", () => {
    const step = cutCardRound();

    expect(step.state.nextDeadline).toEqual(idleDeadline(step, LATER));
  });

  it("isn't moved by the shuffle after a round", () => {
    const { state } = cutCardRound();

    const { state: shuffled } = applied(
      state,
      { type: "shuffle", order: state.pendingShuffle ?? [] },
      LATER + 1,
    );

    expect(shuffled.nextDeadline).toEqual(state.nextDeadline);
  });

  it("starts when a betting window closes with no bets", () => {
    const step = expire(emptyWindow(), LATER);

    expect(step.state.nextDeadline).toEqual(idleDeadline(step, LATER));
  });

  it("isn't set when the last window's release empties the table", () => {
    let state = seatedTable([1, 2]);
    for (let window = 0; window < 3; window += 1) {
      state = applied(bet(state, 1).state, {
        type: "withdrawBet",
        seat: 1,
      }).state;
      state = expire(state).state;
    }

    expect(state.nextDeadline).toBeNull();
  });

  it("isn't set when a round ends after everyone left", () => {
    let state = bet(seatedTable([1], { shoeTop: NO_DRAWS }), 1).state;
    state = applied(state, { type: "leave", seat: 1 }).state;

    expect(state).toMatchObject({ phase: "waiting", nextDeadline: null });
  });

  it("isn't moved by a player leaving", () => {
    const state = seatedTable([1, 2]);

    const left = applied(state, { type: "leave", seat: 2 }, LATER).state;

    expect(left.nextDeadline).toEqual(state.nextDeadline);
  });

  it("clears when the last player leaves", () => {
    const { state } = applied(seatedTable([1]), { type: "leave", seat: 1 });

    expect(state.nextDeadline).toBeNull();
  });

  it("isn't moved by a marker", () => {
    const state = seatedTable([1], { balanceCents: 0 });

    const { state: credited } = applied(
      state,
      { type: "credit", seat: 1, amountCents: BET_CENTS },
      LATER,
    );

    expect(credited.nextDeadline).toEqual(state.nextDeadline);
  });

  it("gives way to the betting window on the first bet", () => {
    expect(bet(seatedTable([1, 2]), 1).state.nextDeadline?.timer).toBe(
      "betting",
    );
  });

  it("doesn't replace the window's when a player sits down during betting", () => {
    const state = bet(seatedTable([1, 2]), 1).state;

    const { state: joined } = applied(
      state,
      { type: "join", seat: 3, balanceCents: START_BALANCE_CENTS },
      NOW,
    );

    expect(joined.nextDeadline).toEqual(state.nextDeadline);
  });

  it("doesn't replace the turn's when a player sits down mid-round", () => {
    const state = bet(seatedTable([1], { shoeTop: NO_DRAWS }), 1).state;

    const { state: joined } = applied(state, {
      type: "join",
      seat: 3,
      balanceCents: START_BALANCE_CENTS,
    });

    expect(joined.nextDeadline).toEqual(state.nextDeadline);
  });
});

describe("the idle deadline passing", () => {
  const full = seatedTable(SEAT_NUMBERS);
  const released = expire(full);

  it("releases every seat, in seat order", () => {
    expect(released.events).toEqual(
      SEAT_NUMBERS.map((seat, index) => ({
        type: "seatReleased",
        seat,
        balanceCents: START_BALANCE_CENTS,
        seq: full.seq + 1 + index,
      })),
    );
  });

  it("leaves an empty table waiting with no deadline", () => {
    expect(released.state).toMatchObject({
      phase: "waiting",
      seats: {},
      nextDeadline: null,
    });
  });

  it("sends each balance back to its wallet", () => {
    expect(released.events.map(walletChange)).toEqual(
      SEAT_NUMBERS.map((seat) => ({
        kind: "cashOut",
        seat,
        cents: START_BALANCE_CENTS,
      })),
    );
  });

  it("lets a released player sit again at once", () => {
    const { events } = applied(released.state, {
      type: "join",
      seat: 1,
      balanceCents: START_BALANCE_CENTS,
    });

    expect(eventTypes(events)).toEqual(["seatJoined"]);
  });

  it("projects to the reducer's own view", () => {
    const projected = released.events
      .map(redactEvent)
      .reduce(applyClientEvent, publicView(viewFor(full, "spectator")));

    expect(projected).toStrictEqual(
      publicView(viewFor(released.state, "spectator")),
    );
  });

  it("keeps the pending shuffle when it passes before one is answered", () => {
    const { state } = cutCardRound();

    expect(expire(state).state.pendingShuffle).toEqual(state.pendingShuffle);
  });

  it.each([
    [
      "a player sat down",
      applied(seatedTable([1]), {
        type: "join",
        seat: 2,
        balanceCents: START_BALANCE_CENTS,
      }).state,
    ],
    ["a bet opened a window", bet(seatedTable([1, 2]), 1).state],
  ])("does nothing once %s", (_case, state) => {
    const staleId = seatedTable([1]).nextDeadline?.id ?? -1;

    const result = applied(state, {
      type: "timerExpired",
      deadlineId: staleId,
    });

    expect(result).toEqual({ kind: "applied", state, events: [] });
  });
});
