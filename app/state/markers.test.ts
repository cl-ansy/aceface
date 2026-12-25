import { describe, expect, it, vi } from "vitest";

import { MARKER_CENTS } from "@aceface/engine/blackjack";

import { SessionEndedError } from "@/connection/TableConnection";
import {
  ANSWER_TIMEOUT_MS,
  balanceCentsAtom,
  canBetAtom,
  canSendAtom,
  canTakeMarkerAtom,
  isBrokeAtom,
  REJECTION_MS,
  rejectionAtom,
  takeMarkerAtom,
} from "@/state/blackjackAtoms";
import { markerKeyAtom } from "@/state/sending";
import {
  BALANCE_CENTS,
  bet,
  fakeClock,
  flushMicrotasks,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  SIXTEEN_AND_EIGHTEEN,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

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

/** The key each press sent, in order. */
function keysSent({ connection }: ReturnType<typeof sharedTable>) {
  return vi.mocked(connection.takeMarker).mock.calls.map(([key]) => key);
}

/** Your marker's credits reach your wallet, and you lose them. */
function comeAndGo({ report }: ReturnType<typeof sharedTable>): void {
  report(MARKER_CENTS, { debtCents: MARKER_CENTS });
  report(0, { debtCents: MARKER_CENTS });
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

describe("a marker's key", () => {
  it("is sent again when nothing has come", () => {
    const table = askedWithNoSeat(NO_ANSWER);
    table.wait(ANSWER_TIMEOUT_MS);

    table.store.set(takeMarkerAtom);

    const [first, second] = keysSent(table);
    expect(second).toBe(first);
  });

  it.each([
    { after: "a failure", error: new Error("No answer") },
    { after: "the session's end", error: new SessionEndedError() },
  ])("is sent again after $after", async ({ error }) => {
    const table = askedWithNoSeat(Promise.reject(error));
    await flushMicrotasks();

    table.store.set(takeMarkerAtom);

    const [first, second] = keysSent(table);
    expect(second).toBe(first);
  });

  it("is new after a no", async () => {
    const table = askedWithNoSeat(Promise.resolve(false));
    await flushMicrotasks();

    table.store.set(takeMarkerAtom);

    expect(new Set(keysSent(table)).size).toBe(2);
  });

  it("is new after a yes whose credits never came", async () => {
    const table = askedWithNoSeat(Promise.resolve(true));
    await flushMicrotasks();
    table.wait(ANSWER_TIMEOUT_MS);

    table.store.set(takeMarkerAtom);

    expect(new Set(keysSent(table)).size).toBe(2);
  });

  it("is new once the credits have come and gone", () => {
    const table = askedWithNoSeat(NO_ANSWER);
    comeAndGo(table);

    table.store.set(takeMarkerAtom);

    expect(new Set(keysSent(table)).size).toBe(2);
  });

  it("outlasts the late answer of an earlier marker", async () => {
    const answer = Promise.withResolvers<boolean>();
    const table = askedWithNoSeat(answer.promise);
    comeAndGo(table);
    vi.mocked(table.connection.takeMarker).mockReturnValue(NO_ANSWER);
    table.store.set(takeMarkerAtom);
    answer.resolve(true);
    await flushMicrotasks();
    table.wait(ANSWER_TIMEOUT_MS);

    table.store.set(takeMarkerAtom);

    const [, second, ...later] = keysSent(table);
    expect(later).toEqual([second]);
  });

  it("goes with its connection", () => {
    const { store, unbind } = askedWithNoSeat(NO_ANSWER);

    unbind();

    expect(store.get(markerKeyAtom)).toBeNull();
  });
});
