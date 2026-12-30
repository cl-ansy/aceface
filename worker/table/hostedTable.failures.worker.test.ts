import { DEFAULT_TABLE_RULES, MARKER_CENTS } from "@aceface/engine/blackjack";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { DatabaseError } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { VACANT_MS } from "./alarmTime.ts";
import { sendEntries } from "./outbox.ts";
import { MAX_UNSENT_ROUNDS, MAX_WHOLE_ROUNDS } from "./outboxItems.ts";
import type { OutboxItem } from "./outboxItems.ts";
import { MAX_RETRY_MS, RETRY_MS } from "./retries.ts";
import { payoutEntry } from "../ledgerEntries.ts";
import { createGuest } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdQuery, newHold, POLL_MS } from "../testing/holds.ts";
import type { Hold } from "../testing/holds.ts";
import { acceptAll, asOwner, refuseLedger } from "../testing/ledger.ts";
import { failures, logged } from "../testing/logs.ts";
import {
  acceptStorage,
  alarmTime,
  BET_CENTS,
  brokeAtSeat,
  db,
  dealtRound,
  FULL_WALLET,
  join,
  leave,
  leftUnpaid,
  openTableSessionOf,
  outboxSent,
  PAYOUT,
  payouts,
  refuseStorage,
  runAlarm,
  runNextAlarm,
  seated,
  setUpBlackjackTable,
  skipRetryWait,
  stored,
  TURN_OVER_MS,
  wallet,
} from "../testing/blackjackTable.ts";
import { interceptQuery, stopPostgres } from "../testing/queries.ts";
import { blackjackTable } from "../testing/seats.ts";
import { LOBBY_BLACKJACK } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

setUpBlackjackTable();

/** Seat 3's bet at a table whose storage refuses it. */
async function failedBet() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { guest, player } = await seated(3);
  const before = await stored();
  await refuseStorage();
  player.act(3, { type: "bet", amountCents: BET_CENTS });
  const reply = await player.next();
  await acceptStorage();
  return { log, guest, player, before, reply };
}

describe("an action that can't be stored", () => {
  test("is refused as busy", async () => {
    const { reply } = await failedBet();

    expect(reply).toEqual({ kind: "rejected", reason: "tableBusy" });
  });

  test("is logged with whose it was", async () => {
    const { log, guest } = await failedBet();

    expect(logged(log)).toEqual([
      expect.objectContaining({
        log: "actionFailed",
        user: guest.id,
        seat: 3,
        action: "bet",
      }),
    ]);
  });

  test("leaves the table as it was", async () => {
    const { player, before } = await failedBet();

    expect(await stored()).toEqual(before);
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    const { view } = await player.until("betPlaced");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS - BET_CENTS);
  });
});

/** Starts the table again as it is once an alarm's retries have run out. */
async function restartWithoutAlarm(): Promise<void> {
  await runInDurableObject(blackjackTable(), (_, { storage }) =>
    storage.deleteAlarm(),
  );
  await evictDurableObject(blackjackTable());
  await join((await createGuest()).cookie);
}

