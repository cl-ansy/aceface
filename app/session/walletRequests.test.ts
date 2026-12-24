import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionEndedError } from "@/connection/TableConnection";
import {
  requestBankruptcy,
  requestMarker,
  requestRepayment,
  RETRY_WAITS_MS,
} from "@/session/walletRequests";

const ALL_TRIES = RETRY_WAITS_MS.length + 1;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  fetchStub.mockReset().mockImplementation(async () => new Response());
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function answerWith(status: number): void {
  fetchStub.mockImplementation(async () => new Response(null, { status }));
}

function keys(): ReadonlyArray<string | null> {
  return fetchStub.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get("idempotency-key"),
  );
}

/** Runs a request to its end, through any waits. */
async function finish(request: Promise<boolean>): Promise<boolean> {
  await vi.runAllTimersAsync();
  return request;
}

const KEY = "5e0c1f0a-8f0e-4b52-9d0f-6f3f0c8f2a11";

describe("a wallet request", () => {
  it.each([
    ["/api/wallet/markers", requestMarker],
    ["/api/wallet/bankruptcies", requestBankruptcy],
  ])("posts to %s", async (path, request) => {
    expect(await finish(request())).toBe(true);
    expect(fetchStub).toHaveBeenCalledWith(
      path,
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("sends how much to pay back", async () => {
    await finish(requestRepayment(40_000, KEY));

    expect(fetchStub).toHaveBeenCalledWith(
      "/api/wallet/repayments",
      expect.objectContaining({ body: '{"amountCents":40000}' }),
    );
  });

  it("pays back with the key it's given, on every try", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const isDone = await finish(requestRepayment(100, KEY));

    expect({ isDone, keys: keys() }).toEqual({
      isDone: true,
      keys: [KEY, KEY],
    });
  });

  it("asks for a marker with the same key on every try", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await finish(requestMarker());

    const [first, second] = keys();
    expect(first).toMatch(UUID);
    expect(second).toBe(first);
  });

  it("asks for each marker with a key of its own", async () => {
    await finish(requestMarker());
    await finish(requestMarker());

    expect(new Set(keys()).size).toBe(2);
  });

  it("didn't go through when the wallet says so", async () => {
    answerWith(409);

    expect(await finish(requestRepayment(100, KEY))).toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("ends at once on a 401", async () => {
    answerWith(401);
    const outcome = expect(requestRepayment(100, KEY)).rejects.toThrow(
      SessionEndedError,
    );

    await vi.runAllTimersAsync();

    await outcome;
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("ends on a 401 that follows an unanswered try", async () => {
    answerWith(401);
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const outcome = expect(requestRepayment(100, KEY)).rejects.toThrow(
      SessionEndedError,
    );

    await vi.runAllTimersAsync();

    await outcome;
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it.each([403, 429, 500, 503])(
    "doesn't say whether it went through on a %i",
    async (status) => {
      fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      answerWith(status);
      const request = requestRepayment(100, KEY);
      const outcome = expect(request).rejects.toThrow("No answer");

      await vi.runAllTimersAsync();

      await outcome;
      expect(fetchStub).toHaveBeenCalledTimes(ALL_TRIES);
    },
  );
});

describe("a request that lands but loses its answer", () => {
  it("pays back once, and says so", async () => {
    const paid = new Map<string | null, number>();
    fetchStub.mockImplementation(async (_path, init) => {
      const key = new Headers(init?.headers).get("idempotency-key");
      const isRepeat = paid.has(key);
      paid.set(key, 100);
      if (!isRepeat) {
        throw new TypeError("Failed to fetch");
      }
      return Response.json({ applied: false });
    });

    const isDone = await finish(requestRepayment(100, KEY));

    expect({ isDone, paid: [...paid] }).toEqual({
      isDone: true,
      paid: [[KEY, 100]],
    });
  });

  it("is done when the debt is gone by a bankruptcy's retry", async () => {
    fetchStub
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue(Response.json({ error: "noDebt" }, { status: 409 }));

    expect(await finish(requestBankruptcy())).toBe(true);
  });
});

describe("a bankruptcy that's refused", () => {
  it.each(["noDebt", "notBroke", "alreadyBankruptToday"])(
    "didn't go through on a first %s",
    async (error) => {
      fetchStub.mockResolvedValue(Response.json({ error }, { status: 409 }));

      expect(await finish(requestBankruptcy())).toBe(false);
    },
  );

  it.each(["alreadyBankruptToday", "notBroke"])(
    "doesn't say whether it went through when a retry gets %s",
    async (error) => {
      fetchStub
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValue(Response.json({ error }, { status: 409 }));
      const outcome = expect(requestBankruptcy()).rejects.toThrow(error);

      await vi.runAllTimersAsync();

      await outcome;
    },
  );
});
