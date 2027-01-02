import { createStore } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, TableView } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";
import type { Bets } from "@aceface/engine/roulette";

import { fakeConnection } from "@/connection/testing/fakeConnection";
import {
  blockSessionStorage,
  stubLocalStorage,
  stubSessionStorage,
} from "@/lib/testing/fakeStorage";
import type { RouletteTypes } from "@/connection/roulette";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import { messageTable, SILENT_SPIN } from "@/scene/roulette/timeline/testing";
import { createTimeline as createRouletteTimeline } from "@/scene/roulette/timeline/timeline";
import {
  WATCH_LANDED_MS,
  WHEEL_STOPS_MS,
} from "@/scene/roulette/timeline/timing";
import {
  announceAccountChange,
  hasEmailAccount,
  onAccountChange,
} from "@/session/account";
import type { Account } from "@/session/account";
import { takeAccountLink } from "@/session/accountLink";
import type { AccountLink } from "@/session/accountLink";
import { createGuestSession } from "@/session/guestSession";
import {
  accountAtom,
  accountDialogAtom,
  bindAccountChanges,
  checkAccountAtom,
  dismissSavePromptAtom,
  followAccountAtom,
  bindAccountLinks,
  accountLinkAtom,
  pickNameAtom,
  playAsGuestAtom,
  restartAsNewAccount,
  sentLinkAtom,
  setPasswordAtom,
  SAVE_PROMPT_CENTS,
  savePromptAtom,
  signInAtom,
  signOutAtom,
} from "@/state/accountAtoms";
import { bindRouletteTable } from "@/state/bindRouletteTable";
import { bindTableConnection } from "@/state/bindTableConnection";
import {
  connectionStatusAtom,
  displayedViewAtom,
  stoppedStatusAtom,
  tableViewAtom,
} from "@/state/blackjackAtoms";
import {
  lobbyBalanceCentsAtom,
  lobbyStoppedAtom,
  seatTableAtom,
} from "@/state/lobby";
import { isWatchingWheelAtom } from "@/state/rouletteAtoms";
import { sitAtRoulette } from "@/state/testing/rouletteTable";
import { EMPTY_WALLET } from "@/state/testing/wallet";
import { balanceCentsAtom, walletAtom } from "@/state/wallet";

const GUEST: Account = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const PLAYER: Account = {
  id: "player-1",
  email: "ada@example.com",
  name: "ada lovelace",
  canPickName: true,
};
const SEAT = 3;
const OTHER_SEAT = 5;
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
const replaceState = vi.fn<History["replaceState"]>();
let store: Store;

beforeEach(() => {
  stubLocalStorage();
  stubSessionStorage();
  reload.mockReset();
  replaceState.mockReset();
  vi.stubGlobal("location", { reload, pathname: "/", search: "" });
  vi.stubGlobal("history", { replaceState, state: null });
  store = createStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function serverSays(account: Account | null): void {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      account === null
        ? new Response(null, { status: 401 })
        : Response.json({ user: account, tableId: null, balanceCents: 0 }),
    ),
  );
}

/** Hears from the server who you are. */
function follow(account: Account | null): void {
  store.set(
    followAccountAtom,
    account && { user: account, tableId: null, balanceCents: 0 },
  );
}

