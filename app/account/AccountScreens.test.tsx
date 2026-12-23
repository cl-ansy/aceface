import type { ReactNode } from "react";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { EmailSteps, SignedIn } from "@/account/AccountScreens";
import { Dialog } from "@/components/ui/Dialog";
import { accountAtom } from "@/state/accountAtoms";
import { tableViewAtom } from "@/state/blackjackAtoms";

const SEAT = 3;
const EMAIL = "ada@example.com";
const SIGN_OUT_BUTTON = /<button[^>]*>Sign out<\/button>/;

function markup(screen: ReactNode, store: Store = createStore()): string {
  return renderToStaticMarkup(
    <Provider store={store}>
      <Dialog open>{screen}</Dialog>
    </Provider>,
  );
}

function guestStore(): Store {
  const store = createStore();
  store.set(accountAtom, { id: "guest-1", email: null });
  return store;
}

function seatedStore(): Store {
  const store = createStore();
  store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));
  return store;
}

describe("a guest's account", () => {
  const screen = markup(<EmailSteps onAdded={() => undefined} />, guestStore());

  it("opens on adding an email", () => {
    expect(screen).toContain("Save your account");
  });

  it("offers a way to sign in instead", () => {
    expect(screen).toContain("Already have an account? Sign in");
  });

  it("never offers to sign out", () => {
    expect(screen).not.toContain("Sign out");
  });

  it("asks a phone for its email keyboard", () => {
    expect(screen).toMatch(/<input[^>]*inputMode="email"/);
  });
});

describe("a signed-out player", () => {
  const screen = markup(<EmailSteps onAdded={() => undefined} />);

  it("can sign in", () => {
    expect(screen).toContain("Use the email you added");
  });

  it("has no guest to warn about", () => {
    expect(screen).not.toContain("guest");
  });
});

describe("an account with an email", () => {
  const screen = <SignedIn email={EMAIL} isNew={false} />;

  it("says which email", () => {
    expect(markup(screen)).toContain(EMAIL);
  });

  it("can sign out", () => {
    expect(SIGN_OUT_BUTTON.exec(markup(screen))?.[0]).not.toContain(
      'disabled=""',
    );
  });

  it("can't sign out from a seat", () => {
    expect(SIGN_OUT_BUTTON.exec(markup(screen, seatedStore()))?.[0]).toContain(
      'disabled=""',
    );
  });

  it("says to leave the seat first", () => {
    expect(markup(screen, seatedStore())).toContain("Leave your seat");
  });
});
