import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { redactEvent, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  SeatNumber,
  ServerMessage,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type {
  StatusListener,
  TableConnection,
  TableListener,
  WalletListener,
} from "@/connection/TableConnection";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import {
  balanceCentsAtom,
  bindTableConnection,
  canBetAtom,
  canSendAtom,
  canTakeMarkerAtom,
  isBrokeAtom,
  leaveQuestionAtom,
  legalActionsAtom,
  offeredActionsAtom,
  openSeatsAtom,
  placingBetAtom,
  RECONNECTING_DELAY_MS,
  reconnectAtom,
  rejectionAtom,
  sendIntentAtom,
  sentMessageAtom,
  showsReconnectingAtom,
  sitAtom,
  stoppedStatusAtom,
} from "@/state/blackjackAtoms";

const YOU = 3;
const BALANCE_CENTS = 100_000;
const BET_CENTS = 1000;
// Longer than any one motion, and shorter than two.
const HALFWAY_MS = 200;
const LANDED_MS = 60_000;

// Seat 3 gets 10-9 and seat 5 gets 10-8, against the dealer's 7 and 10.
const NINETEEN_AND_EIGHTEEN: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];
// Seat 3 gets 5-6 and seat 5 gets 10-8, against the dealer's 7 and 10.
const ELEVEN_AND_EIGHTEEN: Hand = ["H5", "HT", "D7", "D6", "H8", "CT", "H2"];

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

/**
 * A server's table with these players. What you send goes nowhere: the test
 * says when the table answers, and what everyone else does.
 */
function sharedTable({
  seats,
  you = YOU,
  shoeTop = NINETEEN_AND_EIGHTEEN,
  balanceCents = BALANCE_CENTS,
}: {
  seats: ReadonlyArray<SeatNumber>;
  /** Null to watch with no seat. */
  you?: SeatNumber | null;
  shoeTop?: Hand;
  balanceCents?: number;
}) {
  let state = seatedTable(seats, { shoeTop, balanceCents });
  let yourSeat = you;
  const listeners = new Set<TableListener>();
  const walletListeners = new Set<WalletListener>();
  const statusListeners = new Set<StatusListener>();
  const connection: TableConnection = {
    sit: vi.fn(),
    send: vi.fn(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    takeMarker: vi.fn(),
    subscribeWallet(listener) {
      walletListeners.add(listener);
      return () => walletListeners.delete(listener);
    },
    repayDebt: () => Promise.resolve(false),
    declareBankruptcy: () => Promise.resolve(false),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    reconnect: vi.fn(),
    close: () => undefined,
  };
  const store = createStore();
  const timeline = createTimeline({ onWake: () => undefined });
  const unbind = bindTableConnection(store, connection, timeline);

  const broadcast = (message: ServerMessage) => {
    for (const listener of listeners) {
      listener(message);
    }
  };
  const view = () => viewFor(state, yourSeat === null ? [] : [yourSeat]);
  const table = {
    store,
    connection,
    unbind,
    /** Sends what these intents lead to, one update each. */
    play(...intents: ReadonlyArray<TableIntent>) {
      for (const intent of intents) {
        const { state: after, events } = applied(state, intent);
        state = after;
        if (yourSeat !== null && state.seats[yourSeat] === undefined) {
          yourSeat = null;
        }
        broadcast({
          kind: "update",
          view: view(),
          events: events.map(redactEvent),
        });
      }
    },
    /** Carries out your sit. */
    seatYou(seat: SeatNumber) {
      yourSeat = seat;
      table.play({ type: "join", seat, balanceCents });
    },
    refuse: () => broadcast({ kind: "rejected", reason: "wrongPhase" }),
    snapshot: () => broadcast({ kind: "snapshot", view: view() }),
    report(balance: number) {
      for (const listener of walletListeners) {
        listener({
          balanceCents: balance,
          debtCents: 0,
          isBankruptToday: false,
        });
      }
    },
    status(status: Parameters<StatusListener>[0]) {
      for (const listener of statusListeners) {
        listener(status);
      }
    },
    /** Lets the scene play for this long. */
    wait(ms: number) {
      vi.advanceTimersByTime(ms);
      timeline.advance(performance.now());
    },
  };
  table.snapshot();
  table.status("online");
  table.report(you === null ? balanceCents : 0);
  return table;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "Date", "performance"],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("betting at a table with other players", () => {
  it("stays open while every other seat bets at once", () => {
    const { store, play } = sharedTable({ seats: [1, 2, 3, 4, 5, 6, 7] });

    play(bet(1), bet(2), bet(4), bet(5), bet(6), bet(7));

    expect(store.get(placingBetAtom)).toBe(true);
  });

  it("stays open as each of their bets lands", () => {
    const { store, play, wait } = sharedTable({ seats: [1, 2, 3, 4] });
    const open: Array<boolean> = [];

    for (const seat of [1, 2, 4] as const) {
      play(bet(seat));
      wait(HALFWAY_MS);
      open.push(store.get(placingBetAtom));
    }

    expect(open).toEqual([true, true, true]);
  });

  it("stays open while someone sits down", () => {
    const { store, play } = sharedTable({ seats: [YOU] });

    play({ type: "join", seat: 5, balanceCents: BALANCE_CENTS });

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("stays open while someone leaves", () => {
    const { store, play } = sharedTable({ seats: [YOU, 5] });

    play({ type: "leave", seat: 5 });

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("closes while your own bet is landing", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU));

    wait(HALFWAY_MS);

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("lets you withdraw while another seat's bet is landing", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5, 6] });
    play(bet(YOU));
    wait(LANDED_MS);

    play(bet(5));

    expect(store.get(legalActionsAtom)).toContain("withdrawBet");
  });

  it("lets you bet again once your withdrawal has landed", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5, 6] });
    play(bet(YOU), { type: "withdrawBet", seat: YOU });
    wait(LANDED_MS);

    play(bet(5));

    expect(store.get(placingBetAtom)).toBe(true);
  });

  it("closes once bets lock", () => {
    const { store, play } = sharedTable({ seats: [YOU, 5] });

    play(bet(5), { type: "sitOut", seat: YOU });

    expect(store.get(canBetAtom)).toBe(false);
  });
});

