import { MARKER_CENTS } from "@aceface/engine/blackjack";
import { env, exports } from "cloudflare:workers";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { z } from "zod";

import {
  IDEMPOTENCY_KEY_HEADER,
  MAX_LOBBY_TABLES,
  PERMANENT_TABLES,
  STARTING_GRANT_CENTS,
} from "../apiContract.ts";
import { createAuth } from "./accounts/auth.ts";
import { ipFrom } from "./clientIp.ts";
import {
  MAX_LOBBIES_PER_HOST_DAY,
  MAX_LOBBIES_PER_IP_DAY,
} from "./lobby/lobbyConfig.ts";
import { openWallet, readWallet } from "./money.ts";
import {
  CONNECT_TIMEOUT_MS,
  QUERY_TIMEOUT_MS,
  requestPool,
} from "./postgres.ts";
import {
  cookiesFrom,
  createGuest,
  ORIGIN,
  saveGuest,
  signInAsGuest,
  stubTurnstile,
} from "./testing/guest.ts";
import { TableObject } from "./table/tableObject.ts";
import { changeBalance } from "./testing/ledger.ts";
import { postLobby } from "./testing/lobbies.ts";
import { logged } from "./testing/logs.ts";
import { failNextQuery, watchQueries } from "./testing/queries.ts";
import { joinTable } from "./testing/seats.ts";
import { requestSocket } from "./testing/socket.ts";
import { LOBBY_BLACKJACK, openTestLobby } from "./testing/testLobby.ts";
import { waitFor } from "./testing/waitFor.ts";

type Me = {
  user: {
    id: string;
    isAnonymous: boolean;
    email: string | null;
    name: string;
  };
};

const ROUTES = [
  ["GET", "/api/me"],
  ["POST", "/api/wallet/markers"],
  ["POST", "/api/wallet/repayments"],
  ["POST", "/api/wallet/bankruptcies"],
  ["GET", "/api/tables"],
  ["GET", "/api/lobby"],
  ["GET", "/api/lobbies"],
  ["POST", "/api/lobbies"],
] as const;
// Twice the limit and one more, since the minute it counts can turn partway through.
const LOOP_REQUESTS = 201;
/** Better Auth's own kind, which players had before Postgres. */
const OLD_USER_ID = "5LekVNnl7AHtJHycS4bm9ARRi9DsuRo7";

const db = requestPool();

beforeAll(openTestLobby);

afterAll(() => db.end());

let playerId: string;
let cookie: string;

beforeEach(async () => {
  stubTurnstile(true);
  ({ id: playerId, cookie } = await createGuest());
});

afterEach(() => {
  vi.restoreAllMocks();
});

function getMe(): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/me`, { headers: { cookie } });
}

/** Has Better Auth read the session from the database, which renews its cookies. */
function dropCachedSession(): void {
  cookie = cookie
    .split("; ")
    .filter((pair) => !pair.includes("session_data"))
    .join("; ");
}

/** Asks for a table with no code, which is a 404 that costs no query. */
function getTable(): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/tables`, { headers: { cookie } });
}

async function loopOnTables(): Promise<Array<number>> {
  const responses = await Promise.all(
    Array.from({ length: LOOP_REQUESTS }, getTable),
  );
  return responses.map(({ status }) => status);
}

function post(
  path: string,
  {
    key,
    body,
    origin = ORIGIN,
  }: { key?: string; body?: string; origin?: string | null } = {},
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      cookie,
      ...(origin === null ? null : { origin }),
      ...(key === undefined ? null : { "idempotency-key": key }),
    },
    body,
  });
}

async function goBroke(): Promise<void> {
  const { user } = await (await getMe()).json<Me>();
  const { balanceCents } = await openWallet(db, user.id);
  await changeBalance(user.id, -balanceCents);
}

/** Has the player owe one marker. */
async function goIntoDebt(): Promise<void> {
  await goBroke();
  await post("/api/wallet/markers", { key: crypto.randomUUID() });
}

