import { SEAT_COUNT } from "@aceface/engine/blackjack";
import { exports } from "cloudflare:workers";
import { beforeEach, expect, test, vi } from "vitest";

import {
  ADMIN_PAGE_ROWS,
  ADMIN_PATH,
  API_PATHS,
  LOBBY_CLOSE_CODES,
  MAX_ADJUSTMENT_CENTS,
  lobbyTableName,
  REMOVED_CLOSE_CODE,
  STARTING_GRANT_CENTS,
} from "../apiContract.ts";
import type {
  AdminAnswer,
  AdminChange,
  AdminChangeRequest,
  AdminCredit,
  AdminFound,
  AdminRound,
  AdminTable,
} from "../apiContract.ts";
import { ANSWER_MS } from "./admin.ts";
import { LobbyObject } from "./lobby/lobbyObject.ts";
import { POLICY_VIOLATION } from "./playerSockets.ts";
import { withClient } from "./postgres.ts";
import { TableObject } from "./table/tableObject.ts";
import {
  BET_CENTS,
  db,
  dealtRound,
  FULL_WALLET,
  join,
  openTableSession,
  openTableSessionOf,
  outboxSent,
  payouts,
  seated,
  setUpBlackjackTable,
  stored,
  wallet,
} from "./testing/blackjackTable.ts";
import { createGuest, ORIGIN, saveGuest } from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";
import {
  holdAnswer,
  holdQuery,
  newHold,
  setRealTimeout,
} from "./testing/holds.ts";
import {
  hostLobby,
  joinLobby,
  muteTables,
  requestLobby,
} from "./testing/lobbies.ts";
import { failures } from "./testing/logs.ts";
import { ban, owe } from "./testing/postgresPlayers.ts";
import { blackjackTable, joinRoulette } from "./testing/seats.ts";
import type { TablePlayer } from "./testing/seats.ts";
import { acceptSocket, requestSocket } from "./testing/socket.ts";
import {
  LOBBY_BLACKJACK,
  LOBBY_ROULETTE,
  SEATS,
  TEST_LOBBY,
} from "./testing/testLobby.ts";
import { waitFor } from "./testing/waitFor.ts";

const API_PATH = `${ADMIN_PATH}/api`;
const FIND_PATH = `${API_PATH}/find`;
const CHANGES_PATH = `${API_PATH}/changes`;
const OTHER_ORIGIN = "https://example.com";
const EARLIER_ROUND_AT = "2026-12-01T00:00:00.000Z";
const REASON = "Stuck since noon";
const PAUSE: AdminChangeRequest = {
  action: "pauseTable",
  target: LOBBY_BLACKJACK,
  reason: REASON,
};
/** A code no lobby has. */
const NO_LOBBY = "NQBQDY";
/** Over the second `tellTables` waits before it asks a table again. */
const TOLD_AGAIN_MS = 4000;

setUpBlackjackTable();
// So the lobby's row keeps the counts it was made with.
beforeEach(muteTables);

async function createSaved(): Promise<Guest> {
  const guest = await createGuest();
  await saveGuest(guest, `${guest.id}@example.com`);
  return guest;
}

async function setRole({ id }: Guest, role: string | null): Promise<void> {
  await db.query(`UPDATE "user" SET "role" = $2 WHERE "id" = $1`, [id, role]);
}

async function createAdmin(): Promise<Guest> {
  const admin = await createSaved();
  await setRole(admin, "admin");
  return admin;
}

function get(path: string, player: Guest | null): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    headers: player === null ? {} : { cookie: player.cookie },
  });
}

function post(
  path: string,
  body: string,
  player: Guest | null,
  origin = ORIGIN,
): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { origin, ...(player !== null && { cookie: player.cookie }) },
    body,
  });
}

function find(
  text: string,
  player: Guest | null,
  origin?: string,
): Promise<Response> {
  return post(FIND_PATH, text, player, origin);
}

