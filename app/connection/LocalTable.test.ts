import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  PlayerAction,
  Hand,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";
import { HIDDEN_CARD, MARKER_CENTS } from "@aceface/engine/blackjack";

import {
  createLocalTable,
  LOCAL_SEAT,
  STARTING_BALANCE_CENTS,
} from "@/connection/LocalTable";
import type { TableConnection } from "@/connection/TableConnection";

// Seat 3 gets 5 and 6 against a dealer 9 with 7 in the hole. A hit draws 2.
const SHOE_TOP: Hand = ["H5", "S9", "D6", "C7", "H2"];
const BET_CENTS = 1000;
// The first shuffle emits shoeShuffled, then the local join emits seatJoined.
const SEQ_AFTER_JOIN = 2;

// One deck in the order seat, dealer up, seat, dealer hole, then draws.
// Rounds 1 to 8 deal four cards each and the seat stands. Round 9 deals
// seven: the seat hits 6-6 three times and busts on 24. That's 39 cards.
// Round 10 deals the last 13: the seat hits A-A nine times to 21 against
// the dealer's 3-4, and the dealer needs a card the shoe no longer has.
const RUN_OUT_ROUNDS: ReadonlyArray<Hand> = [
  ["SJ", "HK", "CJ", "H7"],
  ["DJ", "SK", "HT", "S7"],
  ["ST", "CK", "CT", "C7"],
  ["DT", "DK", "S9", "D7"],
  ["C9", "HQ", "D9", "H8"],
  ["H5", "SQ", "S5", "S8"],
  ["C5", "CQ", "D5", "C8"],
  ["H6", "DQ", "S6", "D8"],
  ["C6", "HJ", "D6", "H9", "H4", "S4", "C4"],
  [
    "HA",
    "H3",
    "SA",
    "D4",
    "CA",
    "DA",
    "H2",
    "S2",
    "C2",
    "D2",
    "S3",
    "C3",
    "D3",
  ],
];
const RUN_OUT_ORDER: Hand = RUN_OUT_ROUNDS.flat();
const STAND_ROUNDS = 8;
const BUST_HITS = 3;
const RUN_OUT_HITS = 9;
// With one deck, the cut card is the 40th card at the highest penetration
// and the 27th, in round 7, at the lowest.
const RUN_OUT_PENETRATION = 0.75;
const CUT_CARD_PENETRATION = 0.5;
const CUT_CARD_ROUND = 7;

const SHOE_EVENTS: ReadonlySet<string> = new Set([
  "shuffleNeeded",
  "shoeShuffled",
  "roundEnded",
]);

type Listener = Mock<(message: ServerMessage) => void>;

type OpenTable = {
  readonly table: TableConnection;
  readonly listener: Listener;
};

const flushMicrotasks = () => Promise.resolve();

/** Longer than any deal to one seat takes to land. */
const DEAL_LANDED_MS = 10_000;

/** Waits out an action's delivery, then the deal it may have started. */
async function flushDeal(): Promise<void> {
  await flushMicrotasks();
  vi.advanceTimersByTime(DEAL_LANDED_MS);
}

/** Puts `top` first, then the rest of the cards in the order given. */
function stackedShuffle(top: Hand): (cards: Hand) => Hand {
  return (cards) => {
    const rest = [...cards];
    for (const card of top) {
      rest.splice(rest.indexOf(card), 1);
    }
    return [...top, ...rest];
  };
}

/** Deals `order` from the first shoe, and keeps every later shuffle's order as asked. */
function firstShoe(order: Hand): (cards: Hand) => Hand {
  let isFirst = true;
  return (cards) => {
    const shoe = isFirst ? order : cards;
    isFirst = false;
    return shoe;
  };
}

async function subscribed(table: TableConnection): Promise<OpenTable> {
  const listener: Listener = vi.fn();
  table.subscribe(listener);
  await flushMicrotasks();
  return { table, listener };
}

function openTable(): Promise<OpenTable> {
  return subscribed(createLocalTable({ shuffle: stackedShuffle(SHOE_TOP) }));
}