describe("a table that starts with no alarm", () => {
  test("sets one for the game's deadline", async () => {
    await dealtRound();
    const { state } = await stored();

    await restartWithoutAlarm();

    expect(await alarmTime()).toBe(state.nextDeadline?.at);
  });

  test("sets one for money Postgres doesn't have", async () => {
    const guest = await leftUnpaid();
    const { state, outbox } = await stored();

    await restartWithoutAlarm();

    expect(state.nextDeadline).toBeNull();
    expect(await alarmTime()).toBe(outbox[0]?.dueAt);
    await runNextAlarm();
    await outboxSent();
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("sets one for the cleanup alone when nothing is due", async () => {
    await restartWithoutAlarm();

    expect(await alarmTime()).toBe(Date.now() + VACANT_MS);
  });

  test("changes nothing when an extra alarm runs", async () => {
    await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    await restartWithoutAlarm();
    await runAlarm();
    const before = await stored();
    const next = await alarmTime();

    await runAlarm();

    expect(await stored()).toEqual(before);
    expect(await alarmTime()).toBe(next);
  });

  test("still opens when its alarm can't be read", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const getAlarm = await runInDurableObject(
      blackjackTable(),
      (_, { storage }) =>
        vi
          .spyOn(Object.getPrototypeOf(storage), "getAlarm")
          .mockRejectedValueOnce(new Error("No alarm to read")),
    );

    await restartWithoutAlarm();

    expect(getAlarm).toHaveBeenCalled();
    expect(logged(log)).toMatchObject([{ log: "alarmNotRestored" }]);
  });
});

describe("a table that starts with its alarm set", () => {
  test("leaves it alone", async () => {
    await dealtRound();
    const dueAt = Date.now() + 1;
    await runInDurableObject(blackjackTable(), (_, { storage }) =>
      storage.setAlarm(dueAt),
    );
    await evictDurableObject(blackjackTable());

    await join((await createGuest()).cookie);

    expect(await alarmTime()).toBe(dueAt);
  });

  test("runs it once when it's what woke the table", async () => {
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    await evictDurableObject(blackjackTable());

    await runAlarm();

    const { events } = await three.player.until("handStood");
    expect(events.filter(({ type }) => type === "handStood")).toHaveLength(1);
    expect(await alarmTime()).toBe((await stored()).state.nextDeadline?.at);
  });
});

/** Every payout from here on, each with the next one's hold in place before its own wait. */
function holdPayouts(hold: Hold): void {
  interceptQuery(PAYOUT, async (send) => {
    holdPayouts(hold);
    await hold.wait();
    return send();
  });
}

describe("a Postgres that doesn't answer", () => {
  let hold: Hold;

  beforeEach(() => {
    hold = newHold();
    holdPayouts(hold);
  });

  afterEach(async () => {
    hold.release();
    await outboxSent();
  });

  test("doesn't hold up a turn", async () => {
    const { three, five } = await dealtRound();
    await leave(three.player, 3);
    const { state } = await stored();
    // The retry, which asks Postgres again and gets no answer either.
    await runNextAlarm();
    expect(await alarmTime()).toBeLessThanOrEqual(state.nextDeadline?.at ?? 0);

    while ((await stored()).state.round !== null) {
      await runNextAlarm();
    }

    const { events } = await five.player.until("roundEnded");
    expect(events.map(({ type }) => type)).toContain("handStood");
  });

  test("doesn't hold up the release of idle seats", async () => {
    const three = await seated(3);
    const five = await seated(5);
    const releaseAt = (await stored()).state.nextDeadline?.at;
    await leave(three.player, 3);

    // Its retries come first, further and further apart.
    while ((await stored()).state.nextDeadline !== null) {
      await runNextAlarm();
    }

    expect(Date.now()).toBe(releaseAt);
    await five.player.until("seatReleased");
    hold.release();
    await outboxSent();
    expect(await wallet(three.guest)).toEqual(FULL_WALLET);
    expect(await wallet(five.guest)).toEqual(FULL_WALLET);
  });

  test("leaves the retry stored while the table waits", async () => {
    const { player } = await seated(3);
    await leave(player, 3);

    await runNextAlarm();

    expect(await alarmTime()).toBe(Date.now() + 2 * RETRY_MS);
    expect((await stored()).outbox).toHaveLength(1);
  });
});

describe("money Postgres doesn't have yet", () => {
  test("is paid by the alarm once Postgres takes it", async () => {
    const guest = await leftUnpaid();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ tableSessions: [], outbox: [] });
  });

  test("is kept when it breaks a CHECK, and paid once a deploy fixes that", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await asOwner(
      "ALTER TABLE ledger ADD CONSTRAINT a_bug CHECK (kind <> 'cashOut') NOT VALID",
    );
    try {
      await leave(player, 3);
      await failures(log, 1);
      expect((await stored()).outbox).toMatchObject([
        { entry: { userId: guest.id, kind: "cashOut" } },
      ]);
    } finally {
      await asOwner("ALTER TABLE ledger DROP CONSTRAINT a_bug");
    }

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("is paid once when the table dies before it hears back", async () => {
    const guest = await leftUnpaid();
    await sendEntries(
      { game: "blackjack", rules: DEFAULT_TABLE_RULES },
      (await stored()).outbox.map(({ entry }) => entry),
    );
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect((await stored()).tableSessions).toHaveLength(1);
    await evictDurableObject(blackjackTable());

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({ tableSessions: [], outbox: [] });
  });

  test("doesn't hold back another player's", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const three = await seated(3);
    const five = await seated(5);
    await refuseLedger(`NEW.user_id = '${three.guest.id}'`);
    await leave(three.player, 3);

    await leave(five.player, 5);

    await waitFor(async () => {
      expect(await wallet(five.guest)).toEqual(FULL_WALLET);
    });
    await waitFor(async () => {
      expect((await stored()).outbox).toMatchObject([
        { entry: { userId: three.guest.id, kind: "cashOut" } },
      ]);
    });
  });

  test("is logged with whose it is", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await refuseLedger("NEW.kind = 'cashOut'");

    await leave(player, 3);

    const [tableSession] = (await stored()).tableSessions;
    await waitFor(() => {
      expect(logged(log)).toContainEqual(
        expect.objectContaining({
          log: "outboxEntryFailed",
          table: LOBBY_BLACKJACK,
          user: guest.id,
          ref: tableSession?.ref,
          kind: "cashOut",
        }),
      );
    });
  });

  test("is logged when the alarm can't store its send", async () => {
    await leftUnpaid();
    const log = vi.spyOn(console, "error").mockReturnValue();
    await refuseStorage();

    await runNextAlarm();

    await waitFor(() => {
      expect(logged(log)).toContainEqual({
        log: "outboxSendFailed",
        table: LOBBY_BLACKJACK,
        error: expect.stringContaining("No room"),
      });
    });
  });

  test("never closes a table session before its earlier payment", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { three, five } = await dealtRound();
    await refuseLedger("NEW.kind = 'earlyCashOut'");
    await leave(three.player, 3);
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await failures(log, 2);
    expect(await payouts(three.guest)).toEqual([]);
    await acceptAll();

    await runNextAlarm();
    await outboxSent();

    expect((await payouts(three.guest)).map(({ kind }) => kind)).toEqual([
      "earlyCashOut",
      "cashOut",
    ]);
  });

  test("never closes a table session before its marker's debt", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await brokeAtSeat();
    await refuseLedger("NEW.kind = 'marker'");
    await blackjackTable().takeMarker(
      await openTableSessionOf(guest),
      crypto.randomUUID(),
    );
    await leave(player, 3);
    await failures(log, 2);
    expect(await payouts(guest)).toEqual([]);
    await acceptAll();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toMatchObject({
      balanceCents: MARKER_CENTS,
      debtCents: MARKER_CENTS,
    });
  });
});