describe("GET /api/me", () => {
  test("gives a new guest their account", async () => {
    const response = await getMe();

    expect(await response.json()).toEqual({
      user: {
        id: expect.any(String),
        isAnonymous: true,
        email: null,
        name: expect.stringMatching(/^Guest \d{4}$/),
        canPickName: false,
      },
      tableId: null,
      balanceCents: STARTING_GRANT_CENTS,
    });
  });

  test("says which table has the player's money", async () => {
    const page = await joinTable(cookie);
    page.sit(3);
    await page.until("seatJoined");

    const response = await getMe();

    expect(await response.json()).toMatchObject({ tableId: LOBBY_BLACKJACK });
    page.act(3, { type: "leave" });
    await page.until("seatLeft");
    page.socket.close();
  });

  test("names no table once the player has left it", async () => {
    const page = await joinTable(cookie);
    page.sit(3);
    await page.until("seatJoined");
    page.act(3, { type: "leave" });
    await page.until("seatLeft");

    await waitFor(async () => {
      expect(await (await getMe()).json()).toMatchObject({ tableId: null });
    });
    page.socket.close();
  });

  test("opens a new guest's wallet with the starting grant", async () => {
    await getMe();

    expect(await readWallet(db, playerId)).toEqual({
      balanceCents: STARTING_GRANT_CENTS,
      debtCents: 0,
      isBankruptToday: false,
      tableId: null,
    });
  });

  test("passes on the session cookies Better Auth renews", async () => {
    dropCachedSession();

    const response = await getMe();

    expect(cookiesFrom(response)).toContain("session_data");
  });

  test("knows at once that the session has gone", async () => {
    await db.query(`DELETE FROM "session"`);

    expect((await getMe()).status).toBe(401);
  });
});

const encoder = new TextEncoder();
const cachedSessionSchema = z.object({
  session: z.looseObject({
    session: z.looseObject({}),
    user: z.looseObject({}),
  }),
  expiresAt: z.number(),
});

/** The player's cookie from before Postgres: its cached session has their old id, and the database has no session for it. */
async function putOldIdInCookie(): Promise<void> {
  const [name = "", value = ""] =
    cookie
      .split("; ")
      .find((pair) => pair.includes("session_data"))
      ?.split("=") ?? [];
  const cached = cachedSessionSchema.parse(
    JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/"))),
  );
  const session = {
    ...cached.session,
    session: { ...cached.session.session, userId: OLD_USER_ID },
    user: { ...cached.session.user, id: OLD_USER_ID },
  };
  const { expiresAt } = cached;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.BETTER_AUTH_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(JSON.stringify({ ...session, expiresAt })),
  );
  const moved = base64Url(
    encoder.encode(
      JSON.stringify({
        session,
        expiresAt,
        signature: base64Url(new Uint8Array(signature)),
      }),
    ),
  );
  cookie = cookie.replace(`${name}=${value}`, `${name}=${moved}`);
  await db.query(`DELETE FROM "session"`);
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

describe("a cookie from before the move to Postgres", () => {
  beforeEach(putOldIdInCookie);

  test("is still a session to Better Auth while it's cached", async () => {
    const session = await createAuth(env, ORIGIN, db).api.getSession({
      headers: { cookie },
    });

    expect(session?.user.id).toBe(OLD_USER_ID);
  });

  test.each(ROUTES)("is a 401 at %s %s", async (method, path) => {
    const response = await exports.default.fetch(`${ORIGIN}${path}`, {
      method,
      headers: {
        cookie,
        origin: ORIGIN,
        "idempotency-key": crypto.randomUUID(),
      },
    });

    expect(response.status).toBe(401);
  });

  test("is a 401 at a table", async () => {
    expect((await requestSocket({ cookie })).status).toBe(401);
  });

  test("gives way to a new guest", async () => {
    const response = await signInAsGuest({
      "x-captcha-response": "token",
      cookie,
    });

    cookie = cookiesFrom(response);
    expect((await getMe()).status).toBe(200);
  });
});

