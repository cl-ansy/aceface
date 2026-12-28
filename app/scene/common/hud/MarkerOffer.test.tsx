// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { MarkerOffer } from "@/scene/common/hud/MarkerOffer";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { tableViewAtom, walletAtom } from "@/state/blackjackAtoms";
import type { BankruptcyOffer } from "@/state/blackjackAtoms";

const BANKRUPTCY: SideAction = {
  label: "Bankruptcy",
  disabled: false,
  onClick: () => undefined,
};

function offer(
  bankruptcy: BankruptcyOffer,
  { disabled = false, sideActions = [] as ReadonlyArray<SideAction> } = {},
): string {
  return renderToStaticMarkup(
    <MarkerOffer
      disabled={disabled}
      bankruptcy={bankruptcy}
      sideActions={sideActions}
      onTake={() => undefined}
    />,
  );
}

function markerButton({ disabled = false } = {}): string {
  const markup = offer("none", { disabled });
  const button = markup.match(/<button[^>]*>.*?<\/button>/s);
  if (button === null) {
    throw new Error("No button in the markup");
  }
  return button[0];
}

describe("MarkerOffer", () => {
  it("says how much the marker lends", () => {
    expect(offer("none")).toContain("a loan of 1,000 credits");
  });

  it("gives its button the M key", () => {
    expect(markerButton()).toContain('aria-keyshortcuts="M"');
  });

  it("can be off while the table can't hear you", () => {
    expect(markerButton({ disabled: true })).toContain('disabled=""');
  });

  it("puts bankruptcy before the marker on a phone", () => {
    expect(offer("open", { sideActions: [BANKRUPTCY] })).toMatch(
      /Bankruptcy<\/button>.*Take a marker/s,
    );
  });

  it("says to leave your seat for bankruptcy", () => {
    expect(offer("afterLeaving")).toContain(
      "declare bankruptcy, leave your seat",
    );
  });

  it("doesn't mention bankruptcy when you can't declare it", () => {
    expect(offer("none").toLowerCase()).not.toContain("bankruptcy");
  });
});

describe("MarkerOffer for a guest", () => {
  const SEAT = 3;
  const DEBT_CENTS = 100_000;

  afterEach(cleanup);

  function guestOffer({
    debtCents = 0,
    isSeated = false,
    email = null as string | null,
    disabled = false,
    sideActions = [] as ReadonlyArray<SideAction>,
  } = {}): Store {
    const store = createStore();
    store.set(accountAtom, {
      id: "guest-1",
      email,
      name: "Guest 4821",
      canPickName: false,
    });
    store.set(walletAtom, {
      balanceCents: 0,
      debtCents,
      isBankruptToday: false,
      tableId: null,
    });
    if (isSeated) {
      store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));
    }
    render(
      <Provider store={store}>
        <MarkerOffer
          disabled={disabled}
          bankruptcy={isSeated && debtCents > 0 ? "afterLeaving" : "none"}
          sideActions={sideActions}
          onTake={() => undefined}
        />
      </Provider>,
    );
    return store;
  }

  it.each([
    ["with no debt", {}, "Create an account to get back to 1,000 credits."],
    [
      "with a debt",
      { debtCents: DEBT_CENTS },
      "Create an account to clear your debt and get back to 1,000 credits.",
    ],
    [
      "in a seat",
      { isSeated: true },
      "Create an account to get back to 1,000 credits once you leave.",
    ],
    [
      "in a seat with a debt",
      {
        debtCents: DEBT_CENTS,
        isSeated: true,
      },
      "Create an account to clear your debt, then leave to reach 1,000 credits.",
    ],
  ])("says what saving the account does %s", (_name, options, text) => {
    guestOffer(options);

    expect(screen.getByText(/^Create an account/).textContent).toBe(
      `${text} Or take a marker for a loan of 1,000.`,
    );
  });

  it("opens the account from its key, even while the table can't hear you", async () => {
    const store = guestOffer({ disabled: true });

    await userEvent.click(
      screen.getByRole("button", { name: "Create account" }),
    );

    expect(store.get(accountDialogAtom)).toBe(true);
  });

  it("keeps the marker's M key", () => {
    guestOffer();

    expect(
      screen
        .getByRole("button", { name: "Take a marker" })
        .getAttribute("aria-keyshortcuts"),
    ).toBe("M");
  });

  it("turns the marker off while the table can't hear you", () => {
    guestOffer({ disabled: true });

    expect(
      screen.getByRole("button", { name: "Take a marker" }),
    ).toHaveProperty("disabled", true);
  });

  it("puts saving last, where the main key is, after bankruptcy and the marker", () => {
    guestOffer({ debtCents: DEBT_CENTS, sideActions: [BANKRUPTCY] });

    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Bankruptcy", "Take a markerM", "Create account"]);
  });

  it("says nothing of it to a saved player", () => {
    guestOffer({ email: "ada@example.com" });

    expect(document.body.textContent).not.toMatch(/create/i);
  });
});