const OWED_REF = "5b0c3f0e-3f0d-4c55-9a43-0d3f8f1f5c0a";

/** For a slow machine, and no longer than the wait before a round stripped while it's being sent goes again. */
const FULL_OUTBOX_SENT_MS = 10_000;
const FULL_OUTBOX_TEST_MS = 20_000;

const HAND = {
  seat: 3,
  hand: 0,
  betCents: BET_CENTS,
  netCents: BET_CENTS,
  result: "win",
  isDoubled: false,
  isNatural: false,
  moves: "S",
  basicMoves: "S",
};

function roundRef(guest: Guest, index: number): string {
  return `${guest.id}:${index}`;
}

async function finishRound({
  three,
  five,
}: Awaited<ReturnType<typeof dealtRound>>): Promise<void> {
  three.player.act(3, { type: "stand" });
  await three.player.until("handStood");
  await five.player.until("turnStarted");
  five.player.act(5, { type: "stand" });
  await five.player.until("roundEnded");
}

/** As many unsent rounds as the table keeps, the oldest without their details, after a payout that's older than all of them. */
async function fillOutbox(guest: Guest, dueAt: number): Promise<void> {
  const { ref: tableSessionId } = await openTableSessionOf(guest);
  const payout = payoutEntry(
    { userId: guest.id, tableId: LOBBY_BLACKJACK, ref: OWED_REF },
    "cashOut",
    1,
  );
  const rounds = Array.from({ length: MAX_UNSENT_ROUNDS }, (_, index) => ({
    kind: "round" as const,
    ref: roundRef(guest, index),
    tableId: LOBBY_BLACKJACK,
    endedAtSeconds: 1,
    ...(index >= MAX_UNSENT_ROUNDS - MAX_WHOLE_ROUNDS && {
      summary: {},
      hands: [HAND],
    }),
    players: [
      {
        seat: 3,
        userId: guest.id,
        tableSessionId,
        wageredCents: BET_CENTS,
        netCents: BET_CENTS,
      },
    ],
    outcome: "bust",
    shoe: { cardsLeft: 40, hiLoCount: 0 },
  }));
  const outbox: ReadonlyArray<OutboxItem> = [payout, ...rounds].map(
    (entry) => ({ entry, attempts: 1, dueAt }),
  );
  await runInDurableObject(blackjackTable(), (_, { storage }) => {
    storage.sql.exec(
      "UPDATE table_record SET outbox = ?",
      JSON.stringify(outbox),
    );
  });
  await evictDurableObject(blackjackTable());
}

