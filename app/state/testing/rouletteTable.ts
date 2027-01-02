import { createStore } from "jotai";
import type { Store } from "jotai";
import { vi } from "vitest";

import type { HostRefusal } from "@aceface/engine";
import {
  createTableRules,
  POCKETS,
  publicView,
} from "@aceface/engine/roulette";
import type {
  PlayerAction,
  Pocket,
  SeatNumber,
  ServerRejectReason,
  TableRules,
} from "@aceface/engine/roulette";

import { createLocalTable } from "@/connection/LocalTable";
import { localRoulette } from "@/connection/roulette";
import type { RouletteTypes, ServerMessage } from "@/connection/roulette";
import { fakeConnection } from "@/connection/testing/fakeConnection";
import type { Wallet } from "@/connection/TableConnection";
import { ROULETTE_TABLE } from "@/connection/tablePath";
import { messageTable, SILENT_SPIN } from "@/scene/roulette/timeline/testing";
import { createTimeline } from "@/scene/roulette/timeline/timeline";
import { WHEEL_STOPS_MS } from "@/scene/roulette/timeline/timing";
import { bindRouletteTable } from "@/state/bindRouletteTable";
import { gameAtom } from "@/state/game";
import {
  displayedRouletteViewAtom,
  latestRouletteViewAtom,
  ROULETTE_GAME_ATOMS,
} from "@/state/rouletteAtoms";
import { sendActionAtom } from "@/state/sending";
import { currentTableAtom } from "@/state/table";
import { EMPTY_WALLET } from "@/state/testing/wallet";

export const BET_CENTS = 1000;

/** Lets a local table's messages arrive, which come on a microtask. */
async function delivered(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

/**
 * You at a real local table, with every spin landing where the test says. It
 * needs the fake clock.
 */
export async function rouletteTable(
  startPocket: Pocket = "32",
  rules: Partial<TableRules> = {},
) {
  let pocket = startPocket;
  const connection = createLocalTable({
    ...localRoulette(),
    rules: createTableRules(rules),
    randomInt: () => POCKETS.indexOf(pocket),
  });
  const store = createStore();
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
  });
  const unbind = bindRouletteTable(store, connection, timeline);
  await delivered();

  const table = {
    store,
    connection,
    timeline,
    unbind,
    delivered,
    async betOnRed() {
      store.set(sendActionAtom, { type: "setBets", bets: { red: BET_CENTS } });
      await delivered();
      timeline.advance(performance.now());
    },
    async startSpin(to: Pocket = pocket) {
      pocket = to;
      store.set(sendActionAtom, { type: "ready" });
      await delivered();
      timeline.advance(performance.now());
    },
    /** Lets the scene play for this long. */
    async wait(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      timeline.advance(performance.now());
    },
    /** Plays a whole round with a bet on red. */
    async playRound(to: Pocket) {
      await table.betOnRed();
      await table.startSpin(to);
      await table.wait(WHEEL_STOPS_MS);
    },
  };
  return table;
}

/** Shows a roulette page's store the table's view, with you seated. */
export function sitAtRoulette(store: Store): void {
  store.set(gameAtom, ROULETTE_GAME_ATOMS);
  const { view } = messageTable([1]).snapshot();
  store.set(latestRouletteViewAtom, view);
}

/** Has a page show these as the table's past numbers, newest first. */
export function showPastPockets(
  store: Store,
  pastPockets: ReadonlyArray<Pocket>,
): void {
  const { view } = messageTable([1]).snapshot();
  store.set(displayedRouletteViewAtom, { ...publicView(view), pastPockets });
}

/** Your wallet with no seat anywhere. */
const WALLET: Wallet = {
  ...EMPTY_WALLET,
  balanceCents: 100_000,
};

