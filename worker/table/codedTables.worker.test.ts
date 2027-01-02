import type { CardName } from "@aceface/engine";
import type { SeatNumber } from "@aceface/engine/blackjack";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { exports } from "cloudflare:workers";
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

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { VACANT_MS } from "./alarmTime.ts";
import { payoutEntry } from "../ledgerEntries.ts";
import { buyIn, openWallet, recordEntries } from "../money.ts";
import { USER_ID_HEADER } from "../playerSockets.ts";
import { requestPool } from "../postgres.ts";
import { MAX_RETRY_MS, RETRY_MS } from "./retries.ts";
import { hasTable, visitTable } from "./tableCodes.ts";
import { tableName } from "./tables.ts";
import { addCodedTable } from "../testing/codedTables.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdAnswer, setRealTimeout } from "../testing/holds.ts";
import { acceptAll, refuseLedger } from "../testing/ledger.ts";
import {
  endClients,
  holdLiveTable,
  raceRequests,
} from "../testing/postgresRaces.ts";
import { failNextQuery, interceptQuery } from "../testing/queries.ts";
import {
  crashWithPendingSit,
  joinTable,
  stackTable,
  tableNamed,
} from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";
import { acceptSocket, ping, requestSocket } from "../testing/socket.ts";
import { LOBBY_BLACKJACK, openTestLobby } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

const BET_CENTS = 1000;
/** Longer than any deal takes to land, and shorter than a turn. */
const DEAL_LANDED_MS = 10_000;
// Seat 3 gets 20. The dealer shows 6 with a 10 under it and busts on the 9.
const WINNING_SHOE: ReadonlyArray<CardName> = ["ST", "D6", "HT", "CT", "C9"];
// Seat 3 gets 11, stands, and loses to the dealer's 9, 7 and 2.
const LOSING_SHOE: ReadonlyArray<CardName> = ["H5", "S9", "D6", "C7", "H2"];
const POLL_MS = 5;
/** Looks like a code, and no test makes it. */
const UNKNOWN_CODE = "ZZZZZZ";
/** The cleanup's delete. */
const REMOVAL = /DELETE FROM live_tables/;

const db = requestPool();

beforeAll(openTestLobby);

afterAll(() => db.end());

let owner: Guest;
let code: string;
let players: Array<{ readonly player: TablePlayer; readonly table: string }> =
  [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await stackTable([]);
  owner = await createGuest();
  await openWallet(db, owner.id);
  code = await newTable();
});

