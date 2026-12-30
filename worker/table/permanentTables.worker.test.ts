import type { CardName } from "@aceface/engine";
import { seatedTable } from "@aceface/engine/blackjack/testing";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import {
  MAIN_TABLE,
  PERMANENT_TABLES,
  STARTING_GRANT_CENTS,
} from "../../apiContract.ts";
import { buyIn, openWallet } from "../money.ts";
import { requestPool } from "../postgres.ts";
import type { TableSession } from "./tableSessions.ts";
import { TABLE_FULL } from "./tableObject.ts";
import type { PendingSit } from "./tableStorage.ts";
import {
  BET_CENTS,
  DEAL_LANDED_MS,
  refusal,
} from "../testing/blackjackTable.ts";
import { createGuest, stubTurnstile } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { dropInstance, joinTable, tableNamed } from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";
import { acceptSocket, requestSocket } from "../testing/socket.ts";
import type { TestSocket } from "../testing/socket.ts";
import { waitFor } from "../testing/waitFor.ts";

const SEAT = 3;
// Seat 3 gets 20. The dealer shows 6 with a 10 under it and busts on the 9.
const WINNING_SHOE: ReadonlyArray<CardName> = ["ST", "D6", "HT", "CT", "C9"];

const db = requestPool();

afterAll(() => db.end());

let guest: Guest;
let sockets: Array<TestSocket> = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  vi.spyOn(console, "info").mockReturnValue();
  stubTurnstile(true);
  guest = await createGuest();
});

afterEach(async () => {
  for (const socket of sockets) {
    socket.close();
  }
  sockets = [];
  for (const name of PERMANENT_TABLES) {
    await waitFor(async () => {
      const attached = await runInDurableObject(
        tableNamed(name),
        (_, state) => state.getWebSockets().length,
      );
      expect(attached).toBe(0);
    });
    await store(
      name,
      "table_sessions = '[]', pending_sit = 'null', outbox = '[]'",
    );
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Changes what the table has stored, and wakes it with that. */
async function store(
  name: string,
  changes: string,
  ...values: ReadonlyArray<string>
): Promise<void> {
  await dropInstance(tableNamed(name));
  await runInDurableObject(tableNamed(name), (_, { storage }) => {
    storage.sql.exec(`UPDATE table_record SET ${changes}`, ...values);
  });
  await evictDurableObject(tableNamed(name));
}

function tableSessionOf(
  { id }: Guest,
  status: TableSession<number>["status"],
): TableSession<number> {
  return {
    ref: crypto.randomUUID(),
    seat: SEAT,
    userId: id,
    status,
    owedCents: 0,
    markerKeys: [],
  };
}

async function open(name: string): Promise<TestSocket> {
  const socket = acceptSocket(
    await requestSocket({ cookie: guest.cookie }, name),
  );
  sockets.push(socket);
  return socket;
}

/** The guest back at the main table, in the seat they had before it took nobody new. */
async function backInSeat(): Promise<TablePlayer> {
  const tableSession = tableSessionOf(guest, "seated");
  await openWallet(db, guest.id);
  await buyIn(db, {
    userId: guest.id,
    tableId: MAIN_TABLE,
    ref: tableSession.ref,
  });
  const state = seatedTable([SEAT], {
    rules: { deckCount: 1 },
    shoeTop: WINNING_SHOE,
    balanceCents: STARTING_GRANT_CENTS,
  });
  await store(
    MAIN_TABLE,
    "instance_id = ?, state = ?, table_sessions = ?",
    crypto.randomUUID(),
    // Its deadline is long past, and would release the seat.
    JSON.stringify({ ...state, nextDeadline: null }),
    JSON.stringify([tableSession]),
  );
  const player = await joinTable(guest.cookie, MAIN_TABLE);
  sockets.push(player.socket);
  return player;
}

async function leave(player: TablePlayer): Promise<void> {
  player.act(SEAT, { type: "leave" });
  await player.until("seatLeft");
}

describe.each(PERMANENT_TABLES)("the permanent table %s", (name) => {
  test("tells a newcomer it's full", async () => {
    const socket = await open(name);

    expect(JSON.parse(await socket.next())).toEqual({ kind: "tableFull" });
    expect(await socket.closed).toEqual({ code: TABLE_FULL });
  });

  test.each(["seated", "settling", "owed"] as const)(
    "lets a player back in whose table session is %s",
    async (status) => {
      await store(
        name,
        "table_sessions = ?",
        JSON.stringify([tableSessionOf(guest, status)]),
      );

      const socket = await open(name);

      expect(JSON.parse(await socket.next())).toMatchObject({
        kind: "snapshot",
      });
    },
  );

  test("lets a player back in whose sit was cut off", async () => {
    const pendingSit: PendingSit<number> = {
      ref: crypto.randomUUID(),
      seat: SEAT,
      userId: guest.id,
    };
    await store(name, "pending_sit = ?", JSON.stringify(pendingSit));

    const socket = await open(name);

    expect(JSON.parse(await socket.next())).toMatchObject({ kind: "snapshot" });
  });
});

describe("a player with a seat at the main table", () => {
  test("plays on, and is paid as they leave", async () => {
    const player = await backInSeat();
    player.act(SEAT, { type: "bet", amountCents: BET_CENTS });
    await player.until("turnStarted");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    player.act(SEAT, { type: "stand" });
    await player.until("roundEnded");

    await leave(player);

    await waitFor(async () => {
      expect(await openWallet(db, guest.id)).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
        tableId: null,
      });
    });
  });

  test("can't sit again once they've left", async () => {
    const player = await backInSeat();
    await leave(player);

    player.sit(SEAT);

    expect(await refusal(player)).toBe("tableBusy");
  });

  test("keeps their money in the wallet when they try", async () => {
    const player = await backInSeat();
    await leave(player);

    player.sit(SEAT);
    await refusal(player);

    await waitFor(async () => {
      expect(await openWallet(db, guest.id)).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS,
        tableId: null,
      });
    });
  });

  test("is a newcomer once they've been paid", async () => {
    const player = await backInSeat();
    await leave(player);
    await waitFor(async () => {
      expect((await openWallet(db, guest.id)).tableId).toBeNull();
    });
    await dropInstance(tableNamed(MAIN_TABLE));

    const socket = await open(MAIN_TABLE);

    expect(JSON.parse(await socket.next())).toEqual({ kind: "tableFull" });
  });
});