function openShoeTable(penetration: number): Promise<OpenTable> {
  return subscribed(
    createLocalTable({
      rules: { deckCount: 1, penetration },
      shuffle: firstShoe(RUN_OUT_ORDER),
    }),
  );
}

async function betAndDeal(table: TableConnection): Promise<void> {
  table.send({ type: "bet", amountCents: BET_CENTS });
  await flushMicrotasks();
}

/** Bets, then sends each action, waiting out its delivery. */
async function playRound(
  table: TableConnection,
  actions: ReadonlyArray<PlayerAction>,
): Promise<void> {
  const bet: PlayerAction = { type: "bet", amountCents: BET_CENTS };
  for (const action of [bet, ...actions]) {
    table.send(action);
    await flushDeal();
  }
}

async function playStandRounds(
  table: TableConnection,
  count: number,
): Promise<void> {
  for (let round = 0; round < count; round += 1) {
    await playRound(table, [{ type: "stand" }]);
  }
}

function hits(count: number): Array<PlayerAction> {
  return Array.from({ length: count }, () => ({ type: "hit" }));
}

async function playToCutCard(): Promise<OpenTable> {
  const opened = await openShoeTable(CUT_CARD_PENETRATION);
  await playStandRounds(opened.table, CUT_CARD_ROUND);
  return opened;
}

async function playToRunOut(): Promise<OpenTable> {
  const opened = await openShoeTable(RUN_OUT_PENETRATION);
  await playStandRounds(opened.table, STAND_ROUNDS);
  await playRound(opened.table, hits(BUST_HITS));
  await playRound(opened.table, hits(RUN_OUT_HITS));
  return opened;
}

function lastEventTypes(listener: Listener): Array<string> {
  const message = lastMessage(listener);
  return message?.kind === "update"
    ? message.events.map(({ type }) => type)
    : [];
}

function eventTypes(listener: Listener): Array<string> {
  return listener.mock.calls.flatMap(([message]) =>
    message.kind === "update" ? message.events.map(({ type }) => type) : [],
  );
}

/** Loses the whole starting balance on one hand: 5 and 6 stand against 9, 7 and 2. */
async function goBroke(): Promise<OpenTable> {
  const opened = await openTable();
  for (const action of [
    { type: "bet", amountCents: STARTING_BALANCE_CENTS },
    { type: "stand" },
  ] as const) {
    opened.table.send(action);
    await flushDeal();
  }
  return opened;
}

async function debtOf(table: TableConnection): Promise<number | undefined> {
  const debt = vi.fn<(debtCents: number) => void>();
  table.subscribeDebt(debt);
  await flushMicrotasks();
  return debt.mock.lastCall?.[0];
}

function lastMessage(listener: Listener): ServerMessage | undefined {
  return listener.mock.lastCall?.[0];
}

function lastView(listener: Listener): TableView | undefined {
  const message = lastMessage(listener);
  return message?.kind === "rejected" ? undefined : message?.view;
}