afterEach(async () => {
  const tables = new Set(players.map(({ table }) => table));
  for (const { player } of players) {
    player.socket.close();
  }
  players = [];
  await endClients();
  await acceptAll();
  for (const table of tables) {
    await socketsGone(table);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function newTable(): Promise<string> {
  return addCodedTable(owner.id);
}

async function join(guest: Guest, table = code): Promise<TablePlayer> {
  const player = await joinTable(guest.cookie, table);
  players.push({ player, table: tableName(table) ?? table });
  return player;
}

async function sit(
  guest: Guest,
  table = code,
  seat: SeatNumber = 3,
): Promise<TablePlayer> {
  const player = await join(guest, table);
  player.sit(seat);
  await player.until("seatJoined");
  return player;
}

async function socketsGone(table: string): Promise<void> {
  await waitFor(async () => {
    const attached = await runInDurableObject(
      tableNamed(table),
      (_, state) => state.getWebSockets().length,
    );
    expect(attached).toBe(0);
  });
}

async function leaveTable(player: TablePlayer, table = code): Promise<void> {
  player.socket.close();
  await socketsGone(table);
  await waitFor(async () => {
    expect(await vacatedAt(table)).not.toBeNull();
  });
}

function vacatedAt(table = code): Promise<number | null> {
  return runInDurableObject(
    tableNamed(table),
    (_, { storage }) =>
      storage.sql
        .exec<{ vacated_at: number | null }>(
          "SELECT vacated_at FROM table_record",
        )
        .one().vacated_at,
  );
}

/** Which start of the table is stored, and how far it's got. */
function storedGame() {
  return runInDurableObject(tableNamed(code), (_, { storage }) =>
    storage.sql
      .exec<{ instanceId: string; seq: number; seated: number }>(
        `SELECT instance_id AS instanceId,
           json_extract(state, '$.seq') AS seq,
           json_array_length(table_sessions) AS seated
         FROM table_record`,
      )
      .one(),
  );
}

/** Waits until Postgres has the table's seat count, which the alarm would send again. */
async function seatsReported(): Promise<void> {
  await waitFor(async () => {
    const reported = await runInDurableObject(
      tableNamed(code),
      (_, { storage }) =>
        storage.sql
          .exec<{ reported_seats: number | null }>(
            "SELECT reported_seats FROM table_record",
          )
          .one().reported_seats,
    );
    expect(reported).not.toBeNull();
  });
}

function alarmTime(table = code): Promise<number | null> {
  return runInDurableObject(tableNamed(table), (_, { storage }) =>
    storage.getAlarm(),
  );
}

/** The names of what the table has stored, without starting it again. */
function storedTables(table = code): Promise<ReadonlyArray<string>> {
  return runInDurableObject(tableNamed(table), (_, { storage }) =>
    storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'table_record'",
      )
      .toArray()
      .map(({ name }) => name),
  );
}

/** Lets the time a vacant table is kept run out, and runs its alarm. */
async function runCleanup(table = code): Promise<void> {
  vi.advanceTimersByTime(VACANT_MS);
  await runDurableObjectAlarm(tableNamed(table));
}

async function removed(table = code): Promise<void> {
  await waitFor(async () => {
    expect(await storedTables(table)).toEqual([]);
  });
}

/** Opened, vacated and cleaned up, with its object still running. */
async function cleanedUp(): Promise<void> {
  await leaveTable(await join(owner));
  await runCleanup();
  await removed();
}

async function openTableSessions(guest: Guest): Promise<ReadonlyArray<string>> {
  const { rows } = await db.query<{ table_code: string }>(
    "SELECT table_code FROM table_sessions WHERE user_id = $1 AND closed_at IS NULL",
    [guest.id],
  );
  return rows.map(({ table_code }) => table_code);
}

describe("a table's socket", () => {
  test("is not found for a code nobody made", async () => {
    const response = await requestSocket(
      { cookie: owner.cookie },
      UNKNOWN_CODE,
    );

    expect(response.status).toBe(404);
  });

  test("starts no object for a code nobody made", async () => {
    const getByName = vi.spyOn(exports.TableObject, "getByName");

    await requestSocket({ cookie: owner.cookie }, UNKNOWN_CODE);

    expect(getByName).not.toHaveBeenCalled();
  });

  test("reaches one table by its code in either case", async () => {
    const upper = await join(owner, code);
    const lower = await join(await createGuest(), code.toLowerCase());

    lower.sit(3);

    expect((await upper.until("seatJoined")).view.seats[3]).toBeDefined();
  });

  test("opens a table with the standard rules", async () => {
    await join(owner);

    const rules = await Promise.all(
      [code, await newTable()].map((table) =>
        runInDurableObject(
          tableNamed(table),
          (_, { storage }) =>
            storage.sql
              .exec<{ deckCount: number }>(
                "SELECT json_extract(state, '$.rules.deckCount') AS deckCount FROM table_record",
              )
              .one().deckCount,
        ),
      ),
    );
    expect(rules).toEqual([6, 6]);
  });
});

test("two tables play a round at once and settle to the wallets", async () => {
  const other = await newTable();
  const [winner, loser] = [owner, await createGuest()];
  await stackTable(WINNING_SHOE, tableNamed(code));
  await stackTable(LOSING_SHOE, tableNamed(other));
  const seats = await Promise.all([sit(winner, code), sit(loser, other)]);

  for (const seat of seats) {
    seat.act(3, { type: "bet", amountCents: BET_CENTS });
  }
  await Promise.all(seats.map((seat) => seat.until("turnStarted")));
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  for (const seat of seats) {
    seat.act(3, { type: "stand" });
  }
  await Promise.all(seats.map((seat) => seat.until("roundEnded")));
  for (const seat of seats) {
    seat.act(3, { type: "leave" });
  }

  await waitFor(async () => {
    expect(await openWallet(db, winner.id)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      tableId: null,
    });
    expect(await openWallet(db, loser.id)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS - BET_CENTS,
      tableId: null,
    });
  });
});

