import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import RepaymentForm from "@/scene/blackjack/panels/RepaymentForm";
import { repaymentAtom } from "@/state/blackjackAtoms";
import type { Repayment } from "@/state/blackjackAtoms";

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
