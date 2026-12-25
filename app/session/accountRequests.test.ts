import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  changePassword,
  pickName,
  requestLink,
  setPassword,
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
      "asks for a link to save an account",
      () => requestLink("save", EMAIL, TOKEN),
      "/request-save",
      { email: EMAIL },
      TOKEN,
    ],
    [
      "asks for a link to reset a password",
      () => requestLink("reset", EMAIL, TOKEN),
      "/request-password-reset",
      { email: EMAIL },
      TOKEN,
    ],
    [
      "sets a password",
      () => setPassword(LINK_TOKEN, NEW_PASSWORD),
      "/set-password",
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
    [
      "picks a name, with a phone's curly apostrophe made plain",
      () => pickName("Ada’s ace"),
      "/update-user",
      { username: "Ada's ace" },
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

describe("a refused request", () => {
  it.each([
    [400, "INVALID_BODY", "failed"],
    [400, "INVALID_EMAIL", "invalidEmail"],
    [400, "INVALID_PASSWORD", "wrongPassword"],
    [400, "INVALID_TOKEN", "badLink"],
    [400, "USERNAME_TOO_SHORT", "nameTooShort"],
    [400, "USERNAME_TOO_LONG", "nameTooLong"],
    [400, "INVALID_USERNAME", "nameNotAllowed"],
    [400, "USERNAME_IS_ALREADY_TAKEN", "nameTaken"],
    [401, "INVALID_EMAIL_OR_PASSWORD", "wrongSignIn"],
    [401, "UNAUTHORIZED", "sessionEnded"],
    [403, "ALREADY_SAVED", "alreadySaved"],
    [403, "NAME_ALREADY_PICKED", "nameAlreadyPicked"],
    [403, "NOT_SAVED", "failed"],
    [403, "VERIFICATION_FAILED", "checkFailed"],
    [409, "EMAIL_IN_USE", "emailInUse"],
    [413, "BODY_TOO_LARGE", "failed"],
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