describe("a sit while the player's money is at another table", () => {
  test("is refused as an unsettled hand", async () => {
    await sit(owner, LOBBY_BLACKJACK);
    const player = await join(owner);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "handUnsettled",
    });
  });

  test("is refused as busy when the other buy-in comes first", async () => {
    const player = await join(owner);
    await player.nextWallet();
    const first = {
      userId: owner.id,
      tableId: LOBBY_BLACKJACK,
      ref: crypto.randomUUID(),
    };

    const [refused] = await raceRequests(
      async (holder) => {
        await buyIn(holder, first);
      },
      [
        () => {
          player.sit(3);
          return player.next();
        },
      ],
    );

    expect(refused).toEqual({ kind: "rejected", reason: "tableBusy" });
  });

  test("moves no money and leaves no table session when the other buy-in comes first", async () => {
    const player = await join(owner);
    await player.nextWallet();
    const first = {
      userId: owner.id,
      tableId: LOBBY_BLACKJACK,
      ref: crypto.randomUUID(),
    };

    await raceRequests(
      async (holder) => {
        await buyIn(holder, first);
        // Left a hand there, so there's money in the wallet for a buy-in to take.
        await recordEntries(holder, [payoutEntry(first, "earlyCashOut", 600)]);
      },
      [
        () => {
          player.sit(3);
          return player.next();
        },
      ],
    );

    expect(await openWallet(db, owner.id)).toMatchObject({ balanceCents: 600 });
    expect(await openTableSessions(owner)).toEqual([LOBBY_BLACKJACK]);
  });
});

describe("a page open at another table", () => {
  test("hears of a buy-in", async () => {
    const page = await join(owner);
    await page.nextWallet();

    await sit(owner, LOBBY_BLACKJACK);

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: 0,
      tableId: LOBBY_BLACKJACK,
    });
  });

  test("hears of a cash-out", async () => {
    const page = await join(owner, LOBBY_BLACKJACK);
    await page.nextWallet();
    const player = await sit(owner);
    await page.nextWallet();

    player.act(3, { type: "leave" });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      tableId: null,
    });
  });

  test("hears of a sit the alarm refunds", async () => {
    const ref = await crashWithPendingSit(owner.id, tableNamed(code));
    await buyIn(db, { userId: owner.id, tableId: code, ref });
    const page = await join(owner, LOBBY_BLACKJACK);
    expect(await page.nextWallet()).toMatchObject({ tableId: code });

    await runDurableObjectAlarm(tableNamed(code));

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      tableId: null,
    });
  });

  test("hears of a cash-out the alarm sends after Postgres refused it", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const page = await join(owner, LOBBY_BLACKJACK);
    await page.nextWallet();
    const player = await sit(owner);
    await page.nextWallet();
    await refuseLedger("NEW.kind = 'cashOut'");
    player.act(3, { type: "leave" });
    await waitFor(() => {
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("outboxEntryFailed"),
      );
    });
    await acceptAll();

    vi.advanceTimersByTime(RETRY_MS);
    await runDurableObjectAlarm(tableNamed(code));

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      tableId: null,
    });
  });

  test("hears of a wallet a route changed", async () => {
    const page = await join(owner);
    await page.nextWallet();

    await exports.default.fetch(`${ORIGIN}/api/wallet/bankruptcies`, {
      method: "POST",
      headers: { cookie: owner.cookie, origin: ORIGIN },
    });

    expect(await page.nextWallet()).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
    });
  });
});

describe("a table that's been empty for a day", () => {
  test("is gone from Postgres", async () => {
    await cleanedUp();

    expect(await hasTable(db, code)).toBe(false);
  });

  test("takes its visits with it", async () => {
    await cleanedUp();

    const { rows } = await db.query(
      "SELECT FROM table_visits WHERE code = $1",
      [code],
    );
    expect(rows).toEqual([]);
  });

  test("leaves no alarm", async () => {
    await cleanedUp();

    expect(await alarmTime()).toBeNull();
  });

  test("is not found after", async () => {
    await cleanedUp();

    const response = await requestSocket({ cookie: owner.cookie }, code);

    expect(response.status).toBe(404);
  });

  test("goes after it hibernated too", async () => {
    await leaveTable(await join(owner));
    await evictDurableObject(tableNamed(code));

    await runCleanup();

    await removed();
    expect(await hasTable(db, code)).toBe(false);
  });

  test("goes when its sockets went without a close", async () => {
    await join(owner);
    players = [];
    await evictDurableObject(tableNamed(code), { webSockets: "close" });
    // The first look finds nobody there, and the day starts.
    await runCleanup();
    expect(await hasTable(db, code)).toBe(true);

    await runCleanup();

    await removed();
  });

  test("goes when its only viewer went quiet", async () => {
    await join(owner);
    // The first look closes their socket, and the day starts.
    await runCleanup();
    expect(await hasTable(db, code)).toBe(true);

    await runCleanup();

    await removed();
  });

  test("is tried again when Postgres doesn't answer", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    await leaveTable(await join(owner));
    failNextQuery(REMOVAL);
    await runCleanup();
    expect(await alarmTime()).toBe(Date.now() + MAX_RETRY_MS);
    await waitFor(() => {
      expect(log).toHaveBeenCalled();
    });

    vi.advanceTimersByTime(MAX_RETRY_MS);
    await runDurableObjectAlarm(tableNamed(code));

    await removed();
  });

  test("goes when Postgres removed it and the answer was lost", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    await leaveTable(await join(owner));
    interceptQuery(REMOVAL, async (remove) => {
      await remove();
      throw new Error("The answer was lost");
    });
    await runCleanup();
    await waitFor(async () => {
      expect(await hasTable(db, code)).toBe(false);
    });

    vi.advanceTimersByTime(MAX_RETRY_MS);
    await runDurableObjectAlarm(tableNamed(code));

    await removed();
  });
});