/** The first query of a request, apart from what an earlier one still tells the player's tables. */
function firstOf({
  sent,
}: ReturnType<typeof watchQueries>): string | undefined {
  return sent().find((sql) => !/table_visits|lobby_visits/.test(sql));
}

test("an error answered with a 500 is logged", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  failNextQuery(/FROM wallets/);

  const response = await post("/api/wallet/markers", {
    key: crypto.randomUUID(),
  });

  expect(response.status).toBe(500);
  expect(log).toHaveBeenCalledWith(expect.any(Error));
});

test.each(ROUTES)("%s %s needs a session", async (method, path) => {
  const response = await exports.default.fetch(`${ORIGIN}${path}`, {
    method,
    headers: { origin: ORIGIN },
  });

  expect(response.status).toBe(401);
});

describe("a player's requests", () => {
  test.each(ROUTES)("%s %s is refused past the limit", async (method, path) => {
    vi.spyOn(env.PLAYER_REQUEST_LIMIT, "limit").mockResolvedValue({
      success: false,
    });

    const response = await exports.default.fetch(`${ORIGIN}${path}`, {
      method,
      headers: { cookie, origin: ORIGIN },
    });

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "tooManyRequests" });
  });

  test("a refusal passes on the session cookies Better Auth renews", async () => {
    vi.spyOn(env.PLAYER_REQUEST_LIMIT, "limit").mockResolvedValue({
      success: false,
    });
    dropCachedSession();

    const response = await getTable();

    expect(response.status).toBe(429);
    expect(cookiesFrom(response)).toContain("session_data");
  });

  test("a loop on one route is refused", async () => {
    expect(await loopOnTables()).toContain(429);
  });

  test("a loop on one route leaves the others open", async () => {
    await loopOnTables();

    expect((await getMe()).status).toBe(200);
  });

  test("a loop by one player doesn't keep another out", async () => {
    await loopOnTables();
    cookie = cookiesFrom(await signInAsGuest());

    expect((await getTable()).status).toBe(404);
  });
});

test.each([
  ["markers", "https://example.com"],
  ["markers", "https://evil.gambaly.com"],
  ["markers", "http://gambaly.com"],
  ["markers", "null"],
  ["markers", null],
  ["repayments", "https://example.com"],
  ["bankruptcies", "https://example.com"],
])(
  "POST /api/wallet/%s is refused from the origin %s",
  async (name, origin) => {
    await goBroke();

    const response = await post(`/api/wallet/${name}`, {
      key: crypto.randomUUID(),
      body: '{"amountCents":100}',
      origin,
    });

    expect(response.status).toBe(403);
    expect(await readWallet(db, playerId)).toMatchObject({
      balanceCents: 0,
      debtCents: 0,
    });
  },
);

/** Makes the player a saved one. */
async function save(): Promise<void> {
  await saveGuest(
    { id: playerId, cookie },
    `${playerId.toLowerCase()}@example.com`,
  );
}

async function storedLobbies(): Promise<ReadonlyArray<unknown>> {
  const { rows } = await db.query<{ name: string | null; games: unknown }>(
    "SELECT name, games FROM lobbies WHERE host_id = $1",
    [playerId],
  );
  return rows;
}

