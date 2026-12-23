import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  changePassword,
  confirmEmail,
  correctEmail,
  requestReset,
  resetPassword,
  saveAccount,
  sendConfirmation,
  signIn,
  signOut,
} from "@/session/accountRequests";

const EMAIL = "ada@example.com";
const PASSWORD = "correct horse";
const NEW_PASSWORD = "battery staple";
const TOKEN = "a-token";
const LINK_TOKEN = "a-link-token";

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset().mockResolvedValue(Response.json({ success: true }));
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function sent() {
  const [path, init] = fetchStub.mock.lastCall ?? [];
  return {
    path,
    body: JSON.parse(String(init?.body)),
    token: new Headers(init?.headers).get("x-captcha-response"),
  };
}

describe("each request", () => {
  it.each([
    [
      "signs in",
      () => signIn(EMAIL, PASSWORD, TOKEN),
      "/sign-in/email",
      { email: EMAIL, password: PASSWORD },
      TOKEN,
    ],
    [
      "asks for a new link to confirm an email",
      () => sendConfirmation(TOKEN),
      "/send-confirmation",
      {},
      TOKEN,
    ],
    [
      "confirms an email",
      () => confirmEmail(LINK_TOKEN),
      "/confirm-email",
      { token: LINK_TOKEN },
      null,
    ],
    [
      "asks for a link to reset a password",
      () => requestReset(EMAIL, TOKEN),
      "/request-password-reset",
      { email: EMAIL },
      TOKEN,
    ],
    [
      "resets a password",
      () => resetPassword(LINK_TOKEN, NEW_PASSWORD),
      "/reset-password",
      { token: LINK_TOKEN, newPassword: NEW_PASSWORD },
      null,
    ],
    [
      "changes a password",
      () => changePassword(PASSWORD, NEW_PASSWORD),
      "/change-password",
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      null,
    ],
    ["signs out", () => signOut(), "/sign-out", {}, null],
  ])("%s", async (_name, send, path, body, token) => {
    const answer = await send();

    expect({ answer, ...sent() }).toEqual({
      answer: "done",
      path: `/api/auth${path}`,
      body,
      token,
    });
  });
});

describe.each([
  ["saving an account", saveAccount, "/api/auth/save-account"],
  ["correcting its email", correctEmail, "/api/auth/correct-email"],
])("%s", (_name, send, path) => {
  it("sends the email and the password", async () => {
    await send(EMAIL, PASSWORD, TOKEN);

    expect(sent()).toEqual({
      path,
      body: { email: EMAIL, password: PASSWORD },
      token: TOKEN,
    });
  });

  it.each([
    [true, "done"],
    [false, "linkNotSent"],
  ])("says whether the link went out: %s", async (isLinkSent, answer) => {
    fetchStub.mockResolvedValue(Response.json({ isLinkSent }));

    expect(await send(EMAIL, PASSWORD, TOKEN)).toBe(answer);
  });
});

describe("a refused request", () => {
  it.each([
    [400, "INVALID_EMAIL", "invalidEmail"],
    [400, "INVALID_PASSWORD", "wrongPassword"],
    [400, "INVALID_TOKEN", "badLink"],
    [401, "INVALID_EMAIL_OR_PASSWORD", "wrongSignIn"],
    [403, "ALREADY_SAVED", "alreadySaved"],
    [403, "ALREADY_CONFIRMED", "alreadyConfirmed"],
    [403, "VERIFICATION_FAILED", "checkFailed"],
    [409, "EMAIL_IN_USE", "emailInUse"],
    [429, "TOO_MANY_EMAILS", "tooManyEmails"],
    [429, "TOO_MANY_GUESSES", "tooManyGuesses"],
    [503, "EMAIL_NOT_SENT", "emailNotSent"],
    [500, "SOMETHING_NEW", "failed"],
  ])("says why on a %i %s", async (status, code, failure) => {
    fetchStub.mockResolvedValue(Response.json({ code }, { status }));

    expect(await signIn(EMAIL, PASSWORD, TOKEN)).toBe(failure);
  });

  it("knows the server's own limit, which has no code", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ message: "Too many requests." }, { status: 429 }),
    );

    expect(await signIn(EMAIL, PASSWORD, TOKEN)).toBe("tooManyTries");
  });

  it("has failed when a broken server sends no JSON", async () => {
    fetchStub.mockResolvedValue(new Response("<html>", { status: 502 }));

    expect(await signIn(EMAIL, PASSWORD, TOKEN)).toBe("failed");
  });

  it("has no answer offline", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await signIn(EMAIL, PASSWORD, TOKEN)).toBe("noAnswer");
  });
});