describe("a table is kept", () => {
  test("before it's been empty for a day", async () => {
    await leaveTable(await join(owner));
    vi.setSystemTime(((await vacatedAt()) ?? 0) + VACANT_MS - 1);

    await runDurableObjectAlarm(tableNamed(code));

    expect(await storedTables()).toEqual(["table_record"]);
    expect(await hasTable(db, code)).toBe(true);
  });

  test("while someone is watching", async () => {
    // A ping's time is the real one, so it's the arrival that's moved.
    vi.setSystemTime(Date.now() - VACANT_MS);
    const { socket } = await join(owner);
    await ping(socket);

    await runCleanup();

    expect(await hasTable(db, code)).toBe(true);
    expect(await alarmTime()).toBe(Date.now() + VACANT_MS);
  });

  test("while a player who closed the page has a seat", async () => {
    await leaveTable(await sit(owner));
    await seatsReported();
    await runInDurableObject(tableNamed(code), (_, { storage }) => {
      storage.sql.exec(
        "UPDATE table_record SET state = json_set(state, '$.nextDeadline', json('null'))",
      );
    });
    await evictDurableObject(tableNamed(code));

    await runCleanup();

    expect(await hasTable(db, code)).toBe(true);
    expect(await alarmTime()).toBe(Date.now() + MAX_RETRY_MS);
  });

  test("when it's main, however long nobody comes", async () => {
    acceptSocket(await requestSocket({ cookie: owner.cookie }, "main"));
    await socketsGone("main");

    await runCleanup("main");

    expect(await alarmTime("main")).toBeNull();
    expect(await storedTables("main")).toEqual(["table_record"]);
  });
});

describe("a visit that races the cleanup", () => {
  test("keeps the table when it's first", async () => {
    await leaveTable(await join(owner));
    const vacated = (await vacatedAt()) ?? 0;
    vi.advanceTimersByTime(VACANT_MS);
    await visitTable(db, code, owner.id, new Date());

    await runDurableObjectAlarm(tableNamed(code));

    await waitFor(async () => {
      expect(await vacatedAt()).toBeGreaterThan(vacated);
    });
    expect(await hasTable(db, code)).toBe(true);
  });

  test("still gets a table that works when it lands before the delete", async () => {
    await leaveTable(await join(owner));

    await raceRequests<unknown>(holdLiveTable(code), [
      () => join(owner),
      () => runCleanup(),
    ]);

    const page = players.at(-1)?.player;
    page?.sit(3);
    expect(await page?.until("seatJoined")).toBeDefined();
    expect(await hasTable(db, code)).toBe(true);
  });

  test("is not found when the delete is first", async () => {
    await leaveTable(await join(owner));

    const [, visit] = await raceRequests<Response | void>(holdLiveTable(code), [
      () => runCleanup(),
      () => requestSocket({ cookie: owner.cookie }, code),
    ]);

    await removed();
    expect(visit?.status).toBe(404);
  });

  test("keeps what's stored when its socket opens before the delete is answered", async () => {
    await leaveTable(await join(owner));
    const before = await storedGame();
    const hold = holdAnswer(REMOVAL);
    await runCleanup();
    await hold.held();
    const socket = acceptSocket(await requestLate());

    try {
      hold.release();
      socket.send(JSON.stringify({ type: "sit", seat: 3, seq: before.seq }));

      // The sit asks Postgres twice, so the cleanup has had its answer by the end of it.
      await waitFor(async () => {
        expect(await storedGame()).toMatchObject({
          instanceId: before.instanceId,
          seated: 1,
        });
      });
    } finally {
      socket.close();
    }
  });

  test("keeps a table that's paused before the delete is answered", async () => {
    await leaveTable(await join(owner));
    const hold = holdAnswer(REMOVAL);
    await runCleanup();
    await hold.held();
    await tableNamed(code).setStanding("paused");

    hold.release();
    await new Promise((resolve) => {
      setRealTimeout(resolve, 10 * POLL_MS);
    });

    expect((await tableNamed(code).report()).standing).toBe("paused");
  });
});

