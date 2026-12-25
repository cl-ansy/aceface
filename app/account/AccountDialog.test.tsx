// @vitest-environment happy-dom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createStore, Provider } from "jotai";
import type { Store } from "jotai";
import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountDialog } from "@/account/AccountDialog";
import { FAILURE_TEXT } from "@/account/accountText";
import type { Account } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import {
  accountAtom,
  accountDialogAtom,
  accountLinkAtom,
} from "@/state/accountAtoms";

import { API_PATHS, AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";

const EMAIL = "ada@example.com";
const PASSWORD = "correct horse";
const NEW_PASSWORD = "battery staple";
const WIDGET_ID = "widget-1";
const GUEST: Account = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const SAVED: Account = {
  id: "player-1",
  email: EMAIL,
  name: "Guest 1234",
  canPickName: true,
};
const SAVE_LINK: AccountLink = {
  purpose: "save",
  token: "a-link-token",
  email: EMAIL,
  playerId: GUEST.id,
};

type Turnstile = NonNullable<Window["turnstile"]>;

const fetchStub = vi.fn<typeof fetch>();
const renderWidget = vi.fn<Turnstile["render"]>();
const removeWidget = vi.fn<Turnstile["remove"]>();
let store: Store;

beforeEach(() => {
  fetchStub.mockReset();
  renderWidget.mockReset().mockImplementation((_container, { callback }) => {
    callback("a-token");
    return WIDGET_ID;
  });
  removeWidget.mockReset();
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("turnstile", { render: renderWidget, remove: removeWidget });
  store = createStore();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function authPath(route: keyof typeof AUTH_PATHS): string {
  return `${AUTH_BASE_PATH}${AUTH_PATHS[route]}`;
}

function stubServer(answers: Readonly<Record<string, () => Response>>): void {
  fetchStub.mockImplementation(async (path) => {
    const answer = typeof path === "string" ? answers[path] : undefined;
    if (answer === undefined) {
      throw new Error("A request the test didn't expect");
    }
    return answer();
  });
}

async function openDialog(
  account: Account | null,
  link: AccountLink | null = null,
) {
  store.set(accountAtom, account);
  store.set(accountLinkAtom, link);
  store.set(accountDialogAtom, true);
  render(
    <Provider store={store}>
      <AccountDialog />
    </Provider>,
  );
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
  return userEvent.setup();
}

async function askForLink() {
  const user = await openDialog(GUEST);
  await user.type(screen.getByLabelText("Email"), EMAIL);
  await user.click(screen.getByRole("button", { name: "Email me a link" }));
  await waitFor(() => expect(renderWidget).toHaveBeenCalledOnce());
  return user;
}

function errorUnder(label: string): string | null | undefined {
  const describedBy = screen
    .getByLabelText(label)
    .getAttribute("aria-describedby");
  const errorId = describedBy?.split(" ").at(-1) ?? "";
  return document.getElementById(errorId)?.textContent;
}

describe("the account screens", () => {
  it("tells a guest which inbox to check once the link is sent", async () => {
    stubServer({ [authPath("requestSave")]: () => Response.json({}) });
    const user = await openDialog(GUEST);

    await user.type(screen.getByLabelText("Email"), EMAIL);
    await user.click(screen.getByRole("button", { name: "Email me a link" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Check your email",
    });
    expect(within(dialog).getByText(EMAIL)).toBeDefined();
  });

  it.each([
    {
      name: "puts a wrong sign-in under the password",
      code: "INVALID_EMAIL_OR_PASSWORD",
      status: 401,
      label: "Password",
      text: FAILURE_TEXT.wrongSignIn,
    },
    {
      name: "puts an email it can't use under the email",
      code: "INVALID_EMAIL",
      status: 400,
      label: "Email",
      text: FAILURE_TEXT.invalidEmail,
    },
  ])("$name", async ({ code, status, label, text }) => {
    stubServer({
      [API_PATHS.me]: () => new Response(null, { status: 401 }),
      [authPath("signIn")]: () => Response.json({ code }, { status }),
    });
    const user = await openDialog(null);

    await user.type(screen.getByLabelText("Email"), EMAIL);
    await user.type(screen.getByLabelText("Password"), PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("alert");
    expect(errorUnder(label)).toBe(text);
  });

  it("says the account is saved once a guest sets a password", async () => {
    let me = GUEST;
    stubServer({
      [API_PATHS.me]: () => Response.json({ user: me }),
      [authPath("setPassword")]: () => {
        me = { ...GUEST, email: EMAIL };
        return Response.json({});
      },
    });
    const user = await openDialog(GUEST, SAVE_LINK);

    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Save account" }));

    expect(
      await screen.findByRole("dialog", { name: "Your account is saved" }),
    ).toBeDefined();
  });

  it("shows the name a player picked", async () => {
    const name = "countess";
    stubServer({
      [API_PATHS.me]: () =>
        Response.json({ user: { ...SAVED, name, canPickName: false } }),
      [authPath("updateUser")]: () => Response.json({}),
    });
    const user = await openDialog(SAVED);

    await user.click(screen.getByRole("button", { name: "Pick a name" }));
    await user.type(screen.getByLabelText("Name"), name);
    await user.click(screen.getByRole("button", { name: "Save name" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Your name is saved",
    });
    expect(within(dialog).getByText(name)).toBeDefined();
  });

  it("says the password is changed", async () => {
    stubServer({ [authPath("changePassword")]: () => Response.json({}) });
    const user = await openDialog(SAVED);

    await user.click(screen.getByRole("button", { name: "Change password" }));
    await user.type(screen.getByLabelText("Current password"), PASSWORD);
    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Change password" }));

    expect(
      await screen.findByRole("dialog", { name: "Your password is changed" }),
    ).toBeDefined();
  });
});

describe("Turnstile's check", () => {
  let logged: MockInstance<typeof console.error>;

  beforeEach(() => {
    logged = vi.spyOn(console, "error").mockReturnValue();
    renderWidget.mockReset().mockReturnValue(WIDGET_ID);
  });

  afterEach(async () => {
    cleanup();
    await waitFor(() => expect(logged).toHaveBeenCalledOnce());
  });

  it("shows inside the dialog", async () => {
    await askForLink();

    const dialog = screen.getByRole("dialog", { name: "Save your account" });
    expect(within(dialog).getByText("Quick check")).toBeDefined();
  });

  it("goes when the dialog closes", async () => {
    const user = await askForLink();

    await user.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(removeWidget).toHaveBeenCalledWith(WIDGET_ID));
  });

  it.each([
    ["the check when the browser is online", true, FAILURE_TEXT.checkFailed],
    ["the connection when it's offline", false, FAILURE_TEXT.noAnswer],
  ])("blames %s", async (_blamed, isOnline, text) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(isOnline);
    await askForLink();

    renderWidget.mock.lastCall?.[1]["error-callback"]("300010");

    expect((await screen.findByRole("alert")).textContent).toBe(text);
  });
});

describe("a chunk that's gone", () => {
  const SCREENS_PATH = "@/account/AccountScreens";

  afterEach(() => {
    vi.doUnmock(SCREENS_PATH);
    vi.resetModules();
  });

  it("offers a refresh when the screens don't load", async () => {
    vi.resetModules();
    vi.doMock(SCREENS_PATH, () => {
      throw new TypeError("Failed to fetch dynamically imported module");
    });
    const fresh = await import("@/account/AccountDialog");
    const freshAtoms = await import("@/state/accountAtoms");
    const reload = vi.spyOn(location, "reload").mockReturnValue();
    store.set(freshAtoms.accountDialogAtom, true);
    render(
      <Provider store={store}>
        <fresh.AccountDialog />
      </Provider>,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "Refresh" }),
    );

    expect(reload).toHaveBeenCalledOnce();
  });
});