function change(
  asked: unknown,
  player: Guest | null,
  origin?: string,
): Promise<Response> {
  return post(CHANGES_PATH, JSON.stringify(asked), player, origin);
}

type StoredChange = Pick<AdminChange, "action" | "target" | "reason"> & {
  readonly adminId: string;
};

/** The record of changes as Postgres has it, newest first. */
async function storedChanges(): Promise<ReadonlyArray<StoredChange>> {
  const { rows } = await db.query<StoredChange>(
    `SELECT admin_id AS "adminId", action, target, reason
     FROM admin_changes ORDER BY id DESC`,
  );
  return rows;
}

/** What an admin gets from one of the API's GETs. */
async function read<Answer>(path: string, admin: Guest): Promise<Answer> {
  const response = await get(`${API_PATH}${path}`, admin);
  return response.json<Answer>();
}

async function readOverview(): Promise<AdminAnswer> {
  const response = await get(API_PATH, await createAdmin());
  return response.json<AdminAnswer>();
}

/** The tables of every lobby, as an admin's page gets them. */
async function readTables(): Promise<ReadonlyArray<AdminTable>> {
  const { lobbies } = await readOverview();
  return lobbies.flatMap(({ tables }) => tables);
}

/** Saves a round of the seated player's under the blackjack table's name. */
async function saveEarlierRound(guest: Guest): Promise<void> {
  const { ref } = await openTableSessionOf(guest);
  await db.query(
    `SELECT save_round(uuidv7(), $1, 'blackjack', '{}', 1, $2, '20', 40::smallint,
       0::smallint, $3, '[]', NULL)`,
    [
      LOBBY_BLACKJACK,
      EARLIER_ROUND_AT,
      JSON.stringify([
        {
          seat: 3,
          userId: guest.id,
          tableSessionId: ref,
          wageredCents: 100,
          netCents: 100,
        },
      ]),
    ],
  );
}

/** A hand in play at the blackjack table and a viewer at the roulette table. */
async function twoTables(): Promise<void> {
  await dealtRound();
  const { socket } = await joinRoulette((await createGuest()).cookie);
  socket.close();
}

/** Has the table with a hand in play do this in place of its report. */
function replaceReport(answer: () => never): void {
  const { report } = TableObject.prototype;
  vi.spyOn(TableObject.prototype, "report").mockImplementation(function (
    this: TableObject,
  ) {
    const own = report.call(this);
    return own.phase === "playing" ? answer() : own;
  });
}

const OUTSIDERS: ReadonlyArray<[string, () => Promise<Guest | null>]> = [
  ["nobody signed in", () => Promise.resolve(null)],
  ["a guest", createGuest],
  ["a saved player", createSaved],
];

const ROUTES: ReadonlyArray<
  [string, (player: Guest | null) => Promise<Response>]
> = [
  ...[
    ADMIN_PATH,
    API_PATH,
    `${API_PATH}/player`,
    `${API_PATH}/credits`,
    `${API_PATH}/rounds`,
    `${API_PATH}/round`,
  ].map((path): (typeof ROUTES)[number] => [
    `GET ${path}`,
    (player) => get(path, player),
  ]),
  [`POST ${FIND_PATH}`, (player) => find("ada@example.com", player)],
  [
    `POST ${FIND_PATH} from another site`,
    (player) => find("ada@example.com", player, OTHER_ORIGIN),
  ],
  [`POST ${CHANGES_PATH}`, (player) => change(PAUSE, player)],
];

test.each(
  ROUTES.flatMap(([route, send]) =>
    OUTSIDERS.map(([who, create]) => [route, who, send, create] as const),
  ),
)("%s is an empty 404 for %s", async (_, _who, send, create) => {
  const response = await send(await create());

  expect([response.status, await response.text()]).toEqual([404, ""]);
});

test.each([ADMIN_PATH, API_PATH])(
  "%s is an empty 404 once the role is taken away",
  async (path) => {
    const admin = await createAdmin();
    expect((await get(API_PATH, admin)).status).toBe(200);
    await setRole(admin, null);

    const response = await get(path, admin);

    expect([response.status, await response.text()]).toEqual([404, ""]);
  },
);

