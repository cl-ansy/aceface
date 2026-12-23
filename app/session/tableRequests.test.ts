import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findTable, requestNewTable } from "@/session/tableRequests";

const CODE = "ABC234";

const fetchStub = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchStub.mockReset();
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestNewTable", () => {
  it("gives the new table's code", async () => {
    fetchStub.mockResolvedValue(Response.json({ code: CODE }, { status: 201 }));

    expect(await requestNewTable()).toEqual({ kind: "made", code: CODE });
  });

  it("says when the player has made too many", async () => {
    fetchStub.mockResolvedValue(
      Response.json({ error: "tooManyTables" }, { status: 429 }),
    );

    expect(await requestNewTable()).toEqual({
      kind: "failed",
      reason: "tooManyTables",
    });
  });

  it("isn't sent again when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    await requestNewTable();

    expect(fetchStub).toHaveBeenCalledOnce();
  });

  it("says when there's no answer", async () => {
    fetchStub.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await requestNewTable()).toEqual({
      kind: "failed",
      reason: "noAnswer",
    });
  });

  it.each([401, 500])("fails on a %i", async (status) => {
    fetchStub.mockResolvedValue(new Response(null, { status }));

    expect(await requestNewTable()).toEqual({
      kind: "failed",
      reason: "failed",
    });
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