describe("createLocalTable", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("seats the local player with the starting balance", async () => {
    const { listener } = await openTable();

    expect(lastView(listener)?.seats[LOCAL_SEAT]?.balanceCents).toBe(
      STARTING_BALANCE_CENTS,
    );
  });

  it("starts the snapshot at the table's seq after the join", async () => {
    const { listener } = await openTable();

    expect(lastView(listener)?.seq).toBe(SEQ_AFTER_JOIN);
  });

  it("gives an update the seq of its last event", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    const message = lastMessage(listener);
    const lastEvent =
      message?.kind === "update" ? message.events.at(-1) : undefined;
    expect(lastView(listener)?.seq).toBe(lastEvent?.seq);
  });

  it("deals as soon as the only player bets", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    expect(lastView(listener)?.phase).toBe("playing");
  });

  it("sets no timers", async () => {
    const { table } = await openTable();

    await betAndDeal(table);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("sends the hole card face down and hidden", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    const message = lastMessage(listener);
    const holeCards =
      message?.kind === "update"
        ? message.events.flatMap((event) =>
            event.type === "cardDealt" && event.faceDown ? [event.card] : [],
          )
        : [];
    expect(holeCards).toEqual([HIDDEN_CARD]);
  });

  it("refuses a turn the player takes before the deal lands", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).not.toContain("roundEnded");
  });

  it("plays a turn the player takes once the deal lands", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);
    vi.advanceTimersByTime(DEAL_LANDED_MS);

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).toContain("roundEnded");
  });

  it("answers a refused action with the reason", async () => {
    const { table, listener } = await openTable();

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(lastMessage(listener)).toEqual({
      kind: "rejected",
      reason: "wrongPhase",
    });
  });

  it("sends no update for a refused action", async () => {
    const { table, listener } = await openTable();

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).toEqual([]);
  });

  it("sends no snapshot after close", async () => {
    const table = createLocalTable();
    const listener: Listener = vi.fn();
    table.close();

    table.subscribe(listener);
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  it("delivers messages asynchronously", () => {
    const table = createLocalTable();
    const listener: Listener = vi.fn();

    table.subscribe(listener);

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops delivery after unsubscribe", async () => {
    const table = createLocalTable();
    const listener: Listener = vi.fn();
    const unsubscribe = table.subscribe(listener);

    unsubscribe();
    table.send({ type: "bet", amountCents: BET_CENTS });
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops delivery after close", async () => {
    const table = createLocalTable();
    const listener: Listener = vi.fn();
    table.subscribe(listener);

    table.close();
    table.send({ type: "bet", amountCents: BET_CENTS });
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  describe("when the cut card comes out", () => {
    it("shuffles a new shoe in the update that ends the round", async () => {
      const { listener } = await playToCutCard();

      expect(lastEventTypes(listener).slice(-3)).toEqual([
        "roundEnded",
        "shuffleNeeded",
        "shoeShuffled",
      ]);
    });

    it("takes the next bet", async () => {
      const { table, listener } = await playToCutCard();

      await betAndDeal(table);

      expect(lastEventTypes(listener)).toContain("betPlaced");
    });
  });

  describe("when the shoe runs out mid-round", () => {
    it("shuffles, finishes the round and shuffles a new shoe in one update", async () => {
      const { listener } = await playToRunOut();

      expect(
        lastEventTypes(listener).filter((type) => SHOE_EVENTS.has(type)),
      ).toEqual([
        "shuffleNeeded",
        "shoeShuffled",
        "roundEnded",
        "shuffleNeeded",
        "shoeShuffled",
      ]);
    });

    it("takes the next bet", async () => {
      const { table, listener } = await playToRunOut();

      await betAndDeal(table);

      expect(lastEventTypes(listener)).toContain("betPlaced");
    });
  });

  describe("markers", () => {
    it("credits a broke seat with a marker", async () => {
      const { table, listener } = await goBroke();

      table.takeMarker();
      await flushMicrotasks();

      expect(lastView(listener)?.seats[LOCAL_SEAT]?.balanceCents).toBe(
        MARKER_CENTS,
      );
    });

    it("sends the credit as seatCredited", async () => {
      const { table, listener } = await goBroke();

      table.takeMarker();
      await flushMicrotasks();

      expect(lastEventTypes(listener)).toEqual(["seatCredited"]);
    });

    it("adds the marker to the debt", async () => {
      const { table } = await goBroke();

      table.takeMarker();
      await flushMicrotasks();

      expect(await debtOf(table)).toBe(MARKER_CENTS);
    });

    it("tells a debt listener of each marker as it's taken", async () => {
      const { table } = await goBroke();
      const debt = vi.fn<(debtCents: number) => void>();
      table.subscribeDebt(debt);
      await flushMicrotasks();

      table.takeMarker();
      await flushMicrotasks();

      expect(debt.mock.calls).toEqual([[0], [MARKER_CENTS]]);
    });

    it("sends nothing to a seat that can still bet", async () => {
      const { table, listener } = await openTable();
      const calls = listener.mock.calls.length;

      table.takeMarker();
      await flushMicrotasks();

      expect(listener.mock.calls.length).toBe(calls);
    });

    it("lends nothing to a seat that can still bet", async () => {
      const { table } = await openTable();

      table.takeMarker();
      await flushMicrotasks();

      expect(await debtOf(table)).toBe(0);
    });
  });
});
