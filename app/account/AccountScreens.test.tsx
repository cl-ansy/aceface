import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MARKER_CENTS, viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import AccountScreens from "@/account/AccountScreens";
import { SignIn } from "@/account/SignIn";
import { Dialog } from "@/components/ui/Dialog";
import type { AccountLink } from "@/session/accountLink";
import {
  accountAtom,
  accountLinkAtom,
  sentLinkAtom,
} from "@/state/accountAtoms";
import { tableViewAtom, walletAtom } from "@/state/blackjackAtoms";
import { sitAtRoulette } from "@/state/testing/rouletteTable";

import { durationText, LINK_SECONDS } from "../../apiContract.ts";
import type { LinkPurpose } from "../../apiContract.ts";

const SEAT = 3;
const EMAIL = "ada@example.com";
const GUEST = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const SAVED = {
  id: "player-1",
  email: EMAIL,
  name: "Guest 1234",
  canPickName: true,
};
const NAMED = { ...SAVED, name: "ada lovelace", canPickName: false };
const SIGN_OUT_BUTTON = /<button[^>]*>Sign out<\/button>/;
const RESET_LINK: AccountLink = {
  purpose: "reset",
  token: "abc",
  email: EMAIL,
  playerId: "player-1",
};
const SAVE_LINK: AccountLink = {
  ...RESET_LINK,
  purpose: "save",
  playerId: "guest-1",
};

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
  isAtRoulette = false,
  sentPurpose = null,
  debtCents = 0,
}: {
  account?: typeof GUEST | typeof SAVED | null;
  link?: AccountLink | null;
  isSeated?: boolean;
  /** Seated at a roulette table. */
  isAtRoulette?: boolean;
  sentPurpose?: LinkPurpose | null;
  debtCents?: number;
}): string {
  const store = createStore();
  store.set(accountAtom, account);
  store.set(accountLinkAtom, link);
  store.set(walletAtom, {
    balanceCents: 0,
    debtCents,
    isBankruptToday: false,
    tableId: null,
  });
  if (sentPurpose !== null) {
    store.set(sentLinkAtom, { purpose: sentPurpose, email: EMAIL });
  }
  if (isSeated) {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));
  }
  if (isAtRoulette) {
    sitAtRoulette(store);
  }
  return markup(<AccountScreens />, store);
}

function textOf(screen: string): string {
  return screen.replaceAll(/<[^>]*>/g, "");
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

  it("says that saving it clears a debt", () => {
    expect(opened({ account: GUEST, debtCents: MARKER_CENTS })).toContain(
      "clears your debt",
    );
  });

  it("doesn't mention a debt there isn't", () => {
    expect(opened({ account: GUEST })).not.toContain("debt");
  });

  it("asks only for an email", () => {
    expect(fields(opened({ account: GUEST }))).toEqual(["email username"]);
  });

  it("says which inbox to check once a link is sent", () => {
    const screen = opened({ account: GUEST, sentPurpose: "save" });

    expect(screen).toContain(EMAIL);
    expect(screen).toContain("Send again");
    expect(screen).toContain("Use a different email");
  });

  it("says how long a sent link works", () => {
    const screen = opened({ account: GUEST, sentPurpose: "save" });

    expect(screen).toContain("works for an hour");
    expect(screen).toContain(`works for ${durationText(LINK_SECONDS)}`);
  });

  it("doesn't speak of a reset once a link is sent", () => {
    expect(opened({ account: GUEST, sentPurpose: "save" })).not.toContain(
      "reset",
    );
  });

  it("offers a way to sign in instead", () => {
    expect(opened({ account: GUEST })).toContain(
      "Already have an account? Sign in",
    );
  });

  it("can't pick a name", () => {
    expect(opened({ account: GUEST })).not.toContain("Pick a name");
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

  it("is told what a sent link is for", () => {
    expect(textOf(opened({ sentPurpose: "reset" }))).toContain(
      `You asked to reset your password. We emailed ${EMAIL}. The link works for an hour.`,
    );
  });

  it("has no guest to warn about", () => {
    expect(opened({})).not.toContain("guest");
  });
});

describe("a saved account", () => {
  it("says which email", () => {
    expect(opened({ account: SAVED })).toContain(EMAIL);
  });

  it("says who you play as", () => {
    expect(textOf(opened({ account: NAMED }))).toContain(
      `You play as ${NAMED.name}.`,
    );
  });

  it("can pick a name", () => {
    expect(opened({ account: SAVED })).toContain("Pick a name");
  });

  it("can't pick a second name", () => {
    expect(opened({ account: NAMED })).not.toContain("Pick a name");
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
});

describe("a seat at a roulette table", () => {
  it("keeps a saved player from signing out", () => {
    const screen = opened({ account: SAVED, isAtRoulette: true });

    expect(SIGN_OUT_BUTTON.exec(screen)?.[0]).toContain('disabled=""');
  });

  it("holds up another account's link for a guest", () => {
    const screen = opened({
      account: GUEST,
      link: RESET_LINK,
      isAtRoulette: true,
    });

    expect(fields(screen)).toEqual([]);
  });

  it("keeps a guest from signing in", () => {
    const store = createStore();
    store.set(accountAtom, GUEST);
    sitAtRoulette(store);

    const screen = markup(
      <SignIn
        withToken={() => Promise.resolve("noAnswer")}
        onForgot={() => {}}
      />,
      store,
    );

    expect(textOf(screen)).toContain("Leave your seat to sign in.");
  });
});

describe("a link to reset a password", () => {
  it("shows whose it is, out of the way of the password", () => {
    expect(opened({ link: RESET_LINK })).toMatch(
      new RegExp(`<input[^>]*tabindex="-1"[^>]*value="${RESET_LINK.email}"`),
    );
  });

  it("asks for a new one", () => {
    expect(fields(opened({ link: RESET_LINK }))).toEqual([
      "email username",
      "password new-password",
    ]);
  });

  it("warns a guest, who would lose their credits", () => {
    expect(opened({ account: GUEST, link: RESET_LINK })).toContain(
      "lose the credits",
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

describe("a link to save an account", () => {
  it("asks for a password, from the guest's seat too", () => {
    const screen = opened({ account: GUEST, link: SAVE_LINK, isSeated: true });

    expect(fields(screen)).toEqual(["email username", "password new-password"]);
  });

  it("says it clears the guest's debt", () => {
    const screen = opened({
      account: GUEST,
      link: SAVE_LINK,
      debtCents: MARKER_CENTS,
    });

    expect(screen).toContain("clears your debt");
  });

  it("doesn't speak of another guest's debt", () => {
    const screen = opened({
      account: { ...GUEST, id: "guest-2" },
      link: SAVE_LINK,
      debtCents: MARKER_CENTS,
    });

    expect(screen).not.toContain("debt");
  });

  it("has no warning for the guest it saves", () => {
    expect(opened({ account: GUEST, link: SAVE_LINK })).not.toContain(
      "lose the credits",
    );
  });

  it("says it signs the guest out everywhere else", () => {
    expect(opened({ link: SAVE_LINK })).toContain(
      "signs you out everywhere else",
    );
  });

  it("warns another guest, who would lose their credits", () => {
    const screen = opened({
      account: { ...GUEST, id: "guest-2" },
      link: SAVE_LINK,
    });

    expect(screen).toContain("lose the credits");
  });
});
