import { createStore } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, TableView } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { blockLocalStorage, stubLocalStorage } from "@/lib/testing/fakeStorage";
import { announceAccountChange, hasEmailAccount } from "@/session/account";
import type { Account } from "@/session/account";
import {
  accountAtom,
  accountDialogAtom,
  bindAccountChanges,
  checkAccountAtom,
  dismissSavePromptAtom,
  emailSavedAtom,
  followAccountAtom,
  bindAccountLinks,
  accountLinkAtom,
  playAsGuestAtom,
  resetPasswordAtom,
  SAVE_PROMPT_ROUNDS,
  savePromptAtom,
  signInAtom,
  signOutAtom,
} from "@/state/accountAtoms";
import {
  connectionStatusAtom,
  displayedViewAtom,
  seatStatsAtom,
  stoppedStatusAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";

const GUEST: Account = { id: "guest-1", email: null, isEmailConfirmed: false };
const PLAYER: Account = {
  id: "player-1",
  email: "ada@example.com",
  isEmailConfirmed: false,
};
const SEAT = 3;
const BET_CENTS = 1000;
const SIXTEEN_V_SEVEN: Hand = ["ST", "D7", "H6", "C8"];

const BETWEEN_ROUNDS = viewFor(seatedTable([SEAT]), [SEAT]);
const IN_ROUND = viewFor(
  applied(seatedTable([SEAT], { shoeTop: SIXTEEN_V_SEVEN }), {
    type: "bet",
    seat: SEAT,
    amountCents: BET_CENTS,
  }).state,
  [SEAT],
);

const reload = vi.fn<() => void>();
let store: Store;

beforeEach(() => {
  stubLocalStorage();
  reload.mockReset();
  vi.stubGlobal("location", { reload });
  store = createStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function serverSays(account: Account | null): void {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      account === null
        ? new Response(null, { status: 401 })
        : Response.json({ user: account }),
    ),
  );
}

describe("following who you are", () => {
  it("takes the first account the server says", () => {
    store.set(followAccountAtom, GUEST);

    expect(store.get(accountAtom)).toEqual(GUEST);
  });

  it("takes an email saved to the same account", () => {
    store.set(followAccountAtom, GUEST);

    store.set(followAccountAtom, { ...GUEST, email: "ada@example.com" });

    expect(store.get(accountAtom)?.email).toBe("ada@example.com");
  });

  it("doesn't start again for the same account", () => {
    store.set(followAccountAtom, GUEST);

    store.set(followAccountAtom, { ...GUEST, email: "ada@example.com" });

    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["another account", PLAYER],
    ["nobody", null],
  ])("starts the page again for %s", (_name, next) => {
    store.set(followAccountAtom, GUEST);

    store.set(followAccountAtom, next);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't start a signed-out page again and again", () => {
    store.set(followAccountAtom, null);
    store.set(followAccountAtom, null);

    expect(reload).not.toHaveBeenCalled();
  });
});

describe("a change in another tab", () => {
  it("starts this one again when it signed in to another account", async () => {
    store.set(accountAtom, GUEST);
    serverSays(PLAYER);

    await store.set(checkAccountAtom);

    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["signed in", PLAYER],
    ["went on as a guest", GUEST],
  ])("starts a signed-out tab again when it %s", async (_name, account) => {
    store.set(stoppedStatusAtom, "signedOut");
    serverSays(account);

    await store.set(checkAccountAtom);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves a tab that's still connecting to it", async () => {
    serverSays(GUEST);

    await store.set(checkAccountAtom);

    expect(reload).not.toHaveBeenCalled();
  });

  it("changes nothing while the server can't be reached", async () => {
    store.set(accountAtom, GUEST);
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Offline")));

    await store.set(checkAccountAtom);

    expect(store.get(accountAtom)).toEqual(GUEST);
  });

  it("is heard over the browser's channel", async () => {
    store.set(accountAtom, GUEST);
    serverSays({ ...GUEST, email: "ada@example.com" });
    const unbind = bindAccountChanges(store);

    announceAccountChange();

    await vi.waitFor(() => {
      expect(store.get(accountAtom)?.email).toBe("ada@example.com");
    });
    unbind();
  });
});

describe("replacing the browser's account", () => {
  const PASSWORD = "correct horse";
  const TOKEN = "a-token";
  const sent = vi.fn<(path: string) => void>();

  /** The server's answer to who the player is, with every other request heard and done. */
  function cookieIsFor(account: Account | null | "unreachable"): void {
    vi.stubGlobal("fetch", async (path: string) => {
      if (path !== "/api/me") {
        sent(path);
        return Response.json({ success: true });
      }
      if (account === "unreachable") {
        throw new TypeError("Failed to fetch");
      }
      return account === null
        ? new Response(null, { status: 401 })
        : Response.json({ user: account });
    });
  }
  const resetPassword = () =>
    store.set(resetPasswordAtom, "a-link-token", PASSWORD);
  const signIn = () =>
    store.set(signInAtom, "ada@example.com", PASSWORD, TOKEN);

  beforeEach(() => {
    sent.mockReset();
  });

  it("signs in a player who's still signed out", async () => {
    cookieIsFor(null);

    expect(await signIn()).toBe("done");
  });

  it("signs in from the guest the page shows", async () => {
    store.set(accountAtom, GUEST);
    cookieIsFor(GUEST);

    expect(await signIn()).toBe("done");
  });

  describe("from a signed-out page that missed another tab's guest", () => {
    beforeEach(() => {
      cookieIsFor(GUEST);
    });

    it("stops before signing in", async () => {
      const answer = await signIn();

      expect({ answer, requests: sent.mock.calls }).toEqual({
        answer: "guestFound",
        requests: [],
      });
    });

    it("shows the guest, which the warning goes by", async () => {
      await signIn();

      expect(store.get(accountAtom)).toEqual(GUEST);
    });

    it("signs in once the player says so again", async () => {
      await signIn();

      expect(await signIn()).toBe("done");
    });
  });

  it("stops a reset that would lose another tab's guest", async () => {
    cookieIsFor(GUEST);

    const answer = await resetPassword();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "guestFound",
      requests: [],
    });
  });

  it("resets a password for the account the page shows", async () => {
    store.set(accountAtom, PLAYER);
    cookieIsFor(PLAYER);

    expect(await resetPassword()).toBe("done");
  });

  it.each([
    ["sign in", signIn],
    ["reset a password", resetPassword],
    ["sign out", () => store.set(signOutAtom)],
  ])("doesn't %s when the server can't be reached", async (_name, replace) => {
    cookieIsFor("unreachable");

    const answer = await replace();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "noAnswer",
      requests: [],
    });
  });

  it("never signs out another tab's guest", async () => {
    store.set(accountAtom, PLAYER);
    cookieIsFor(GUEST);

    void store.set(signOutAtom);
    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });

    expect(sent).not.toHaveBeenCalled();
  });
});

