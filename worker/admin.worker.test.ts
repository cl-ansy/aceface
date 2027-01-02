import { SEAT_COUNT } from "@aceface/engine/blackjack";
import { exports } from "cloudflare:workers";
import { beforeEach, expect, test, vi } from "vitest";

import { ADMIN_PATH } from "../apiContract.ts";
import type { AdminAnswer, AdminTable } from "../apiContract.ts";
import { TABLE_ANSWER_MS } from "./admin.ts";
import { TableObject } from "./table/tableObject.ts";
import {
  db,
  dealtRound,
  join,
  openTableSessionOf,
  setUpBlackjackTable,
} from "./testing/blackjackTable.ts";
import { createGuest, ORIGIN, saveGuest } from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";
import { newHold, setRealTimeout } from "./testing/holds.ts";
import { muteTables } from "./testing/lobbies.ts";
import { joinRoulette } from "./testing/seats.ts";
import {
  LOBBY_BLACKJACK,
  LOBBY_ROULETTE,
  SEATS,
  TEST_LOBBY,
} from "./testing/testLobby.ts";

const API_PATH = `${ADMIN_PATH}/api`;
const EARLIER_ROUND_AT = "2026-12-01T00:00:00.000Z";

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

test.each(
  [ADMIN_PATH, API_PATH].flatMap((path) =>
    OUTSIDERS.map(([who, create]) => [path, who, create] as const),
  ),
)("%s is an empty 404 for %s", async (path, _, create) => {
  const response = await get(path, await create());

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
        tables: [
          {
            name: LOBBY_BLACKJACK,
            game: "blackjack",
            lastRoundAt: EARLIER_ROUND_AT,
            report: {
              seats: SEAT_COUNT,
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

test("a table that never answers leaves the others in the answer", async () => {
  await twoTables();
  vi.spyOn(console, "error").mockReturnValue();
  const hold = newHold();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a call to an object waits for a promise
  replaceReport(() => hold.wait() as never);
  // The first is the blackjack table's, since they're asked in the order of their names.
  let isFirst = true;
  vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) => {
    const isShort = isFirst && ms === TABLE_ANSWER_MS;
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