/** You with no seat at a server's table, where others have these. */
export function watchedRoulette(taken: ReadonlyArray<SeatNumber>) {
  const table = messageTable(taken, undefined, { isWatching: true });
  const { connection, broadcast, report, sendNames, status } =
    fakeConnection<RouletteTypes>();
  const store = createStore();
  store.set(currentTableAtom, ROULETTE_TABLE);
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
  });
  const unbind = bindRouletteTable(store, connection, timeline);

  async function shown() {
    await vi.advanceTimersByTimeAsync(0);
    timeline.advance(performance.now());
    await vi.advanceTimersByTimeAsync(0);
  }
  async function hear(message: ServerMessage) {
    broadcast(message);
    await shown();
  }
  const asked: Array<SeatNumber> = [];
  vi.spyOn(connection, "sit").mockImplementation((seat) => {
    asked.push(seat);
  });
  broadcast(table.snapshot());
  report(WALLET);

  return {
    store,
    table,
    connection,
    timeline,
    unbind,
    hear,
    sendNames,
    status,
    /** The seats asked for, oldest first. */
    asked: () => asked,
    refuse: (reason: ServerRejectReason | HostRefusal) =>
      hear({ kind: "rejected", reason }),
    async report(wallet: Partial<Wallet>) {
      report({ ...WALLET, ...wallet });
      await shown();
    },
    async wait(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await shown();
    },
  };
}

const YOU: SeatNumber = 1;
const OTHER: SeatNumber = 2;

/**
 * You in the first seat of a server's table, with someone else in the second.
 * The table answers what you send only when the test says, or at once from
 * `answerAtOnce` on.
 */
export function sharedRoulette({
  hasScene = true,
}: {
  /** Whether a scene is there to advance the timeline. */
  hasScene?: boolean;
} = {}) {
  const table = messageTable([YOU, OTHER]);
  const { connection, broadcast, report, sendNames, status } =
    fakeConnection<RouletteTypes>();
  const store = createStore();
  const timeline = createTimeline({
    onWake: () => undefined,
    sounds: SILENT_SPIN,
  });
  timeline.setInstant("noScene", !hasScene, performance.now());
  const unbind = bindRouletteTable(store, connection, timeline);
  const sent: Array<{ at: number; action: PlayerAction }> = [];
  const unanswered: Array<PlayerAction> = [];
  let isAnsweringAtOnce = false;

  /** Everything you've done is in, and what's landed shows. */
  async function shown() {
    await vi.advanceTimersByTimeAsync(0);
    if (hasScene) {
      timeline.advance(performance.now());
    }
    await vi.advanceTimersByTimeAsync(0);
  }
  async function hear(...messages: ReadonlyArray<ServerMessage>) {
    for (const message of messages) {
      broadcast(message);
    }
    await shown();
  }
  function nextUnanswered(): PlayerAction {
    const action = unanswered.shift();
    if (action === undefined) {
      throw new Error("The table has answered everything");
    }
    return action;
  }
  vi.spyOn(connection, "send").mockImplementation((_seat, action) => {
    sent.push({ at: performance.now(), action });
    if (isAnsweringAtOnce) {
      broadcast(table.act(YOU, action));
    } else {
      unanswered.push(action);
    }
  });
  broadcast(table.snapshot());

  return {
    store,
    timeline,
    unbind,
    /** What you've sent, oldest first. */
    sent: () => sent.map(({ action }) => action),
    sentAt: () => sent.map(({ at }) => at),
    shown,
    /** The table takes the oldest thing you sent that it hasn't answered. */
    answer: () => hear(table.act(YOU, nextUnanswered())),
    refuse(reason: ServerRejectReason) {
      nextUnanswered();
      return hear({ kind: "rejected", reason });
    },
    answerAtOnce() {
      isAnsweringAtOnce = true;
    },
    otherBets: () =>
      hear(table.act(OTHER, { type: "setBets", bets: { black: BET_CENTS } })),
    /** The window runs out, which spins if anyone has a bet down. */
    lock: () => hear(table.expire()),
    reconnect: () => hear(table.snapshot()),
    report: (wallet: Partial<Wallet>) => report({ ...WALLET, ...wallet }),
    sendNames,
    status,
    /** Lets the scene play for this long. */
    async wait(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      await shown();
    },
  };
}