/** Straight to the object, which is how a call that's late gets there. */
function requestLate(): Promise<Response> {
  return tableNamed(code).fetch(`${ORIGIN}/table/${code}/socket`, {
    headers: { upgrade: "websocket", [USER_ID_HEADER]: owner.id },
  });
}

/** The owner has left their seat and the page while Postgres refused to pay them, and takes it again now. */
async function leftUnpaid() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const player = await sit(owner);
  await refuseLedger("NEW.kind = 'cashOut'");
  player.act(3, { type: "leave" });
  await waitFor(() => {
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("outboxEntryFailed"),
    );
  });
  await leaveTable(player);
  await acceptAll();
  return log;
}

/** Keeps the next payout from Postgres until it's released. The table polls, since workerd can hang one that waits for a promise the test resolves. */
function holdNextPayout(): () => void {
  let isReleased = false;
  interceptQuery(/record_entries/, async (pay) => {
    while (!isReleased) {
      await new Promise((resolve) => {
        setTimeout(resolve, POLL_MS);
      });
    }
    return pay();
  });
  return () => {
    isReleased = true;
  };
}

async function runAlarmAfter(waitMs: number): Promise<void> {
  vi.advanceTimersByTime(waitMs);
  await runDurableObjectAlarm(tableNamed(code));
}

describe("a table that was deleted while its object ran", () => {
  test("answers a late call on the same instance", async () => {
    const before = await runInDurableObject(
      tableNamed(code),
      (instance) => instance,
    );
    await cleanedUp();

    const lent = await tableNamed(code).takeMarker(
      { userId: owner.id, tableId: code, ref: "late" },
      "key",
    );

    const after = await runInDurableObject(
      tableNamed(code),
      (instance) => instance,
    );
    expect(lent).toEqual({ ok: false, reason: "notBroke" });
    expect(after).toBe(before);
  });

  test("cleans up again a day after a late call", async () => {
    await cleanedUp();
    await tableNamed(code).reportWallet(owner.id);
    expect(await storedTables()).toEqual(["table_record"]);

    await runCleanup();

    await removed();
  });

  test("stores what a late socket does", async () => {
    await cleanedUp();
    const { webSocket } = await requestLate();
    webSocket?.accept();
    const closedAt = Date.now();

    webSocket?.close();

    // Not the time it is now, which each check moves on.
    await waitFor(async () => {
      expect(await vacatedAt()).toBeGreaterThanOrEqual(closedAt);
    });
  });

  test("isn't overwritten by a send from before", async () => {
    const log = await leftUnpaid();
    const release = holdNextPayout();
    await runAlarmAfter(RETRY_MS);
    await runAlarmAfter(2 * RETRY_MS);
    await waitFor(async () => {
      expect(await openTableSessions(owner)).toEqual([]);
    });
    await runCleanup();
    await removed();
    await tableNamed(code).reportWallet(owner.id);
    const reopenedAt = await vacatedAt();

    release();

    await waitFor(() => {
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("outboxSendFailed"),
      );
    });
    expect(await vacatedAt()).toBe(reopenedAt);
  });
});

test("an object a late call wakes after its table is gone cleans itself up", async () => {
  await cleanedUp();
  await evictDurableObject(tableNamed(code));
  await tableNamed(code).reportWallet(owner.id);
  expect(await storedTables()).toEqual(["table_record"]);

  await runCleanup();

  await removed();
});

test.each(["vacated_at", "reported_seats", "standing"])(
  "a table stored before it had %s still loads",
  async (column) => {
    await runInDurableObject(tableNamed(LOBBY_BLACKJACK), (_, { storage }) => {
      storage.sql.exec(`ALTER TABLE table_record DROP COLUMN ${column}`);
    });
    await evictDurableObject(tableNamed(LOBBY_BLACKJACK));

    const player = await sit(owner, LOBBY_BLACKJACK);

    expect(player.seq()).toBeGreaterThan(0);
  },
);