describe("following who you are", () => {
  it("takes the first account the server says", () => {
    follow(GUEST);

    expect(store.get(accountAtom)).toEqual(GUEST);
  });

  it("takes an email saved to the same account", () => {
    follow(GUEST);

    follow({ ...GUEST, email: "ada@example.com" });

    expect(store.get(accountAtom)?.email).toBe("ada@example.com");
  });

  it("takes the table with your money", () => {
    store.set(followAccountAtom, {
      user: GUEST,
      tableId: "roulette",
      balanceCents: 0,
    });

    expect(store.get(seatTableAtom)).toBe("roulette");
  });

  it("takes the balance for the lobby", () => {
    store.set(followAccountAtom, {
      user: GUEST,
      tableId: null,
      balanceCents: 5000,
    });

    expect(store.get(lobbyBalanceCentsAtom)).toBe(5000);
  });

  it("drops the balance once you're signed out", () => {
    follow(GUEST);

    follow(null);

    expect(store.get(lobbyBalanceCentsAtom)).toBeNull();
  });

  it("takes a new name for the same account", () => {
    follow(PLAYER);

    follow({ ...PLAYER, name: "countess" });

    expect(store.get(accountAtom)?.name).toBe("countess");
  });

  it("doesn't start again for the same account", () => {
    follow(GUEST);

    follow({ ...GUEST, email: "ada@example.com" });

    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ["another account", PLAYER],
    ["nobody", null],
  ])("starts the page again for %s", (_name, next) => {
    follow(GUEST);

    follow(next);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("doesn't start a signed-out page again and again", () => {
    follow(null);
    follow(null);

    expect(reload).not.toHaveBeenCalled();
  });
});

describe("restarting as a new account", () => {
  it("starts this page again", () => {
    void restartAsNewAccount();

    expect(reload).toHaveBeenCalledOnce();
  });

  it("tells the browser's other tabs", async () => {
    const heard = vi.fn<() => void>();
    const stopListening = onAccountChange(heard);

    void restartAsNewAccount();

    await vi.waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
    stopListening();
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

  it("starts a signed-out lobby again", async () => {
    store.set(lobbyStoppedAtom, "signedOut");
    serverSays(PLAYER);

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

function linkFor(playerId: string): AccountLink {
  return {
    purpose: "save",
    token: "a-link-token",
    email: "ada@example.com",
    playerId,
  };
}

/** The link a reloaded page would open with. */
function linkInAddress(): AccountLink | null {
  const address = replaceState.mock.lastCall?.[2] ?? "/";
  return takeAccountLink({
    location: new URL(address, "https://gambaly.com"),
    history: { replaceState: vi.fn<History["replaceState"]>(), state: null },
  });
}

describe("replacing the browser's account", () => {
  const PASSWORD = "correct horse";
  const TOKEN = "a-token";
  const sent = vi.fn<(path: string) => void>();

  /** The server's answer to who the player is, with every other request heard and done. */
  function cookieIsFor(
    account: Account | null | "unreachable",
    tableId: string | null = null,
  ): void {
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
        : Response.json({ user: account, tableId, balanceCents: 0 });
    });
  }
  const setPassword = () =>
    store.set(setPasswordAtom, linkFor("someone-else"), PASSWORD);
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

  describe("from a signed-out page with a link open, after another tab became a guest", () => {
    beforeEach(async () => {
      store.set(stoppedStatusAtom, "signedOut");
      store.set(accountLinkAtom, linkFor("someone-else"));
      cookieIsFor(GUEST);
      await store.set(checkAccountAtom);
    });

    it("keeps the link", () => {
      expect(reload).not.toHaveBeenCalled();
    });
  });

  describe("from a signed-out page with a link open, after another tab signed in", () => {
    beforeEach(() => {
      store.set(accountLinkAtom, linkFor("someone-else"));
      cookieIsFor(PLAYER);
    });

    it("stops before setting the password", async () => {
      const answer = await setPassword();

      expect({ answer, requests: sent.mock.calls }).toEqual({
        answer: "accountFound",
        requests: [],
      });
    });

    it("sets the password once the player says so again", async () => {
      await setPassword();

      expect(await setPassword()).toBe("done");
    });
  });

  it.each([
    ["guest", GUEST],
    ["saved account", PLAYER],
  ])(
    "reconnects a signed-out page when its link finds another tab's %s",
    async (_name, account) => {
      const { connection } = fakeConnection();
      bindTableConnection(
        store,
        connection,
        createTimeline({ onWake: () => undefined }),
      );
      cookieIsFor(account);

      await setPassword();

      expect(connection.reconnect).toHaveBeenCalledOnce();
    },
  );

  it("starts a signed-out page again when signing in finds another tab's account", async () => {
    cookieIsFor(PLAYER);

    void signIn();

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
  });

  describe.each([
    ["another account", GUEST],
    ["nobody", null],
  ])("a page with a link open that starts again for %s", (_name, next) => {
    const link = linkFor("someone-else");

    beforeEach(() => {
      store.set(accountAtom, PLAYER);
      store.set(accountLinkAtom, link);
      cookieIsFor(next);
    });

    it("keeps the link when it hears of the change", () => {
      follow(next);

      expect(linkInAddress()).toEqual(link);
    });

    it("keeps the link when using it finds the change", async () => {
      void setPassword();
      await vi.waitFor(() => {
        expect(reload).toHaveBeenCalledOnce();
      });

      expect(linkInAddress()).toEqual(link);
    });
  });

  it("doesn't bring back a link that has set a password", async () => {
    store.set(accountAtom, GUEST);
    store.set(accountLinkAtom, linkFor("someone-else"));
    cookieIsFor(GUEST);
    await setPassword();

    follow(PLAYER);

    expect({
      reloads: reload.mock.calls.length,
      link: linkInAddress(),
    }).toEqual({ reloads: 1, link: null });
  });

  it("leaves the address alone when it starts again with no link open", () => {
    store.set(accountAtom, GUEST);

    follow(PLAYER);

    expect(replaceState).not.toHaveBeenCalled();
  });

  it("stops a link that would lose another tab's guest", async () => {
    cookieIsFor(GUEST);

    const answer = await setPassword();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "guestFound",
      requests: [],
    });
  });

  it("saves the guest a link is for, on a page that didn't know of them", async () => {
    cookieIsFor(GUEST);

    const answer = await store.set(
      setPasswordAtom,
      linkFor(GUEST.id),
      PASSWORD,
    );

    expect(answer).toBe("done");
  });

  it.each([
    ["save", "badSaveLink"],
    ["reset", "badLink"],
  ] as const)("says a used %s link is a %s", async (purpose, failure) => {
    vi.stubGlobal("fetch", async (path: string) =>
      path === "/api/me"
        ? Response.json({ user: GUEST, tableId: null, balanceCents: 0 })
        : Response.json({ code: "INVALID_TOKEN" }, { status: 400 }),
    );

    const answer = await store.set(
      setPasswordAtom,
      { ...linkFor(GUEST.id), purpose },
      PASSWORD,
    );

    expect(answer).toBe(failure);
  });

  it("resets a password for the account the page shows", async () => {
    store.set(accountAtom, PLAYER);
    cookieIsFor(PLAYER);

    expect(await setPassword()).toBe("done");
  });

  it.each([
    ["sign in", signIn],
    ["set a password", setPassword],
    ["pick a name", () => store.set(pickNameAtom, "countess")],
    ["sign out", () => store.set(signOutAtom)],
  ])("doesn't %s when the server can't be reached", async (_name, replace) => {
    cookieIsFor("unreachable");

    const answer = await replace();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "noAnswer",
      requests: [],
    });
  });

  it.each([
    ["sign in", GUEST, signIn],
    ["set a password from someone else's link", GUEST, setPassword],
    ["sign out", PLAYER, () => store.set(signOutAtom)],
  ])("doesn't %s from a seat", async (_name, account, replace) => {
    store.set(accountAtom, account);
    store.set(tableViewAtom, BETWEEN_ROUNDS);
    cookieIsFor(account);

    const answer = await replace();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "seated",
      requests: [],
    });
  });

  it.each([
    ["sign in", GUEST, signIn],
    ["set a password from someone else's link", GUEST, setPassword],
    ["sign out", PLAYER, () => store.set(signOutAtom)],
  ])(
    "doesn't %s from the lobby with credits at a table",
    async (_name, account, replace) => {
      store.set(accountAtom, account);
      cookieIsFor(account, "K7M2QX-blackjack-1");

      const answer = await replace();

      expect({ answer, requests: sent.mock.calls }).toEqual({
        answer: "seated",
        requests: [],
      });
    },
  );

  it.each([
    ["save", GUEST],
    ["reset", PLAYER],
  ] as const)(
    "uses your own %s link from the lobby with credits at a table",
    async (purpose, account) => {
      store.set(accountAtom, account);
      cookieIsFor(account, "K7M2QX-blackjack-1");

      const answer = await store.set(
        setPasswordAtom,
        { ...linkFor(account.id), purpose },
        PASSWORD,
      );

      expect(answer).toBe("done");
    },
  );

  it.each([
    ["signs out", "with no seat left", null, "done"],
    ["doesn't sign out", "with credits at a table", "blackjack", "seated"],
  ])(
    "%s from a page that has stopped, %s",
    async (_what, _where, tableId, expected) => {
      store.set(accountAtom, PLAYER);
      store.set(tableViewAtom, BETWEEN_ROUNDS);
      store.set(stoppedStatusAtom, "openedElsewhere");
      cookieIsFor(PLAYER, tableId);

      expect(await store.set(signOutAtom)).toBe(expected);
    },
  );

  it("doesn't sign in from a roulette seat", async () => {
    sitAtRoulette(store);
    store.set(accountAtom, GUEST);
    cookieIsFor(GUEST);

    const answer = await signIn();

    expect({ answer, requests: sent.mock.calls }).toEqual({
      answer: "seated",
      requests: [],
    });
  });

  it.each([
    ["the guest it's for", GUEST],
    ["the player it's for", PLAYER],
  ])("sets a password from the seat of %s", async (_name, account) => {
    store.set(accountAtom, account);
    store.set(tableViewAtom, BETWEEN_ROUNDS);
    cookieIsFor(account);

    const answer = await store.set(
      setPasswordAtom,
      linkFor(account.id),
      PASSWORD,
    );

    expect(answer).toBe("done");
  });

  it("sets a password from a saved player's seat with a link for another account", async () => {
    store.set(accountAtom, PLAYER);
    store.set(tableViewAtom, BETWEEN_ROUNDS);
    cookieIsFor(PLAYER);

    expect(await setPassword()).toBe("done");
  });

  it("picks a name from the player's own seat", async () => {
    store.set(accountAtom, PLAYER);
    store.set(tableViewAtom, BETWEEN_ROUNDS);
    cookieIsFor(PLAYER);

    expect(await store.set(pickNameAtom, "countess")).toBe("done");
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

describe("asking for a link", () => {
  beforeEach(() => {
    store.set(sentLinkAtom, { purpose: "save", email: "ada@example.com" });
  });

  it("has the browser ask before it makes a new guest", () => {
    expect(hasEmailAccount()).toBe(true);
  });

  it("is forgotten once you play as a guest", () => {
    store.set(playAsGuestAtom);

    expect(hasEmailAccount()).toBe(false);
  });

  it("leaves no inbox to check once you play as a guest", () => {
    store.set(playAsGuestAtom);

    expect(store.get(sentLinkAtom)).toBeNull();
  });
});

/** Opens the page with this after its address. */
function openPage(hash: string) {
  const win = Object.assign(new EventTarget(), {
    location: { hash, pathname: "/", search: "" },
    history: { replaceState: vi.fn<History["replaceState"]>(), state: null },
  });
  bindAccountLinks(store, win);
  return win;
}

describe("a link from an email", () => {
  it("opens the account's dialog", () => {
    openPage("#save=abc&email=ada%40example.com&player=p1");

    expect(store.get(accountDialogAtom)).toBe(true);
    expect(store.get(accountLinkAtom)?.token).toBe("abc");
  });

  it("doesn't make its visitor a guest first", () => {
    openPage("#save=abc");

    expect(hasEmailAccount()).toBe(true);
  });

  it("does so in a page that's already open", () => {
    const win = openPage("");
    win.location.hash = "#reset=abc&email=ada%40example.com";

    win.dispatchEvent(new Event("hashchange"));

    expect(store.get(accountLinkAtom)?.purpose).toBe("reset");
  });

  it("ends a wait for Turnstile without making a guest", async () => {
    const fetchStub = vi.fn<typeof fetch>(
      async () => new Response(null, { status: 401 }),
    );
    vi.stubGlobal("fetch", fetchStub);
    const requestToken = vi.fn(
      (signal: AbortSignal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("Turnstile isn't needed any more"));
          });
        }),
    );
    const win = openPage("");
    const result = createGuestSession(requestToken, vi.fn()).signIn();
    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledOnce();
    });
    win.location.hash = "#save=abc";

    win.dispatchEvent(new Event("hashchange"));

    expect({
      result: await result,
      tokenRequests: requestToken.mock.calls.length,
      paths: fetchStub.mock.calls.map(([path]) => path),
    }).toEqual({
      result: "signedOut",
      tokenRequests: 1,
      paths: ["/api/me", "/api/me"],
    });
  });

  // A page whose session has ended would hear it too, and reload over the link.
  it("announces nothing from a page that shows an account", () => {
    store.set(accountAtom, GUEST);
    const posted = vi.spyOn(BroadcastChannel.prototype, "postMessage");

    openPage("#save=abc");

    expect(posted).not.toHaveBeenCalled();
  });

  it("leaves the dialog closed when there's none", () => {
    openPage("");

    expect(store.get(accountDialogAtom)).toBe(false);
  });
});

