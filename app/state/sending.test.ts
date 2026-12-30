import { describe, expect, it } from "vitest";

import { RESULTS_HOLD_MS } from "@/scene/common/timeline/resultsHold";
import {
  ANSWER_TIMEOUT_MS,
  announcementAtom,
  balanceCentsAtom,
  canBetAtom,
  legalActionsAtom,
  openSeatsAtom,
  placingBetAtom,
  rejectionAtom,
  seatStatsAtom,
  sendIntentAtom,
  sentMessageAtom,
  tableStatsAtom,
  displayedViewAtom,
  yourHandSeatsAtom,
} from "@/state/blackjackAtoms";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  ELEVEN_AND_EIGHTEEN,
  fakeClock,
  HALFWAY_MS,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
  yourTurn,
} from "@/state/testing/sharedTable";

fakeClock();

// Long enough for a stand to land, and for no answer to be given up on.
const TURN_STARTED_MS = ANSWER_TIMEOUT_MS - 1000;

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