describe("POST /api/lobbies", () => {
  const ONE_TABLE = { name: null, games: ["blackjack"] };

  test("refuses a guest, and makes nothing", async () => {
    const response = await postLobby(cookie, ONE_TABLE);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "notSaved" });
    expect(await storedLobbies()).toEqual([]);
  });

  describe("by a saved player", () => {
    beforeEach(save);

    test("makes a lobby with its tidied name and its tables", async () => {
      const games = ["roulette", "blackjack", "roulette"];

      const response = await postLobby(cookie, {
        name: "  Night   Owls ",
        games,
      });

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({
        code: expect.stringMatching(/^[2-9A-HJKMNP-Z]{6}$/),
      });
      expect(await storedLobbies()).toEqual([{ name: "Night Owls", games }]);
    });

    test("takes only spaces as no name", async () => {
      await postLobby(cookie, { name: "   ", games: ["blackjack"] });

      expect(await storedLobbies()).toEqual([
        { name: null, games: ["blackjack"] },
      ]);
    });

    test("draws another code when the first is taken", async () => {
      let draws = 0;
      vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
        // A code draws four bytes a character, and nothing else here draws so few.
        if (ArrayBuffer.isView(array) && array.byteLength === 4) {
          // The same six characters twice, then another six.
          new DataView(array.buffer).setUint32(0, draws < 12 ? 0 : 1, true);
          draws += 1;
        }
        return array;
      });

      const first = await postLobby(cookie, ONE_TABLE);
      const second = await postLobby(cookie, ONE_TABLE);

      expect([await first.json(), await second.json()]).toEqual([
        { code: "222222" },
        { code: "333333" },
      ]);
    });

    test("gives a request that's sent again the first lobby", async () => {
      const key = { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() };

      const first = await postLobby(cookie, ONE_TABLE, key);
      const again = await postLobby(cookie, ONE_TABLE, key);

      expect(again.status).toBe(201);
      expect(await again.json()).toEqual(await first.json());
      expect(await storedLobbies()).toHaveLength(1);
    });

    test("logs it once, by its code and its host", async () => {
      const log = vi.spyOn(console, "info").mockReturnValue();
      const key = { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() };
      const body = { name: "Night Owls", games: ["blackjack"] };

      const response = await postLobby(cookie, body, key);
      await postLobby(cookie, body, key);

      const { code } = await response.json<{ code: string }>();
      expect(logged(log)).toEqual([
        { log: "lobbyMade", lobby: code, user: playerId },
      ]);
    });

    test.each(["fuck", "Gambaly Official", "a".repeat(25)])(
      "refuses the name %s",
      async (name) => {
        const response = await postLobby(cookie, { ...ONE_TABLE, name });

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: "nameNotAllowed" });
      },
    );

    test.each([
      ["no tables", { name: null, games: [] }],
      [
        "too many tables",
        {
          name: null,
          games: Array.from(
            { length: MAX_LOBBY_TABLES + 1 },
            () => "blackjack",
          ),
        },
      ],
      ["a game there isn't", { name: null, games: ["poker"] }],
      ["no word on its name", { games: ["blackjack"] }],
      ["anything else asked for", { ...ONE_TABLE, isPrivate: true }],
    ])("refuses a lobby with %s", async (_, body) => {
      const response = await postLobby(cookie, body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalidLobby" });
    });

    test("needs an idempotency key", async () => {
      const response = await postLobby(cookie, ONE_TABLE, {
        [IDEMPOTENCY_KEY_HEADER]: "",
      });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: "idempotencyKeyRequired",
      });
    });

    test("is refused once the player has made too many", async () => {
      for (let made = 0; made < MAX_LOBBIES_PER_HOST_DAY; made += 1) {
        await postLobby(cookie, ONE_TABLE);
      }

      const response = await postLobby(cookie, ONE_TABLE);

      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({ error: "tooManyLobbies" });
      expect(await storedLobbies()).toHaveLength(MAX_LOBBIES_PER_HOST_DAY);
    });

    test("is refused once an IPv6 customer has made too many", async () => {
      await db.query(
        `INSERT INTO lobbies
           (code, deployment, free_seats, opened_at, last_visit_at, host_id,
             host_ip, request_key, games)
         SELECT 'V6' || made, 'elsewhere', 7, now(), now(), $1, $3,
           gen_random_uuid(), '{blackjack}'
         FROM generate_series(1, $2) AS made`,
        [
          (await createGuest()).id,
          MAX_LOBBIES_PER_IP_DAY,
          ipFrom(new Headers({ "cf-connecting-ip": "2001:db8:1:2::3" })),
        ],
      );

      const { status } = await postLobby(cookie, ONE_TABLE, {
        "cf-connecting-ip": "2001:db8:1:9::4",
      });

      expect(status).toBe(429);
    });
  });
});

