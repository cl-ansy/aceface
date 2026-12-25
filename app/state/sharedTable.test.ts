import { createStore } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MARKER_CENTS, redactEvent, viewFor } from "@aceface/engine/blackjack";
import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";
import type {
  Hand,
  SeatNumber,
  ServerMessage,
  ServerRejectReason,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { SessionEndedError } from "@/connection/TableConnection";
import type {
  StatusListener,
  TableConnection,
  TableListener,
  Wallet,
  WalletListener,
} from "@/connection/TableConnection";
import { roundTitle } from "@/scene/blackjack/roundTitle";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { RESULTS_HOLD_MS } from "@/scene/blackjack/timeline/timing";
import {
  requestBankruptcy,
  requestRepayment,
  RETRY_WAITS_MS,
} from "@/session/walletRequests";
import {
  ANSWER_TIMEOUT_MS,
  announcementAtom,
  balanceCentsAtom,
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
  bindTableConnection,
  canBetAtom,
  canSendAtom,
  canTakeMarkerAtom,
  tableSwitchAtom,
  SWITCH_TIMEOUT_MS,
  switchTableAtom,
  moneyElsewhereAtom,
  isHandInTheWayAtom,
  canSwitchTableAtom,
  currentTableAtom,
  countdownAtom,
  debtCentsAtom,
  debtDialogAtom,
  declareBankruptcyAtom,
  isBrokeAtom,
  hasBetOutAtom,
  isWalletKnownAtom,
  leftSeatAtom,
  legalActionsAtom,
  lostSeatAtom,
  offeredActionsAtom,
  openSeatsAtom,
  placingBetAtom,
  LINK_NOTICE_DELAY_MS,
  reconnectAtom,
  payDebtAtom,
  REJECTION_MS,
  rejectionAtom,
  repayableCentsAtom,
  repaymentAtom,
  roundOpenAtom,
  seatStatsAtom,
  secondsLeftAtom,
  sendIntentAtom,
  sentMessageAtom,
  linkNoticeAtom,
  sitAtom,
  stoppedStatusAtom,
  tableStatsAtom,
  displayedViewAtom,
  takeMarkerAtom,
  TIME_WARNING_SECONDS,
  timeWarningAtom,
  walletAtom,
  youAtom,
  yourHandSeatsAtom,
} from "@/state/blackjackAtoms";
import { hintAtom, strategyPanelAtom } from "@/state/strategyAtoms";

const YOU = 3;
const BALANCE_CENTS = 100_000;
const BET_CENTS = 1000;
// Longer than any one motion, and shorter than two.
const HALFWAY_MS = 200;
const LANDED_MS = 60_000;
const HOUR_MS = 3_600_000;
const STEP_MS = 100;
// Long enough for a bet or a stand to land, and well inside any window.
const LANDED_SOON_MS = 3000;
// Long enough for a stand to land, and for no answer to be given up on.
const TURN_STARTED_MS = ANSWER_TIMEOUT_MS - 1000;

// Seat 3 gets 10-9 and seat 5 gets 10-8, against the dealer's 7 and 10.
const NINETEEN_AND_EIGHTEEN: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];
// How many bets in a row the table lets a player miss.
const MISSED_BETS = 3;
// One seat gets 10-8, against the dealer's 7 and 10.
const EIGHTEEN_V_SEVENTEEN: Hand = ["HT", "D7", "H8", "CT"];
// Seat 3 gets 10-6 and seat 5 gets 10-8, against the dealer's 7 and 10.
const SIXTEEN_AND_EIGHTEEN: Hand = ["ST", "HT", "D7", "S6", "H8", "CT"];
// Seat 3 gets 5-6 and seat 5 gets 10-8, against the dealer's 7 and 10.
const ELEVEN_AND_EIGHTEEN: Hand = ["H5", "HT", "D7", "D6", "H8", "CT", "H2"];

// Six seats get 10s and then 8s, against the dealer's ace and king.
const DEALER_BLACKJACK: Hand = [
  "ST",
  "HT",
  "DT",
  "CT",
  "SJ",
  "HJ",
  "DK",
  "S8",
  "H8",
  "D8",
  "C8",
  "S7",
  "H7",
  "CA",
];

const flushMicrotasks = () => Promise.resolve();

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
  isPaid = true,
  hasTimeLimits = true,
}: {
  seats: ReadonlyArray<SeatNumber>;
  /** Null to watch with no seat. */
  you?: SeatNumber | null;
  shoeTop?: Hand;
  balanceCents?: number;
  /** Whether your wallet is reported from the start. */
  isPaid?: boolean;
  hasTimeLimits?: boolean;
}) {
  let state = seatedTable(seats, { shoeTop, balanceCents });
  let yourSeat = you;
  const listeners = new Set<TableListener>();
  const walletListeners = new Set<WalletListener>();
  const statusListeners = new Set<StatusListener>();
  const connection: TableConnection = {
    hasTimeLimits,
    sit: vi.fn(),
    send: vi.fn(),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    takeMarker: vi.fn(() => Promise.resolve(true)),
    subscribeWallet(listener) {
      walletListeners.add(listener);
      return () => walletListeners.delete(listener);
    },
    subscribeNames: () => () => undefined,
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
  /** Carries out an intent, giving its events. */
  const carryOut = (intent: TableIntent) => {
    const { state: after, events } = applied(
      state,
      intent,
      Math.max(Date.now(), state.round?.opensAt ?? 0),
    );
    state = after;
    if (yourSeat !== null && state.seats[yourSeat] === undefined) {
      yourSeat = null;
    }
    return events;
  };
  const expiry = (): TableIntent => {
    const deadlineId = state.nextDeadline?.id;
    if (deadlineId === undefined) {
      throw new Error("No timer is open");
    }
    return { type: "timerExpired", deadlineId };
  };
  const table = {
    store,
    connection,
    unbind,
    /** Sends what these intents lead to, one update each. */
    play(...intents: ReadonlyArray<TableIntent>) {
      for (const intent of intents) {
        const events = carryOut(intent);
        broadcast({
          kind: "update",
          view: view(),
          events: events.map(redactEvent),
        });
      }
    },
    /** Carries out an intent while your link is down. */
    playUnheard: carryOut,
    /** Runs out the table's open timer. */
    expire: () => table.play(expiry()),
    /** Runs it out while your link is down. */
    expireUnheard: () => carryOut(expiry()),
    /** Seats someone else while your link is down. */
    seatOther: (seat: SeatNumber) =>
      carryOut({ type: "join", seat, balanceCents }),
    /** Carries out your sit. */
    seatYou(seat: SeatNumber) {
      yourSeat = seat;
      table.play({ type: "join", seat, balanceCents });
    },
    refuse: (reason: ServerRejectReason = "wrongPhase") =>
      broadcast({ kind: "rejected", reason }),
    snapshot: () => broadcast({ kind: "snapshot", view: view() }),
    report(
      balance: number,
      {
        debtCents = 0,
        isBankruptToday = false,
        tableId = null,
      }: Partial<Wallet> = {},
    ) {
      for (const listener of walletListeners) {
        listener({
          balanceCents: balance,
          debtCents,
          isBankruptToday,
          tableId,
        });
      }
    },
    status(status: Parameters<StatusListener>[0]) {
      for (const listener of statusListeners) {
        listener(status);
      }
    },
    /** Shows everything without motion from here on. */
    landAtOnce: () =>
      timeline.setInstant("reducedMotion", true, performance.now()),
    /** Lets the scene play for this long. */
    wait(ms: number) {
      vi.advanceTimersByTime(ms);
      timeline.advance(performance.now());
    },
  };
  table.snapshot();
  table.status("online");
  if (isPaid) {
    table.report(you === null ? balanceCents : 0);
  }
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

/** You sat down at seat 5, where someone else's finished hand lay until it was cleared. */
function clearedAfterYouSat() {
  const table = sharedTable({ seats: [1, 5], you: null });
  table.play(bet(1), bet(5), { type: "stand", seat: 1 });
  table.play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
  table.wait(LANDED_MS);
  table.seatYou(5);
  table.wait(LANDED_MS);
  return table;
}

describe("clearing a finished round", () => {
  it("still knows it from a new one after a reconnect", () => {
    const { store, snapshot } = clearedAfterYouSat();

    snapshot();

    expect(store.get(yourHandSeatsAtom)).toEqual([]);
  });

  it("changes neither your stats, the announcement nor the open seats", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU), bet(5), { type: "stand", seat: YOU });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: YOU });
    wait(LANDED_MS);
    const read = () => [
      store.get(seatStatsAtom),
      store.get(tableStatsAtom),
      store.get(announcementAtom),
      store.get(openSeatsAtom),
      store.get(balanceCentsAtom),
    ];
    const before = read();

    wait(RESULTS_HOLD_MS);

    expect([store.get(displayedViewAtom)?.lastRound, ...read()]).toEqual([
      null,
      ...before,
    ]);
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

  it("goes out alone until the table answers", () => {
    const { store, connection } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    expect(connection.send).toHaveBeenCalledOnce();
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

/** You ask to leave, and seat 1's stand gets there first and starts your turn. */
function leavingAsYourTurnStarts() {
  const table = sharedTable({ seats: [1, YOU] });
  table.play(bet(1), bet(YOU));
  table.wait(LANDED_MS);
  table.store.set(sendIntentAtom, { type: "leave" });
  table.play({ type: "stand", seat: 1 });
  table.wait(TURN_STARTED_MS);
  return table;
}

describe("a leave that's still on its way", () => {
  it("isn't answered by your turn starting", () => {
    const { store } = leavingAsYourTurnStarts();

    expect(store.get(sentMessageAtom)).not.toBeNull();
  });

  it("keeps your turn's actions off", () => {
    const { store } = leavingAsYourTurnStarts();

    expect(store.get(legalActionsAtom)).toEqual([]);
  });

  it("is answered by you leaving", () => {
    const { store, play } = leavingAsYourTurnStarts();

    play({ type: "leave", seat: YOU });

    expect(store.get(sentMessageAtom)).toBeNull();
  });
});

/** A hit that got no answer in time, with its card still to come. */
function hitUnanswered() {
  const table = yourTurn({ shoeTop: ELEVEN_AND_EIGHTEEN });
  table.store.set(sendIntentAtom, { type: "hit" });
  table.wait(ANSWER_TIMEOUT_MS);
  return table;
}

describe("an answer that comes late", () => {
  it("takes down the line that said there was none", () => {
    const { store, play } = hitUnanswered();

    play({ type: "hit", seat: YOU });

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("leaves that line up for someone else's news", () => {
    const { store, wait, play } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    wait(ANSWER_TIMEOUT_MS);

    play(bet(5));

    expect(store.get(rejectionAtom)?.reason).toBe("noAnswer");
  });

  it("keeps the second try's refusal to itself", () => {
    const { store, play, refuse } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });

    refuse("tooLate");

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("keeps it to itself for each try", () => {
    const { store, play, refuse, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    wait(ANSWER_TIMEOUT_MS);
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });

    refuse("tooLate");
    refuse("tooLate");

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("still waits for what you sent next", () => {
    const { store, play, refuse, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });
    wait(LANDED_SOON_MS);
    store.set(sendIntentAtom, { type: "stand" });

    refuse("tooLate");

    expect(store.get(sentMessageAtom)).toMatchObject({
      action: { type: "stand" },
    });
  });

  it("says why something else was refused", () => {
    const { store, play, refuse } = hitUnanswered();
    store.set(sendIntentAtom, { type: "stand" });
    play({ type: "hit", seat: YOU });

    refuse("tooLate");

    expect(store.get(rejectionAtom)?.reason).toBe("tooLate");
  });

  it("says why the first try was refused", () => {
    const { store, refuse } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });

    refuse("tooLate");

    expect(store.get(rejectionAtom)?.reason).toBe("tooLate");
  });

  it("says why the next action was refused, once the repeat was", () => {
    const { store, play, refuse, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });
    refuse("tooLate");
    wait(LANDED_SOON_MS);
    store.set(sendIntentAtom, { type: "stand" });

    refuse("tooLate");

    expect(store.get(rejectionAtom)?.reason).toBe("tooLate");
  });

  it("says why the next action was refused after the same bet twice", () => {
    const { store, play, refuse, wait } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    wait(ANSWER_TIMEOUT_MS);
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    play(bet(YOU), bet(YOU));
    store.set(sendIntentAtom, { type: "withdrawBet" });

    refuse("wrongPhase");

    expect(store.get(rejectionAtom)?.reason).toBe("wrongPhase");
  });

  it("says why an action was refused after a reconnect", () => {
    const { store, play, refuse, snapshot, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });
    snapshot();
    wait(LANDED_SOON_MS);
    store.set(sendIntentAtom, { type: "stand" });

    refuse("tooLate");

    expect(store.get(rejectionAtom)?.reason).toBe("tooLate");
  });

  it("leaves your controls on once the second try is refused", () => {
    const { store, play, refuse, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "hit" });
    play({ type: "hit", seat: YOU });
    refuse("tooLate");

    wait(LANDED_SOON_MS);

    expect(store.get(legalActionsAtom)).toContain("hit");
  });

  it("leaves your controls on when the second try was something else", () => {
    const { store, play, refuse, wait } = hitUnanswered();
    store.set(sendIntentAtom, { type: "stand" });
    play({ type: "hit", seat: YOU });
    refuse("tooLate");

    wait(LANDED_SOON_MS);

    expect(store.get(legalActionsAtom)).toContain("hit");
  });
});

