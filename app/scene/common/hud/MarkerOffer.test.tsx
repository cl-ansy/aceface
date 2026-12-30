// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { MarkerOffer } from "@/scene/common/hud/MarkerOffer";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { accountAtom, accountDialogAtom } from "@/state/accountAtoms";
import { tableViewAtom, walletAtom } from "@/state/blackjackAtoms";
import { EMPTY_WALLET } from "@/state/testing/wallet";

const BANKRUPTCY: SideAction = {
  label: "Bankruptcy",
  disabled: false,
  onClick: () => undefined,
};

function offer({
  disabled = false,
  sideActions = [] as ReadonlyArray<SideAction>,
} = {}): string {
  return renderToStaticMarkup(
    <MarkerOffer
      disabled={disabled}
      sideActions={sideActions}
      onTake={() => undefined}
    />,
  );
}

function markerButton({ disabled = false } = {}): string {
  const markup = offer({ disabled });
  const button = markup.match(/<button[^>]*>.*?<\/button>/s);
  if (button === null) {
    throw new Error("No button in the markup");
  }
  return button[0];
}

describe("MarkerOffer", () => {
  it("gives its button the M key", () => {
    expect(markerButton()).toContain('aria-keyshortcuts="M"');
  });

  it("can be off while the table can't hear you", () => {
    expect(markerButton({ disabled: true })).toContain('disabled=""');
  });

  it("puts bankruptcy before the marker on a phone", () => {
    expect(offer({ sideActions: [BANKRUPTCY] })).toMatch(
      /Bankruptcy<\/button>.*Take marker/s,
    );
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
  } = {}) {
    const store = createStore();
    store.set(accountAtom, {
      id: "guest-1",
      email,
      name: "Guest 4821",
      canPickName: false,
    });
    store.set(walletAtom, {
      ...EMPTY_WALLET,
      balanceCents: 0,
      debtCents,
    });
    if (isSeated) {
      store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));
    }
    const { container } = render(
      <Provider store={store}>
        <MarkerOffer
          disabled={disabled}
          sideActions={sideActions}
          onTake={() => undefined}
        />
      </Provider>,
    );
    return { store, container };
  }

  it.each([
    ["with no debt", {}, "Create an account to get back to 1,000 credits."],
    [
      "with a debt",
      { debtCents: DEBT_CENTS },
      "Create an account to get back to 1,000 credits.",
    ],
    [
      "in a seat",
      { isSeated: true },
      "Create an account to get back to 1,000 credits once you leave.",
    ],
    [
      "in a seat with a debt",
      { debtCents: DEBT_CENTS, isSeated: true },
      "Create an account to get back to 1,000 credits once you leave.",
    ],
  ])("says what saving the account does %s", (_name, options, text) => {
    const { container } = guestOffer(options);

    expect(container.querySelector("p")?.textContent).toBe(text);
  });

  it("opens the account from its key, even while the table can't hear you", async () => {
    const { store } = guestOffer({ disabled: true });

    await userEvent.click(
      screen.getByRole("button", { name: "Create account" }),
    );

    expect(store.get(accountDialogAtom)).toBe(true);
  });

  it("keeps the marker's M key", () => {
    guestOffer();

    expect(
      screen
        .getByRole("button", { name: "Take marker" })
        .getAttribute("aria-keyshortcuts"),
    ).toBe("M");
  });

  it("turns the marker off while the table can't hear you", () => {
    guestOffer({ disabled: true });

    expect(screen.getByRole("button", { name: "Take marker" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("puts saving last, where the main key is, after bankruptcy and the marker", () => {
    guestOffer({ debtCents: DEBT_CENTS, sideActions: [BANKRUPTCY] });

    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Bankruptcy", "Take markerM", "Create account"]);
  });

  it("has only the marker's key for a saved player", () => {
    const { container } = guestOffer({ email: "ada@example.com" });

    expect(container.textContent).toBe("Take markerM");
  });
});
