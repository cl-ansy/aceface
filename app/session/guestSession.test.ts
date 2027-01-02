import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import {
  announceAccountChange,
  hasEmailAccount,
  onAccountChange,
  rememberEmailAccount,
} from "@/session/account";
import { createGuestSession, LOCK_TIMEOUT_MS } from "@/session/guestSession";
import type { SignInResult } from "@/session/guestSession";

import type { MeAnswer } from "../../apiContract.ts";

const ME = "/api/me";
const SIGN_IN = "/api/auth/sign-in/anonymous";
const GUEST: MeAnswer = {
  user: {
    id: "guest-1",
    email: null,
    name: "Guest 4821",
    canPickName: false,
  },
  tableId: null,
  balanceCents: 0,
};

/** The server and the cookie every tab of the browser shares. */
let isSignedIn: boolean;
let guestCount: number;
let fetchStub: ReturnType<typeof vi.fn<typeof fetch>>;
const onAccount = vi.fn<(me: MeAnswer | null) => void>();
const requestToken = vi.fn<(signal: AbortSignal) => Promise<string>>();

function answer(path: string): Response {
  if (path === SIGN_IN) {
    isSignedIn = true;
    guestCount += 1;
    return new Response();
  }
  return isSignedIn
    ? Response.json(GUEST)
    : new Response(null, { status: 401 });
}

/** Answers one path with a status of its own, and the rest as the server would. */
function answerWith(path: string, status: number): void {
  fetchStub.mockImplementation(async (input) =>
    input === path ? new Response(null, { status }) : answer(String(input)),
  );
}

/** Turnstile's box with nobody ticking it, which goes only when it's aborted. */
function waitForClick(signal: AbortSignal): Promise<string> {
  const { promise, reject } = Promise.withResolvers<string>();
  const stop = () => {
    reject(new Error("Turnstile isn't needed any more"));
  };
  signal.addEventListener("abort", stop);
  if (signal.aborted) {
    stop();
  }
  return promise;
}

/** The browser's channels that are open, from here on. */
function stubChannels(): ReadonlySet<BroadcastChannel> {
  const open = new Set<BroadcastChannel>();
  vi.stubGlobal(
    "BroadcastChannel",
    class extends BroadcastChannel {
      constructor(name: string) {
        super(name);
        open.add(this);
      }
      override close(): void {
        open.delete(this);
        super.close();
      }
    },
  );
  return open;
}

beforeEach(() => {
  stubLocalStorage();
  onAccount.mockReset();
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
    expect(await createGuestSession(requestToken, onAccount).signIn()).toBe(
      "signedIn",
    );
  });

  it("never loads Turnstile", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(requestToken).not.toHaveBeenCalled();
  });
});