test("a lobby with a hand in play shows these fields and no others", async () => {
  const { three } = await dealtRound();
  await join((await createGuest()).cookie);
  await saveEarlierRound(three.guest);
  const { rows } = await db.query<{ openedAt: Date }>(
    `SELECT opened_at AS "openedAt" FROM lobbies WHERE code = $1`,
    [TEST_LOBBY],
  );

  const overview = await readOverview();

  expect(overview).toEqual({
    totals: {
      players: expect.any(Number),
      rounds: expect.any(Number),
      newGuests: expect.any(Number),
      markers: expect.any(Number),
      markerCents: expect.any(Number),
    },
    lobbies: [
      {
        code: TEST_LOBBY,
        name: null,
        isHosted: false,
        people: 0,
        freeSeats: SEATS,
        openedAt: rows[0]?.openedAt.toISOString(),
        isClosing: false,
        tables: [
          {
            name: LOBBY_BLACKJACK,
            game: "blackjack",
            lastRoundAt: EARLIER_ROUND_AT,
            report: {
              seats: SEAT_COUNT,
              standing: "open",
              phase: "playing",
              seatsTaken: 2,
              viewers: 1,
              owed: 0,
              attempts: 0,
            },
          },
        ],
      },
    ],
    changes: [],
  });
});

test("a table that throws leaves the others in the answer", async () => {
  await twoTables();
  vi.spyOn(console, "error").mockReturnValue();
  replaceReport(() => {
    throw new Error("The table is broken");
  });

  const tables = await readTables();

  expect(tables).toEqual([
    expect.objectContaining({ name: LOBBY_BLACKJACK, report: null }),
    expect.objectContaining({
      name: LOBBY_ROULETTE,
      report: expect.objectContaining({ phase: "waiting" }),
    }),
  ]);
});

test("a lobby that throws is still in the answer, with its tables", async () => {
  await join((await createGuest()).cookie);
  vi.spyOn(console, "error").mockReturnValue();
  vi.spyOn(LobbyObject.prototype, "isClosing").mockImplementation(() => {
    throw new Error("The lobby is broken");
  });

  const { lobbies } = await readOverview();

  expect(lobbies).toMatchObject([
    {
      code: TEST_LOBBY,
      isClosing: null,
      tables: expect.arrayContaining([
        expect.objectContaining({ name: LOBBY_BLACKJACK }),
      ]),
    },
  ]);
});

test("a table that never answers leaves the others in the answer", async () => {
  await twoTables();
  vi.spyOn(console, "error").mockReturnValue();
  const hold = newHold();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a call to an object waits for a promise
  replaceReport(() => hold.wait() as never);
  // The first is the blackjack table's, since they're asked in the order of their names.
  let isFirst = true;
  vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) => {
    const isShort = isFirst && ms === ANSWER_MS;
    isFirst &&= !isShort;
    return setRealTimeout(run, isShort ? 0 : ms);
  });

  const tables = await readTables();
  hold.release();

  expect(tables).toEqual([
    expect.objectContaining({ name: LOBBY_BLACKJACK, report: null }),
    expect.objectContaining({
      name: LOBBY_ROULETTE,
      report: expect.objectContaining({ phase: "waiting" }),
    }),
  ]);
});

test("a search from another site is refused", async () => {
  const admin = await createAdmin();

  const response = await find(admin.id, admin, OTHER_ORIGIN);

  expect(response.status).toBe(403);
});

test("a player with a hand in play shows where their credits are", async () => {
  const { three } = await dealtRound();

  const player = await read(
    `/player?player=${three.guest.id}`,
    await createAdmin(),
  );

  expect(player).toEqual({
    id: three.guest.id,
    name: expect.stringMatching(/^Guest \d+$/),
    email: null,
    joinedAt: expect.any(String),
    isBanned: false,
    balanceCents: 0,
    debtCents: 0,
    seatedAt: [LOBBY_BLACKJACK],
  });
});

