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
// The same hand against a dealer ace, so insurance opens before the turn.
const ACE_UP_TOP: Hand = ["H5", "SA", "D6", "C7"];
const BET_CENTS = 1000;
const BEFORE_TIMEOUT_MS = 15_000;
const PAST_FIRST_DEADLINE_MS = 6000;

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

async function openTable(shoeTop: Hand = SHOE_TOP): Promise<{
  table: TableConnection;
  listener: Listener;
}> {
  const table = createLocalTable({ shuffle: stackedShuffle(shoeTop) });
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

  it("deals as soon as the only player bets", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    expect(lastMessage(listener)?.view.phase).toBe("playing");
  });

  it("stands an idle turn after the turn timeout", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    vi.advanceTimersByTime(DEFAULT_TABLE_RULES.turnTimeoutMs);

    expect(eventTypes(listener)).toContain("handStood");
  });

  it("settles the round once an idle turn stands", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    vi.advanceTimersByTime(DEFAULT_TABLE_RULES.turnTimeoutMs);

    expect(eventTypes(listener)).toContain("roundEnded");
  });

  it("doesn't let an earlier turn's timer stand the next turn", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);
    vi.advanceTimersByTime(BEFORE_TIMEOUT_MS);
    table.send({ type: "hit" });
    await flushMicrotasks();

    vi.advanceTimersByTime(PAST_FIRST_DEADLINE_MS);

    expect(eventTypes(listener)).not.toContain("handStood");
  });

  it("sends nothing for a refused action", async () => {
    const { table, listener } = await openTable();

    table.send({ type: "stand" });
    await flushMicrotasks();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stops its timer on close", async () => {
    const { table } = await openTable();
    await betAndDeal(table);

    table.close();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("sets the next timer even when a listener throws", async () => {
    const { table, listener } = await openTable(ACE_UP_TOP);
    await betAndDeal(table);
    listener.mockImplementation(() => {
      throw new Error("listener failed");
    });

    expect(() => {
      vi.advanceTimersByTime(DEFAULT_TABLE_RULES.insuranceWindowMs);
    }).toThrow("listener failed");

    expect(vi.getTimerCount()).toBe(1);
  });

  it("sets no timer when a listener closes the table", async () => {
    const { table, listener } = await openTable();
    listener.mockImplementation(() => {
      table.close();
    });

    await betAndDeal(table);

    expect(vi.getTimerCount()).toBe(0);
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