describe("an answer that never comes", () => {
  it("lets you try again after a while", () => {
    const { store, wait } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    wait(ANSWER_TIMEOUT_MS);

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("says so", () => {
    const { store, wait } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    wait(ANSWER_TIMEOUT_MS);

    expect(store.get(rejectionAtom)?.reason).toBe("noAnswer");
  });

  it("says nothing while the link is down", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    status("reconnecting");

    wait(ANSWER_TIMEOUT_MS);

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("counts again from the next thing you send", () => {
    const { store, refuse, wait } = sharedTable({ seats: [YOU, 5] });
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });
    wait(ANSWER_TIMEOUT_MS - 1);
    refuse();
    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    wait(1);

    expect(store.get(canBetAtom)).toBe(false);
  });
});

const DEBT_CENTS = 200_000;
// More promise steps than an answer takes to be heard.
const SETTLING_STEPS = 10;

/** Lets answers that have come in be taken. */
async function settled(): Promise<void> {
  for (let step = 0; step < SETTLING_STEPS; step += 1) {
    await Promise.resolve();
  }
}

/** You hold no seat, with a debt and an answer to your wallet that the test gives. */
function inDebt({
  balanceCents = BALANCE_CENTS,
  isBankruptToday = false,
} = {}) {
  const table = sharedTable({ seats: [1], you: null });
  table.report(balanceCents, { debtCents: DEBT_CENTS, isBankruptToday });
  const answer = Promise.withResolvers<boolean>();
  table.connection.repayDebt = vi.fn(() => answer.promise);
  table.connection.declareBankruptcy = vi.fn(() => answer.promise);
  return { ...table, answer };
}

/** What a try at paying back sent: the amount, then the key. */
function sentRepayments({ connection }: ReturnType<typeof inDebt>) {
  return vi.mocked(connection.repayDebt).mock.calls;
}

describe("payDebtAtom", () => {
  it("pays back what you ask", () => {
    const table = inDebt();

    table.store.set(payDebtAtom, BET_CENTS);

    expect(sentRepayments(table)[0]?.[0]).toBe(BET_CENTS);
  });

  it("shows the debt paid while other seats' chips land", () => {
    const { store, play, report } = inDebt();
    play(bet(1));
    store.set(payDebtAtom, BET_CENTS);

    report(BALANCE_CENTS - BET_CENTS, { debtCents: DEBT_CENTS - BET_CENTS });

    expect(store.get(debtCentsAtom)).toBe(DEBT_CENTS - BET_CENTS);
  });

  it("sends a double click once", () => {
    const table = inDebt();

    table.store.set(payDebtAtom, BET_CENTS);
    table.store.set(payDebtAtom, BET_CENTS);

    expect(sentRepayments(table)).toHaveLength(1);
  });

  it("sends nothing while the link is down", () => {
    const table = inDebt();
    table.status("reconnecting");

    table.store.set(payDebtAtom, BET_CENTS);

    expect(sentRepayments(table)).toHaveLength(0);
  });

  it("sends nothing over what your wallet covers", () => {
    const table = inDebt();

    table.store.set(payDebtAtom, BALANCE_CENTS + BET_CENTS);

    expect(sentRepayments(table)).toHaveLength(0);
  });

  it("closes the dialog on a yes", async () => {
    const { store, answer } = inDebt();
    store.set(debtDialogAtom, true);
    store.set(payDebtAtom, BET_CENTS);

    answer.resolve(true);
    await settled();

    expect(store.get(debtDialogAtom)).toBe(false);
  });

  it("says a no is one", async () => {
    const { store, answer } = inDebt();
    store.set(payDebtAtom, BET_CENTS);

    answer.resolve(false);
    await settled();

    expect(store.get(repaymentAtom)?.status).toBe("refused");
  });

  it("frees your controls once it's answered", async () => {
    const { store, answer } = inDebt();
    store.set(payDebtAtom, BET_CENTS);

    answer.resolve(false);
    await settled();

    expect(store.get(canSendAtom)).toBe(true);
  });

  it("starts over with a new key after a no", async () => {
    const table = inDebt();
    table.store.set(payDebtAtom, BET_CENTS);
    table.answer.resolve(false);
    await settled();

    table.store.set(payDebtAtom, BET_CENTS);

    const [first, second] = sentRepayments(table);
    expect(second?.[1]).not.toBe(first?.[1]);
  });

  it("forgets a no once the dialog is opened again", async () => {
    const { store, answer } = inDebt();
    store.set(payDebtAtom, BET_CENTS);
    answer.resolve(false);
    await settled();

    store.set(debtDialogAtom, true);

    expect(store.get(repaymentAtom)).toBeNull();
  });
});

/** A repayment that's had no answer for as long as we wait. */
function repaymentUnanswered() {
  const table = inDebt();
  table.store.set(debtDialogAtom, true);
  table.store.set(payDebtAtom, BET_CENTS);
  vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
  return table;
}

describe("a repayment with no answer", () => {
  it("says there's no telling", () => {
    const { store } = repaymentUnanswered();

    expect(store.get(repaymentAtom)?.status).toBe("unanswered");
  });

  it("is what a request that failed leaves too", async () => {
    const { store, answer } = inDebt();
    store.set(payDebtAtom, BET_CENTS);

    answer.reject(new Error("The network dropped"));
    await settled();

    expect(store.get(repaymentAtom)?.status).toBe("unanswered");
  });

  it("lets you try again", () => {
    const { store } = repaymentUnanswered();

    expect(store.get(canSendAtom)).toBe(true);
  });

  it("is tried again with the same amount and key", () => {
    const table = repaymentUnanswered();

    table.store.set(payDebtAtom, 2 * BET_CENTS);

    const [first, second] = sentRepayments(table);
    expect(second).toEqual(first);
  });

  it("is tried again when the wallet no longer covers it", () => {
    const table = repaymentUnanswered();
    table.report(0, { debtCents: DEBT_CENTS });

    table.store.set(payDebtAtom, BET_CENTS);

    const [first, second] = sentRepayments(table);
    expect(second).toEqual(first);
  });

  it("is kept when the dialog is closed", () => {
    const table = repaymentUnanswered();
    table.store.set(debtDialogAtom, false);
    table.store.set(debtDialogAtom, true);

    table.store.set(payDebtAtom, BET_CENTS);

    const [first, second] = sentRepayments(table);
    expect(second).toEqual(first);
  });

  it("ends with a late yes", async () => {
    const { store, answer } = repaymentUnanswered();

    answer.resolve(true);
    await settled();

    expect(store.get(repaymentAtom)).toBeNull();
  });

  it("ends with a late no", async () => {
    const { store, answer } = repaymentUnanswered();

    answer.resolve(false);
    await settled();

    expect(store.get(repaymentAtom)?.status).toBe("refused");
  });

  it("ends when the wallet shows it paid", () => {
    const { store, report } = repaymentUnanswered();

    report(BALANCE_CENTS - BET_CENTS, { debtCents: DEBT_CENTS - BET_CENTS });

    expect(store.get(repaymentAtom)).toBeNull();
  });

  it("goes on when the wallet shows the same debt", () => {
    const { store, report } = repaymentUnanswered();

    report(BALANCE_CENTS, { debtCents: DEBT_CENTS });

    expect(store.get(repaymentAtom)?.status).toBe("unanswered");
  });

  it("doesn't end the next one with its own late answer", async () => {
    const { store, report, answer, connection } = repaymentUnanswered();
    report(BALANCE_CENTS - BET_CENTS, { debtCents: DEBT_CENTS - BET_CENTS });
    connection.repayDebt = () => Promise.withResolvers<boolean>().promise;
    store.set(payDebtAtom, BET_CENTS);

    answer.resolve(true);
    await settled();

    expect(store.get(repaymentAtom)?.status).toBe("sent");
  });
});

describe("a repayment after the session has ended", () => {
  it("says the session has ended", async () => {
    const { store, answer } = inDebt();
    store.set(payDebtAtom, BET_CENTS);

    answer.reject(new SessionEndedError());
    await settled();

    expect(store.get(repaymentAtom)?.status).toBe("sessionEnded");
  });

  it("is tried again with the same amount and key", async () => {
    const table = inDebt();
    table.store.set(payDebtAtom, BET_CENTS);
    table.answer.reject(new SessionEndedError());
    await settled();

    table.store.set(payDebtAtom, 2 * BET_CENTS);

    const [first, second] = sentRepayments(table);
    expect(second).toEqual(first);
  });
});

/** You're broke with no seat, being asked about bankruptcy. */
function askedAboutBankruptcy() {
  const table = inDebt({ balanceCents: 0 });
  table.store.set(bankruptcyQuestionAtom, true);
  return table;
}

describe("declareBankruptcyAtom", () => {
  it("holds the seats until it's answered", () => {
    const { store } = askedAboutBankruptcy();

    store.set(declareBankruptcyAtom);

    expect(store.get(canSendAtom)).toBe(false);
  });

  it("goes out once, however often you press", () => {
    const { store, connection } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    store.set(declareBankruptcyAtom);

    expect(connection.declareBankruptcy).toHaveBeenCalledOnce();
  });

  it("sends nothing while you can still bet", () => {
    const { store, connection } = inDebt();

    store.set(declareBankruptcyAtom);

    expect(connection.declareBankruptcy).not.toHaveBeenCalled();
  });

  it("closes the question on a yes", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    answer.resolve(true);
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(false);
  });

  it("says a no is one", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    answer.resolve(false);
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBe("refused");
  });

  it("forgets a no once you're asked again", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);
    answer.resolve(false);
    await settled();

    store.set(bankruptcyQuestionAtom, true);

    expect(store.get(bankruptcyStatusAtom)).toBeNull();
  });

  it("doesn't bring back a question you closed", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);
    store.set(bankruptcyQuestionAtom, false);

    answer.resolve(false);
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(false);
  });

  it("is done when the wallet shows no debt", () => {
    const { store, report } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    report(0, { isBankruptToday: true });

    expect(store.get(canSendAtom)).toBe(true);
  });
});

