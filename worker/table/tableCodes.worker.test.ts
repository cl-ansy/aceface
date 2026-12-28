import { exports } from "cloudflare:workers";
import { DatabaseError } from "pg";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { MAX_TABLE_NAME_LENGTH } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import {
  createTable,
  hasTable,
  MAX_TABLES_PER_IP_DAY,
  MAX_TABLES_PER_PLAYER_DAY,
  visitTable,
} from "./tableCodes.ts";
import { requestPool } from "../postgres.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { endClients, raceRequests } from "../testing/postgresRaces.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-22T12:00:00Z");
const CODE = /^[2-9A-HJKMNP-Z]{6}$/;
const ROULETTE_CODE = /^R[2-9A-HJKMNP-Z]{6}$/;

const db = requestPool();

afterAll(() => db.end());

let guest: Guest;
let ipCount = 0;

beforeEach(async () => {
  stubTurnstile(true);
  await db.query("DELETE FROM live_tables");
  guest = await createGuest();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await endClients();
});

function newIp(): string {
  ipCount += 1;
  return `198.51.100.${ipCount}`;
}

function create({
  creatorId = guest.id,
  key = crypto.randomUUID(),
  ip = newIp(),
  name = null,
  game = "blackjack",
  afterMs = 0,
}: {
  creatorId?: string;
  key?: string;
  ip?: string;
  name?: string | null;
  game?: GameName;
  afterMs?: number;
} = {}): Promise<string | null> {
  return createTable(
    db,
    creatorId,
    key,
    ip,
    name,
    game,
    new Date(START + afterMs),
  );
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
  key = crypto.randomUUID(),
  ip = newIp(),
  body = UNNAMED_BODY,
}: {
  origin?: string;
  key?: string | null;
  ip?: string;
  body?: string | null;
} = {}): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables`, {
    method: "POST",
    headers: {
      origin,
      cookie: guest.cookie,
      "cf-connecting-ip": ip,
      ...(key === null ? null : { "idempotency-key": key }),
    },
    body,
  });
}

function postNamed(name: string): Promise<Response> {
  return postTable({ body: JSON.stringify({ name }) });
}

async function storedNames(): Promise<ReadonlyArray<unknown>> {
  const { rows } = await db.query<{ name: string | null }>(
    "SELECT name FROM live_tables",
  );
  return rows.map(({ name }) => name);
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

  test("makes a roulette table when it's asked to", async () => {
    const response = await postTable({
      body: '{"name":null,"game":"roulette"}',
    });

    expect(await response.json()).toEqual({
      code: expect.stringMatching(ROULETTE_CODE),
    });
  });

  test("makes a blackjack table when it's asked to", async () => {
    const response = await postTable({
      body: '{"name":null,"game":"blackjack"}',
    });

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

    const { rows } = await db.query(
      "SELECT count(DISTINCT ip) AS ips FROM live_tables",
    );
    expect(rows).toEqual([{ ips: 1 }]);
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
    '{"name":null,"game":"poker"}',
    '{"name":null,"game":null}',
  ])("refuses the body %s", async (body) => {
    const response = await postTable({ body });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalidTable" });
  });

  test.each([null, "not a uuid"])(
    "needs an idempotency key, not %s",
    async (key) => {
      const response = await postTable({ key });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "idempotencyKeyRequired",
      });
    },
  );

  test("answers a repeat with the first table's code", async () => {
    const key = crypto.randomUUID();
    const first = await postTable({ key });

    const repeat = await postTable({ key });

    expect(repeat.status).toBe(201);
    expect(await repeat.json()).toEqual(await first.json());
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

  test("finds a roulette table by its code in lower case", async () => {
    const code = await create({ game: "roulette" });

    const response = await getTable(`?code=${code?.toLowerCase()}`);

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

test("two requests for a player's last table of the day get one", async () => {
  for (let count = 1; count < MAX_TABLES_PER_PLAYER_DAY; count += 1) {
    await createOne(Date.now() - START);
  }

  const responses = await raceRequests(
    async (holder) => {
      // The lock `create_table` takes on the player.
      await holder.query("SELECT pg_advisory_xact_lock(4, hashtext($1))", [
        guest.id,
      ]);
    },
    [() => postTable(), () => postTable()],
  );

  expect(responses.map(({ status }) => status)).toEqual([201, 429]);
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

test("a request that lost a deadlock makes its table once it's sent again", async () => {
  const deadlock = new DatabaseError("deadlock detected", 0, "error");
  deadlock.code = "40P01";
  vi.spyOn(db, "query").mockRejectedValueOnce(deadlock);

  const code = await create();

  expect(code).toMatch(CODE);
  expect(await storedNames()).toHaveLength(1);
});

describe("a repeat", () => {
  test("gets the first table", async () => {
    const key = crypto.randomUUID();
    const code = await create({ key });

    expect(await create({ key })).toBe(code);
    expect(await storedNames()).toHaveLength(1);
  });

  test("at the daily limit gets its table", async () => {
    const key = crypto.randomUUID();
    const code = await create({ key });
    for (let count = 1; count < MAX_TABLES_PER_PLAYER_DAY; count += 1) {
      await createOne();
    }

    expect(await create({ key })).toBe(code);
  });

  test("that arrives with the first makes no other table", async () => {
    const key = crypto.randomUUID();

    const codes = await Promise.all([create({ key }), create({ key })]);

    expect(new Set(codes).size).toBe(1);
    expect(await storedNames()).toHaveLength(1);
  });

  test("that draws a taken code gets its table", async () => {
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      if (ArrayBuffer.isView(array)) {
        new DataView(array.buffer).setUint32(0, 0, true);
      }
      return array;
    });
    const key = crypto.randomUUID();
    await create({ key });

    expect(await create({ key })).toBe("222222");
  });

  test("with another name gets the first table as it was", async () => {
    const key = crypto.randomUUID();
    const code = await create({ key, name: "Night Owls" });

    expect(await create({ key, name: "Early Birds" })).toBe(code);
    expect(await storedNames()).toEqual(["Night Owls"]);
  });

  test("with another game gets the first table as it was", async () => {
    const key = crypto.randomUUID();
    const code = await create({ key });

    expect(await create({ key, game: "roulette" })).toBe(code);
  });

  test("after the cleanup makes a new table", async () => {
    const key = crypto.randomUUID();
    const code = await create({ key });

    const repeated = await create({ key, afterMs: DAY_MS });

    expect(repeated).not.toBe(code);
    expect(await hasTable(db, repeated ?? "")).toBe(true);
  });
});

test("another player's same key makes their own table", async () => {
  const key = crypto.randomUUID();
  const code = await create({ key });
  const other = await createGuest();

  const theirs = await create({ creatorId: other.id, key });

  expect(theirs).not.toBe(code);
  expect(await hasTable(db, theirs ?? "")).toBe(true);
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
