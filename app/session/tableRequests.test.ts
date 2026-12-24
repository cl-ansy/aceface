import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  findTable,
  requestLobby,
  requestNewTable,
} from "@/session/tableRequests";

const CODE = "ABC234";
const NIGHT_OWLS = {
  code: CODE,
  name: "Night Owls",
  game: "blackjack",
  minBetCents: 100,
  seats: 7,
  seatsTaken: 1,
};

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The body sent for a table made with this name. */
async function bodyFor(name: string): Promise<string> {
  fetchStub.mockResolvedValue(Response.json({ code: CODE }, { status: 201 }));
  await requestNewTable(name);
  return String(fetchStub.mock.calls[0]?.[1]?.body);
}

describe("requestNewTable's body", () => {
  it("has only the name, since the server refuses anything else", async () => {
    expect(await bodyFor("Night Owls")).toBe('{"name":"Night Owls"}');
  });

  it.each(["Ada’s table", "Ada‘s table"])(
    "straightens the apostrophe in %s",
    async (name) => {
      expect(await bodyFor(name)).toBe(`{"name":"Ada's table"}`);
    },
  );

  it.each(["", "  "])("has no name for '%s'", async (name) => {
    expect(await bodyFor(name)).toBe('{"name":null}');
  });
});

describe("requestNewTable", () => {
  it("gives the new table's code", async () => {
    fetchStub.mockResolvedValue(Response.json({ code: CODE }, { status: 201 }));

    expect(await requestNewTable("")).toEqual({
      kind: "made",
      code: CODE,
    });
  });

  it("says when the player has made too many", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "tooManyTables" }, { status: 429 }),
    );

    expect(await requestNewTable("")).toEqual({
      kind: "failed",
      reason: "tooManyTables",
    });
  });

  it("doesn't call another 429 the daily limit", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "tooManyRequests" }, { status: 429 }),
    );

    expect(await requestNewTable("")).toEqual({
      kind: "failed",
      reason: "failed",
    });
  });

  it("says when the name is refused", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "nameNotAllowed" }, { status: 400 }),
    );

    expect(await requestNewTable("é")).toEqual({
      kind: "failed",
      reason: "nameNotAllowed",
    });
  });

  it("doesn't blame the name for another bad body", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "invalidTable" }, { status: 400 }),
    );

    expect(await requestNewTable("")).toEqual({
      kind: "failed",
      reason: "failed",
    });
  });

  it("isn't sent again when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    await requestNewTable("");

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("says when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await requestNewTable("")).toEqual({
      kind: "failed",
      reason: "noAnswer",
    });
  });

  it.each([400, 401, 500])("fails on a %i", async (status) => {
    fetchStub.mockResolvedValue(new Response(null, { status }));

    expect(await requestNewTable("")).toEqual({
      kind: "failed",
      reason: "failed",
    });
  });
});

describe("requestLobby", () => {
  it("gives the tables in the order they came", async () => {
    const main = { ...NIGHT_OWLS, code: "main", name: null };
    fetchStub.mockResolvedValue(Response.json({ tables: [NIGHT_OWLS, main] }));

    expect(await requestLobby()).toEqual({
      kind: "listed",
      tables: [NIGHT_OWLS, main],
    });
  });

  it("isn't answered from the browser's cache", async () => {
    fetchStub.mockResolvedValue(Response.json({ tables: [] }));

    await requestLobby();

    expect(fetchStub).toHaveBeenCalledWith(
      "/api/lobby",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("says when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await requestLobby()).toEqual({
      kind: "failed",
      reason: "noAnswer",
    });
  });

  it.each([401, 500])("fails on a %i", async (status) => {
    fetchStub.mockResolvedValue(new Response(null, { status }));

    expect(await requestLobby()).toEqual({ kind: "failed", reason: "failed" });
  });

  it("fails on a list it can't read", async () => {
    fetchStub.mockResolvedValue(Response.json({ tables: [{ code: CODE }] }));

    expect(await requestLobby()).toEqual({ kind: "failed", reason: "failed" });
  });
});

describe("findTable", () => {
  it("gives the code as the server has it", async () => {
    fetchStub.mockResolvedValue(Response.json({ code: CODE }));

    expect(await findTable("abc234")).toEqual({ kind: "found", code: CODE });
  });

  it("asks for what was typed, whatever is in it", async () => {
    fetchStub.mockResolvedValue(new Response(null, { status: 404 }));

    await findTable("a&b c");

    expect(fetchStub.mock.calls[0]?.[0]).toBe("/api/tables?code=a%26b%20c");
  });

  it("is missing on a 404", async () => {
    fetchStub.mockResolvedValue(new Response(null, { status: 404 }));

    expect(await findTable(CODE)).toEqual({ kind: "missing" });
  });

  it.each([401, 500, 503])("isn't missing on a %i", async (status) => {
    fetchStub.mockResolvedValue(new Response(null, { status }));

    expect(await findTable(CODE)).toEqual({ kind: "failed", reason: "failed" });
  });

  it("isn't missing when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await findTable(CODE)).toEqual({
      kind: "failed",
      reason: "noAnswer",
    });
  });
});
