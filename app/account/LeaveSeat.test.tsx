// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Provider } from "jotai";
import type { Store } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import type { Account } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import {
  accountAtom,
  accountDialogAtom,
  accountLinkAtom,
} from "@/state/accountAtoms";
import { ANSWER_TIMEOUT_MS } from "@/state/sending";
import { SWITCH_TIMEOUT_MS } from "@/state/switching";
import { sharedRoulette } from "@/state/testing/rouletteTable";
import {
  BALANCE_CENTS,
  bet,
  fakeClock,
  LANDED_MS,
  LANDED_SOON_MS,
  sharedTable,
  YOU,
} from "@/state/testing/sharedTable";

import { API_PATHS, AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";

const EMAIL = "ada@example.com";
const GUEST: Account = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const SAVED: Account = {
  id: "player-1",
  email: EMAIL,
  name: "ada",
  canPickName: false,
};
const OTHERS_LINK: AccountLink = {
  purpose: "save",
  token: "a-link-token",
  email: EMAIL,
  playerId: "guest-2",
};
const SIGN_OUT_PATH = `${AUTH_BASE_PATH}${AUTH_PATHS.signOut}`;
const LEAVE_TO_GO_ON = "Leave seat";
const LEAVE_AND_SIGN_OUT = "Leave seat and sign out";
const LEAVING = "Leaving…";
const WAITING = "Waiting…";
const LEAVE_FAILED = "You couldn’t leave your seat. Try again.";
const NOT_PAID_BACK =
  "You’ve left your seat, but your credits aren’t back yet. Try again in a moment.";
const GUEST_WARNING =
  "You’ll lose the credits you have here as a guest for good.";

const fetchStub = vi.fn<typeof fetch>();

fakeClock();

beforeEach(() => {
  fetchStub
    .mockReset()
    .mockImplementation((path) =>
      Promise.resolve(
        Response.json(
          path === API_PATHS.me
            ? { user: SAVED, tableId: null, balanceCents: 0 }
            : {},
        ),
      ),
    );
  vi.stubGlobal("fetch", fetchStub);
  vi.spyOn(location, "reload").mockReturnValue();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openDialog(
  store: Store,
  account: Account,
  link: AccountLink | null = null,
): Promise<void> {
  store.set(accountAtom, account);
  store.set(accountLinkAtom, link);
  store.set(accountDialogAtom, true);
  render(
    <Provider store={store}>
      <AccountDialog />
    </Provider>,
  );
  await act(() => vi.dynamicImportSettled());
}

function key(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

/** Presses a key, and lets any request it makes be answered. */
async function press(name: string): Promise<void> {
  await act(async () => {
    fireEvent.click(key(name));
    await vi.advanceTimersByTimeAsync(0);
  });
}

type Table = ReturnType<typeof sharedTable>;

/** The table does this, and everything it leads to is in. */
async function happens(change: () => void): Promise<void> {
  await act(async () => {
    change();
    await vi.advanceTimersByTimeAsync(0);
  });
}

function takeLeave(table: Table): Promise<void> {
  return happens(() => {
    table.play({ type: "leave", seat: YOU });
    table.wait(LANDED_SOON_MS);
  });
}

function payBack(table: Table): Promise<void> {
  return happens(() => {
    table.report(BALANCE_CENTS);
    table.wait(LANDED_SOON_MS);
  });
}

function signOuts(): number {
  return fetchStub.mock.calls.filter(([path]) => path === SIGN_OUT_PATH).length;
}

async function signingIn(): Promise<Table> {
  const table = sharedTable({ seats: [YOU, 5] });
  await openDialog(table.store, GUEST);
  await press("Already have an account? Sign in");
  return table;
}

async function signingOut(): Promise<Table> {
  const table = sharedTable({ seats: [YOU, 5] });
  await openDialog(table.store, SAVED);
  await press("Sign out");
  return table;
}

async function leavingToSignOut(): Promise<Table> {
  const table = await signingOut();
  await press(LEAVE_AND_SIGN_OUT);
  return table;
}

describe("signing in from a seat", () => {
  it("says it leaves the seat", async () => {
    await signingIn();

    expect(screen.getByText("Signing in will leave your seat.")).toBeDefined();
  });

  it("warns a guest before the seat is left", async () => {
    const { connection } = await signingIn();

    expect(screen.getByText(GUEST_WARNING)).toBeDefined();
    expect(connection.send).not.toHaveBeenCalled();
  });

  it("leaves the seat when you confirm", async () => {
    const { connection } = await signingIn();

    await press(LEAVE_TO_GO_ON);

    expect(connection.send).toHaveBeenCalledExactlyOnceWith(YOU, {
      type: "leave",
    });
  });

  it("keeps the focus on the key while it waits", async () => {
    await signingIn();
    key(LEAVE_TO_GO_ON).focus();

    await press(LEAVE_TO_GO_ON);

    expect(document.activeElement).toBe(key(LEAVING));
  });

  it("waits for the credits once the seat is left", async () => {
    const table = await signingIn();
    await press(LEAVE_TO_GO_ON);

    await takeLeave(table);

    expect(key(WAITING).getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("goes on to the form once the credits are back", async () => {
    const table = await signingIn();
    await press(LEAVE_TO_GO_ON);
    await takeLeave(table);

    await payBack(table);

    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
  });

  it("waits for a seat you had already left", async () => {
    const table = sharedTable({ seats: [YOU, 5] });
    await takeLeave(table);

    await openDialog(table.store, GUEST);
    await press("Already have an account? Sign in");

    expect(key(WAITING).getAttribute("aria-disabled")).toBe("true");
  });

  it("says so of a seat you had already left", async () => {
    const table = sharedTable({ seats: [YOU, 5] });
    await takeLeave(table);

    await openDialog(table.store, GUEST);
    await press("Already have an account? Sign in");

    expect(
      screen.getByText("You’ve left your seat. Waiting for your credits."),
    ).toBeDefined();
  });

  it("can't leave with a bet out", async () => {
    const table = await signingIn();
    await happens(() => table.play(bet(YOU)));

    await press(LEAVE_TO_GO_ON);

    expect(screen.getByRole("alert").textContent).toBe(
      "Finish your round first.",
    );
    expect(table.connection.send).not.toHaveBeenCalled();
  });
});

describe("a leave that fails", () => {
  it.each<[string, (table: Table) => void]>([
    ["is refused", ({ refuse }) => refuse("tableBusy")],
    ["gets no answer", ({ wait }) => wait(ANSWER_TIMEOUT_MS)],
    ["loses the link", ({ status }) => status("reconnecting")],
  ])("says so when it %s", async (_how, fail) => {
    const table = await leavingToSignOut();

    await happens(() => fail(table));

    expect(screen.getByRole("alert").textContent).toBe(LEAVE_FAILED);
  });

  it("can be tried again", async () => {
    const table = await leavingToSignOut();
    await happens(() => table.refuse("tableBusy"));

    await press(LEAVE_AND_SIGN_OUT);

    expect(table.connection.send).toHaveBeenCalledTimes(2);
  });

  it("doesn't sign out later by itself", async () => {
    const table = await leavingToSignOut();
    await happens(() => table.status("reconnecting"));
    table.playUnheard({ type: "leave", seat: YOU });
    await happens(() => {
      table.snapshot();
      table.status("online");
      table.wait(LANDED_MS);
    });

    await payBack(table);

    expect(key("Sign out")).toBeDefined();
    expect(signOuts()).toBe(0);
  });

  it("doesn't sign out when the page stops", async () => {
    const table = await leavingToSignOut();

    await happens(() => table.status("openedElsewhere"));

    expect(key("Sign out")).toBeDefined();
    expect(signOuts()).toBe(0);
  });
});

async function leftToSignOut(): Promise<Table> {
  const table = await leavingToSignOut();
  await takeLeave(table);
  return table;
}

async function outOfTime(): Promise<Table> {
  const table = await leftToSignOut();
  await happens(() => table.wait(SWITCH_TIMEOUT_MS));
  return table;
}

describe("credits that don't come back", () => {
  it("are given up on after a while", async () => {
    await outOfTime();

    expect(screen.getByRole("alert").textContent).toBe(NOT_PAID_BACK);
  });

  it("don't sign out when they come after that", async () => {
    const table = await outOfTime();

    await payBack(table);

    expect(key("Sign out")).toBeDefined();
    expect(signOuts()).toBe(0);
  });

  it("are given up on when the link drops", async () => {
    const table = await leftToSignOut();

    await happens(() => table.status("reconnecting"));

    expect(screen.getByRole("alert").textContent).toBe(NOT_PAID_BACK);
  });

  it("don't sign out when they come after a drop", async () => {
    const table = await leftToSignOut();
    await happens(() => table.status("reconnecting"));
    await happens(() => {
      table.snapshot();
      table.status("online");
    });

    await payBack(table);

    expect(key("Sign out")).toBeDefined();
    expect(signOuts()).toBe(0);
  });

  it("are waited for again without another leave", async () => {
    const table = await outOfTime();

    await press("Try again");

    expect(key(WAITING)).toBeDefined();
    expect(table.connection.send).toHaveBeenCalledOnce();
  });

  it("sign out when they come after another try", async () => {
    const table = await outOfTime();
    await press("Try again");

    await payBack(table);

    expect(signOuts()).toBe(1);
  });

  it("are given up on after another try too", async () => {
    const table = await outOfTime();
    await press("Try again");

    await happens(() => table.wait(SWITCH_TIMEOUT_MS));

    expect(screen.getByRole("alert").textContent).toBe(NOT_PAID_BACK);
  });

  it("are waited for as long as a hand you left behind", async () => {
    const table = sharedTable({ seats: [YOU, 5] });
    await happens(() => {
      table.play(bet(YOU), bet(5));
      table.wait(LANDED_MS);
    });
    await takeLeave(table);
    await openDialog(table.store, SAVED);
    await press("Sign out");

    await happens(() => table.wait(2 * SWITCH_TIMEOUT_MS));

    expect(key(WAITING)).toBeDefined();
  });
});

describe("signing out from a seat", () => {
  it("says it leaves the seat", async () => {
    await signingOut();

    expect(screen.getByText("Signing out will leave your seat.")).toBeDefined();
  });

  it("doesn't sign out before the credits are back", async () => {
    const table = await leavingToSignOut();

    await takeLeave(table);

    expect(signOuts()).toBe(0);
  });

  it("signs out once when the credits are back", async () => {
    const table = await leavingToSignOut();
    await takeLeave(table);

    await payBack(table);
    await payBack(table);

    expect(signOuts()).toBe(1);
  });

  it("signs out of a seat you had already left", async () => {
    const table = sharedTable({ seats: [YOU, 5] });
    await takeLeave(table);
    await openDialog(table.store, SAVED);
    await press("Sign out");

    await payBack(table);

    expect(signOuts()).toBe(1);
  });

  it.each(["Back", "Close"])("is called off by %s", async (wayOut) => {
    const table = await leavingToSignOut();
    await press(wayOut);

    await takeLeave(table);
    await payBack(table);

    expect(signOuts()).toBe(0);
  });
});

describe("someone else's link opened from a guest's seat", () => {
  it("warns the guest before the seat is left", async () => {
    const { store, connection } = sharedTable({ seats: [YOU, 5] });

    await openDialog(store, GUEST, OTHERS_LINK);

    expect(
      screen.getByText("Using this link will leave your seat."),
    ).toBeDefined();
    expect(screen.getByText(GUEST_WARNING)).toBeDefined();
    expect(connection.send).not.toHaveBeenCalled();
  });

  it("goes on to the password once the credits are back", async () => {
    const table = sharedTable({ seats: [YOU, 5] });
    await openDialog(table.store, GUEST, OTHERS_LINK);
    await press(LEAVE_TO_GO_ON);
    await takeLeave(table);

    await payBack(table);

    expect(screen.getByLabelText("New password")).toBeDefined();
  });
});

describe("a seat at a roulette table", () => {
  it("is left to sign out", async () => {
    const table = sharedRoulette();
    await openDialog(table.store, SAVED);
    await press("Sign out");

    await press(LEAVE_AND_SIGN_OUT);
    await act(() => table.answer());
    await act(async () => {
      table.report({});
      await table.shown();
    });

    expect(table.sent()).toEqual([{ type: "leave" }]);
    expect(signOuts()).toBe(1);
  });

  it("can't be left while the ball rolls", async () => {
    const table = sharedRoulette();
    await openDialog(table.store, SAVED);
    await press("Sign out");
    await act(() => table.otherBets());
    await act(() => table.lock());

    await press(LEAVE_AND_SIGN_OUT);

    expect(screen.getByRole("alert").textContent).toBe(
      "Wait for the ball to land.",
    );
    expect(table.sent()).toEqual([]);
  });
});
