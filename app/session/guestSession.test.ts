import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createGuestSession } from "@/session/guestSession";

const ME = "/api/me";
const SIGN_IN = "/api/auth/sign-in/anonymous";

/** The server and the cookie every tab of the browser shares. */
let isSignedIn: boolean;
let guestCount: number;
let fetchStub: ReturnType<typeof vi.fn<typeof fetch>>;
const requestToken = vi.fn<() => Promise<string>>();

function answer(path: string): Response {
  if (path === SIGN_IN) {
    isSignedIn = true;
    guestCount += 1;
    return new Response();
  }
  return new Response(null, { status: isSignedIn ? 200 : 401 });
}

/** Answers one path with a status of its own, and the rest as the server would. */
function answerWith(path: string, status: number): void {
  fetchStub.mockImplementation(async (input) =>
    input === path ? new Response(null, { status }) : answer(String(input)),
  );
}

beforeEach(() => {
  isSignedIn = false;
  guestCount = 0;
  fetchStub = vi.fn<typeof fetch>(async (input) => answer(String(input)));
  vi.stubGlobal("fetch", fetchStub);
  vi.spyOn(console, "error").mockReturnValue();
  requestToken.mockReset().mockResolvedValue("the-token");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a player who has a session", () => {
  beforeEach(() => {
    isSignedIn = true;
  });

  it("is signed in", async () => {
    expect(await createGuestSession(requestToken).signIn()).toBe("signedIn");
  });

  it("never loads Turnstile", async () => {
    await createGuestSession(requestToken).signIn();

    expect(requestToken).not.toHaveBeenCalled();
  });
});

describe("a visitor with no session", () => {
  it("becomes a guest", async () => {
    const result = await createGuestSession(requestToken).signIn();

    expect({ result, guestCount }).toEqual({
      result: "signedIn",
      guestCount: 1,
    });
  });

  it("signs in with Turnstile's token", async () => {
    await createGuestSession(requestToken).signIn();

    expect(fetchStub).toHaveBeenCalledWith(
      SIGN_IN,
      expect.objectContaining({
        method: "POST",
        headers: { "x-captcha-response": "the-token" },
      }),
    );
  });

  it("becomes one guest in two tabs opened at once", async () => {
    const results = await Promise.all([
      createGuestSession(requestToken).signIn(),
      createGuestSession(requestToken).signIn(),
    ]);

    expect({ results, guestCount }).toEqual({
      results: ["signedIn", "signedIn"],
      guestCount: 1,
    });
  });

  it("doesn't hold up another tab while Turnstile waits for a click", async () => {
    requestToken.mockReturnValueOnce(Promise.withResolvers<string>().promise);
    void createGuestSession(requestToken).signIn();

    expect(await createGuestSession(requestToken).signIn()).toBe("signedIn");
  });

  it("has their account asked for once signed in, which opens their wallet", async () => {
    await createGuestSession(requestToken).signIn();

    expect(fetchStub.mock.calls.map(([path]) => path).slice(-2)).toEqual([
      SIGN_IN,
      ME,
    ]);
  });

  it("is refused when their browser doesn't keep the cookie", async () => {
    answerWith(ME, 401);

    expect(await createGuestSession(requestToken).signIn()).toBe("refused");
  });

  it("is refused without a token", async () => {
    requestToken.mockRejectedValue(new Error("Turnstile failed with 300010"));

    const result = await createGuestSession(requestToken).signIn();

    expect({ result, guestCount }).toEqual({
      result: "refused",
      guestCount: 0,
    });
  });

  it("is refused when the server doesn't take the token", async () => {
    answerWith(SIGN_IN, 403);

    expect(await createGuestSession(requestToken).signIn()).toBe("refused");
  });

  it.each([429, 500])("can try again after a %i", async (status) => {
    answerWith(SIGN_IN, status);

    expect(await createGuestSession(requestToken).signIn()).toBe("unreachable");
  });
});

describe("a player the server can't answer for", () => {
  it.each([403, 429, 500, 503])(
    "doesn't become a new guest on a %i",
    async (status) => {
      answerWith(ME, status);

      const result = await createGuestSession(requestToken).signIn();

      expect({ result, guestCount }).toEqual({
        result: "unreachable",
        guestCount: 0,
      });
    },
  );

  it.each([
    new TypeError("Failed to fetch"),
    new DOMException("The operation timed out", "TimeoutError"),
  ])("doesn't become a new guest on %s", async (error) => {
    fetchStub.mockRejectedValue(error);

    const result = await createGuestSession(requestToken).signIn();

    expect({ result, guestCount }).toEqual({
      result: "unreachable",
      guestCount: 0,
    });
  });

  it("doesn't become a new guest when the second look fails", async () => {
    fetchStub
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const result = await createGuestSession(requestToken).signIn();

    expect({ result, guestCount }).toEqual({
      result: "unreachable",
      guestCount: 0,
    });
  });
});