describe("a bankruptcy after the session has ended", () => {
  it("says the session has ended", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    answer.reject(new SessionEndedError());
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBe("sessionEnded");
  });

  it("is forgotten once you can't declare it", async () => {
    const { store, answer, report } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);
    answer.reject(new SessionEndedError());
    await settled();

    report(BALANCE_CENTS, { debtCents: DEBT_CENTS });
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBeNull();
  });
});

/** A bankruptcy that's had no answer for as long as we wait. */
function bankruptcyUnanswered() {
  const table = askedAboutBankruptcy();
  table.store.set(declareBankruptcyAtom);
  vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);
  return table;
}

describe("a bankruptcy with no answer", () => {
  it("says there's no telling", () => {
    const { store } = bankruptcyUnanswered();

    expect(store.get(bankruptcyStatusAtom)).toBe("unanswered");
  });

  it("is what a request that failed leaves too", async () => {
    const { store, answer } = askedAboutBankruptcy();
    store.set(declareBankruptcyAtom);

    answer.reject(new Error("The network dropped"));
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBe("unanswered");
  });

  it("lets you try again", () => {
    const { store, connection } = bankruptcyUnanswered();

    store.set(declareBankruptcyAtom);

    expect(connection.declareBankruptcy).toHaveBeenCalledTimes(2);
  });

  it("ends with a late yes", async () => {
    const { store, answer } = bankruptcyUnanswered();

    answer.resolve(true);
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(false);
  });

  it("ends with a late no", async () => {
    const { store, answer } = bankruptcyUnanswered();

    answer.resolve(false);
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBe("refused");
  });

  it("ends when the wallet shows no debt", () => {
    const { store, report } = bankruptcyUnanswered();

    report(0, { isBankruptToday: true });

    expect(store.get(bankruptcyStatusAtom)).toBeNull();
  });

  it("is forgotten once you can't declare it", async () => {
    const { store, report } = bankruptcyUnanswered();

    report(BALANCE_CENTS, { debtCents: DEBT_CENTS });
    await settled();

    expect(store.get(bankruptcyStatusAtom)).toBeNull();
  });
});

const BETWEEN_TRIES_MS = 500;

/**
 * You asked, had no answer and asked again, and since then the first try has
 * failed its last retry. The test answers the second.
 */
async function firstTryFailedLate(
  balanceCents: number,
  ask: (store: Store) => void,
) {
  const { store, connection } = inDebt({ balanceCents });
  connection.repayDebt = requestRepayment;
  connection.declareBankruptcy = requestBankruptcy;
  const secondAnswer = Promise.withResolvers<Response>();
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 500 })),
    )
    // Fake timers don't drive the AbortSignal.timeout that ends a real one.
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          setTimeout(
            () => reject(new Error("The request timed out")),
            ANSWER_TIMEOUT_MS,
          );
        }),
    )
    .mockImplementationOnce(() => secondAnswer.promise);
  vi.stubGlobal("fetch", fetchMock);
  ask(store);
  await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS + BETWEEN_TRIES_MS);
  ask(store);
  await vi.advanceTimersByTimeAsync(
    RETRY_WAITS_MS.reduce((total, waitMs) => total + waitMs, 0),
  );
  return { store, secondAnswer };
}