describe("POST /api/wallet/markers", () => {
  test("lends once for a request and its retry", async () => {
    await goBroke();
    const key = crypto.randomUUID();

    const first = await post("/api/wallet/markers", { key });
    const retry = await post("/api/wallet/markers", { key });

    expect(await first.json()).toEqual({ applied: true });
    expect(await retry.json()).toEqual({ applied: false });
    expect(await readWallet(db, playerId)).toEqual({
      balanceCents: MARKER_CENTS,
      debtCents: MARKER_CENTS,
      isBankruptToday: false,
      tableId: null,
    });
  });

  test("is a conflict while the player has money", async () => {
    const response = await post("/api/wallet/markers", {
      key: crypto.randomUUID(),
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "notBroke" });
  });

  test("needs an idempotency key", async () => {
    await goBroke();

    const response = await post("/api/wallet/markers");

    expect(response.status).toBe(400);
  });
});

describe("POST /api/wallet/repayments", () => {
  test("pays part of the debt", async () => {
    await goIntoDebt();

    const response = await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body: JSON.stringify({ amountCents: 40_000 }),
    });

    expect(await response.json()).toEqual({ applied: true });
    expect(await readWallet(db, playerId)).toEqual({
      balanceCents: MARKER_CENTS - 40_000,
      debtCents: MARKER_CENTS - 40_000,
      isBankruptToday: false,
      tableId: null,
    });
  });

  test("goes straight to the ledger", async () => {
    await goIntoDebt();
    const queries = watchQueries();

    await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body: '{"amountCents":100}',
    });

    expect(firstOf(queries)).toContain("repay_debt");
  });

  test("by a player with no wallet is refused", async () => {
    const response = await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body: '{"amountCents":100}',
    });

    expect(await response.json()).toEqual({ error: "moreThanDebt" });
  });

  test("by a player with no wallet opens one", async () => {
    await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body: '{"amountCents":100}',
    });

    expect(await readWallet(db, playerId)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
    });
  });

  test.each([
    '{"amountCents":0}',
    '{"amountCents":-100}',
    '{"amountCents":1.5}',
    '{"amountCents":"100"}',
    "{}",
    "not json",
  ])("refuses the body %s", async (body) => {
    const response = await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body,
    });

    expect(response.status).toBe(400);
  });

  test("refuses a body too large to be an amount", async () => {
    const response = await post("/api/wallet/repayments", {
      key: crypto.randomUUID(),
      body: `{"amountCents":100${" ".repeat(1024)}}`,
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "bodyTooLarge" });
  });

  test("needs an idempotency key", async () => {
    const response = await post("/api/wallet/repayments", {
      body: '{"amountCents":100}',
    });

    expect(response.status).toBe(400);
  });
});

describe("POST /api/wallet/bankruptcies", () => {
  test("clears the debt and gives the starting credits again", async () => {
    await goIntoDebt();
    await goBroke();

    const response = await post("/api/wallet/bankruptcies");

    expect(await response.json()).toEqual({ applied: true });
    expect(await readWallet(db, playerId)).toEqual({
      balanceCents: STARTING_GRANT_CENTS,
      debtCents: 0,
      isBankruptToday: true,
      tableId: null,
    });
  });

  test("goes straight to the ledger", async () => {
    await goBroke();
    const queries = watchQueries();

    await post("/api/wallet/bankruptcies");

    expect(firstOf(queries)).toContain("declare_bankruptcy");
  });

  test("by a player with no wallet is refused", async () => {
    const response = await post("/api/wallet/bankruptcies");

    expect(await response.json()).toEqual({ error: "noDebt" });
  });

  test("by a player with no wallet opens one", async () => {
    await post("/api/wallet/bankruptcies");

    expect(await readWallet(db, playerId)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
    });
  });

  test("says why it's refused with no debt", async () => {
    await goBroke();

    const response = await post("/api/wallet/bankruptcies");

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "noDebt" });
  });
});

