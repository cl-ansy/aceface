// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import RepaymentForm from "@/scene/common/panels/RepaymentForm";
import { repaymentAtom } from "@/state/blackjackAtoms";
import type { Repayment } from "@/state/blackjackAtoms";
import { fakeClock, sharedTable } from "@/state/testing/sharedTable";

const REPAYABLE_CENTS = 100_000;
const ASKED_CENTS = 45_000;

function form(status?: Repayment["status"]): string {
  const store = createStore();
  if (status !== undefined) {
    store.set(repaymentAtom, {
      amountCents: ASKED_CENTS,
      key: "5e0c1f0a-8f0e-4b52-9d0f-6f3f0c8f2a11",
      debtCents: REPAYABLE_CENTS,
      status,
    });
  }
  return renderToStaticMarkup(
    <Provider store={store}>
      <RepaymentForm repayableCents={REPAYABLE_CENTS} />
    </Provider>,
  );
}

describe("RepaymentForm", () => {
  it("starts from the most you can pay", () => {
    expect(form()).toContain('value="1000"');
  });

  it("says when there's been no answer", () => {
    expect(form("unanswered")).toContain("No answer yet. Try again.");
  });

  it("keeps the amount you asked for while there's no answer", () => {
    expect(form("unanswered")).toContain('value="450"');
  });

  it("says when the session has ended", () => {
    expect(form("sessionEnded")).toContain(
      "Your session has ended. Refresh the page.",
    );
  });

  it.each(["sent", "unanswered", "sessionEnded"] as const)(
    "locks the amount while it's %s",
    (status) => {
      expect(form(status)).toContain("readOnly");
    },
  );

  it("lets you change it after a no", () => {
    expect(form("refused")).not.toContain("readOnly");
  });

  it("says when it was refused", () => {
    expect(form("refused")).toContain("didn’t go through");
  });
});

describe("RepaymentForm's key", () => {
  fakeClock();
  afterEach(cleanup);

  /** The form of a player who owes what they have, whose repayments get this answer. */
  function owing(answer: Promise<boolean>) {
    const { store, connection, report } = sharedTable({ seats: [], you: null });
    report(REPAYABLE_CENTS, { debtCents: REPAYABLE_CENTS });
    const repayDebt = vi.spyOn(connection, "repayDebt").mockReturnValue(answer);
    render(
      <Provider store={store}>
        <RepaymentForm repayableCents={REPAYABLE_CENTS} />
      </Provider>,
    );
    return repayDebt;
  }

  function type(credits: string): void {
    fireEvent.change(
      screen.getByRole("textbox", { name: "Credits to pay back" }),
      { target: { value: credits } },
    );
  }

  /** Presses the key and lets the form check what's typed and hear the answer. */
  async function press(name: string): Promise<void> {
    fireEvent.click(screen.getByRole("button", { name }));
    await act(() => vi.advanceTimersByTimeAsync(0));
  }

  it("pays back the credits you type", async () => {
    const repayDebt = owing(Promise.resolve(true));
    type("450");

    await press("Pay back");

    expect(repayDebt).toHaveBeenCalledExactlyOnceWith(
      ASKED_CENTS,
      expect.any(String),
    );
  });

  it("pays back nothing over the most you can", async () => {
    const repayDebt = owing(Promise.resolve(true));
    type("1001");

    await press("Pay back");

    expect(screen.getByRole("alert").textContent).toBe(
      "You can pay back up to 1,000 credits",
    );
    expect(repayDebt).not.toHaveBeenCalled();
  });

  it("tries the same amount and key again when there was no answer", async () => {
    const repayDebt = owing(Promise.reject(new Error("No answer")));
    type("450");
    await press("Pay back");

    await press("Try again");

    const [first, second] = repayDebt.mock.calls;
    expect(first?.[0]).toBe(ASKED_CENTS);
    expect(second).toEqual(first);
  });
});
