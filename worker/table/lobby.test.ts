import type { CardName } from "@aceface/engine";
import type { SeatNumber } from "@aceface/engine/blackjack";
import { SEAT_COUNT } from "@aceface/engine/blackjack";
import { SEAT_COUNT as ROULETTE_SEAT_COUNT } from "@aceface/engine/roulette";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { PERMANENT_TABLES } from "../../apiContract.ts";
import type { GameName, LobbyTable } from "../../apiContract.ts";
import { VACANT_MS } from "./alarmTime.ts";
import { MAX_LISTED_TABLES, PERMANENT_TIMEOUT_MS } from "./lobby.ts";
import { RETRY_MS } from "./outbox.ts";
import { createTable } from "./tableCodes.ts";
import { TableObject } from "./tableObject.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdSeatCount, interceptSeatCount } from "../testing/seatCounts.ts";
import {
  joinRoulette,
  joinTable,
  stackTable,
  tableNamed,
} from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";

const NAME = "Night Owls";
const BET_CENTS = 1000;
/** Longer than any deal takes to land, and shorter than a turn. */
const DEAL_LANDED_MS = 10_000;
// Seats 3 and 5 get 20 and 19, and the dealer shows 6, so both have a turn.
const TWO_PLAYER_SHOE: ReadonlyArray<CardName> = [
  "ST",
  "CT",
  "D6",
  "HT",
  "C9",
  "D5",
];
const EMPTY_MAIN: LobbyTable = {
  code: "main",
  name: null,
  game: "blackjack",
  minBetCents: 100,
  seats: SEAT_COUNT,
  seatsTaken: 0,
};
const EMPTY_ROULETTE: LobbyTable = {
  ...EMPTY_MAIN,
  code: "roulette",
  game: "roulette",
  seats: ROULETTE_SEAT_COUNT,
};

/** Two characters a code can have, for as many codes as the lobby lists. */
const CODE_ENDS = "23456789"
  .split("")
  .flatMap((one, _, all) => all.map((other) => one + other));

const db = env.DB;

let owner: Guest;
let players: Array<{ readonly player: TablePlayer; readonly table: string }> =
  [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await stackTable([]);
  await db.prepare("DELETE FROM tables").run();
  owner = await createGuest();
});