describe("rounds Postgres doesn't have yet", () => {
  test("lose the oldest past the cap, and never a payout", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const round = await dealtRound();
    const { guest } = round.three;
    await fillOutbox(guest, Date.now() + MAX_RETRY_MS);

    await finishRound(round);

    await waitFor(async () => {
      const refs = (await stored()).outbox.map(({ entry }) => entry.ref);
      expect(refs).toEqual([
        OWED_REF,
        ...Array.from({ length: MAX_UNSENT_ROUNDS - 1 }, (_, index) =>
          roundRef(guest, index + 1),
        ),
      ]);
    });
    expect(logged(log)).toMatchObject([
      { log: "roundDropped", ref: roundRef(guest, 0) },
    ]);
  });

  test(
    "are all saved, one dropped on its way included",
    async () => {
      vi.spyOn(console, "error").mockReturnValue();
      const round = await dealtRound();
      const { guest } = round.three;
      await fillOutbox(guest, Date.now());
      const send = holdQuery(PAYOUT);
      await runAlarm();
      await send.held();
      await finishRound(round);

      send.release();

      // It lost its details while they were being sent, so it's sent again.
      const stripped = roundRef(guest, MAX_UNSENT_ROUNDS - MAX_WHOLE_ROUNDS);
      await waitFor(
        async () => {
          const refs = (await stored()).outbox.map(({ entry }) => entry.ref);
          expect(refs).toEqual([stripped]);
        },
        { timeout: FULL_OUTBOX_SENT_MS },
      );
      await runNextAlarm();
      await outboxSent();
      const { rows } = await db.query(
        `SELECT seq, has_details, wagered_cents, net_cents
         FROM rounds JOIN tables ON tables.id = table_id
         JOIN round_players ON round_id = rounds.id
         WHERE instance_id = $1 ORDER BY seq`,
        [guest.id],
      );
      expect(rows).toEqual(
        Array.from({ length: MAX_UNSENT_ROUNDS }, (_, seq) => ({
          seq,
          has_details: seq >= MAX_UNSENT_ROUNDS - MAX_WHOLE_ROUNDS,
          wagered_cents: BET_CENTS,
          net_cents: BET_CENTS,
        })),
      );
    },
    FULL_OUTBOX_TEST_MS,
  );
});

describe("while Postgres is down", () => {
  test("a hand in progress plays on, and is paid once it's back", async () => {
    // Not at once, or the names would be read over and over while it's down.
    skipRetryWait(POLL_MS);
    const log = vi.spyOn(console, "error").mockReturnValue();
    const round = await dealtRound();
    const postgres = stopPostgres();
    await finishRound(round);
    await leave(round.three.player, 3);
    await waitFor(() => {
      expect(logged(log)).toContainEqual(
        expect.objectContaining({ log: "outboxBatchFailed", entries: 1 }),
      );
    });
    postgres.start();

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(round.three.guest)).toEqual({
      ...FULL_WALLET,
      balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
    });
  });
});

describe("a batch Postgres refuses", () => {
  test("is logged once when its entries then go in alone", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await leftUnpaid();
    log.mockClear();
    interceptQuery(PAYOUT, () =>
      Promise.reject(new DatabaseError("Postgres is busy", 0, "error")),
    );

    await runNextAlarm();
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(logged(log)).toEqual([
      expect.objectContaining({
        log: "outboxBatchFailed",
        entries: 1,
        error: expect.stringContaining("Postgres is busy"),
      }),
    ]);
  });
});
