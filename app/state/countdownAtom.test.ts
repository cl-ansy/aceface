import { describe, expect, it } from "vitest";

import { DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";

import {
  countdownAtom,
  legalActionsAtom,
  secondsLeftAtom,
  TIME_WARNING_SECONDS,
  timeWarningAtom,
} from "@/state/blackjackAtoms";
import {
  bet,
  ELEVEN_AND_EIGHTEEN,
  fakeClock,
  HALFWAY_MS,
  LANDED_SOON_MS,
  sharedTable,
  STEP_MS,
  YOU,
  yourTurn,
} from "@/state/testing/sharedTable";

fakeClock();

/** How long your turn's countdown is when it starts. */
const TURN_SECONDS = DEFAULT_TABLE_RULES.turnTimeoutMs / 1000;
const BETTING_SECONDS = DEFAULT_TABLE_RULES.bettingWindowMs / 1000;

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
