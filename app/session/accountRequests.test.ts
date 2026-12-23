import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addEmail,
  requestAddCode,
  requestSignInCode,
  signIn,
  signOut,
} from "@/session/accountRequests";

const EMAIL = "ada@example.com";
const CODE = "123456";
const TOKEN = "a-token";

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
      "asks for a code to add an email",
      () => requestAddCode(EMAIL, TOKEN),
      {
        path: "/api/auth/email-otp/request-email-change",
        body: { newEmail: EMAIL },
        token: TOKEN,
      },
    ],
    [
      "adds an email",
      () => addEmail(EMAIL, CODE),
      {
        path: "/api/auth/email-otp/change-email",
        body: { newEmail: EMAIL, otp: CODE },
        token: null,
      },
    ],
    [
      "asks for a code to sign in",
      () => requestSignInCode(EMAIL, TOKEN),
      {
        path: "/api/auth/email-otp/send-verification-otp",
        body: { email: EMAIL, type: "sign-in" },
        token: TOKEN,
      },
    ],
    [
      "signs in",
      () => signIn(EMAIL, CODE, TOKEN),
      {
        path: "/api/auth/sign-in/email-otp",
        body: { email: EMAIL, otp: CODE },
        token: TOKEN,
      },
    ],
    [
      "signs out",
      () => signOut(),
      { path: "/api/auth/sign-out", body: {}, token: null },
    ],
  ])("%s", async (_name, send, expected) => {
    const answer = await send();

    expect({ answer, ...sent() }).toEqual({ answer: "done", ...expected });
  });
});

describe("a refused request", () => {
  it.each([
    [400, "INVALID_OTP", "wrongCode"],
    [400, "INVALID_EMAIL", "invalidEmail"],
    [403, "EMAIL_ALREADY_SET", "emailAlreadySet"],
    [403, "VERIFICATION_FAILED", "checkFailed"],
    [409, "EMAIL_IN_USE", "emailInUse"],
    [429, "TOO_MANY_EMAILS", "tooManyEmails"],
    [503, "EMAIL_NOT_SENT", "emailNotSent"],
    [500, "SOMETHING_NEW", "failed"],
  ])("says why on a %i %s", async (status, code, failure) => {
    fetchStub.mockResolvedValue(Response.json({ code }, { status }));

    expect(await addEmail(EMAIL, CODE)).toBe(failure);
  });

  it("knows the server's own limit, which has no code", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ message: "Too many requests." }, { status: 429 }),
    );

    expect(await addEmail(EMAIL, CODE)).toBe("tooManyTries");
  });

  it("has failed when a broken server sends no JSON", async () => {
    fetchStub.mockResolvedValue(new Response("<html>", { status: 502 }));

    expect(await addEmail(EMAIL, CODE)).toBe("failed");
  });

  it("has no answer offline", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await addEmail(EMAIL, CODE)).toBe("noAnswer");
  });
});
