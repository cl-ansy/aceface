import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_TABLE_RULES } from "@game/blackjack/rules";
import type { Hand } from "@game/blackjack/state";

import {
  createLocalTable,
  LOCAL_SEAT,
  STARTING_BALANCE_CENTS,
} from "@/connection/LocalTable";
import type {
  TableConnection,
  TableMessage,
} from "@/connection/TableConnection";

// Seat 3 gets 5 and 6 against a dealer 9 with 7 in the hole. A hit draws 2.
const SHOE_TOP: Hand = ["H5", "S9", "D6", "C7", "H2"];
const BET_CENTS = 1000;
// The first shuffle emits shoeShuffled, then the local join emits seatJoined.
const SEQ_AFTER_JOIN = 2;
// Far past any of the reducer's deadlines.
const LONG_IDLE_MS = 10 * DEFAULT_TABLE_RULES.turnTimeoutMs;

type Listener = Mock<(message: TableMessage) => void>;

const flushMicrotasks = () => Promise.resolve();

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

async function openTable(): Promise<{
  table: TableConnection;
  listener: Listener;
}> {
  const table = createLocalTable({ shuffle: stackedShuffle(SHOE_TOP) });
  const listener: Listener = vi.fn();
  table.subscribe(listener);
  await flushMicrotasks();
  return { table, listener };
}

async function betAndDeal(table: TableConnection): Promise<void> {
  table.send({ type: "bet", amountCents: BET_CENTS });
  await flushMicrotasks();
}

function eventTypes(listener: Listener): Array<string> {
  return listener.mock.calls.flatMap(([message]) =>
    message.kind === "update" ? message.events.map(({ type }) => type) : [],
  );
}

function lastMessage(listener: Listener): TableMessage | undefined {
  return listener.mock.lastCall?.[0];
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

    expect(lastMessage(listener)?.view.seats[LOCAL_SEAT]?.balanceCents).toBe(
      STARTING_BALANCE_CENTS,
    );
  });

  it("starts the snapshot at the table's seq after the join", async () => {
    const { listener } = await openTable();

    expect(lastMessage(listener)?.view.seq).toBe(SEQ_AFTER_JOIN);
  });

  it("gives an update the seq of its last event", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    const message = lastMessage(listener);
    const lastEvent =
      message?.kind === "update" ? message.events.at(-1) : undefined;
    expect(message?.view.seq).toBe(lastEvent?.seq);
  });

  it("deals as soon as the only player bets", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    expect(lastMessage(listener)?.view.phase).toBe("playing");
  });

  it("sets no timers", async () => {
    const { table } = await openTable();

    await betAndDeal(table);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves an idle turn to the player", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    vi.advanceTimersByTime(LONG_IDLE_MS);

    expect(eventTypes(listener)).not.toContain("handStood");
  });

  it("plays a turn the player takes", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).toContain("roundEnded");
  });

  it("sends nothing for a refused action", async () => {
    const { table, listener } = await openTable();

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(listener).toHaveBeenCalledTimes(1);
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
});