afterEach(async () => {
  const tables = new Set(players.map(({ table }) => table));
  for (const { player } of players) {
    player.socket.close();
  }
  players = [];
  await db.batch([
    db.prepare("DROP TRIGGER IF EXISTS log_landed"),
    db.prepare("DROP TABLE IF EXISTS landed"),
  ]);
  for (const table of tables) {
    await socketsGone(table);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function socketsGone(table: string): Promise<void> {
  await vi.waitFor(async () => {
    const attached = await runInDurableObject(
      tableNamed(table),
      (_, state) => state.getWebSockets().length,
    );
    expect(attached).toBe(0);
  });
}

async function newTable(
  name: string | null = NAME,
  ageMs = 0,
  game: GameName = "blackjack",
): Promise<string> {
  const code = await createTable(
    db,
    owner.id,
    crypto.randomUUID(),
    crypto.randomUUID(),
    name,
    game,
    new Date(Date.now() - ageMs),
  );
  if (code === null) {
    throw new Error("The owner is past a limit");
  }
  return code;
}

/** A table D1 has this many seated at, with no object behind it. */
async function tableWith(seatsTaken: number, ageMs = 0): Promise<string> {
  const code = await newTable(NAME, ageMs);
  await db
    .prepare("UPDATE tables SET seats_taken = ?2 WHERE code = ?1")
    .bind(code, seatsTaken)
    .run();
  return code;
}

async function join(table: string, guest = owner): Promise<TablePlayer> {
  const player = await joinTable(guest.cookie, table);
  players.push({ player, table });
  return player;
}

async function sit(
  table: string,
  guest = owner,
  seat: SeatNumber = 3,
): Promise<TablePlayer> {
  const player = await join(table, guest);
  player.sit(seat);
  await player.until("seatJoined");
  return player;
}

async function seatsReported(code: string, seatsTaken: number): Promise<void> {
  await vi.waitFor(async () => {
    const stored = await db
      .prepare("SELECT seats_taken FROM tables WHERE code = ?1")
      .bind(code)
      .first<number>("seats_taken");
    expect(stored).toBe(seatsTaken);
  });
}

function getLobby(): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/lobby`, {
    headers: { cookie: owner.cookie },
  });
}

async function lobby(): Promise<ReadonlyArray<LobbyTable>> {
  const { tables } = await (
    await getLobby()
  ).json<{ tables: ReadonlyArray<LobbyTable> }>();
  return tables;
}

async function lobbyCodes(): Promise<ReadonlyArray<string>> {
  return (await lobby()).map(({ code }) => code);
}

/** Has the next count D1 is sent fail, and says when it has. */
function failSeatCount(): () => Promise<void> {
  const log = vi.spyOn(console, "error").mockReturnValue();
  interceptSeatCount(async () => {
    throw new Error("D1 is down");
  });
  return async () => {
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("seatsUnreported"),
      );
    });
    log.mockClear();
  };
}

function alarmTime(table: string): Promise<number | null> {
  return runInDurableObject(tableNamed(table), (_, { storage }) =>
    storage.getAlarm(),
  );
}

describe("the permanent tables", () => {
  test("show when they're empty", async () => {
    const response = await getLobby();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      tables: [EMPTY_MAIN, EMPTY_ROULETTE],
    });
  });

  test("show how many are seated", async () => {
    await sit("main");

    expect(await lobby()).toEqual([
      { ...EMPTY_MAIN, seatsTaken: 1 },
      EMPTY_ROULETTE,
    ]);
  });
});

/** Has every ask how many are seated at this table answered with `answer`. */
function answerSeatsTaken(name: string, answer: () => Promise<number>): void {
  const getByName = exports.TableObject.getByName.bind(exports.TableObject);
  vi.spyOn(exports.TableObject, "getByName").mockImplementation((asked) => {
    const table = getByName(asked);
    if (asked === name) {
      vi.spyOn(table, "seatsTaken").mockImplementation(answer);
    }
    return table;
  });
}

describe.each([
  ["main", "roulette"],
  ["roulette", "main"],
])("when the permanent table %s fails", (failing, other) => {
  beforeEach(() => {
    answerSeatsTaken(failing, () =>
      Promise.reject(new Error("The table restarted")),
    );
  });

  test("the lobby still has the others", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const code = await tableWith(1);

    expect(await lobbyCodes()).toEqual([other, code]);
  });

  test("the error is logged", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();

    await getLobby();

    expect(log).toHaveBeenCalledWith(expect.any(Error));
  });
});

describe("when the main table never answers", () => {
  beforeEach(() => {
    answerSeatsTaken("main", () => Promise.withResolvers<never>().promise);
    // The lobby's own wait for it, which is its first, is over at once.
    const setTimer = globalThis.setTimeout;
    let isFirst = true;
    vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) => {
      const isOver = isFirst && ms === PERMANENT_TIMEOUT_MS;
      isFirst &&= !isOver;
      return setTimer(run, isOver ? 0 : ms);
    });
  });

  test("the lobby still has the others", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const code = await tableWith(1);

    expect(await lobbyCodes()).toEqual(["roulette", code]);
  });

  test("the timeout is logged", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();

    await getLobby();

    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "The main table took too long to answer",
      }),
    );
  });
});

test("no timer is left once a permanent table has answered", async () => {
  const set = vi.spyOn(globalThis, "setTimeout");
  const clear = vi.spyOn(globalThis, "clearTimeout");

  await getLobby();

  const index = set.mock.calls.findIndex(
    ([, ms]) => ms === PERMANENT_TIMEOUT_MS,
  );
  expect(clear).toHaveBeenCalledWith(set.mock.results[index]?.value);
});

test("a table made before there was a lobby never shows, with people at it too", async () => {
  const code = "222222";
  await db
    .prepare(
      "INSERT INTO tables (code, creator_id, ip, created_at) VALUES (?1, ?2, 'ip', 0)",
    )
    .bind(code, owner.id)
    .run();
  await sit(code);
  await seatsReported(code, 1);

  expect(await lobbyCodes()).toEqual(["main", "roulette"]);
});

describe("a new table", () => {
  test("doesn't show while people only watch", async () => {
    await join(await newTable());

    expect(await lobbyCodes()).toEqual(["main", "roulette"]);
  });

  test("shows once someone sits", async () => {
    const code = await newTable();
    await sit(code);
    await seatsReported(code, 1);

    expect(await lobby()).toEqual([
      EMPTY_MAIN,
      EMPTY_ROULETTE,
      { ...EMPTY_MAIN, code, name: NAME, seatsTaken: 1 },
    ]);
  });

  test("goes when they leave", async () => {
    const code = await newTable();
    const player = await sit(code);
    await seatsReported(code, 1);

    player.act(3, { type: "leave" });
    await seatsReported(code, 0);

    expect(await lobbyCodes()).toEqual(["main", "roulette"]);
  });

  test("has a seat open at once when a player leaves a hand in the round", async () => {
    const code = await newTable();
    await stackTable(TWO_PLAYER_SHOE, tableNamed(code));
    const three = await sit(code);
    const five = await sit(code, await createGuest(), 5);
    three.act(3, { type: "bet", amountCents: BET_CENTS });
    five.act(5, { type: "bet", amountCents: BET_CENTS });
    await three.until("turnStarted");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    await seatsReported(code, 2);

    three.act(3, { type: "leave" });

    await seatsReported(code, 1);
  });

  test("shows its game", async () => {
    const code = await newTable(NAME, 0, "roulette");
    const player = await joinRoulette(owner.cookie, code);
    player.sit(8);
    await player.until("seatJoined");
    await seatsReported(code, 1);

    expect((await lobby())[2]).toEqual({
      ...EMPTY_ROULETTE,
      code,
      name: NAME,
      seatsTaken: 1,
    });
    player.socket.close();
    await socketsGone(code);
  });

  test("shows no name when it has none", async () => {
    const code = await newTable(null);
    await sit(code);
    await seatsReported(code, 1);

    expect((await lobby())[2]).toMatchObject({ code, name: null });
  });
});

test("opening the lobby wakes only the permanent tables", async () => {
  await tableWith(1);
  const getByName = vi.spyOn(exports.TableObject, "getByName");

  await getLobby();

  expect(getByName.mock.calls).toEqual([["main"], ["roulette"]]);
});

describe("the order", () => {
  test("is the empty permanent tables, then tables to join, then full ones", async () => {
    const full = await tableWith(SEAT_COUNT);
    const open = await tableWith(SEAT_COUNT - 1, 1000);

    expect(await lobbyCodes()).toEqual(["main", "roulette", open, full]);
  });

  test("has the permanent tables first when they're full too", async () => {
    const open = await tableWith(1);
    vi.spyOn(TableObject.prototype, "seatsTaken").mockReturnValue(SEAT_COUNT);

    expect(await lobbyCodes()).toEqual(["main", "roulette", open]);
  });

  test("has the most seated first of the tables to join", async () => {
    const two = await tableWith(2, 3000);
    const one = await tableWith(1);
    const three = await tableWith(3, 6000);

    expect(await lobbyCodes()).toEqual(["main", "roulette", three, two, one]);
  });

  test("has the newest first of the tables with as many seated", async () => {
    const old = await tableWith(2, 3000);
    const older = await tableWith(2, 6000);
    const newest = await tableWith(2);

    expect(await lobbyCodes()).toEqual([
      "main",
      "roulette",
      newest,
      old,
      older,
    ]);
  });
});

test("past the most it lists, the lobby leaves full tables out first", async () => {
  await tableWith(SEAT_COUNT);
  await db.batch(
    Array.from({ length: MAX_LISTED_TABLES }, (_, index) =>
      db
        .prepare(
          `INSERT INTO tables (code, creator_id, ip, created_at, is_listed, seats_taken)
           VALUES (?1, ?2, 'ip', 0, 1, 1)`,
        )
        .bind(`2222${CODE_ENDS[index]}`, owner.id),
    ),
  );

  const coded = (await lobby()).filter(
    ({ code }) => !PERMANENT_TABLES.includes(code),
  );

  expect(coded.map(({ seatsTaken }) => seatsTaken)).toEqual(
    Array.from({ length: MAX_LISTED_TABLES }, () => 1),
  );
});

describe("a seat count D1 didn't take", () => {
  test("is sent again from the alarm", async () => {
    const code = await newTable();
    const failed = failSeatCount();
    await sit(code);
    await failed();

    vi.advanceTimersByTime(RETRY_MS);
    await runDurableObjectAlarm(tableNamed(code));

    await seatsReported(code, 1);
  });

  test("is sent again after the object died", async () => {
    const code = await newTable();
    const failed = failSeatCount();
    await sit(code);
    await failed();
    await evictDurableObject(tableNamed(code));

    vi.advanceTimersByTime(RETRY_MS);
    await runDurableObjectAlarm(tableNamed(code));

    await seatsReported(code, 1);
  });

  test("waits longer after each try", async () => {
    const code = await newTable();
    const player = await sit(code);
    await seatsReported(code, 1);
    const failed = failSeatCount();
    player.act(3, { type: "leave" });
    await failed();
    const failedAgain = failSeatCount();

    vi.advanceTimersByTime(RETRY_MS);
    const triedAt = Date.now();
    await runDurableObjectAlarm(tableNamed(code));
    await failedAgain();

    expect(await alarmTime(code)).toBe(triedAt + 2 * RETRY_MS);
  });

  test("ends up right when it landed and the answer was lost", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const code = await newTable();
    interceptSeatCount(async (write) => {
      await write();
      throw new Error("The answer was lost");
    });
    const player = await sit(code);
    await seatsReported(code, 1);

    player.act(3, { type: "leave" });

    await seatsReported(code, 0);
  });
});

describe("while a seat count is on its way to D1", () => {
  test("another player can sit", async () => {
    const code = await newTable();
    const count = holdSeatCount();
    await sit(code);
    await count.held();

    const other = await join(code, await createGuest());
    other.sit(4);

    expect(await other.until("seatJoined")).toBeDefined();
    await count.release();
  });

  test("a newer one isn't lost under it", async () => {
    const code = await newTable();
    const count = holdSeatCount();
    await sit(code);
    await count.held();
    await sit(code, await createGuest(), 4);

    await count.release();

    await seatsReported(code, 2);
  });

  test("a newer one waits for it", async () => {
    await db.batch([
      db.prepare("CREATE TABLE landed (seats_taken INTEGER)"),
      db.prepare(
        `CREATE TRIGGER log_landed AFTER UPDATE OF seats_taken ON tables
         BEGIN INSERT INTO landed VALUES (NEW.seats_taken); END`,
      ),
    ]);
    const code = await newTable();
    const count = holdSeatCount();
    await sit(code);
    await count.held();
    await sit(code, await createGuest(), 4);

    await count.release();
    await seatsReported(code, 2);

    const { results } = await db.prepare("SELECT * FROM landed").all();
    expect(results).toEqual([{ seats_taken: 1 }, { seats_taken: 2 }]);
  });

  test("the cleanup still deletes the table for good", async () => {
    const code = await newTable();
    const player = await sit(code);
    await seatsReported(code, 1);
    const count = holdSeatCount();
    player.act(3, { type: "leave" });
    await count.held();
    await vi.waitFor(async () => {
      const sittings = await runInDurableObject(
        tableNamed(code),
        (_, { storage }) =>
          storage.sql
            .exec<{ sittings: string }>("SELECT sittings FROM table_record")
            .one().sittings,
      );
      expect(sittings).toBe("[]");
    });
    player.socket.close();
    players = [];
    await socketsGone(code);
    vi.advanceTimersByTime(VACANT_MS);
    await runDurableObjectAlarm(tableNamed(code));
    await vi.waitFor(async () => {
      expect(await alarmTime(code)).toBeNull();
    });
    const log = vi.spyOn(console, "error").mockReturnValue();

    await count.release();

    expect(await alarmTime(code)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});
