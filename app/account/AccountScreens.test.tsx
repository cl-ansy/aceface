import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import AccountScreens from "@/account/AccountScreens";
import { Dialog } from "@/components/ui/Dialog";
import type { AccountLink } from "@/session/accountLink";
import { accountAtom, accountLinkAtom } from "@/state/accountAtoms";
import { tableViewAtom } from "@/state/blackjackAtoms";

const SEAT = 3;
const EMAIL = "ada@example.com";
const GUEST = { id: "guest-1", email: null, isEmailConfirmed: false };
const SAVED = { id: "player-1", email: EMAIL, isEmailConfirmed: true };
const SIGN_OUT_BUTTON = /<button[^>]*>Sign out<\/button>/;
const RESET_LINK: AccountLink = { kind: "reset", token: "abc", email: EMAIL };

function markup(screen: ReactNode, store: Store): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <Dialog open>{screen}</Dialog>
    </Provider>,
  );
}

/** What the dialog opens on. */
function opened({
  account = null,
  link = null,
  isSeated = false,
}: {
  account?: typeof GUEST | typeof SAVED | null;
  link?: AccountLink | null;
  isSeated?: boolean;
}): string {
  const store = createStore();
  store.set(accountAtom, account);
  store.set(accountLinkAtom, link);
  if (isSeated) {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));
  }
  return markup(<AccountScreens />, store);
}

/** Each field's type and autocomplete, in order. */
function fields(screen: string): ReadonlyArray<string> {
  return (screen.match(/<input[^>]*>/g) ?? []).map((input) =>
    ["type", "autoComplete"]
      .map((name) => new RegExp(`${name}="([^"]*)"`, "i").exec(input)?.[1])
      .join(" "),
  );
}

describe("a guest's account", () => {
  it("opens on saving it, from a seat too", () => {
    expect(opened({ account: GUEST, isSeated: true })).toContain(
      "Save your account",
    );
  });

  it("asks for an email and a new password", () => {
    expect(fields(opened({ account: GUEST }))).toEqual([
      "email username",
      "password new-password",
    ]);
  });

  it("offers a way to sign in instead", () => {
    expect(opened({ account: GUEST })).toContain(
      "Already have an account? Sign in",
    );
  });

  it("never offers to sign out", () => {
    expect(opened({ account: GUEST })).not.toContain("Sign out");
  });

  it("asks a phone for its email keyboard", () => {
    expect(opened({ account: GUEST })).toMatch(/<input[^>]*inputMode="email"/);
  });
});

describe("a signed-out player", () => {
  it("is asked for the password they have", () => {
    expect(fields(opened({}))).toEqual([
      "email username",
      "password current-password",
    ]);
  });

  it("can ask for a new one", () => {
    expect(opened({})).toContain("Forgot your password?");
  });

  it("has no guest to warn about", () => {
    expect(opened({})).not.toContain("guest");
  });
});

describe("a saved account", () => {
  it("says which email", () => {
    expect(opened({ account: SAVED })).toContain(EMAIL);
  });

  it("can sign out", () => {
    expect(SIGN_OUT_BUTTON.exec(opened({ account: SAVED }))?.[0]).not.toContain(
      'disabled=""',
    );
  });

  it("can't sign out from a seat", () => {
    const screen = opened({ account: SAVED, isSeated: true });

    expect(SIGN_OUT_BUTTON.exec(screen)?.[0]).toContain('disabled=""');
  });

  it("says to leave the seat first", () => {
    expect(opened({ account: SAVED, isSeated: true })).toContain(
      "Leave your seat",
    );
  });

  it("can fix or confirm an email that isn't confirmed", () => {
    const screen = opened({ account: { ...SAVED, isEmailConfirmed: false } });

    expect(screen).toContain("Send again");
    expect(screen).toContain("Wrong email?");
  });

  it("says nothing of a confirmed email", () => {
    expect(opened({ account: SAVED })).not.toContain("confirm");
  });
});

describe("a link to reset a password", () => {
  it("asks for a new one, with the email for a password manager", () => {
    expect(fields(opened({ link: RESET_LINK }))).toEqual([
      "text username",
      "password new-password",
    ]);
  });

  it("warns a guest, who would lose their credits", () => {
    expect(opened({ account: GUEST, link: RESET_LINK })).toContain(
      "won’t come with you",
    );
  });

  it("waits for a guest to leave their seat", () => {
    const screen = opened({
      account: GUEST,
      link: RESET_LINK,
      isSeated: true,
    });

    expect(fields(screen)).toEqual([]);
  });

  it("works from the seat of a saved account", () => {
    const screen = opened({
      account: SAVED,
      link: RESET_LINK,
      isSeated: true,
    });

    expect(fields(screen)).toHaveLength(2);
  });
});

it("a link to confirm an email waits for a click", () => {
  const screen = opened({ link: { kind: "confirm", token: "abc" } });

  expect(screen).toMatch(/<button[^>]*>Confirm email<\/button>/);
});
