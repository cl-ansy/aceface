import type { CardName } from "@aceface/engine";
import type { SeatNumber } from "@aceface/engine/blackjack";
import { SEAT_COUNT } from "@aceface/engine/blackjack";
import { SEAT_COUNT as ROULETTE_SEAT_COUNT } from "@aceface/engine/roulette";
import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { exports } from "cloudflare:workers";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { PERMANENT_TABLES } from "../../apiContract.ts";
import type { GameName, LobbyTable } from "../../apiContract.ts";
import { VACANT_MS } from "./alarmTime.ts";
import { MAX_LISTED_TABLES, PERMANENT_TIMEOUT_MS } from "./lobby.ts";
import { RETRY_MS } from "./outbox.ts";
import { createTable, saveSeatsTaken } from "./tableCodes.ts";
import { TableObject } from "./tableObject.ts";
import { QUERY_TIMEOUT_MS, requestPool } from "../postgres.ts";
import { createGuest, ORIGIN, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { asOwner } from "../testing/ledger.ts";
import {
  failNextQuery,
  hangNextQuery,
  interceptQuery,
} from "../testing/queries.ts";
import { holdSeatCount, SEAT_COUNT_WRITE } from "../testing/seatCounts.ts";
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

const db = requestPool();

afterAll(() => db.end());

let owner: Guest;
let players: Array<{ readonly player: TablePlayer; readonly table: string }> =
  [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  await stackTable([]);
  await db.query("DELETE FROM live_tables");
  owner = await createGuest();
});

afterEach(async () => {
  const tables = new Set(players.map(({ table }) => table));
  for (const { player } of players) {
    player.socket.close();
  }
  players = [];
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

/** A table Postgres has this many seated at, with no object behind it. */
async function tableWith(seatsTaken: number, ageMs = 0): Promise<string> {
  const code = await newTable(NAME, ageMs);
  await saveSeatsTaken(db, code, seatsTaken);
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
    const { rows } = await db.query(
      "SELECT seats_taken FROM live_tables WHERE code = $1",
      [code],
    );
    expect(rows).toEqual([{ seats_taken: seatsTaken }]);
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

/** Has the next count Postgres is sent fail, and says when it has. */
function failSeatCount(): () => Promise<void> {
  const log = vi.spyOn(console, "error").mockReturnValue();
  failNextQuery(SEAT_COUNT_WRITE);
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
  await db.query(
    `INSERT INTO live_tables
       (code, creator_id, ip, idempotency_key, created_at, seats_taken)
     SELECT code, $2, 'ip', gen_random_uuid(), now(), 1
     FROM unnest($1::text[]) AS code`,
    [
      CODE_ENDS.slice(0, MAX_LISTED_TABLES).map((end) => `2222${end}`),
      owner.id,
    ],
  );

  const coded = (await lobby()).filter(
    ({ code }) => !PERMANENT_TABLES.includes(code),
  );

  expect(coded.map(({ seatsTaken }) => seatsTaken)).toEqual(
    Array.from({ length: MAX_LISTED_TABLES }, () => 1),
  );
});

describe("a seat count Postgres didn't take", () => {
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

  test("is sent again after a write that's never answered", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const code = await newTable();
    vi.useFakeTimers({
      toFake: ["Date", "setTimeout", "clearTimeout"],
      now: Date.now(),
    });
    const hung = hangNextQuery(SEAT_COUNT_WRITE);
    await sit(code);
    await hung();
    await runInDurableObject(tableNamed(code), () => {
      vi.advanceTimersByTime(QUERY_TIMEOUT_MS);
    });
    await vi.waitFor(() => {
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining("seatsUnreported"),
      );
    });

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
    interceptQuery(SEAT_COUNT_WRITE, async (write) => {
      await write();
      throw new Error("The answer was lost");
    });
    const player = await sit(code);
    await seatsReported(code, 1);

    player.act(3, { type: "leave" });

    await seatsReported(code, 0);
  });
});

describe("while a seat count is on its way to Postgres", () => {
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
    await asOwner(`
      CREATE TABLE landed (
        id integer GENERATED ALWAYS AS IDENTITY, seats_taken integer
      );
      GRANT SELECT, INSERT ON landed TO aceface_worker;
      CREATE FUNCTION log_landed() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          INSERT INTO public.landed (seats_taken) VALUES (NEW.seats_taken);
          RETURN NULL;
        END;
      $$;
      CREATE TRIGGER log_landed AFTER UPDATE OF seats_taken ON live_tables
      FOR EACH ROW EXECUTE FUNCTION log_landed();`);
    const code = await newTable();
    const count = holdSeatCount();
    await sit(code);
    await count.held();
    await sit(code, await createGuest(), 4);

    await count.release();
    await seatsReported(code, 2);

    const { rows } = await db.query(
      "SELECT seats_taken FROM landed ORDER BY id",
    );
    expect(rows).toEqual([{ seats_taken: 1 }, { seats_taken: 2 }]);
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
