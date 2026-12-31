// @vitest-environment happy-dom
import {
  act,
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

import { viewFor } from "@aceface/engine/blackjack";
import { seatedTable } from "@aceface/engine/blackjack/testing";

import { AccountDialog } from "@/account/AccountDialog";
import { FAILURE_TEXT } from "@/account/accountText";
import type { Account } from "@/session/account";
import type { AccountLink } from "@/session/accountLink";
import { CAPTCHA_HEADER } from "@/session/request";
import {
  accountAtom,
  accountDialogAtom,
  accountLinkAtom,
  saveForLobbyAtom,
  sentLinkAtom,
  wantsLobby,
} from "@/state/accountAtoms";
import { tableViewAtom } from "@/state/blackjackAtoms";

import { API_PATHS, AUTH_BASE_PATH, AUTH_PATHS } from "../../apiContract.ts";
import type { AccountBodies, LinkPurpose } from "../../apiContract.ts";

const SEAT = 3;
const EMAIL = "ada@example.com";
const OTHER_EMAIL = "grace@example.com";
const PASSWORD = "correct horse";
const NEW_PASSWORD = "battery staple";
const WIDGET_ID = "widget-1";
const CAPTCHA_TOKEN = "a-token";
const CAPTCHA_ROUTES: ReadonlySet<keyof AccountBodies> = new Set([
  "signIn",
  "requestSave",
  "requestReset",
]);
const FIRST_LOAD_TIMEOUT_MS = 4000;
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

const RESET_LINK: AccountLink = {
  ...SAVE_LINK,
  purpose: "reset",
  playerId: SAVED.id,
};

const SIGN_OUT_BODY: AccountBodies["signOut"] = {};

type Turnstile = NonNullable<Window["turnstile"]>;

type Answer = Response | Promise<Response>;

const answers = new Map<unknown, (init?: RequestInit) => Answer>();
const fetchStub = vi.fn<typeof fetch>();
const renderWidget = vi.fn<Turnstile["render"]>();
const removeWidget = vi.fn<Turnstile["remove"]>();
let store: Store;

beforeEach(() => {
  answers.clear();
  fetchStub.mockReset().mockImplementation(async (path, init) => {
    const answer = answers.get(path);
    if (answer === undefined) {
      throw new Error("A request the test didn't expect");
    }
    return answer(init);
  });
  renderWidget.mockReset().mockImplementation((_container, { callback }) => {
    callback(CAPTCHA_TOKEN);
    return WIDGET_ID;
  });
  removeWidget.mockReset();
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("turnstile", { render: renderWidget, remove: removeWidget });
  store = createStore();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubMe(me: () => Account | null): void {
  answers.set(API_PATHS.me, () => {
    const user = me();
    return user === null
      ? new Response(null, { status: 401 })
      : Response.json({ user, tableId: null, balanceCents: 0 });
  });
}

/** Any other body or token gets no answer. */
function stubPost<Route extends keyof AccountBodies>(
  route: Route,
  body: AccountBodies[Route],
  answer: () => Answer = () => Response.json({}),
): void {
  const token = CAPTCHA_ROUTES.has(route) ? CAPTCHA_TOKEN : null;
  answers.set(`${AUTH_BASE_PATH}${AUTH_PATHS[route]}`, (init) => {
    expect(JSON.parse(String(init?.body))).toEqual(body);
    expect(new Headers(init?.headers).get(CAPTCHA_HEADER)).toBe(token);
    return answer();
  });
}

/** The server takes this, then can't say who the player is. */
function stubLastPost<Route extends keyof AccountBodies>(
  account: Account,
  route: Route,
  body: AccountBodies[Route],
): void {
  stubMe(() => account);
  stubPost(route, body, () => {
    answers.set(API_PATHS.me, () => new Response(null, { status: 500 }));
    return Response.json({});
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
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull(), {
    timeout: FIRST_LOAD_TIMEOUT_MS,
  });
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

async function press(user: User, name: string): Promise<void> {
  await user.click(screen.getByRole("button", { name }));
}

async function pickName(user: User, name: string): Promise<void> {
  await press(user, "Pick a name");
  await user.type(screen.getByLabelText("Name"), name);
  await press(user, "Save name");
}

function requestsTo(route: keyof AccountBodies): number {
  const path = `${AUTH_BASE_PATH}${AUTH_PATHS[route]}`;
  return fetchStub.mock.calls.filter(([sentTo]) => sentTo === path).length;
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

async function submitLinkAfterOtherSignIn(): Promise<void> {
  stubMe(() => SAVED);
  const user = await openDialog(null, SAVE_LINK);
  await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
  await press(user, "Create account");
  await screen.findByRole("alert");
}

describe("closing it on the way to hosting a lobby", () => {
  it("forgets the lobby when no link was sent", async () => {
    store.set(saveForLobbyAtom);
    const user = await openDialog(GUEST);

    await user.keyboard("{Escape}");

    expect([store.get(accountDialogAtom), wantsLobby()]).toEqual([
      false,
      false,
    ]);
  });

  it("remembers it once a link was sent", async () => {
    store.set(saveForLobbyAtom);
    store.set(sentLinkAtom, { purpose: "save", email: EMAIL });
    const user = await openDialog(GUEST);

    await user.keyboard("{Escape}");

    expect(wantsLobby()).toBe(true);
  });

  it("remembers it with the link still open", async () => {
    store.set(saveForLobbyAtom);
    const user = await openDialog(GUEST, SAVE_LINK);

    await user.keyboard("{Escape}");

    expect(wantsLobby()).toBe(true);
  });

  it("remembers it for a saved player whose hand it waits for", async () => {
    store.set(saveForLobbyAtom);
    stubMe(() => SAVED);
    const user = await openDialog(SAVED);

    await user.keyboard("{Escape}");

    expect(wantsLobby()).toBe(true);
  });
});

describe("the account screens", () => {
  it("tells a guest which inbox to check once the link is sent", async () => {
    stubPost("requestSave", { email: EMAIL });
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
    stubMe(() => null);
    stubPost("signIn", { email: EMAIL, password: PASSWORD }, () =>
      Response.json({ code }, { status }),
    );
    const user = await openDialog(null);

    await user.type(screen.getByLabelText("Email"), EMAIL);
    await user.type(screen.getByLabelText("Password"), PASSWORD);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("alert");
    expect(errorUnder(label)).toBe(text);
  });

  it("says the account is saved once a guest sets a password", async () => {
    let me = GUEST;
    stubMe(() => me);
    stubPost(
      "setPassword",
      { token: SAVE_LINK.token, newPassword: NEW_PASSWORD },
      () => {
        me = { ...GUEST, email: EMAIL };
        return Response.json({});
      },
    );
    const user = await openDialog(GUEST, SAVE_LINK);

    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByRole("dialog", { name: "Your account is created" }),
    ).toBeDefined();
  });

  describe("a link used after another tab signed in to another account", () => {
    it("says so under the password", async () => {
      await submitLinkAfterOtherSignIn();

      expect(errorUnder("New password")).toBe(FAILURE_TEXT.accountFound);
    });

    it("keeps the typed password", async () => {
      await submitLinkAfterOtherSignIn();

      expect(screen.getByLabelText("New password")).toHaveProperty(
        "value",
        NEW_PASSWORD,
      );
    });
  });

  it("shows the name a player picked", async () => {
    const name = "countess";
    stubMe(() => ({ ...SAVED, name, canPickName: false }));
    stubPost("updateUser", { username: name });
    const user = await openDialog(SAVED);

    await pickName(user, name);

    const dialog = await screen.findByRole("dialog", {
      name: "Your name is saved",
    });
    expect(within(dialog).getByText(name)).toBeDefined();
  });

  it("never names another tab's account", async () => {
    const reload = vi.spyOn(location, "reload").mockReturnValue();
    stubMe(() => ({ ...SAVED, id: "player-2" }));
    const user = await openDialog(SAVED);

    await pickName(user, "countess");

    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(requestsTo("updateUser")).toBe(0);
  });

  it("offers a seated guest no new link in place of someone else's", async () => {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));

    await openDialog(GUEST, RESET_LINK);

    expect(screen.queryByRole("button", { name: "Get a new link" })).toBeNull();
  });

  it("lets a seated guest leave someone else's save link", async () => {
    store.set(tableViewAtom, viewFor(seatedTable([SEAT]), [SEAT]));

    await openDialog(GUEST, { ...SAVE_LINK, playerId: "guest-2" });

    expect(screen.getByRole("button", { name: "Not now" })).toBeDefined();
  });

  it("says the password is changed", async () => {
    stubPost("changePassword", {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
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

function linkSent(purpose: LinkPurpose): void {
  store.set(sentLinkAtom, { purpose, email: EMAIL });
}

async function saveGuest(): Promise<void> {
  stubLastPost(GUEST, "setPassword", {
    token: SAVE_LINK.token,
    newPassword: NEW_PASSWORD,
  });
  const user = await openDialog(GUEST, SAVE_LINK);
  await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
  await press(user, "Create account");
  await screen.findByRole("alert");
}

async function saveName(): Promise<void> {
  stubLastPost(SAVED, "updateUser", { username: "countess" });
  const user = await openDialog(SAVED);
  await pickName(user, "countess");
  await screen.findByRole("alert");
}

describe("a change the server took before it stopped answering", () => {
  it("says a guest's account is saved", async () => {
    await saveGuest();

    const dialog = screen.getByRole("dialog", { name: "Your account" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Your account is created, but it didn’t load. Refresh the page to see it.",
    );
  });

  it("says the account is saved once it loads", async () => {
    await saveGuest();

    act(() => store.set(accountAtom, { ...GUEST, email: EMAIL }));

    expect(
      screen.getByRole("dialog", { name: "Your account is created" }),
    ).toBeDefined();
  });

  it("says a player's name is saved", async () => {
    await saveName();

    const dialog = screen.getByRole("dialog", { name: "Your account" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Your name is saved, but it didn’t load. Refresh the page to see it.",
    );
  });

  it("doesn't offer to pick a name again", async () => {
    await saveName();

    expect(screen.queryByRole("button", { name: "Pick a name" })).toBeNull();
  });

  it("still says a reset password is changed", async () => {
    stubLastPost(SAVED, "setPassword", {
      token: RESET_LINK.token,
      newPassword: NEW_PASSWORD,
    });
    const user = await openDialog(SAVED, RESET_LINK);

    await user.type(screen.getByLabelText("New password"), NEW_PASSWORD);
    await press(user, "Set password and sign in");

    expect(
      await screen.findByRole("dialog", { name: "Your password is changed" }),
    ).toBeDefined();
  });
});

describe("a sign-out that failed", () => {
  it("says a table still has your credits", async () => {
    answers.set(API_PATHS.me, () =>
      Response.json({ user: SAVED, tableId: "blackjack", balanceCents: 0 }),
    );
    const user = await openDialog(SAVED);

    await press(user, "Sign out");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "A table still has your credits. Leave your seat there, or wait for your round to end, then try again.",
    );
  });

  it("isn't blamed on the name picked next", async () => {
    stubMe(() => ({ ...SAVED, name: "countess", canPickName: false }));
    stubPost("signOut", SIGN_OUT_BODY, () => Response.error());
    stubPost("updateUser", { username: "countess" });
    const user = await openDialog(SAVED);
    await press(user, "Sign out");
    await screen.findByRole("alert");

    await pickName(user, "countess");

    await screen.findByRole("dialog", { name: "Your name is saved" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("isn't shown again after the password form", async () => {
    stubMe(() => SAVED);
    stubPost("signOut", SIGN_OUT_BODY, () => Response.error());
    const user = await openDialog(SAVED);
    await press(user, "Sign out");
    await screen.findByRole("alert");

    await press(user, "Change password");
    await press(user, "Back");

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a link that was sent", () => {
  it("doesn't show the last address's failure under a new one", async () => {
    linkSent("save");
    stubPost("requestSave", { email: EMAIL }, () =>
      Response.json({ code: "TOO_MANY_EMAILS" }, { status: 429 }),
    );
    const user = await openDialog(GUEST);
    await press(user, "Send again");
    await screen.findByRole("alert");
    stubPost("requestSave", { email: OTHER_EMAIL });

    await press(user, "Use a different email");
    await user.type(screen.getByLabelText("Email"), OTHER_EMAIL);
    await press(user, "Email me a link");

    await screen.findByText(OTHER_EMAIL);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("doesn't bring the last address back with a late answer", async () => {
    linkSent("save");
    const answer = Promise.withResolvers<Response>();
    stubPost("requestSave", { email: EMAIL }, () => answer.promise);
    const user = await openDialog(GUEST);
    await press(user, "Send again");
    await waitFor(() => expect(requestsTo("requestSave")).toBe(1));

    await press(user, "Use a different email");
    await act(async () => answer.resolve(Response.json({})));

    expect(
      screen.getByRole("dialog", { name: "Create an account" }),
    ).toBeDefined();
  });

  it.each([
    ["a signed-out player", null],
    ["a guest", GUEST],
  ])("opens on the inbox to check for %s's reset", async (_who, account) => {
    linkSent("reset");

    await openDialog(account);

    expect(
      screen.getByRole("dialog", { name: "Check your email" }),
    ).toBeDefined();
  });

  it("opens on a saved player's account, though they asked for a reset", async () => {
    linkSent("reset");

    await openDialog(SAVED);

    expect(screen.getByRole("dialog", { name: "Your account" })).toBeDefined();
  });

  it("forgets a reset on the way back", async () => {
    linkSent("reset");
    const user = await openDialog(null);

    await press(user, "Back");
    await press(user, "Forgot your password?");

    expect(
      screen.getByRole("dialog", { name: "Reset your password" }),
    ).toBeDefined();
  });

  it("keeps a guest's save link on the way back from a reset", async () => {
    linkSent("save");
    const user = await openDialog(GUEST);
    await press(user, "Already have an account? Sign in");
    await press(user, "Forgot your password?");

    await press(user, "Back");
    await press(user, "Create an account with these credits instead");

    expect(
      screen.getByRole("dialog", { name: "Check your email" }),
    ).toBeDefined();
  });

  it.each([
    {
      sent: "save",
      other: "reset",
      route: "requestSave",
      toSentForm: [],
      toOtherForm: [
        "Already have an account? Sign in",
        "Forgot your password?",
      ],
    },
    {
      sent: "reset",
      other: "save",
      route: "requestReset",
      toSentForm: ["Already have an account? Sign in", "Forgot your password?"],
      toOtherForm: ["Back", "Create an account with these credits instead"],
    },
  ] as const)(
    "keeps what's typed for a $other when a $sent is answered late",
    async ({ route, toSentForm, toOtherForm }) => {
      const answer = Promise.withResolvers<Response>();
      stubPost(route, { email: EMAIL }, () => answer.promise);
      const user = await openDialog(GUEST);
      for (const name of toSentForm) {
        await press(user, name);
      }
      await user.type(screen.getByLabelText("Email"), EMAIL);
      await press(user, "Email me a link");
      await waitFor(() => expect(requestsTo(route)).toBe(1));
      for (const name of toOtherForm) {
        await press(user, name);
      }
      await user.type(screen.getByLabelText("Email"), OTHER_EMAIL);

      await act(async () => answer.resolve(Response.json({})));

      expect(screen.getByLabelText("Email")).toHaveProperty(
        "value",
        OTHER_EMAIL,
      );
    },
  );
});

describe.each([
  {
    key: "Send again",
    busyName: "Sending…",
    account: GUEST,
    route: "requestSave",
    body: { email: EMAIL },
  },
  {
    key: "Sign out",
    busyName: "Signing out…",
    account: SAVED,
    route: "signOut",
    body: SIGN_OUT_BODY,
  },
] as const)("$key while busy", ({ key, busyName, account, route, body }) => {
  async function pressKey() {
    linkSent("save");
    stubMe(() => account);
    stubPost(route, body, () => new Promise<Response>(() => {}));
    const user = await openDialog(account);
    await press(user, key);
    await waitFor(() => expect(requestsTo(route)).toBe(1));
    return { user, busyKey: screen.getByRole("button", { name: busyName }) };
  }

  it("isn't disabled", async () => {
    const { busyKey } = await pressKey();

    expect(busyKey).toHaveProperty("disabled", false);
  });

  it("keeps the focus", async () => {
    const { busyKey } = await pressKey();

    expect(document.activeElement).toBe(busyKey);
  });

  it("sends nothing more", async () => {
    const { user, busyKey } = await pressKey();

    await user.click(busyKey);
    await act(async () => {});

    expect(requestsTo(route)).toBe(1);
  });
});

it("stays busy signing out while another form is open", async () => {
  stubMe(() => SAVED);
  stubPost("signOut", SIGN_OUT_BODY, () => new Promise<Response>(() => {}));
  const user = await openDialog(SAVED);
  await press(user, "Sign out");

  await press(user, "Change password");
  await press(user, "Back");

  expect(screen.getByRole("button", { name: "Signing out…" })).toBeDefined();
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

    const dialog = screen.getByRole("dialog", { name: "Create an account" });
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