describe.each([
  {
    request: "repayment",
    balanceCents: BALANCE_CENTS,
    ask: (store: Store) => store.set(payDebtAtom, BET_CENTS),
  },
  {
    request: "bankruptcy",
    balanceCents: 0,
    ask: (store: Store) => store.set(declareBankruptcyAtom),
  },
])("a second $request while the first fails late", ({ balanceCents, ask }) => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("still holds everything else", async () => {
    const { store } = await firstTryFailedLate(balanceCents, ask);

    expect(store.get(canSendAtom)).toBe(false);
  });

  it("frees your controls once it's answered itself", async () => {
    const { store, secondAnswer } = await firstTryFailedLate(balanceCents, ask);

    secondAnswer.resolve(new Response(null, { status: 200 }));
    await settled();

    expect(store.get(canSendAtom)).toBe(true);
  });
});

describe("bankruptcyQuestionAtom", () => {
  it("stays while you can declare it", async () => {
    const { store, play } = askedAboutBankruptcy();

    play(bet(1));
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(true);
  });

  it("closes once you're no longer broke", async () => {
    const { store, report } = askedAboutBankruptcy();

    report(BALANCE_CENTS, { debtCents: DEBT_CENTS });
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(false);
  });

  it("closes once there's nothing to clear", async () => {
    const { store, report } = askedAboutBankruptcy();

    report(0);
    await settled();

    expect(store.get(bankruptcyQuestionAtom)).toBe(false);
  });
});

describe("repayableCentsAtom", () => {
  it("is what your wallet covers", () => {
    const { store } = inDebt();

    expect(store.get(repayableCentsAtom)).toBe(BALANCE_CENTS);
  });

  it("is all you owe when your wallet covers it", () => {
    const { store } = inDebt({ balanceCents: 2 * DEBT_CENTS });

    expect(store.get(repayableCentsAtom)).toBe(DEBT_CENTS);
  });

  it("leaves out part of a credit", () => {
    const { store } = inDebt({ balanceCents: BET_CENTS + 50 });

    expect(store.get(repayableCentsAtom)).toBe(BET_CENTS);
  });

  it("is nothing while you're seated", () => {
    const { store, report } = sharedTable({ seats: [YOU] });

    report(BALANCE_CENTS, { debtCents: DEBT_CENTS });

    expect(store.get(repayableCentsAtom)).toBe(0);
  });
});

describe("bankruptcyOfferAtom", () => {
  it("is open with no seat", () => {
    expect(inDebt().store.get(bankruptcyOfferAtom)).toBe("open");
  });

  it("waits for you to leave your seat", () => {
    const { store, report } = sharedTable({ seats: [YOU] });
    report(0, { debtCents: DEBT_CENTS });

    expect(store.get(bankruptcyOfferAtom)).toBe("afterLeaving");
  });

  it("isn't there once you've declared it today", () => {
    const { store } = inDebt({ isBankruptToday: true });

    expect(store.get(bankruptcyOfferAtom)).toBe("none");
  });

  it("isn't there with no debt to clear", () => {
    const { store, report } = inDebt();

    report(0);

    expect(store.get(bankruptcyOfferAtom)).toBe("none");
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

  it("asks for no marker while you can still bet", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(takeMarkerAtom);

    expect(connection.takeMarker).not.toHaveBeenCalled();
  });

  it("asks the table for the seat you pick", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 5);

    expect(connection.sit).toHaveBeenCalledWith(5);
  });

  it("asks for no seat that someone else has", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });

    store.set(sitAtom, 1);

    expect(connection.sit).not.toHaveBeenCalled();
  });

  it("asks for no second seat before the table answers", () => {
    const { store, connection } = sharedTable({ seats: [1], you: null });
    store.set(sitAtom, 5);

    store.set(sitAtom, 6);

    expect(connection.sit).toHaveBeenCalledOnce();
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
function leftWithSeat5ToAct(shoeTop?: Hand) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop });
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

  it("doesn't take you for broke while the hand can still pay", () => {
    const { store, report } = leftWithSeat5ToAct();

    report(0);

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("offers no seat until the hand is paid", () => {
    const { store, play, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 });

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("offers the seats once the round is over", () => {
    const { store, play, report, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });
});

/** A reconnect while seat 5 is still to act. */
function reconnectedWithSeat5ToAct() {
  const table = leftWithSeat5ToAct();
  table.status("reconnecting");
  table.snapshot();
  table.status("online");
  return table;
}

describe("a link that drops after you leave a hand", () => {
  it("offers no seat while the round goes on", () => {
    const { store } = reconnectedWithSeat5ToAct();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("holds the payout until the cards have landed", () => {
    const { store, play, report } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });

    report(BALANCE_CENTS + BET_CENTS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS - BET_CENTS);
  });

  it("shows the payout once they have", () => {
    const { store, play, report, wait } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS + BET_CENTS);
  });

  it("offers the seats once the round is over", () => {
    const { store, play, report, wait } = reconnectedWithSeat5ToAct();
    play({ type: "stand", seat: 5 });
    report(BALANCE_CENTS + BET_CENTS);

    wait(LANDED_MS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });

  it("forgets the hand when its round ended meanwhile", () => {
    const { store, playUnheard, snapshot } = leftWithSeat5ToAct();
    playUnheard({ type: "stand", seat: 5 });

    snapshot();

    expect(store.get(leftSeatAtom)).toBeNull();
  });

  it("forgets the hand when a later round shows the same dealer card", () => {
    const { store, playUnheard, seatOther, snapshot } = leftWithSeat5ToAct([
      ...NINETEEN_AND_EIGHTEEN,
      // The next round, also against a 7, with seat 3's new player leaving it.
      ...(["S2", "S3", "D7", "S4", "S5", "C9"] as const),
    ]);
    playUnheard({ type: "stand", seat: 5 });
    seatOther(YOU);
    playUnheard(bet(YOU));
    playUnheard(bet(5));
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBeNull();
  });

  it("remembers a leave the bets locked ahead of as it dropped", () => {
    const { store, play, playUnheard, snapshot } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU));
    playUnheard(bet(5));
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBe(YOU);
  });

  it("remembers a leave that went through as it dropped", () => {
    const { store, play, playUnheard, snapshot, wait } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU), bet(5));
    wait(LANDED_MS);
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(leftSeatAtom)).toBe(YOU);
  });
});

/** The table pays you before the scene has shown how the hand ended. */
function paidAfterReload() {
  const table = sharedTable({ seats: [1, 5], you: null, isPaid: false });
  table.play(bet(1), bet(5), { type: "leave", seat: 1 });
  table.wait(LANDED_MS);
  table.play({ type: "stand", seat: 5 });
  table.report(BALANCE_CENTS);
  return table;
}