describe("a visitor with no session", () => {
  it("becomes a guest", async () => {
    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "signedIn",
      guestCount: 1,
    });
  });

  it("signs in with Turnstile's token", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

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
      createGuestSession(requestToken, onAccount).signIn(),
      createGuestSession(requestToken, onAccount).signIn(),
    ]);

    expect({ results, guestCount }).toEqual({
      results: ["signedIn", "signedIn"],
      guestCount: 1,
    });
  });

  it("doesn't hold up another tab while Turnstile waits for a click", async () => {
    requestToken.mockImplementationOnce(waitForClick);
    const waiting = createGuestSession(requestToken, onAccount).signIn();

    expect(await createGuestSession(requestToken, onAccount).signIn()).toBe(
      "signedIn",
    );
    await waiting;
  });

  it("has their account asked for once signed in, which opens their wallet", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(fetchStub.mock.calls.map(([path]) => path).slice(-2)).toEqual([
      SIGN_IN,
      ME,
    ]);
  });

  it("can't play in a browser that doesn't keep the cookie", async () => {
    answerWith(ME, 401);

    expect(await createGuestSession(requestToken, onAccount).signIn()).toBe(
      "unsupported",
    );
  });

  it.each([
    ["has no locks", undefined],
    [
      "refuses the lock",
      {
        request: () =>
          Promise.reject(new DOMException("No storage", "SecurityError")),
      },
    ],
  ])("doesn't become a guest in a browser that %s", async (_name, locks) => {
    vi.stubGlobal("navigator", { locks });

    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "unsupported",
      guestCount: 0,
    });
  });

  it("can try again when another tab never lets go of the lock", async () => {
    const giveUp = new AbortController();
    const never = new AbortController().signal;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
      ms === LOCK_TIMEOUT_MS ? giveUp.signal : never,
    );
    const held = Promise.withResolvers<void>();
    const otherTab = navigator.locks.request(
      "gambaly.guestSignIn",
      () => held.promise,
    );
    const result = createGuestSession(requestToken, onAccount).signIn();
    await vi.waitFor(async () => {
      expect((await navigator.locks.query()).pending).toHaveLength(1);
    });

    giveUp.abort(new DOMException("Timed out", "TimeoutError"));

    expect(await result).toBe("unreachable");
    held.resolve();
    await otherTab;
  });

  it("is refused without a token", async () => {
    requestToken.mockRejectedValue(new Error("Turnstile failed with 300010"));

    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "refused",
      guestCount: 0,
    });
  });

  it("is refused when the server doesn't take the token", async () => {
    answerWith(SIGN_IN, 403);

    expect(await createGuestSession(requestToken, onAccount).signIn()).toBe(
      "refused",
    );
  });

  it.each([409, 429, 500])("can try again after a %i", async (status) => {
    answerWith(SIGN_IN, status);

    expect(await createGuestSession(requestToken, onAccount).signIn()).toBe(
      "unreachable",
    );
  });
});

describe("the browser's other tabs", () => {
  const heard = vi.fn<() => void>();
  let stopListening: () => void;

  beforeEach(() => {
    heard.mockReset();
    stopListening = onAccountChange(heard);
  });

  afterEach(() => {
    stopListening();
  });

  it("hear of a new guest", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    await vi.waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
  });

  it("hear nothing from a tab that finds its session, so none sets off another", async () => {
    isSignedIn = true;
    const posted = vi.spyOn(BroadcastChannel.prototype, "postMessage");

    await createGuestSession(requestToken, onAccount).signIn();

    expect(posted).not.toHaveBeenCalled();
  });
});

describe("a tab waiting for a click when another tab changes the account", () => {
  let result: Promise<SignInResult>;

  beforeEach(async () => {
    requestToken.mockImplementationOnce(waitForClick);
    result = createGuestSession(requestToken, onAccount).signIn();
    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledOnce();
    });
  });

  it("is signed in as the other tab's guest", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect({ result: await result, guestCount }).toEqual({
      result: "signedIn",
      guestCount: 1,
    });
  });

  it("waits again when there's still no session", async () => {
    requestToken.mockImplementationOnce(waitForClick);

    announceAccountChange();

    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledTimes(2);
    });
    expect(guestCount).toBe(0);
    isSignedIn = true;
    announceAccountChange();
    await result;
  });

  it("doesn't become a guest when the server can't say who they are", async () => {
    answerWith(ME, 500);

    announceAccountChange();

    expect({ result: await result, guestCount }).toEqual({
      result: "unreachable",
      guestCount: 0,
    });
  });
});

describe("a page that signs in for its lobby and its table at once", () => {
  it("makes one guest", async () => {
    const session = createGuestSession(requestToken, onAccount);

    const results = await Promise.all([session.signIn(), session.signIn()]);

    expect({ results, guestCount }).toEqual({
      results: ["signedIn", "signedIn"],
      guestCount: 1,
    });
  });

  it("asks Turnstile once", async () => {
    const session = createGuestSession(requestToken, onAccount);

    await Promise.all([session.signIn(), session.signIn()]);

    expect(requestToken).toHaveBeenCalledOnce();
  });

  it("asks again on the next try", async () => {
    const session = createGuestSession(requestToken, onAccount);
    answerWith(ME, 500);
    await session.signIn();
    fetchStub.mockImplementation(async (input) => answer(String(input)));

    expect(await session.signIn()).toBe("signedIn");
  });
});