function skipRetryWaits(): void {
  const setTimer = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) =>
    // Or no connection has time to open, and no query to be answered.
    setTimer(
      run,
      ms === CONNECT_TIMEOUT_MS || ms === QUERY_TIMEOUT_MS ? ms : 0,
    ),
  );
}

const logLineSchema = z.record(z.string(), z.json());

function linesOf(log: {
  readonly mock: { readonly calls: ReadonlyArray<ReadonlyArray<string>> };
}): ReadonlyArray<z.infer<typeof logLineSchema>> {
  return log.mock.calls.map(([line]) =>
    logLineSchema.parse(JSON.parse(line ?? "")),
  );
}

/** Has the table fail the next time it's asked to report a wallet. */
function failNextReport(name: string): void {
  const getByName = exports.TableObject.getByName.bind(exports.TableObject);
  let hasFailed = false;
  vi.spyOn(exports.TableObject, "getByName").mockImplementation((asked) => {
    const table = getByName(asked);
    if (asked === name && !hasFailed) {
      hasFailed = true;
      vi.spyOn(table, "reportWallet").mockRejectedValue(
        new Error("The table restarted"),
      );
    }
    return table;
  });
}

describe("the player's open pages", () => {
  test("hear about a wallet a route changed", async () => {
    await goBroke();
    const page = await joinTable(cookie);
    await page.nextWallet();

    await post("/api/wallet/markers", { key: crypto.randomUUID() });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: MARKER_CENTS,
      debtCents: MARKER_CENTS,
      isBankruptToday: false,
      tableId: null,
    });
    page.socket.close();
  });

  test("hear about it again when the wallet refuses", async () => {
    await getMe();
    const page = await joinTable(cookie);
    await page.nextWallet();

    await post("/api/wallet/markers", { key: crypto.randomUUID() });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
    });
    page.socket.close();
  });

  test("hear about it when the table fails the first time", async () => {
    skipRetryWaits();
    await goBroke();
    const page = await joinTable(cookie);
    await page.nextWallet();
    failNextReport(LOBBY_BLACKJACK);

    await post("/api/wallet/markers", { key: crypto.randomUUID() });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: MARKER_CENTS,
    });
    page.socket.close();
  });

  test("don't hold up the answer while the table is slow", async () => {
    await goBroke();
    const table = Promise.withResolvers<void>();
    vi.spyOn(TableObject.prototype, "reportWallet").mockReturnValue(
      table.promise,
    );

    const response = await post("/api/wallet/markers", {
      key: crypto.randomUUID(),
    });

    expect(response.status).toBe(200);
    table.resolve();
  });

  test.each(PERMANENT_TABLES)(
    "are logged by player each time %s can't be told",
    async (table) => {
      skipRetryWaits();
      const log = vi.spyOn(console, "error").mockReturnValue();
      const { user } = await (await getMe()).json<Me>();
      vi.spyOn(TableObject.prototype, "reportWallet").mockRejectedValue(
        new Error("The table is down"),
      );

      await post("/api/wallet/markers", { key: crypto.randomUUID() });

      await waitFor(() => {
        expect(linesOf(log).filter((line) => line.table === table)).toEqual(
          [true, true, true, false].map((willRetry) => ({
            log: "tellFailed",
            table,
            user: user.id,
            willRetry,
            error: expect.stringContaining("The table is down"),
          })),
        );
      });
    },
  );

  test("are logged by player when their tables can't be looked up", async () => {
    skipRetryWaits();
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { user } = await (await getMe()).json<Me>();
    failNextQuery(/FROM table_visits/);

    await post("/api/wallet/markers", { key: crypto.randomUUID() });

    await waitFor(() => {
      expect(linesOf(log)).toEqual([
        {
          log: "visitsUnread",
          user: user.id,
          willRetry: true,
          error: expect.stringContaining("Postgres is down"),
        },
      ]);
    });
  });
});