describe("a page reloaded while a hand you left is in play", () => {
  it("offers no seat without a wallet", () => {
    const { store } = sharedTable({ seats: [1], you: null, isPaid: false });

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("holds the payout until the cards have landed", () => {
    const { store } = paidAfterReload();

    expect(store.get(balanceCentsAtom)).toBeNull();
  });

  it("shows the payout once they have", () => {
    const { store, wait } = paidAfterReload();

    wait(LANDED_MS);

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });
});

/** You leave with your whole balance bet. */
function leftAllIn({ isLocked }: { isLocked: boolean }) {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play({ type: "bet", seat: YOU, amountCents: BALANCE_CENTS });
  if (isLocked) {
    table.play(bet(5));
  }
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("leaving with everything bet", () => {
  it.each([true, false])(
    "isn't being broke with bets locked: %s",
    (isLocked) => {
      const { store } = leftAllIn({ isLocked });

      expect(store.get(isBrokeAtom)).toBe(false);
    },
  );

  it("keeps a bet that hadn't locked in your balance", () => {
    const { store } = leftAllIn({ isLocked: false });

    expect(store.get(balanceCentsAtom)).toBe(BALANCE_CENTS);
  });

  it("leaves a locked bet out of your balance", () => {
    const { store } = leftAllIn({ isLocked: true });

    expect(store.get(balanceCentsAtom)).toBe(0);
  });
});

/** You've left between rounds, and the money isn't back in your wallet yet. */
function leftBeforePaid({ hasLost = false } = {}) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop: SIXTEEN_AND_EIGHTEEN });
  table.report(0, { debtCents: DEBT_CENTS });
  if (hasLost) {
    table.play({ type: "bet", seat: YOU, amountCents: BALANCE_CENTS }, bet(5));
    table.play({ type: "stand", seat: YOU }, { type: "stand", seat: 5 });
  }
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("leaving before your wallet has the money back", () => {
  it("isn't being broke, even with nothing left", () => {
    const { store } = leftBeforePaid({ hasLost: true });

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("is being broke once the wallet comes back empty", () => {
    const { store, report } = leftBeforePaid({ hasLost: true });

    report(0);

    expect(store.get(isBrokeAtom)).toBe(true);
  });

  it("offers no seat", () => {
    const { store } = leftBeforePaid();

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("has nothing to pay debt back with", () => {
    const { store } = leftBeforePaid();

    expect(store.get(repayableCentsAtom)).toBe(0);
  });
});

/** The hand you left all in has ended, and the table hasn't paid you for it yet. */
function leftHandUnpaid({ isHeard }: { isHeard: boolean }) {
  const table = leftAllIn({ isLocked: true });
  table.report(0, { debtCents: DEBT_CENTS });
  if (isHeard) {
    table.play({ type: "stand", seat: 5 });
  } else {
    table.playUnheard({ type: "stand", seat: 5 });
    table.snapshot();
  }
  table.wait(LANDED_MS);
  return table;
}

describe.each([
  { how: "as you watch", isHeard: true },
  { how: "while the link is down", isHeard: false },
])("a hand you left that ends $how before it's paid", ({ isHeard }) => {
  it("doesn't leave you broke", () => {
    const { store } = leftHandUnpaid({ isHeard });

    expect(store.get(isBrokeAtom)).toBe(false);
  });

  it("offers the seats once it's paid", () => {
    const { store, report } = leftHandUnpaid({ isHeard });

    report(2 * BALANCE_CENTS);

    expect(store.get(openSeatsAtom)).toContain(YOU);
  });
});

/** Your leave arrives after seat 5's stand has ended the round, with the end still to land. */
function leftAsTheRoundEnded() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play(bet(YOU), bet(5), { type: "stand", seat: YOU });
  table.wait(LANDED_MS);
  table.play({ type: "stand", seat: 5 }, { type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  return table;
}

describe("a leave that crosses the end of the round", () => {
  it("still says how your hand turned out", () => {
    const { store } = leftAsTheRoundEnded();

    expect(store.get(announcementAtom)?.text).toContain("You win 10 credits.");
  });

  it("still counts the round as yours", () => {
    const { store } = leftAsTheRoundEnded();

    expect(store.get(seatStatsAtom).rounds).toBe(1);
  });
});

/** An idle table has let everyone's seat go. */
function releasedForIdling() {
  const table = sharedTable({ seats: [1, YOU] });
  table.expire();
  table.wait(LANDED_MS);
  table.report(BALANCE_CENTS);
  return table;
}

/** How long your turn's countdown is when it starts. */
const TURN_SECONDS = DEFAULT_TABLE_RULES.turnTimeoutMs / 1000;
const BETTING_SECONDS = DEFAULT_TABLE_RULES.bettingWindowMs / 1000;

/** Your turn has started, with a full window ahead. */
function yourTurn({ shoeTop }: { shoeTop?: Hand } = {}) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop });
  table.play(bet(YOU), bet(5));
  let waitedMs = 0;
  while (table.store.get(countdownAtom) === null && waitedMs < LANDED_MS) {
    table.wait(STEP_MS);
    waitedMs += STEP_MS;
  }
  return table;
}

function secondsPast(seconds: number): number {
  return seconds * 1000 + STEP_MS;
}

describe("countdownAtom", () => {
  it("is there while others can still bet", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });

    play(bet(5));
    wait(STEP_MS);
    wait(LANDED_SOON_MS);

    expect(store.get(countdownAtom)).toMatchObject({
      timer: "betting",
      isYours: true,
    });
  });

  it("isn't yours once you've bet", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });

    play(bet(YOU));
    wait(LANDED_SOON_MS);

    expect(store.get(countdownAtom)).toMatchObject({
      timer: "betting",
      isYours: false,
    });
  });

  it("waits for the deal to land", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });

    play(bet(YOU), bet(5));
    wait(HALFWAY_MS);

    expect(store.get(countdownAtom)).toBeNull();
  });

  it("waits for the table to open when the cards land at once", () => {
    const { store, play, landAtOnce } = sharedTable({ seats: [YOU, 5] });
    landAtOnce();

    play(bet(YOU), bet(5));

    expect(store.get(countdownAtom)).toBeNull();
  });

  it("starts with your controls", () => {
    const { store } = yourTurn();

    expect(store.get(legalActionsAtom)).toContain("stand");
  });

  it("is yours on your turn", () => {
    const { store } = yourTurn();

    expect(store.get(countdownAtom)).toMatchObject({
      timer: "turn",
      isYours: true,
    });
  });

  it("is someone else's on their turn", () => {
    const { store, play, wait } = yourTurn();

    play({ type: "stand", seat: YOU });
    wait(LANDED_SOON_MS);

    expect(store.get(countdownAtom)).toMatchObject({
      timer: "turn",
      isYours: false,
    });
  });

  it("isn't there while the link is down", () => {
    const { store, status } = yourTurn();

    status("reconnecting");

    expect(store.get(countdownAtom)).toBeNull();
  });

  it("isn't there at a table with no time limits", () => {
    const { store, play, wait } = sharedTable({
      seats: [YOU, 5],
      hasTimeLimits: false,
    });

    play(bet(5));
    wait(LANDED_SOON_MS);

    expect(store.get(countdownAtom)).toBeNull();
  });
});

describe("secondsLeftAtom", () => {
  it("starts from the whole window", () => {
    const { store } = yourTurn();

    expect(store.get(secondsLeftAtom)).toBe(TURN_SECONDS);
  });

  it("counts down", () => {
    const { store, wait } = yourTurn();

    wait(secondsPast(3));

    expect(store.get(secondsLeftAtom)).toBe(TURN_SECONDS - 3);
  });

  it("starts again after a hit", () => {
    const { store, play, wait } = yourTurn({ shoeTop: ELEVEN_AND_EIGHTEEN });
    wait(secondsPast(8));

    play({ type: "hit", seat: YOU });
    wait(LANDED_SOON_MS);

    expect(store.get(secondsLeftAtom)).toBe(
      TURN_SECONDS - Math.floor(LANDED_SOON_MS / 1000),
    );
  });

  it("stops at none", () => {
    const { store, wait } = yourTurn();

    wait(secondsPast(TURN_SECONDS + 5));

    expect(store.get(secondsLeftAtom)).toBe(0);
  });

  it("starts part-way after a reconnect", () => {
    const { store, status, snapshot, wait } = yourTurn();
    status("reconnecting");
    wait(secondsPast(5));

    snapshot();
    status("online");

    expect(store.get(secondsLeftAtom)).toBe(TURN_SECONDS - 5);
  });
});

describe("your time running out before the table says so", () => {
  it("leaves your controls on", () => {
    const { store, wait } = yourTurn();

    wait(secondsPast(TURN_SECONDS + 5));

    expect(store.get(legalActionsAtom)).toContain("stand");
  });
});

describe("timeWarningAtom", () => {
  it("is said again for your next decision", () => {
    const { store, play, wait } = yourTurn({ shoeTop: ELEVEN_AND_EIGHTEEN });
    wait(secondsPast(TURN_SECONDS - TIME_WARNING_SECONDS));
    play({ type: "hit", seat: YOU });
    wait(LANDED_SOON_MS);

    wait(secondsPast(TURN_SECONDS - TIME_WARNING_SECONDS));

    expect(store.get(timeWarningAtom)).not.toBeNull();
  });

  it("waits until your time is running out", () => {
    const { store, wait } = yourTurn();

    wait(secondsPast(TURN_SECONDS - TIME_WARNING_SECONDS - 2));

    expect(store.get(timeWarningAtom)).toBeNull();
  });

  it("says the same thing to the end", () => {
    const { store, wait } = yourTurn();
    const warnings = new Set<unknown>();
    store.sub(timeWarningAtom, () => warnings.add(store.get(timeWarningAtom)));

    wait(secondsPast(TURN_SECONDS));

    expect([...warnings]).toEqual([
      { timer: "turn", seconds: TIME_WARNING_SECONDS },
    ]);
  });

  it("isn't repeated after a reconnect", () => {
    const { store, status, snapshot, wait } = yourTurn();
    wait(secondsPast(TURN_SECONDS - TIME_WARNING_SECONDS));
    status("reconnecting");

    snapshot();
    status("online");

    expect(store.get(timeWarningAtom)).toBeNull();
  });

  it("says nothing about time that's already gone", () => {
    const { store, status, snapshot, wait } = yourTurn();
    status("reconnecting");
    wait(secondsPast(TURN_SECONDS + 5));

    snapshot();
    status("online");

    expect(store.get(timeWarningAtom)).toBeNull();
  });

  it("stays quiet on someone else's time", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU));

    wait(secondsPast(BETTING_SECONDS));

    expect(store.get(timeWarningAtom)).toBeNull();
  });
});