describe("listening for another tab's change", () => {
  it("starts before the first look at the account", async () => {
    const firstLook = Promise.withResolvers<Response>();
    fetchStub.mockReturnValueOnce(firstLook.promise);
    requestToken.mockImplementationOnce(waitForClick);
    const result = createGuestSession(requestToken, onAccount).signIn();
    isSignedIn = true;
    announceAccountChange();

    firstLook.resolve(new Response(null, { status: 401 }));

    expect(await result).toBe("signedIn");
  });

  it("stops once the sign-in settles", async () => {
    const open = stubChannels();

    await createGuestSession(requestToken, onAccount).signIn();

    expect(open.size).toBe(0);
  });

  it("stops for a wait that ended before the next one starts", async () => {
    const open = stubChannels();
    requestToken
      .mockImplementationOnce(waitForClick)
      .mockImplementationOnce(waitForClick);
    const result = createGuestSession(requestToken, onAccount).signIn();
    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledOnce();
    });
    announceAccountChange();
    await vi.waitFor(() => {
      expect(requestToken).toHaveBeenCalledTimes(2);
    });

    expect(open.size).toBe(1);
    isSignedIn = true;
    announceAccountChange();
    await result;
  });
});

describe("who the player is", () => {
  it("is told when they're signed in", async () => {
    isSignedIn = true;

    await createGuestSession(requestToken, onAccount).signIn();

    expect(onAccount).toHaveBeenCalledExactlyOnceWith(GUEST);
  });

  it("is told once they've become a guest", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(onAccount).toHaveBeenCalledExactlyOnceWith(GUEST);
  });
});

describe("a player signed out of an account with an email", () => {
  beforeEach(rememberEmailAccount);

  it("doesn't become a new guest", async () => {
    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "signedOut",
      guestCount: 0,
    });
  });

  it("is told to be nobody", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(onAccount).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("is still remembered on the next try", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(hasEmailAccount()).toBe(true);
  });
});

describe("a visitor who opens a link to an account while Turnstile waits", () => {
  beforeEach(() => {
    requestToken.mockImplementation(async () => {
      rememberEmailAccount();
      return "the-token";
    });
  });

  it("doesn't become a new guest", async () => {
    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "signedOut",
      guestCount: 0,
    });
  });

  it("is told to be nobody", async () => {
    await createGuestSession(requestToken, onAccount).signIn();

    expect(onAccount).toHaveBeenCalledExactlyOnceWith(null);
  });
});

describe("a banned player", () => {
  it.each([
    ["a guest's browser", () => {}],
    ["a browser that had an account with an email", rememberEmailAccount],
  ])("doesn't become a new guest in %s", async (_name, arrange) => {
    arrange();
    fetchStub.mockImplementation(async (input) =>
      input === ME
        ? Response.json({ error: "banned" }, { status: 403 })
        : answer(String(input)),
    );

    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({ result: "banned", guestCount: 0 });
  });
});

describe("a player the server can't answer for", () => {
  it.each([403, 429, 500, 503])(
    "doesn't become a new guest on a %i",
    async (status) => {
      answerWith(ME, status);

      const result = await createGuestSession(requestToken, onAccount).signIn();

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

    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "unreachable",
      guestCount: 0,
    });
  });

  it("doesn't become a new guest when the second look fails", async () => {
    fetchStub
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const result = await createGuestSession(requestToken, onAccount).signIn();

    expect({ result, guestCount }).toEqual({
      result: "unreachable",
      guestCount: 0,
    });
  });
});
