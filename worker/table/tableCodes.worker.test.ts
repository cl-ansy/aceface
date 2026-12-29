import { exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { addCodedTable } from "../testing/codedTables.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";

let guest: Guest;

beforeEach(async () => {
  stubTurnstile(true);
  guest = await createGuest();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function getTable(query: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables${query}`, {
    headers: { cookie: guest.cookie },
  });
}

describe("GET /api/tables", () => {
  test("finds a table by its code in either case", async () => {
    const code = await addCodedTable(guest.id);

    const response = await getTable(`?code=${code.toLowerCase()}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code });
  });

  test("finds a roulette table by its code in lower case", async () => {
    const code = await addCodedTable(guest.id, { game: "roulette" });

    const response = await getTable(`?code=${code.toLowerCase()}`);

    expect(await response.json()).toEqual({ code });
  });

  test.each([
    "?code=222222",
    "?code=main",
    "?code=roulette",
    "?code=O0O0O0",
    "",
  ])("finds none for %s", async (query) => {
    const response = await getTable(query);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "tableNotFound" });
  });
});