/** A guest with this much and no seat, looking at this view. */
function guestWith(
  balanceCents: number,
  { debtCents = 0, view = BETWEEN_ROUNDS } = {},
): void {
  store.set(accountAtom, GUEST);
  store.set(connectionStatusAtom, "online");
  store.set(tableViewAtom, { ...view, you: null });
  store.set(displayedViewAtom, publicView(view));
  store.set(walletAtom, {
    ...EMPTY_WALLET,
    balanceCents,
    debtCents,
  });
}

/** The table's view, with the scene caught up. */
function showTable(view: TableView): void {
  store.set(tableViewAtom, view);
  store.set(displayedViewAtom, publicView(view));
}

describe("the suggestion to save your account", () => {
  it("shows once a guest has enough to lose", () => {
    guestWith(SAVE_PROMPT_CENTS);

    expect(store.get(savePromptAtom)).toBe(true);
  });

  it("waits while they have less", () => {
    guestWith(SAVE_PROMPT_CENTS - 1);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("goes by what's at your seat while you have one", () => {
    guestWith(0);

    showTable(
      viewFor(seatedTable([SEAT], { balanceCents: SAVE_PROMPT_CENTS }), [SEAT]),
    );

    expect(store.get(savePromptAtom)).toBe(true);
  });

  it.each([
    [true, 100_000],
    [false, 100_001],
  ])("is %s with a debt of %i cents on 2,500 credits", (isShown, debtCents) => {
    guestWith(250_000, { debtCents });

    expect(store.get(savePromptAtom)).toBe(isShown);
  });

  it("never shows during a round", () => {
    guestWith(SAVE_PROMPT_CENTS, { view: IN_ROUND });

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("goes as soon as the table deals, before the cards show", () => {
    guestWith(SAVE_PROMPT_CENTS);

    store.set(tableViewAtom, { ...IN_ROUND, you: null });

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("waits for the scene to finish a round the table has ended", () => {
    guestWith(SAVE_PROMPT_CENTS, { view: IN_ROUND });

    store.set(tableViewAtom, { ...BETWEEN_ROUNDS, you: null });

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("goes while a bet is out and comes back with the whole balance", () => {
    const balanceCents = SAVE_PROMPT_CENTS * 2;
    // With nobody else to wait for, a bet would deal at once.
    const table = seatedTable([SEAT, OTHER_SEAT], { balanceCents });
    const placed = applied(table, {
      type: "bet",
      seat: SEAT,
      amountCents: BET_CENTS,
    }).state;
    const withdrawn = applied(placed, {
      type: "withdrawBet",
      seat: SEAT,
    }).state;
    guestWith(0);

    showTable(viewFor(placed, [SEAT]));
    const isShownWithBet = store.get(savePromptAtom);
    showTable(viewFor(withdrawn, [SEAT]));

    expect([
      isShownWithBet,
      store.get(savePromptAtom),
      store.get(balanceCentsAtom),
    ]).toEqual([false, true, balanceCents]);
  });

  it("never shows on an account with an email", () => {
    guestWith(SAVE_PROMPT_CENTS);
    store.set(accountAtom, PLAYER);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("never shows at a table with no accounts", () => {
    guestWith(SAVE_PROMPT_CENTS);
    store.set(accountAtom, null);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("stays away once a link is on its way", () => {
    guestWith(SAVE_PROMPT_CENTS);

    store.set(sentLinkAtom, { purpose: "save", email: "ada@example.com" });

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("makes way for the dialog", () => {
    guestWith(SAVE_PROMPT_CENTS);
    store.set(accountDialogAtom, true);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("stays away after a no, in a page opened later in the same tab too", () => {
    store.set(dismissSavePromptAtom);
    store = createStore();

    guestWith(SAVE_PROMPT_CENTS);

    expect(store.get(savePromptAtom)).toBe(false);
  });

  it("comes back in a new session after a no", () => {
    store.set(dismissSavePromptAtom);
    stubSessionStorage();
    store = createStore();

    guestWith(SAVE_PROMPT_CENTS);

    expect(store.get(savePromptAtom)).toBe(true);
  });

  it("stays away after a no where storage is blocked", () => {
    blockSessionStorage();
    guestWith(SAVE_PROMPT_CENTS);

    store.set(dismissSavePromptAtom);

    expect(store.get(savePromptAtom)).toBe(false);
  });
});

describe("the suggestion at roulette", () => {
  const BLACK_WIN_CENTS = 10_000;

  /** A guest in the first seat of a server's table. A win on black takes them to enough to lose. */
  async function guestAtRoulette(
    balanceCents = SAVE_PROMPT_CENTS - BLACK_WIN_CENTS,
  ) {
    const table = messageTable([1], balanceCents);
    const { connection, broadcast } = fakeConnection<RouletteTypes>();
    const timeline = createRouletteTimeline({
      onWake: () => undefined,
      sounds: SILENT_SPIN,
    });
    const unbind = bindRouletteTable(store, connection, timeline);
    store.set(accountAtom, GUEST);
    async function wait(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
      timeline.advance(performance.now());
    }
    async function setBets(bets: Bets) {
      broadcast(table.act(1, { type: "setBets", bets }));
      await wait(0);
    }
    broadcast(table.snapshot());
    await wait(0);
    return {
      timeline,
      unbind,
      wait,
      setBets,
      async spin() {
        await setBets({ black: BLACK_WIN_CENTS });
        for (const message of table.spin("2")) {
          broadcast(message);
        }
      },
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows between spins", async () => {
    const { unbind } = await guestAtRoulette(SAVE_PROMPT_CENTS);

    expect(store.get(savePromptAtom)).toBe(true);
    unbind();
  });

  it("waits while the camera is on the wheel, with the ball landed", async () => {
    const { unbind, spin, wait } = await guestAtRoulette();

    await spin();
    await wait(0);
    await wait(WHEEL_STOPS_MS);

    expect([
      store.get(balanceCentsAtom),
      store.get(isWatchingWheelAtom),
      store.get(savePromptAtom),
    ]).toEqual([SAVE_PROMPT_CENTS, true, false]);
    unbind();
  });

  it("shows once the camera leaves the wheel", async () => {
    const { unbind, spin, wait } = await guestAtRoulette();

    await spin();
    await wait(0);
    await wait(WHEEL_STOPS_MS);
    await wait(WATCH_LANDED_MS);

    expect(store.get(savePromptAtom)).toBe(true);
    unbind();
  });

  it("shows after a spin with reduced motion", async () => {
    const { timeline, unbind, spin, wait } = await guestAtRoulette();
    timeline.setInstant("reducedMotion", true, performance.now());

    await spin();
    await wait(0);

    expect(store.get(savePromptAtom)).toBe(true);
    unbind();
  });

  it("doesn't give away a win as bets lock, before the scene shows it", async () => {
    const { unbind, spin } = await guestAtRoulette();

    await spin();

    expect(store.get(savePromptAtom)).toBe(false);
    unbind();
  });

  it("goes while a chip is down and comes back with the whole balance", async () => {
    const balanceCents = SAVE_PROMPT_CENTS * 2;
    const { unbind, setBets } = await guestAtRoulette(balanceCents);

    await setBets({ black: BLACK_WIN_CENTS });
    const isShownWithBet = store.get(savePromptAtom);
    await setBets({});

    expect([
      isShownWithBet,
      store.get(savePromptAtom),
      store.get(balanceCentsAtom),
    ]).toEqual([false, true, balanceCents]);
    unbind();
  });

  it("goes while the ball rolls", async () => {
    const { unbind, spin, wait } = await guestAtRoulette(SAVE_PROMPT_CENTS * 2);

    await spin();
    await wait(0);

    expect(store.get(savePromptAtom)).toBe(false);
    unbind();
  });
});
