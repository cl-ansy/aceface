import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    await finish(requestRepayment(40_000));

    expect(fetchStub).toHaveBeenCalledWith(
      "/api/wallet/repayments",
      expect.objectContaining({ body: '{"amountCents":40000}' }),
    );
  });

  it("didn't go through when it's refused", async () => {
    answerWith(409);

    expect(await finish(requestRepayment(100))).toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("is retried with the same key when no answer comes back", async () => {
    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const isDone = await finish(requestMarker());

    const [first, second] = keys();
    expect(isDone).toBe(true);
    expect(first).toMatch(UUID);
    expect(second).toBe(first);
  });

  it("has a key of its own", async () => {
    await finish(requestMarker());
    await finish(requestMarker());

    expect(new Set(keys()).size).toBe(2);
  });

  it("gives up on a server that keeps failing", async () => {
    answerWith(500);

    expect(await finish(requestRepayment(100))).toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(ALL_TRIES);
  });
});