describe("lostSeatAtom", () => {
  it("is set when the table has been idle too long", () => {
    const { store } = releasedForIdling();

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("is set when you've missed too many bets", () => {
    const { store, play, expire, wait } = sharedTable({
      seats: [YOU, 5],
      shoeTop: Array.from(
        { length: MISSED_BETS },
        () => EIGHTEEN_V_SEVENTEEN,
      ).flat(),
    });
    for (let missed = 1; missed < MISSED_BETS; missed += 1) {
      play(bet(5));
      expire();
      play({ type: "stand", seat: 5 });
    }

    play(bet(5));
    expire();
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("is set when you come back to find your seat gone", () => {
    const { store, status, expireUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    status("reconnecting");
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).toEqual({ balanceCents: BALANCE_CENTS });
  });

  it("stays null when you come back from leaving", () => {
    const { store, status, playUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when you were away longer than an answer takes", () => {
    const { store, status, playUnheard, snapshot, wait } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    playUnheard({ type: "leave", seat: YOU });
    wait(HOUR_MS);

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("is set later on when an earlier leave never arrived", () => {
    const { store, status, expireUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    store.set(sendIntentAtom, { type: "leave" });
    status("reconnecting");
    snapshot();
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("is set for a seat you took after leaving another", () => {
    const { store, play, seatYou, status, expireUnheard, snapshot } =
      sharedTable({ seats: [1, YOU] });
    store.set(sendIntentAtom, { type: "leave" });
    play({ type: "leave", seat: YOU });
    seatYou(5);
    status("reconnecting");
    expireUnheard();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("stays null when you may have left in another tab", () => {
    const { store, status, playUnheard, snapshot } = sharedTable({
      seats: [1, YOU],
    });
    status("openedElsewhere");
    playUnheard({ type: "leave", seat: YOU });

    snapshot();

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when someone else loses theirs", () => {
    const { store, expire, wait } = sharedTable({ seats: [1], you: null });

    expire();
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("stays null when you leave", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });

    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);

    expect(store.get(lostSeatAtom)).toBeNull();
  });

  it("waits out a quiet tab", () => {
    const { store, wait } = releasedForIdling();

    wait(HOUR_MS);

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it("stays through a reconnect", () => {
    const { store, snapshot } = releasedForIdling();

    snapshot();

    expect(store.get(lostSeatAtom)).not.toBeNull();
  });

  it.each([
    {
      act: "sit",
      balanceCents: BALANCE_CENTS,
      run: (store: Store) => store.set(sitAtom, YOU),
    },
    {
      act: "take a marker",
      balanceCents: 0,
      run: (store: Store) => store.set(takeMarkerAtom),
    },
    {
      act: "pay back debt",
      balanceCents: BALANCE_CENTS,
      run: (store: Store) => store.set(payDebtAtom, BET_CENTS),
    },
  ])("is over once you $act", ({ balanceCents, run }) => {
    const { store, report } = releasedForIdling();
    report(balanceCents, { debtCents: DEBT_CENTS });

    run(store);

    expect(store.get(lostSeatAtom)).toBeNull();
  });
});

describe("leftSeatAtom", () => {
  it("ends with its round when the next one lands with it", () => {
    const { store, play, wait } = leftWithSeat5ToAct();
    play({ type: "stand", seat: 5 }, bet(5));

    wait(LANDED_MS);

    expect(store.get(leftSeatAtom)).toBeNull();
  });
});

/** You've lost all you had at your seat, and asked for a marker. */
function askedForMarker(answer: Promise<boolean>) {
  const table = sharedTable({ seats: [YOU, 5], shoeTop: SIXTEEN_AND_EIGHTEEN });
  table.report(0);
  table.play({ type: "bet", seat: YOU, amountCents: BALANCE_CENTS }, bet(5));
  table.play({ type: "stand", seat: YOU }, { type: "stand", seat: 5 });
  table.wait(LANDED_MS);
  vi.mocked(table.connection.takeMarker).mockReturnValue(answer);
  table.store.set(takeMarkerAtom);
  return table;
}

/** You've no seat and nothing in your wallet, and asked for a marker. */
function askedWithNoSeat(answer: Promise<boolean>) {
  const table = sharedTable({ seats: [1, 2], you: null });
  table.report(0);
  vi.mocked(table.connection.takeMarker).mockReturnValue(answer);
  table.store.set(takeMarkerAtom);
  return table;
}

const NO_ANSWER = Promise.withResolvers<boolean>().promise;

describe.each([
  { where: "at your seat", asked: askedForMarker },
  { where: "with no seat", asked: askedWithNoSeat },
])("a marker you've asked for $where", ({ asked }) => {
  it("can't be asked for again at once", () => {
    const { store } = asked(NO_ANSWER);

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("goes out once, however often you press", () => {
    const { store, connection } = asked(NO_ANSWER);

    store.set(takeMarkerAtom);

    expect(connection.takeMarker).toHaveBeenCalledTimes(1);
  });

  it("keeps its offer in place while it's out", () => {
    const { store } = asked(NO_ANSWER);

    expect(store.get(isBrokeAtom)).toBe(true);
  });

  it("can't be asked for again before its credits come", async () => {
    const { store } = asked(Promise.resolve(true));

    await flushMicrotasks();

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("can be asked for again once it's refused", async () => {
    const { store } = asked(Promise.resolve(false));

    await flushMicrotasks();

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("can be asked for again once the request fails", async () => {
    const { store } = asked(Promise.reject(new Error("No answer")));

    await flushMicrotasks();

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });

  it("says the session has ended", async () => {
    const { store } = asked(Promise.reject(new SessionEndedError()));

    await flushMicrotasks();

    expect(store.get(rejectionAtom)?.reason).toBe("sessionEnded");
  });

  it("goes on saying so until you act", async () => {
    const { store, wait } = asked(Promise.reject(new SessionEndedError()));
    await flushMicrotasks();

    wait(REJECTION_MS);

    expect(store.get(rejectionAtom)?.reason).toBe("sessionEnded");
  });

  it("stops saying so once it's asked for again", async () => {
    const { store, connection } = asked(
      Promise.reject(new SessionEndedError()),
    );
    await flushMicrotasks();
    vi.mocked(connection.takeMarker).mockReturnValue(NO_ANSWER);

    store.set(takeMarkerAtom);

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("can be asked for again when nothing comes", () => {
    const { store, wait } = asked(NO_ANSWER);

    wait(ANSWER_TIMEOUT_MS);

    expect(store.get(canTakeMarkerAtom)).toBe(true);
  });
});

it("the session's end outlasts the time an earlier refusal had left", async () => {
  const table = askedWithNoSeat(Promise.reject(new SessionEndedError()));
  table.refuse("tableBusy");
  await flushMicrotasks();

  table.wait(REJECTION_MS);

  expect(table.store.get(rejectionAtom)?.reason).toBe("sessionEnded");
});

it("says nothing of the session's end once the wait for an answer is over", async () => {
  const answer = Promise.withResolvers<boolean>();
  const { store, wait } = askedWithNoSeat(answer.promise);
  wait(ANSWER_TIMEOUT_MS);

  answer.reject(new SessionEndedError());
  await flushMicrotasks();

  expect(store.get(rejectionAtom)).toBeNull();
});

describe("a marker's credits", () => {
  it("let you bet at your seat once they land", () => {
    const { store, play, wait } = askedForMarker(NO_ANSWER);

    play({ type: "credit", seat: YOU, amountCents: MARKER_CENTS });
    wait(LANDED_SOON_MS);

    expect(store.get(canBetAtom)).toBe(true);
  });

  it("let you sit once they're in your wallet", () => {
    const { store, report } = askedWithNoSeat(NO_ANSWER);

    report(MARKER_CENTS, { debtCents: MARKER_CENTS });

    expect(store.get(canSendAtom)).toBe(true);
  });

  it("show in your wallet while another seat's chips are landing", () => {
    const { store, play, report } = askedWithNoSeat(NO_ANSWER);
    play(bet(1));

    report(MARKER_CENTS, { debtCents: MARKER_CENTS });

    expect(store.get(balanceCentsAtom)).toBe(MARKER_CENTS);
  });

  it("aren't here when someone else bets", () => {
    const { store, play } = askedWithNoSeat(NO_ANSWER);

    play(bet(1));

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });

  it("don't end a later request when the first is refused late", async () => {
    const first = Promise.withResolvers<boolean>();
    const { store, connection, wait } = askedWithNoSeat(first.promise);
    wait(ANSWER_TIMEOUT_MS);
    vi.mocked(connection.takeMarker).mockReturnValue(NO_ANSWER);
    store.set(takeMarkerAtom);

    first.resolve(false);
    await flushMicrotasks();

    expect(store.get(canTakeMarkerAtom)).toBe(false);
  });
});

describe("yourHandSeatsAtom", () => {
  it("has your seat while your last hand lies there", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU), bet(5), { type: "stand", seat: YOU });
    play({ type: "stand", seat: 5 });

    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([YOU]);
  });

  it("leaves out the hand of whoever sat there before you", () => {
    const { store, play, seatYou, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    wait(LANDED_MS);

    seatYou(5);
    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([]);
  });

  it("has your seat for a round that ended while the link was down", () => {
    const { store, play, playUnheard, snapshot, wait } = sharedTable({
      seats: [YOU, 5],
    });
    play(bet(YOU), bet(5), { type: "stand", seat: YOU });
    wait(LANDED_MS);
    playUnheard({ type: "stand", seat: 5 });

    snapshot();

    expect(store.get(yourHandSeatsAtom)).toEqual([YOU]);
  });

  it("still leaves out an earlier player's hand after a reconnect", () => {
    const { store, play, seatYou, snapshot, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    seatYou(5);
    wait(LANDED_MS);

    snapshot();

    expect(store.get(yourHandSeatsAtom)).toEqual([]);
  });

  it("has your seat again once you're dealt in", () => {
    const { store, play, seatYou, wait } = sharedTable({
      seats: [1, 5],
      you: null,
    });
    play(bet(1), bet(5), { type: "stand", seat: 1 });
    play({ type: "stand", seat: 5 }, { type: "leave", seat: 5 });
    seatYou(5);
    play(bet(1), bet(5));

    wait(LANDED_MS);

    expect(store.get(yourHandSeatsAtom)).toEqual([5]);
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

  it("sends no action set directly", () => {
    const { store, connection, status } = sharedTable({ seats: [YOU, 5] });
    status("reconnecting");

    store.set(sendIntentAtom, { type: "bet", amountCents: BET_CENTS });

    expect(connection.send).not.toHaveBeenCalled();
  });

  it("asks for no seat", () => {
    const { store, connection, status } = sharedTable({
      seats: [1],
      you: null,
    });
    status("reconnecting");

    store.set(sitAtom, 5);

    expect(connection.sit).not.toHaveBeenCalled();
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

describe("linkNoticeAtom", () => {
  it("stays off for a drop that's over in a moment", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS - 1);
    status("online");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("comes on once the link has been down a while", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBe("reconnecting");
  });

  it("counts from the drop when each try is reported", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS - 1);
    status("reconnecting");

    wait(1);

    expect(store.get(linkNoticeAtom)).toBe("reconnecting");
  });

  it("goes off once the link is back", () => {
    const { store, status, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    wait(LINK_NOTICE_DELAY_MS);

    status("online");

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("stays off after the connection is unbound", () => {
    const { store, status, unbind, wait } = sharedTable({ seats: [YOU] });
    status("reconnecting");
    unbind();

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
  });

  it("comes on when the first link takes a while", () => {
    const { store, status, wait } = sharedTable({ seats: [], you: null });
    status("connecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBe("connecting");
  });

  it("stays off while you try again after a stop", () => {
    const { store, status, wait } = sharedTable({ seats: [], you: null });
    status("tableFull");
    status("connecting");

    wait(LINK_NOTICE_DELAY_MS);

    expect(store.get(linkNoticeAtom)).toBeNull();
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

  it("takes the last refusal down", () => {
    const { store, refuse, status } = sharedTable({ seats: [YOU] });
    refuse();

    status("openedElsewhere");

    expect(store.get(rejectionAtom)).toBeNull();
  });
});

describe("reconnectAtom", () => {
  it("asks the connection to try again", () => {
    const { store, connection } = sharedTable({ seats: [], you: null });

    store.set(reconnectAtom);

    expect(connection.reconnect).toHaveBeenCalled();
  });
});

// Seat 3 gets 10-9 and seat 5 gets 10-8, against an ace with a 7 or a king
// under it.
const ACE_NO_BLACKJACK: Hand = ["ST", "HT", "HA", "S9", "H8", "C7"];
const ACE_BLACKJACK: Hand = ["ST", "HT", "HA", "S9", "H8", "CK"];
const EITHER_HOLE_CARD = [
  ["a blackjack", ACE_BLACKJACK],
  ["no blackjack", ACE_NO_BLACKJACK],
] as const;
const FRAME_MS = 20;
/** Well into the peek, and well before it lands. */
const MID_PEEK_MS = 200;
const OTHER = 5;

type SharedTable = ReturnType<typeof sharedTable>;

function insurance(seat: SeatNumber, take = false): TableIntent {
  return { type: "insurance", seat, take };
}

/** An ace is up, the deal has landed and insurance is open. */
function insuranceOpen(shoeTop: Hand): SharedTable {
  const table = sharedTable({ seats: [YOU, OTHER], shoeTop });
  table.play(bet(YOU), bet(OTHER));
  for (let ms = 0; ms < LANDED_SOON_MS * 2; ms += FRAME_MS) {
    table.wait(FRAME_MS);
  }
  return table;
}

/** Everyone has turned insurance down, and the dealer has just started to peek. */
function asTheyPeek(shoeTop: Hand): SharedTable {
  const table = insuranceOpen(shoeTop);
  table.play(insurance(YOU));
  table.wait(HALFWAY_MS);
  table.play(insurance(OTHER));
  table.wait(MID_PEEK_MS);
  return table;
}

/** Everything about your seat that the screen shows outside the canvas. */
function hud({ store }: SharedTable) {
  const view = store.get(displayedViewAtom);
  const you = store.get(youAtom);
  return {
    hasBetOut: store.get(hasBetOutAtom),
    offered: store.get(offeredActionsAtom),
    legal: store.get(legalActionsAtom),
    title: view && you && roundTitle(view, you.seat, store.get(roundOpenAtom)),
    countdown: store.get(countdownAtom),
    secondsLeft: store.get(secondsLeftAtom),
    warning: store.get(timeWarningAtom),
    balanceCents: store.get(balanceCentsAtom),
    wallet: store.get(walletAtom),
    isWalletKnown: store.get(isWalletKnownAtom),
    hint: store.get(hintAtom),
    leftSeat: store.get(leftSeatAtom),
    openSeats: store.get(openSeatsAtom),
    isBroke: store.get(isBrokeAtom),
    canSend: store.get(canSendAtom),
    stats: store.get(seatStatsAtom),
    said: store.get(announcementAtom)?.text,
  };
}

/** The HUD in every frame of a peek, until it lands. */
function hudThroughPeek(
  shoeTop: Hand,
  play: (table: SharedTable) => void,
): ReadonlyArray<ReturnType<typeof hud>> {
  vi.setSystemTime(0);
  const table = insuranceOpen(shoeTop);
  table.store.set(strategyPanelAtom, "open");
  play(table);
  const frames = [];
  while (!hasPeeked(table)) {
    frames.push(hud(table));
    table.wait(FRAME_MS);
  }
  return frames;
}

function hasPeeked({ store }: SharedTable): boolean {
  const view = store.get(displayedViewAtom);
  return view?.phase !== "insurance" || view.round?.holeCardRevealed !== false;
}

describe("the dealer's peek", () => {
  it.each(EITHER_HOLE_CARD)("keeps your bet out, with %s", (_, shoeTop) => {
    const { store } = asTheyPeek(shoeTop);

    expect(store.get(hasBetOutAtom)).toBe(true);
  });

  it("offers Leave once a blackjack has settled your hand on screen", () => {
    const { store, wait } = asTheyPeek(ACE_BLACKJACK);

    wait(LANDED_MS);

    expect(store.get(legalActionsAtom)).toContain("leave");
  });

  it.each<[string, (table: SharedTable) => void]>([
    [
      "insurance is turned down",
      ({ play }) => play(insurance(YOU), insurance(OTHER)),
    ],
    [
      "you take insurance",
      ({ play }) => play(insurance(OTHER), insurance(YOU, true)),
    ],
    [
      "another seat takes insurance",
      ({ play }) => play(insurance(YOU), insurance(OTHER, true)),
    ],
    ["time runs out", ({ expire }) => expire()],
    [
      "you've left your hand",
      ({ play, report }) => {
        play({ type: "leave", seat: YOU }, insurance(OTHER));
        report(BALANCE_CENTS - BET_CENTS);
      },
    ],
  ])("shows nothing of a blackjack when %s", (_, play) => {
    const without = hudThroughPeek(ACE_NO_BLACKJACK, play);
    const blackjack = hudThroughPeek(ACE_BLACKJACK, play);

    expect(blackjack.slice(0, without.length)).toEqual(without);
  });

  it("gives you what your seat held when you leave during a blackjack's", () => {
    const { store, play, report, wait } = asTheyPeek(ACE_BLACKJACK);
    play({ type: "leave", seat: YOU });
    report(BALANCE_CENTS - BET_CENTS);

    wait(LANDED_MS);

    expect([
      store.get(youAtom),
      store.get(leftSeatAtom),
      store.get(balanceCentsAtom),
    ]).toEqual([null, null, BALANCE_CENTS - BET_CENTS]);
  });
});

const OTHER_TABLE = "ABC234";

/** You're seated with no bet out, and you've asked to go. */
function leaving() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.store.set(switchTableAtom, OTHER_TABLE);
  return table;
}

/** The table took your leave, and your money never came. */
function timedOut() {
  const table = leaving();
  table.play({ type: "leave", seat: YOU });
  table.wait(SWITCH_TIMEOUT_MS);
  return table;
}

/** You left a hand behind that seat 5 still plays on, and asked to go. */
function leftHandBehind() {
  const table = sharedTable({ seats: [YOU, 5] });
  table.play(bet(YOU), bet(5));
  table.wait(LANDED_MS);
  table.play({ type: "leave", seat: YOU });
  table.wait(LANDED_MS);
  table.store.set(switchTableAtom, OTHER_TABLE);
  return table;
}

describe("going to another table", () => {
  const assign = vi.fn<(url: string) => void>();

  beforeEach(() => {
    assign.mockReset();
    vi.stubGlobal("location", { assign });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("goes at once with no seat to leave", () => {
    const { store } = sharedTable({ seats: [1], you: null });

    store.set(switchTableAtom, OTHER_TABLE);

    expect(assign).toHaveBeenCalledWith("/t/ABC234");
  });

  it("goes to main at the root", () => {
    const { store } = sharedTable({ seats: [1], you: null });

    store.set(switchTableAtom, "main");

    expect(assign).toHaveBeenCalledWith("/");
  });

  it("leaves your seat first", () => {
    const { connection } = leaving();

    expect(connection.send).toHaveBeenCalledWith(YOU, { type: "leave" });
  });

  it("waits for your wallet once your seat is left", () => {
    const { play, wait } = leaving();

    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);

    expect(assign).not.toHaveBeenCalled();
  });

  it("goes once your wallet has your credits back", () => {
    const { play, wait, report } = leaving();
    play({ type: "leave", seat: YOU });

    report(BALANCE_CENTS);
    wait(LANDED_SOON_MS);

    expect(assign.mock.calls).toEqual([["/t/ABC234"]]);
  });

  it("doesn't go for a wallet that comes while you're still seated", () => {
    const { report } = leaving();

    report(0);

    expect(assign).not.toHaveBeenCalled();
  });

  it("waits for a seat you had already left", () => {
    const { store, play, wait, report } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);
    store.set(switchTableAtom, OTHER_TABLE);
    const goneBefore = assign.mock.calls.length;

    report(BALANCE_CENTS);

    expect([goneBefore, assign.mock.calls.length]).toEqual([0, 1]);
  });

  it("asks to leave only once", () => {
    const { store, connection } = leaving();

    store.set(switchTableAtom, OTHER_TABLE);

    expect(connection.send).toHaveBeenCalledOnce();
  });

  it("is refused with a bet out", () => {
    const { store, connection, play, wait } = sharedTable({ seats: [YOU, 5] });
    play(bet(YOU));
    wait(LANDED_MS);

    store.set(switchTableAtom, OTHER_TABLE);

    expect(connection.send).not.toHaveBeenCalled();
  });

  it("says a hand is in the way while you have a bet out", () => {
    const { store, play } = sharedTable({ seats: [YOU, 5] });

    play(bet(YOU));

    expect(store.get(isHandInTheWayAtom)).toBe(true);
  });

  it("can be tried again after the table refuses the leave", () => {
    const { store, refuse } = leaving();

    refuse("tableBusy");

    expect([
      store.get(tableSwitchAtom)?.status,
      store.get(canSwitchTableAtom),
    ]).toEqual(["failed", true]);
  });

  it("can be tried again when the leave gets no answer", () => {
    const { store, wait } = leaving();

    wait(ANSWER_TIMEOUT_MS);

    expect([
      store.get(tableSwitchAtom)?.status,
      store.get(canSwitchTableAtom),
    ]).toEqual(["failed", true]);
  });

  it("can be tried again once a link that dropped is back", () => {
    const { store, status, snapshot } = leaving();
    status("reconnecting");

    snapshot();
    status("online");

    expect([
      store.get(tableSwitchAtom)?.status,
      store.get(canSwitchTableAtom),
    ]).toEqual(["failed", true]);
  });

  it("doesn't go by itself after a drop", () => {
    const { status, playUnheard, snapshot, report, wait } = leaving();
    status("reconnecting");
    playUnheard({ type: "leave", seat: YOU });
    snapshot();
    status("online");

    report(BALANCE_CENTS);
    wait(LANDED_MS);

    expect(assign).not.toHaveBeenCalled();
  });

  it("fails when your money doesn't come", () => {
    const { store } = timedOut();

    expect(store.get(tableSwitchAtom)?.status).toBe("failed");
  });

  it("says so when your money doesn't come", () => {
    const { store } = timedOut();

    expect(store.get(rejectionAtom)?.reason).toBe("switchFailed");
  });

  it("stops saying so when you try again", () => {
    const { store } = timedOut();

    store.set(switchTableAtom, OTHER_TABLE);

    expect(store.get(rejectionAtom)).toBeNull();
  });

  it("doesn't go by itself when your money comes too late", () => {
    const { report } = timedOut();

    report(BALANCE_CENTS);

    expect(assign).not.toHaveBeenCalled();
  });

  it("goes when you ask again after your money came late", () => {
    const { store, report } = timedOut();
    report(BALANCE_CENTS);

    store.set(switchTableAtom, OTHER_TABLE);

    expect(assign).toHaveBeenCalledOnce();
  });

  it("fails when a seat you had already left never pays", () => {
    const { store, play, wait } = sharedTable({ seats: [YOU, 5] });
    play({ type: "leave", seat: YOU });
    wait(LANDED_MS);
    store.set(switchTableAtom, OTHER_TABLE);

    wait(SWITCH_TIMEOUT_MS);

    expect(store.get(tableSwitchAtom)?.status).toBe("failed");
  });

  it("waits out the round of a hand you left behind", () => {
    const { store, wait } = leftHandBehind();

    wait(2 * SWITCH_TIMEOUT_MS);

    expect(store.get(tableSwitchAtom)?.status).toBe("leaving");
  });

  it("fails when a hand you left behind is over and never pays", () => {
    const { store, wait, play } = leftHandBehind();
    play({ type: "stand", seat: 5 });
    wait(LANDED_MS);

    wait(SWITCH_TIMEOUT_MS);

    expect(store.get(tableSwitchAtom)?.status).toBe("failed");
  });

  it("outlasts a full table's round that your leave starts", () => {
    const others = [1, 2, 4, 5, 6, 7] as const;
    const { store, play, wait, report } = sharedTable({
      seats: [YOU, ...others],
      shoeTop: DEALER_BLACKJACK,
    });
    play(...others.map(bet));
    store.set(switchTableAtom, OTHER_TABLE);
    play({ type: "leave", seat: YOU });
    report(BALANCE_CENTS);
    const leftAt = Date.now();

    while (assign.mock.calls.length === 0 && Date.now() - leftAt < LANDED_MS) {
      wait(STEP_MS);
    }

    expect(assign).toHaveBeenCalledOnce();
  });

  it("can't start while the link is down and you're seated", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });

    status("reconnecting");

    expect(store.get(canSwitchTableAtom)).toBe(false);
  });

  it("goes at once from a page that has stopped", () => {
    const { store, status } = sharedTable({ seats: [YOU, 5] });
    status("openedElsewhere");

    store.set(switchTableAtom, OTHER_TABLE);

    expect(assign).toHaveBeenCalledWith("/t/ABC234");
  });
});

/** You hold no seat here, and another table has your money. */
function playingElsewhere(balanceCents = 0) {
  const table = sharedTable({ seats: [1], you: null });
  table.report(balanceCents, {
    debtCents: DEBT_CENTS,
    tableId: OTHER_TABLE,
  });
  return table;
}

describe("money at another table", () => {
  it("names the table", () => {
    expect(playingElsewhere().store.get(moneyElsewhereAtom)).toBe(OTHER_TABLE);
  });

  it("isn't elsewhere at the table that has it", () => {
    const { store } = playingElsewhere();

    store.set(currentTableAtom, OTHER_TABLE);

    expect(store.get(moneyElsewhereAtom)).toBeNull();
  });

  it("doesn't leave you broke", () => {
    expect(playingElsewhere().store.get(isBrokeAtom)).toBe(false);
  });

  it("offers no seat", () => {
    const { store } = playingElsewhere(BALANCE_CENTS);

    expect(store.get(openSeatsAtom)).toEqual([]);
  });

  it("can't pay back debt", () => {
    const { store } = playingElsewhere(BALANCE_CENTS);

    expect(store.get(repayableCentsAtom)).toBe(0);
  });

  it("is over once that table has paid it back", () => {
    const { store, report } = playingElsewhere();

    report(BALANCE_CENTS);

    expect(store.get(moneyElsewhereAtom)).toBeNull();
  });
});
