import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Hand } from "@aceface/engine/blackjack";

import { tableAt } from "@/connection/tablePath";
import { BALL_LANDS_MS } from "@/scene/roulette/timeline/timing";
import {
  ANSWER_TIMEOUT_MS,
  tableSwitchAtom,
  SWITCH_TIMEOUT_MS,
  switchTableAtom,
  moneyElsewhereAtom,
  switchObstacleAtom,
  canSwitchTableAtom,
  currentTableAtom,
  isBrokeAtom,
  openSeatsAtom,
  rejectionAtom,
  repayableCentsAtom,
} from "@/state/blackjackAtoms";
import { sharedRoulette, watchedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  bet,
  DEBT_CENTS,
  fakeClock,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  STEP_MS,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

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

  it("goes to main at its own address", () => {
    const { store } = sharedTable({ seats: [1], you: null });

    store.set(switchTableAtom, "main");

    expect(assign).toHaveBeenCalledWith("/t/blackjack");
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

    expect(store.get(switchObstacleAtom)).toBe("handInTheWay");
  });

  it("says the ball is rolling while others wait for it", async () => {
    const { store, otherBets, lock } = sharedRoulette();
    await otherBets();

    await lock();

    expect([
      store.get(switchObstacleAtom),
      store.get(canSwitchTableAtom),
    ]).toEqual(["ballRolling", false]);
  });

  it("has nothing in the way once the ball lands", async () => {
    const { store, otherBets, lock, wait } = sharedRoulette();
    await otherBets();
    await lock();

    await wait(BALL_LANDS_MS);

    expect([
      store.get(switchObstacleAtom),
      store.get(canSwitchTableAtom),
    ]).toEqual([null, true]);
  });

  it("has no ball in the way of a player with no seat", async () => {
    const { store, hear, table } = watchedRoulette([2]);
    await hear(table.act(2, { type: "setBets", bets: { red: 1000 } }));

    await hear(table.expire());

    expect(store.get(switchObstacleAtom)).toBeNull();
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

  it.each(["/", "/t/blackjack"])(
    "isn't elsewhere at %s when main has it",
    (path) => {
      const { store, report } = sharedTable({ seats: [1], you: null });
      store.set(currentTableAtom, tableAt(path));

      report(0, { tableId: "main" });

      expect(store.get(moneyElsewhereAtom)).toBeNull();
    },
  );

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