test("a hand in play isn't in its player's rounds", async () => {
  const { three } = await dealtRound();

  const rounds = await read(
    `/rounds?player=${three.guest.id}`,
    await createAdmin(),
  );

  expect(rounds).toEqual([]);
});

test("a player found by email shows these fields and no others", async () => {
  const { three, five } = await dealtRound();
  const email = `${three.guest.id}@example.com`;
  await saveGuest(three.guest, email);
  three.player.act(3, { type: "stand" });
  await five.player.until("turnStarted");
  five.player.act(5, { type: "stand" });
  await five.player.until("roundEnded");
  await outboxSent();
  const admin = await createAdmin();

  const found = await find(email.toUpperCase(), admin);
  const { playerId } = await found.json<AdminFound>();
  const [player, credits, rounds] = await Promise.all([
    read(`/player?player=${playerId}`, admin),
    read(`/credits?player=${playerId}`, admin),
    read<ReadonlyArray<AdminRound>>(`/rounds?player=${playerId}`, admin),
  ]);
  const round = await read(`/round?id=${rounds[0]?.roundId}`, admin);

  const seatTotals = { wageredCents: BET_CENTS, netCents: BET_CENTS };
  const wonHand = {
    betCents: BET_CENTS,
    doubled: false,
    natural: false,
    result: "win",
    netCents: BET_CENTS,
  };
  const name = expect.stringMatching(/^Guest \d+$/);
  expect({ player, credits, rounds, round }).toEqual({
    player: {
      id: three.guest.id,
      name,
      email,
      joinedAt: expect.any(String),
      isBanned: false,
      balanceCents: 0,
      debtCents: 0,
      seatedAt: [LOBBY_BLACKJACK],
    },
    credits: [
      {
        id: expect.any(Number),
        at: expect.any(String),
        kind: "grant",
        ref: "signup",
        table: "wallet",
        balanceChangeCents: STARTING_GRANT_CENTS,
        debtChangeCents: 0,
        balanceAfterCents: STARTING_GRANT_CENTS,
        debtAfterCents: 0,
      },
      {
        id: expect.any(Number),
        at: expect.any(String),
        kind: "buyIn",
        ref: expect.any(String),
        table: LOBBY_BLACKJACK,
        balanceChangeCents: -STARTING_GRANT_CENTS,
        debtChangeCents: 0,
        balanceAfterCents: 0,
        debtAfterCents: 0,
      },
    ],
    rounds: [
      {
        roundId: expect.any(Number),
        endedAt: expect.any(String),
        table: LOBBY_BLACKJACK,
        game: "blackjack",
        outcome: "bust",
        seat: 3,
        ...seatTotals,
      },
    ],
    round: {
      game: "blackjack",
      players: [
        { seat: 3, playerId: three.guest.id, name, ...seatTotals },
        { seat: 5, playerId: five.guest.id, name, ...seatTotals },
      ],
      summary: {
        dealer: ["D6", "CT", "C9"],
        hands: [
          { seat: 3, hand: 0, cards: ["ST", "HT"], ...wonHand },
          { seat: 5, hand: 1, cards: ["S9", "D9"], ...wonHand },
        ],
        insurance: [],
        departedSeats: [],
      },
    },
  });
});

test("the next page of rounds starts after the last, at the same second", async () => {
  const { guest } = await seated(3);
  await saveEarlierRound(guest);
  await saveEarlierRound(guest);
  const admin = await createAdmin();
  const path = `/rounds?player=${guest.id}`;
  const [newer, older] = await read<ReadonlyArray<AdminRound>>(path, admin);

  const next = await read(
    `${path}&before=${newer?.endedAt}&round=${newer?.roundId}&seat=${newer?.seat}`,
    admin,
  );

  expect(older).toBeDefined();
  expect(next).toEqual([older]);
});

