import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { MAX_TABLE_NAME_LENGTH } from "../apiContract.ts";
import {
  createTable,
  hasTable,
  MAX_TABLES_PER_IP_DAY,
  MAX_TABLES_PER_PLAYER_DAY,
  visitTable,
} from "./tableCodes.ts";
import { createGuest, ORIGIN, stubTurnstile } from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-22T12:00:00Z");
const CODE = /^[2-9A-HJKMNP-Z]{6}$/;

const db = env.DB;

let guest: Guest;
let ipCount = 0;

beforeEach(async () => {
  stubTurnstile(true);
  await db.prepare("DELETE FROM tables").run();
  guest = await createGuest();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function newIp(): string {
  ipCount += 1;
  return `198.51.100.${ipCount}`;
}

function create({
  creatorId = guest.id,
  ip = newIp(),
  afterMs = 0,
}: {
  creatorId?: string;
  ip?: string;
  afterMs?: number;
} = {}): Promise<string | null> {
  return createTable(db, creatorId, ip, null, new Date(START + afterMs));
}

async function createOne(afterMs = 0): Promise<string> {
  const code = await create({ afterMs });
  if (code === null) {
    throw new Error("The player is past a limit");
  }
  return code;
}

/** As many new players as it takes to make that many tables within their own limits. */
async function creatorsOf(count: number): Promise<ReadonlyArray<string>> {
  const guests = await Promise.all(
    Array.from({ length: Math.ceil(count / MAX_TABLES_PER_PLAYER_DAY) }, () =>
      createGuest(),
    ),
  );
  return Array.from(
    { length: count },
    (_, index) =>
      guests[Math.floor(index / MAX_TABLES_PER_PLAYER_DAY)]?.id ?? "",
  );
}

function made(codes: ReadonlyArray<string | null>): number {
  return codes.filter((code) => code !== null).length;
}

const UNNAMED_BODY = '{"name":null}';

function postTable({
  origin = ORIGIN,
  ip = newIp(),
  body = UNNAMED_BODY,
}: {
  origin?: string;
  ip?: string;
  body?: string | null;
} = {}): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables`, {
    method: "POST",
    headers: { origin, cookie: guest.cookie, "cf-connecting-ip": ip },
    body,
  });
}

function postNamed(name: string): Promise<Response> {
  return postTable({ body: JSON.stringify({ name }) });
}

async function storedNames(): Promise<ReadonlyArray<unknown>> {
  const { results } = await db
    .prepare("SELECT name FROM tables")
    .all<{ name: string | null }>();
  return results.map(({ name }) => name);
}

function getTable(query: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables${query}`, {
    headers: { cookie: guest.cookie },
  });
}

describe("POST /api/tables", () => {
  test("answers with the new table's code", async () => {
    const response = await postTable();

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      code: expect.stringMatching(CODE),
    });
  });

  test("is refused from another origin", async () => {
    expect((await postTable({ origin: "https://example.com" })).status).toBe(
      403,
    );
  });

  test("says when the player has made too many", async () => {
    for (let count = 0; count < MAX_TABLES_PER_PLAYER_DAY; count += 1) {
      await postTable();
    }

    const response = await postTable();

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "tooManyTables" });
  });

  test("counts an IPv6 customer's addresses as one", async () => {
    await postTable({ ip: "2001:db8:1:2::3" });
    await postTable({ ip: "2001:db8:1:9::4" });

    const ips = await db
      .prepare("SELECT count(DISTINCT ip) AS n FROM tables")
      .first<number>("n");
    expect(ips).toBe(1);
  });

  test("keeps the tidied name", async () => {
    await postNamed("  Night   Owls ");

    expect(await storedNames()).toEqual(["Night Owls"]);
  });

  test("takes only spaces as no name", async () => {
    await postNamed("   ");

    expect(await storedNames()).toEqual([null]);
  });

  test("refuses a name strangers shouldn't see", async () => {
    const response = await postNamed("fuck");

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "nameNotAllowed" });
  });

  test("makes no table for a name it refuses", async () => {
    await postNamed("n".repeat(MAX_TABLE_NAME_LENGTH + 1));

    expect(await storedNames()).toEqual([]);
  });

  test.each([
    null,
    "not json",
    "{}",
    '{"name":7}',
    '{"isListed":false,"name":null}',
  ])("refuses the body %s", async (body) => {
    const response = await postTable({ body });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalidTable" });
  });

  test("refuses a body too large to be a table", async () => {
    const response = await postTable({
      body: `${UNNAMED_BODY}${" ".repeat(1024)}`,
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "bodyTooLarge" });
  });
});

describe("GET /api/tables", () => {
  test("finds a table by its code in either case", async () => {
    const code = await createOne();

    const response = await getTable(`?code=${code.toLowerCase()}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code });
  });

  test.each(["?code=222222", "?code=main", "?code=O0O0O0", ""])(
    "finds none for %s",
    async (query) => {
      const response = await getTable(query);

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "tableNotFound" });
    },
  );
});

describe("a player", () => {
  test("makes no more than their daily limit from any IP", async () => {
    for (let count = 0; count < MAX_TABLES_PER_PLAYER_DAY; count += 1) {
      await createOne();
    }

    expect(await create()).toBeNull();
  });

  test("makes more once a day has passed", async () => {
    for (let count = 0; count < MAX_TABLES_PER_PLAYER_DAY; count += 1) {
      await createOne();
    }

    expect(await create({ afterMs: DAY_MS })).not.toBeNull();
  });

  test("makes only their limit in requests that arrive together", async () => {
    const codes = await Promise.all(
      Array.from({ length: MAX_TABLES_PER_PLAYER_DAY * 2 }, () => create()),
    );

    expect(made(codes)).toBe(MAX_TABLES_PER_PLAYER_DAY);
  });
});

describe("an IP", () => {
  test("makes no more than its daily limit, whoever asks", async () => {
    const ip = newIp();
    for (const creatorId of await creatorsOf(MAX_TABLES_PER_IP_DAY)) {
      await create({ creatorId, ip });
    }

    expect(await create({ ip })).toBeNull();
  });

  test("makes only its limit in requests that arrive together", async () => {
    const ip = newIp();
    const creators = await creatorsOf(MAX_TABLES_PER_IP_DAY * 2);

    const codes = await Promise.all(
      creators.map((creatorId) => create({ creatorId, ip })),
    );

    expect(made(codes)).toBe(MAX_TABLES_PER_IP_DAY);
  });
});

test("a code that's taken is picked again", async () => {
  let draws = 0;
  vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
    if (ArrayBuffer.isView(array)) {
      // The same six characters twice, then another six.
      new DataView(array.buffer).setUint32(0, draws < 12 ? 0 : 1, true);
      draws += 1;
    }
    return array;
  });

  expect([await create(), await create()]).toEqual(["222222", "333333"]);
});

describe("a table nobody has opened", () => {
  test("goes when another is made a day later", async () => {
    const code = await createOne();

    await createOne(DAY_MS);

    expect(await hasTable(db, code)).toBe(false);
  });

  test("stays until then", async () => {
    const code = await createOne();

    await createOne(DAY_MS - 1000);

    expect(await hasTable(db, code)).toBe(true);
  });
});

test("a table someone has opened stays when another is made", async () => {
  const code = await createOne();
  await visitTable(db, code, guest.id, new Date(START));

  await createOne(DAY_MS);

  expect(await hasTable(db, code)).toBe(true);
});
