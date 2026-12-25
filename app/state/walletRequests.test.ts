import type { Store } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionEndedError } from "@/connection/TableConnection";
import {
  requestBankruptcy,
  requestRepayment,
  RETRY_WAITS_MS,
} from "@/session/walletRequests";
import {
  ANSWER_TIMEOUT_MS,
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  bankruptcyStatusAtom,
  canSendAtom,
  debtCentsAtom,
  debtDialogAtom,
  declareBankruptcyAtom,
  payDebtAtom,
  repayableCentsAtom,
  repaymentAtom,
} from "@/state/blackjackAtoms";
import {
  BALANCE_CENTS,
  bet,
  BET_CENTS,
  DEBT_CENTS,
  fakeClock,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

fakeClock();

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