describe("saving an account", () => {
  beforeEach(() => {
    store.set(accountAtom, GUEST);
    store.set(emailSavedAtom, "ada@example.com");
  });

  it("keeps the account, with the email to confirm", () => {
    expect(store.get(accountAtom)).toEqual({
      ...GUEST,
      email: "ada@example.com",
    });
  });

  it("has the browser remember it", () => {
    expect(hasEmailAccount()).toBe(true);
  });

  it("is forgotten once you play as a guest", () => {
    store.set(playAsGuestAtom);

    expect(hasEmailAccount()).toBe(false);
  });
});

/** Opens the page with this after its address. */
function openPage(hash: string) {
  const win = Object.assign(new EventTarget(), {
    location: { hash, pathname: "/", search: "" },
    history: { replaceState: vi.fn<History["replaceState"]>() },
  });
  bindAccountLinks(store, win);
  return win;
}

describe("a link from an email", () => {
  it("opens the account's dialog", () => {
    openPage("#confirm=abc");

    expect(store.get(accountDialogAtom)).toBe(true);
    expect(store.get(accountLinkAtom)).toEqual({
      kind: "confirm",
      token: "abc",
    });
  });

  it("does so in a page that's already open", () => {
    const win = openPage("");
    win.location.hash = "#reset=abc&email=ada%40example.com";

    win.dispatchEvent(new Event("hashchange"));

    expect(store.get(accountLinkAtom)?.kind).toBe("reset");
  });

  it("leaves the dialog closed when there's none", () => {
    openPage("");

    expect(store.get(accountDialogAtom)).toBe(false);
  });
});

/** A guest who has played this many rounds, looking at this view. */
function played(rounds: number, view: TableView): void {
  store.set(accountAtom, GUEST);
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
  store.set(seatStatsAtom, (stats) => ({ ...stats, rounds }));
}

describe("the suggestion to save your account", () => {
  it("shows between rounds once a guest has played a few", () => {
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);

    expect(store.get(savePromptAtom)).toBe(true);
  });

  it("waits for those rounds", () => {
    played(SAVE_PROMPT_ROUNDS - 1, BETWEEN_ROUNDS);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("never shows during a round", () => {
    played(SAVE_PROMPT_ROUNDS, IN_ROUND);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("goes as soon as the table deals, before the cards show", () => {
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);

    store.set(tableViewAtom, IN_ROUND);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("never shows on an account with an email", () => {
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);
    store.set(accountAtom, PLAYER);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("never shows at a table with no accounts", () => {
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);
    store.set(accountAtom, null);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("makes way for the dialog", () => {
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);
    store.set(accountDialogAtom, true);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("stays away after a no, in a page opened later too", () => {
    store.set(dismissSavePromptAtom);
    store = createStore();

    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("stays away after a no where storage is blocked", () => {
    blockLocalStorage();
    played(SAVE_PROMPT_ROUNDS, BETWEEN_ROUNDS);

    store.set(dismissSavePromptAtom);

    expect(store.get(savePromptAtom)).toBe(false);
  });
});
