import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubLocalStorage } from "@/lib/testing/fakeStorage";
import { hasEmailAccount, readAccount } from "@/session/account";

const GUEST = {
  id: "guest-1",
  email: null,
  name: "Guest 4821",
  canPickName: false,
};
const PLAYER = {
  id: "player-1",
  email: "ada@example.com",
  name: "ada lovelace",
  canPickName: true,
};

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  stubLocalStorage();
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function answerWith(user: unknown): void {
  fetchStub.mockResolvedValue(
    Response.json({ user, tableId: null, balanceCents: 0 }),
  );
}

describe("readAccount", () => {
  it.each([GUEST, PLAYER])("finds $id", async (user) => {
    answerWith({ ...user, isAnonymous: user.email === null });

    expect(await readAccount()).toEqual({
      user,
      tableId: null,
      balanceCents: 0,
    });
  });

  it("says which table has the player's money", async () => {
    fetchStub.mockResolvedValue(
      Response.json({
        user: GUEST,
        tableId: "K7M2QX-roulette-1",
        balanceCents: 0,
      }),
    );

    expect(await readAccount()).toMatchObject({ tableId: "K7M2QX-roulette-1" });
  });

  it("is signed out on a 401", async () => {
    fetchStub.mockResolvedValue(new Response(null, { status: 401 }));

    expect(await readAccount()).toBe("signedOut");
  });

  it("is banned on a 403 that says so", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "banned" }, { status: 403 }),
    );

    expect(await readAccount()).toBe("banned");
  });

  it.each([403, 429, 500])("can't tell on a %i", async (status) => {
    fetchStub.mockResolvedValue(new Response(null, { status }));

    expect(await readAccount()).toBe("unreachable");
  });

  it("can't tell offline", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await readAccount()).toBe("unreachable");
  });

  it("can't tell from an answer that isn't an account", async () => {
    fetchStub.mockResolvedValue(new Response("<html>"));

    expect(await readAccount()).toBe("unreachable");
  });
});

describe("hasEmailAccount", () => {
  it("is true once the browser has been on an account with an email", async () => {
    answerWith(PLAYER);

    await readAccount();

    expect(hasEmailAccount()).toBe(true);
  });

  it("is false for a guest's browser", async () => {
    answerWith(GUEST);

    await readAccount();

    expect(hasEmailAccount()).toBe(false);
  });
});