test("the pages of a player's credits add up to their wallet", async () => {
  const guest = await createGuest();
  await wallet(guest);
  await owe(db, guest.id);
  await db.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
     SELECT $1, 'wallet', 'test-' || cents, 'grant', cents, 0
     FROM generate_series(1, $2::int) AS cents`,
    [guest.id, ADMIN_PAGE_ROWS],
  );
  const admin = await createAdmin();

  const credits: Array<AdminCredit> = [];
  let page: ReadonlyArray<AdminCredit>;
  do {
    page = await read<ReadonlyArray<AdminCredit>>(
      `/credits?player=${guest.id}&after=${credits.at(-1)?.id ?? 0}`,
      admin,
    );
    credits.push(...page);
  } while (page.length === ADMIN_PAGE_ROWS);

  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM ledger WHERE user_id = $1 ORDER BY id",
    [guest.id],
  );
  expect(credits.map(({ id }) => id)).toEqual(rows.map(({ id }) => id));
  let balanceCents = 0;
  let debtCents = 0;
  for (const credit of credits) {
    balanceCents += credit.balanceChangeCents;
    debtCents += credit.debtChangeCents;
    expect(credit).toMatchObject({
      balanceAfterCents: balanceCents,
      debtAfterCents: debtCents,
    });
  }
  expect(await wallet(guest)).toMatchObject({ balanceCents, debtCents });
});

/** Makes the change, and gives the record's new rows with what the page has for it. */
async function changeAndRead(asked: AdminChangeRequest) {
  const before = await storedChanges();
  const admin = await createAdmin();
  const { status } = await change(asked, admin);
  const after = await storedChanges();
  return {
    admin,
    status,
    added: after.slice(0, after.length - before.length),
    overview: await read<AdminAnswer>("", admin),
  };
}

/** What `changeAndRead` gives for a change that was made, the overview aside. */
function recorded(
  asked: AdminChangeRequest,
  { id }: Guest,
  detail: string | null = null,
) {
  const { action, target, reason } = asked;
  return {
    status: 204,
    added: [{ adminId: id, action, target, reason }],
    newest: {
      id: expect.any(Number),
      at: expect.any(String),
      admin: expect.stringMatching(/^Guest \d+$/),
      action,
      target,
      reason,
      detail,
      cents: asked.action === "adjustCredits" ? asked.cents : null,
    },
  };
}

test.each([
  ["pauseTable", "open", "paused"],
  ["resumeTable", "paused", "open"],
  ["closeTable", "open", "closing"],
] as const)("%s is made and recorded", async (action, from, to) => {
  await join((await createGuest()).cookie);
  await blackjackTable().setStanding(from);
  const asked = { action, target: LOBBY_BLACKJACK, reason: REASON };

  const { admin, status, added, overview } = await changeAndRead(asked);

  expect({ status, added, newest: overview.changes[0] }).toEqual(
    recorded(asked, admin),
  );
  expect((await blackjackTable().report()).standing).toBe(to);
});

test("closeLobby is made and recorded", async () => {
  const code = await hostLobby(await createSaved(), ["blackjack"]);
  const asked = { action: "closeLobby", target: code, reason: REASON } as const;

  const { admin, status, added, overview } = await changeAndRead(asked);

  expect({ status, added, newest: overview.changes[0] }).toEqual(
    recorded(asked, admin),
  );
  expect(overview.lobbies.find((lobby) => lobby.code === code)).toMatchObject({
    isClosing: true,
  });
  const { cookie } = await createGuest();
  const { closed } = acceptSocket(await requestLobby({ cookie }, code));
  expect((await closed).code).toBe(LOBBY_CLOSE_CODES.closed);
});

test.each([
  ["Old name", "Night  owls ", "Night owls", '"Old name" to "Night owls"'],
  ["Old name", "", null, '"Old name" to no name'],
  [null, "Night owls", "Night owls", 'no name to "Night owls"'],
])(
  "renameLobby from %j to %j is made and recorded",
  async (old, name, stored, detail) => {
    const code = await hostLobby(await createSaved(), ["blackjack"], old);
    const asked = {
      action: "renameLobby",
      target: code,
      name,
      reason: REASON,
    } as const;

    const { admin, status, added, overview } = await changeAndRead(asked);

    expect({ status, added, newest: overview.changes[0] }).toEqual(
      recorded(asked, admin, detail),
    );
    expect(overview.lobbies.find((lobby) => lobby.code === code)?.name).toBe(
      stored,
    );
  },
);

test("a pause with a hand in play changes only the table's standing", async () => {
  await dealtRound();

  const { overview } = await changeAndRead(PAUSE);

  const table = overview.lobbies
    .flatMap(({ tables }) => tables)
    .find(({ name }) => name === LOBBY_BLACKJACK);
  expect(table?.report).toEqual({
    seats: SEAT_COUNT,
    standing: "paused",
    phase: "playing",
    seatsTaken: 2,
    viewers: 0,
    owed: 0,
    attempts: 0,
  });
});

test("a change from another site is refused and not recorded", async () => {
  const before = await storedChanges();

  const response = await change(PAUSE, await createAdmin(), OTHER_ORIGIN);

  expect(response.status).toBe(403);
  expect(await storedChanges()).toEqual(before);
  expect((await blackjackTable().report()).standing).toBe("open");
});

test.each([
  ["with no reason", { ...PAUSE, reason: undefined }, 400],
  ["with only spaces for a reason", { ...PAUSE, reason: "  " }, 400],
  [
    "to a lobby that isn't there",
    { action: "closeLobby", target: NO_LOBBY, reason: REASON },
    404,
  ],
  [
    "to a table of a lobby that isn't there",
    {
      ...PAUSE,
      target: lobbyTableName({ lobby: NO_LOBBY, game: "blackjack", number: 1 }),
    },
    404,
  ],
  [
    "to a table its lobby doesn't have",
    {
      ...PAUSE,
      target: lobbyTableName({
        lobby: TEST_LOBBY,
        game: "blackjack",
        number: 9,
      }),
    },
    404,
  ],
  [
    "to a name that isn't allowed",
    {
      action: "renameLobby",
      target: TEST_LOBBY,
      name: "Gambaly",
      reason: REASON,
    },
    400,
  ],
  [
    "to a public lobby's name",
    {
      action: "renameLobby",
      target: TEST_LOBBY,
      name: "Night owls",
      reason: REASON,
    },
    404,
  ],
])("a change %s is refused and not recorded", async (_, asked, status) => {
  const before = await storedChanges();

  const response = await change(asked, await createAdmin());

  expect(response.status).toBe(status);
  expect(await storedChanges()).toEqual(before);
});

test("a change that fails is already recorded", async () => {
  await join((await createGuest()).cookie);
  vi.spyOn(console, "error").mockReturnValue();
  vi.spyOn(TableObject.prototype, "setStanding").mockImplementation(() => {
    throw new Error("The table is broken");
  });

  const { admin, status, added } = await changeAndRead(PAUSE);

  const { action, target, reason } = PAUSE;
  expect({ status, added }).toEqual({
    status: 500,
    added: [{ adminId: admin.id, action, target, reason }],
  });
});

function banOf({ id }: Guest): AdminChangeRequest {
  return { action: "banPlayer", target: id, reason: REASON };
}

function removalOf({ id }: Guest): AdminChangeRequest {
  return { action: "removePlayer", target: id, reason: REASON };
}

function creditsFor({ id }: Guest, cents: number): AdminChangeRequest {
  return {
    action: "adjustCredits",
    target: id,
    reason: REASON,
    cents,
    key: crypto.randomUUID(),
  };
}

const PLAYER_CHANGES: ReadonlyArray<
  [AdminChangeRequest["action"], (player: Guest) => AdminChangeRequest]
> = [
  ["adjustCredits", (player) => creditsFor(player, 500)],
  ["banPlayer", banOf],
  ["unbanPlayer", (player) => ({ ...banOf(player), action: "unbanPlayer" })],
  [
    "signOutPlayer",
    (player) => ({ ...banOf(player), action: "signOutPlayer" }),
  ],
  ["removePlayer", removalOf],
];

test.each(PLAYER_CHANGES)("%s is recorded", async (action, askFor) => {
  const asked = askFor(
    action === "removePlayer" ? (await seated(3)).guest : await createGuest(),
  );

  const { admin, status, added, overview } = await changeAndRead(asked);

  expect({ status, added, newest: overview.changes[0] }).toEqual(
    recorded(asked, admin),
  );
});

test.each(PLAYER_CHANGES)(
  "%s for a player who isn't there is a 404 and not recorded",
  async (_, askFor) => {
    const { status, added } = await changeAndRead(
      askFor({ id: crypto.randomUUID(), cookie: "" }),
    );

    expect({ status, added }).toEqual({ status: 404, added: [] });
  },
);

test.each([
  ["with no reason", undefined, ORIGIN, 400],
  ["from another site", REASON, OTHER_ORIGIN, 403],
])(
  "a change of credits %s is refused and not recorded",
  async (_, reason, origin, status) => {
    const guest = await createGuest();
    const before = await storedChanges();

    const response = await change(
      { ...creditsFor(guest, 500), reason },
      await createAdmin(),
      origin,
    );

    expect(response.status).toBe(status);
    expect(await storedChanges()).toEqual(before);
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  },
);

test.each([MAX_ADJUSTMENT_CENTS + 1, -MAX_ADJUSTMENT_CENTS - 1])(
  "a change of %i cents is refused and not recorded",
  async (cents) => {
    const guest = await createGuest();
    const before = await storedChanges();

    const response = await change(
      creditsFor(guest, cents),
      await createAdmin(),
    );

    expect([response.status, await response.json()]).toEqual([
      400,
      { error: "invalidChange" },
    ]);
    expect(await storedChanges()).toEqual(before);
  },
);

test("a change of credits sent twice is made and recorded once", async () => {
  const guest = await createGuest();
  const asked = creditsFor(guest, -500);
  const first = await changeAndRead(asked);

  const second = await changeAndRead(asked);

  expect([first.status, first.added.length]).toEqual([204, 1]);
  expect([second.status, second.added.length]).toEqual([204, 0]);
  expect(await wallet(guest)).toEqual({
    ...FULL_WALLET,
    balanceCents: STARTING_GRANT_CENTS - 500,
  });
});

test("a change of credits while they're at a table is a 409 and not recorded", async () => {
  const { guest } = await seated(3);
  const before = await storedChanges();

  const response = await change(creditsFor(guest, 500), await createAdmin());

  expect([response.status, await response.json()]).toEqual([
    409,
    { error: "atTable" },
  ]);
  expect(await storedChanges()).toEqual(before);
});

/** Plays seat 5's hand out once seat 3 has been taken from its player, and gives what that player was paid. */
async function paidAfterRound(three: Guest, five: TablePlayer) {
  await five.until("turnStarted");
  five.act(5, { type: "stand" });
  await five.until("roundEnded");
  await outboxSent();
  return { payouts: await payouts(three), wallet: await wallet(three) };
}

/** For a hand left behind that wins. */
const PAID_FOR_HAND = {
  payouts: [
    { kind: "earlyCashOut", cents: STARTING_GRANT_CENTS - BET_CENTS },
    { kind: "cashOut", cents: 2 * BET_CENTS },
  ],
  wallet: { ...FULL_WALLET, balanceCents: STARTING_GRANT_CENTS + BET_CENTS },
};

test("a ban with a hand in play takes the seat and leaves the hand to be paid", async () => {
  const { three, five } = await dealtRound();
  const lobby = await joinLobby(three.guest.cookie, TEST_LOBBY);

  await change(banOf(three.guest), await createAdmin());

  expect(
    await Promise.all([three.player.socket.closed, lobby.socket.closed]),
  ).toEqual([{ code: POLICY_VIOLATION }, { code: POLICY_VIOLATION }]);
  expect(await paidAfterRound(three.guest, five.player)).toEqual(PAID_FOR_HAND);
});

test("a banned player is told so and can't connect until they're unbanned", async () => {
  const guest = await createGuest();
  const { cookie } = guest;
  const admin = await createAdmin();
  await change(banOf(guest), admin);

  const me = await get(API_PATHS.me, guest);
  const table = await requestSocket({ cookie });
  const lobby = await requestLobby({ cookie }, TEST_LOBBY);
  const player = await read(`/player?player=${guest.id}`, admin);

  expect({
    me: [me.status, await me.json(), me.headers.getSetCookie()],
    sockets: [table.status, lobby.status],
    player,
  }).toMatchObject({
    me: [403, { error: "banned" }, []],
    sockets: [403, 403],
    player: { isBanned: true },
  });
  await change({ ...banOf(guest), action: "unbanPlayer" }, admin);
  expect((await get(API_PATHS.me, guest)).status).toBe(200);
  const back = await join(cookie);
  back.sit(3);
  await back.until("seatJoined");
});

test.each([
  ["on its way to Postgres", holdQuery],
  ["on its way back", holdAnswer],
])("a ban with a buy-in %s leaves no seat", async (_, hold) => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const guest = await createGuest();
  const player = await join(guest.cookie);
  const admin = await createAdmin();
  const buyIn = hold(/buy_in/);
  player.sit(3);
  await buyIn.held();

  await change(banOf(guest), admin);
  // The table won't take a seat that's about to come, so it's asked again.
  await failures(log, 1);
  buyIn.release();

  await waitFor(
    async () => {
      const { tableSessions, pendingSit } = await stored();
      expect({
        tableSessions,
        pendingSit,
        open: await openTableSession(guest),
        wallet: await wallet(guest),
      }).toEqual({
        tableSessions: [],
        pendingSit: null,
        open: null,
        wallet: FULL_WALLET,
      });
    },
    { timeout: TOLD_AGAIN_MS },
  );
  expect(await player.socket.closed).toEqual({ code: POLICY_VIOLATION });
});

test("a socket that opens as a ban lands is closed", async () => {
  const { id, cookie } = await createGuest();
  const getByName = exports.TableObject.getByName.bind(exports.TableObject);
  vi.spyOn(exports.TableObject, "getByName").mockImplementationOnce((name) => {
    const table = getByName(name);
    const fetchTable = table.fetch.bind(table);
    vi.spyOn(table, "fetch").mockImplementation(async (...args) => {
      await withClient((client) => ban(client, id));
      return fetchTable(...args);
    });
    return table;
  });

  const socket = acceptSocket(await requestSocket({ cookie }));

  expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
});

test("a player removed with a hand in play is paid for it and can sit again", async () => {
  const { three, five } = await dealtRound();

  await change(removalOf(three.guest), await createAdmin());

  expect(await three.player.socket.closed).toEqual({
    code: REMOVED_CLOSE_CODE,
  });
  expect(await paidAfterRound(three.guest, five.player)).toEqual(PAID_FOR_HAND);
  const back = await join(three.guest.cookie);
  back.sit(3);
  await back.until("seatJoined");
});

test("a removal with the player's id in upper case closes their sockets", async () => {
  const { guest, player } = await seated(3);

  await change(
    { ...removalOf(guest), target: guest.id.toUpperCase() },
    await createAdmin(),
  );

  expect(await player.socket.closed).toEqual({ code: REMOVED_CLOSE_CODE });
});

test("removing a player with no seat is a 404 and not recorded", async () => {
  const { status, added } = await changeAndRead(removalOf(await createGuest()));

  expect({ status, added }).toEqual({ status: 404, added: [] });
});

test("signing a player out everywhere ends their session and closes their sockets", async () => {
  const guest = await createGuest();
  const { socket } = await join(guest.cookie);

  await change(
    { ...banOf(guest), action: "signOutPlayer" },
    await createAdmin(),
  );

  expect((await get(API_PATHS.me, guest)).status).toBe(401);
  expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
});