/** Your round has just ended, and seat 5's bet has opened the next one's betting. */
function nextWindowOpened() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play(bet(YOU), bet(5), { type: "stand", seat: YOU });
  table.wait(LANDED_MS);
  table.play({ type: "stand", seat: 5 }, bet(5));
  return table;
}

describe("a bet that opens the window while the last round is landing", () => {
  it("doesn't let you bet over the result", () => {
    const { store } = nextWindowOpened();

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("lets you bet once the result has landed", () => {
    const { store, wait } = nextWindowOpened();

    wait(LANDED_MS);

    expect(store.get(placingBetAtom)).toBe(true);
  });
});

describe("what you've sent", () => {
  it("holds your next bet until the table answers", () => {
    const { store } = sharedTable({ seats: [YOU, 5] });

    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("isn't answered by another seat's bet", () => {
    const { store, play } = sharedTable({ seats: [YOU, 5, 6] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    play(bet(5));

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("is answered by a refusal", () => {
    const { store, refuse } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    refuse();

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("is refused when bets locked on its way", () => {
    const { store, play, refuse } = sharedTable({ seats: [YOU, 5] });
    play(bet(5));
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    play({ type: "sitOut", seat: YOU });

    refuse();

    expect(store.get(rejectionAtom)?.reason).toBe("wrongPhase");
  });

  it("holds a second hit until the first is answered", () => {
    const { store, play, wait } = sharedTable({
      seats: [YOU, 5],
      shoeTop: ELEVEN_AND_EIGHTEEN,
    });
    play(bet(YOU), bet(5));
    wait(LANDED_MS);

    store.set(sendIntentAtom, { type: "hit" });

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("lets you act again once the hit has landed", () => {
    const { store, play, wait } = sharedTable({
      seats: [YOU, 5],
      shoeTop: ELEVEN_AND_EIGHTEEN,
    });
    play(bet(YOU), bet(5));
    wait(LANDED_MS);
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });

    wait(LANDED_MS);

    expect(store.get(legalActionsAtom)).toContain("hit");
  });

  it("is forgotten with the link it went out on", () => {
    const { store, snapshot } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    snapshot();

    expect(store.get(sentMessageAtom)).toBeNull();
  });
});

describe("your actions in a round with other players", () => {
  it("wait for the deal to land", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU), bet(5));

    wait(HALFWAY_MS);

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("stay on while someone sits down on your turn", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU), bet(5));
    wait(LANDED_MS);

    play({ type: "join", seat: 1, balanceCents: BALANCE_CENTS });

    expect(store.get(legalActionsAtom)).toContain("stand");
  });
});

describe("watching a table with no seat", () => {
  it("offers the empty seats while the others bet", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play(bet(1), bet(2));

    expect(store.get(openSeatsAtom)).toEqual([3, 4, 5, 6, 7]);
  });

  it("takes away a seat as soon as someone sits in it", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play({ type: "join", seat: 3, balanceCents: BALANCE_CENTS });

    expect(store.get(openSeatsAtom)).not.toContain(3);
  });

  it("holds back a seat until its last player's chips are gone", () => {
    const { store, play } = sharedTable({ seats: [1, 2], you: null });

    play({ type: "leave", seat: 2 });

    expect(store.get(openSeatsAtom)).not.toContain(2);
  });

  it("offers a seat once its last player's chips are gone", () => {
    const { store, play, wait } = sharedTable({ seats: [1, 2], you: null });
    play({ type: "leave", seat: 2 });

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(2);
  });

  it("offers a marker while the others bet", () => {
    const { store, play, report } = sharedTable({ seats: [1, 2], you: null });
    report(0);

    play(bet(1));

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("holds the other seats while the table seats you", () => {
    const { store } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 5);

    expect(store.get(canSendAtom)).toBe(false);
  });

  it("hears that you're seated", () => {
    const { store, seatYou } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    seatYou(5);

    expect(store.get(sentMessageAtom)).toBeNull();
  });

  it("isn't seated by someone else sitting down", () => {
    const { store, play } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    play({ type: "join", seat: 6, balanceCents: BALANCE_CENTS });

    expect(store.get(sentMessageAtom)).toEqual({ kind: "sit" });
  });
});

/** You leave a hand behind while seat 5 is still to act. */
function leftWithSeat5ToAct() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play(bet(YOU), bet(5));
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.report(BALANCE_CENTS - BET_CENTS);
  table.wait(LANDED_MS);
  return table;
}

describe("leaving a hand with other players still to act", () => {
  it("offers no seat while the round goes on", () => {
    const { store } = leftWithSeat5ToAct();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("offers the seats once the round is over", () => {
    const { store, play, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 });

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });
});

describe("your balance after you leave", () => {
  it("holds until your wallet has the money", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });

  it("isn't taken for broke before your wallet has the money", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });

    wait(LANDED_MS);

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("follows your wallet once it has the money", () => {
    const { store, play, report, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);

    report(BALANCE_CENTS + BET_CENTS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS + BET_CENTS);
  });
});

describe("while the link is down", () => {
  it("lets no bet out", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("reconnecting");

    expect(store.get(canBetAtom)).toBe(false);
  });

  it("lets no action out", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("reconnecting");

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("keeps what's offered in place", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });
    const before = store.get(offeredActionsAtom);

    status("reconnecting");

    expect(store.get(offeredActionsAtom)).toEqual(before);
  });

  it("lets no marker out", () => {
    const { store, status } = sharedTable({ seats: [YOU], balanceCents: 0 });

    status("reconnecting");

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("lets you act again once it's back", () => {
    const { store, status, snapshot } = sharedTable({ seats: [YOU, 5] });
    status("reconnecting");
    snapshot();

    status("online");

    expect(store.get(canBetAtom)).toBe(true);
  });
});

describe("showsReconnectingAtom", () => {
  it("stays off for a drop that's over in a moment", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(RECONNECTING_DELAY_MS - 1);
    status("online");

    wait(RECONNECTING_DELAY_MS);

    expect(store.get(showsReconnectingAtom)).toBe(false);
  });

  it("comes on once the link has been down a while", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");

    wait(RECONNECTING_DELAY_MS);

    expect(store.get(showsReconnectingAtom)).toBe(true);
  });

  it("counts from the drop when each try is reported", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(RECONNECTING_DELAY_MS - 1);
    status("reconnecting");

    wait(1);

    expect(store.get(showsReconnectingAtom)).toBe(true);
  });

  it("goes off once the link is back", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(RECONNECTING_DELAY_MS);

    status("online");

    expect(store.get(showsReconnectingAtom)).toBe(false);
  });

  it("stays off after the connection is unbound", () => {
    const { store, status, unbind, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    unbind();

    wait(RECONNECTING_DELAY_MS);

    expect(store.get(showsReconnectingAtom)).toBe(false);
  });
});

describe("stoppedStatusAtom", () => {
  it("holds why while you try again", () => {
    const { store, status } = sharedTable({ seats: [], you: null });
    status("tableFull");

    status("connecting");

    expect(store.get(stoppedStatusAtom)).toBe("tableFull");
  });

  it("clears once you're online", () => {
    const { store, status } = sharedTable({ seats: [], you: null });
    status("tableFull");

    status("online");

    expect(store.get(stoppedStatusAtom)).toBeNull();
  });

  it("closes the question about leaving", () => {
    const { store, status } = sharedTable({ seats: [YOU] });
    store.set(leaveQuestionAtom, true);

    status("openedElsewhere");

    expect(store.get(leaveQuestionAtom)).toBe(false);
  });
});

describe("reconnectAtom", () => {
  it("asks the connection to try again", () => {
    const { store, connection } = sharedTable({ seats: [], you: null });

    store.set(reconnectAtom);

    expect(connection.reconnect).toHaveBeenCalled();
  });
});
