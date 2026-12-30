import { MARKER_CENTS, viewFor } from "@aceface/engine/blackjack";
import { evictDurableObject } from "cloudflare:test";
import { describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { MAX_RETRY_MS } from "./retries.ts";
import { TableObject } from "./tableObject.ts";
import { holdQuery } from "../testing/holds.ts";
import { acceptAll, refuseLedger } from "../testing/ledger.ts";
import {
  alarmTime,
  AT_TABLE_WALLET,
  BET_CENTS,
  brokeAtSeat,
  db,
  DEAL_LANDED_MS,
  dealtRound,
  FULL_WALLET,
  idleSeatsReleased,
  leave,
  LOSING_SHOE,
  openTableSession,
  openTableSessionOf,
  outboxSent,
  PAYOUT,
  payouts,
  postMarker,
  runNextAlarm,
  seated,
  setUpBlackjackTable,
  stored,
  wallet,
} from "../testing/blackjackTable.ts";
import { watchQueries } from "../testing/queries.ts";
import { blackjackTable, restack } from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";
import { LOBBY_BLACKJACK } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

setUpBlackjackTable();

async function storedBalanceCents(): Promise<number | undefined> {
  const { state } = await stored();
  return viewFor(state, []).seats[3]?.balanceCents;
}

/** Bets all of a marker in seat 3 and loses it. */
async function loseMarker(player: TablePlayer): Promise<void> {
  await restack(LOSING_SHOE);
  player.act(3, { type: "bet", amountCents: MARKER_CENTS });
  await player.until("turnStarted");
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  player.act(3, { type: "stand" });
  await player.until("roundEnded");
  await outboxSent();
}

describe("a table where nobody bets", () => {
  test("pays every player it releases", async () => {
    const { three, five } = await idleSeatsReleased();

    expect(await wallet(three.guest)).toEqual(FULL_WALLET);
    expect(await wallet(five.guest)).toEqual(FULL_WALLET);
  });

  test("keeps nothing of theirs", async () => {
    const { three, five } = await idleSeatsReleased();

    const { state, tableSessions, outbox } = await stored();
    expect({ seats: state.seats, tableSessions, outbox }).toEqual({
      seats: {},
      tableSessions: [],
      outbox: [],
    });
    for (const { guest } of [three, five]) {
      expect(await openTableSession(guest)).toBeNull();
    }
    // Only the cleanup is left, a day away.
    expect(await alarmTime()).toBeGreaterThan(Date.now() + MAX_RETRY_MS);
  });

  test("lets them all sit again", async () => {
    const { three, five } = await idleSeatsReleased();

    three.player.sit(3);
    await three.player.until("seatJoined");
    five.player.sit(5);
    await waitFor(async () => {
      expect((await stored()).tableSessions).toHaveLength(2);
    });

    expect(viewFor((await stored()).state, []).seats).toMatchObject({
      3: { balanceCents: STARTING_GRANT_CENTS },
      5: { balanceCents: STARTING_GRANT_CENTS },
    });
  });
});

describe("leaving mid-round", () => {
  test("pays the seat at once and the hand once the round ends", async () => {
    const { three, five } = await dealtRound();

    await leave(three.player, 3);
    await outboxSent();
    const early = await wallet(three.guest);
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await outboxSent();

    expect(early.balanceCents).toBe(STARTING_GRANT_CENTS - BET_CENTS);
    expect(await payouts(three.guest)).toEqual([
      { kind: "earlyCashOut", cents: STARTING_GRANT_CENTS - BET_CENTS },
      { kind: "cashOut", cents: 2 * BET_CENTS },
    ]);
  });

  test("doesn't make the player broke", async () => {
    const { three } = await dealtRound();
    three.player.act(3, { type: "leave" });
    await three.player.until("seatLeft");

    const response = await postMarker(three.guest, crypto.randomUUID());

    expect(await response.json()).toEqual({ error: "notBroke" });
  });
});

describe("a marker at a seat", () => {
  test("goes to the seat, with the debt in the wallet", async () => {
    const { guest, player } = await brokeAtSeat();

    const response = await postMarker(guest, crypto.randomUUID());

    const { view } = await player.until("seatCredited");
    expect(view.seats[3]?.balanceCents).toBe(MARKER_CENTS);
    expect(await response.json()).toEqual({ applied: true });
    expect(await wallet(guest)).toEqual({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
  });

  test("is lent once for a request and its retry", async () => {
    const { guest } = await brokeAtSeat();
    const key = crypto.randomUUID();
    await postMarker(guest, key);

    const retry = await postMarker(guest, key);

    expect(await retry.json()).toEqual({ applied: false });
    expect(await wallet(guest)).toEqual({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
    expect(await storedBalanceCents()).toBe(MARKER_CENTS);
  });

  test("is lent once for a request and a retry that overtakes it", async () => {
    const { guest } = await brokeAtSeat();
    const key = crypto.randomUUID();

    const answers = await Promise.all(
      [key, key].map(async (sent) => (await postMarker(guest, sent)).json()),
    );

    expect(answers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ applied: true }),
        expect.objectContaining({ applied: false }),
      ]),
    );
    expect(await storedBalanceCents()).toBe(MARKER_CENTS);
  });

  test("asks Postgres once before it asks the table", async () => {
    const { guest } = await brokeAtSeat();
    const table = vi.spyOn(TableObject.prototype, "takeMarker");
    // Ends what the table still tells pages about the round.
    await evictDurableObject(blackjackTable());
    const queries = watchQueries();

    await postMarker(guest, crypto.randomUUID());

    expect(queries.countBefore(table)).toBe(1);
  });

  test("reaches the player before Postgres has its debt", async () => {
    const { guest, player } = await brokeAtSeat();
    const debt = holdQuery(PAYOUT);

    const response = postMarker(guest, crypto.randomUUID());
    await player.until("seatCredited");

    expect((await wallet(guest)).debtCents).toBe(0);
    debt.release();
    await response;
  });

  test("isn't lent again by a request the table hears late", async () => {
    const { guest, player } = await brokeAtSeat();
    const key = crypto.randomUUID();
    const tableSession = await openTableSessionOf(guest);
    await postMarker(guest, key);
    await loseMarker(player);

    const late = await blackjackTable().takeMarker(tableSession, key);

    expect(late).toEqual({ ok: true, applied: false });
    expect(await storedBalanceCents()).toBe(0);
  });

  test("isn't lent again once the player has left and sat again", async () => {
    const { guest, player } = await brokeAtSeat();
    const key = crypto.randomUUID();
    const tableSession = await openTableSessionOf(guest);
    await postMarker(guest, key);
    await loseMarker(player);
    await leave(player, 3);
    await outboxSent();
    await postMarker(guest, crypto.randomUUID());
    player.sit(3);
    await player.until("seatJoined");
    await loseMarker(player);

    const late = await blackjackTable().takeMarker(tableSession, key);

    expect(late).toEqual({ ok: false, reason: "notBroke" });
    expect(await storedBalanceCents()).toBe(0);
  });

  test("is refused while the seat has chips", async () => {
    const { guest } = await seated(3);

    const response = await postMarker(guest, crypto.randomUUID());

    expect(response.status).toBe(409);
  });

  test("still becomes a debt when Postgres fails at first", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { guest } = await brokeAtSeat();
    await refuseLedger("TRUE");
    await blackjackTable().takeMarker(
      await openTableSessionOf(guest),
      crypto.randomUUID(),
    );
    await acceptAll();
    expect((await wallet(guest)).debtCents).toBe(0);

    await runNextAlarm();
    await outboxSent();

    expect((await wallet(guest)).debtCents).toBe(MARKER_CENTS);
    expect((await stored()).outbox).toEqual([]);
  });
});

describe("leaving between rounds", () => {
  test("moves the seat's money to the wallet", async () => {
    const { guest, player } = await seated(3);

    await leave(player, 3);
    await outboxSent();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect((await stored()).tableSessions).toEqual([]);
  });

  test("works for a player who closes the tab right after", async () => {
    const { guest, player } = await seated(3);

    player.act(3, { type: "leave" });
    player.socket.close();

    await waitFor(async () => {
      expect(await wallet(guest)).toEqual(FULL_WALLET);
    });
  });

  test("lets the player sit again at once", async () => {
    const { player } = await seated(3);
    await leave(player, 3);

    player.sit(5);

    const { view } = await player.until("seatJoined");
    expect(view.seats[5]?.balanceCents).toBe(STARTING_GRANT_CENTS);
  });

  test("keeps the player out while Postgres won't take their money", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { player } = await seated(3);
    await refuseLedger("NEW.kind = 'cashOut'");
    await leave(player, 3);

    player.sit(5);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "tableBusy",
    });
  });
});

describe("a round that's over", () => {
  test("is in the history with who played it", async () => {
    const { three, five } = await dealtRound();
    const [threeRef, fiveRef] = (await stored()).tableSessions.map(
      ({ ref }) => ref,
    );
    await leave(three.player, 3);
    await seated(3);

    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    const { events } = await five.player.until("roundEnded");
    // Before a wait, which moves the clock on.
    const endedAt = Math.floor(Date.now() / 1000);
    await outboxSent();

    const [summary] = events.flatMap((event) =>
      event.type === "roundEnded" ? [event.summary] : [],
    );
    const { rows } = await db.query(
      `SELECT code AS "tableId", game, summary, ended_at AS "endedAt",
         (SELECT json_agg(json_build_array(seat, user_id, table_session_id,
            wagered_cents, net_cents) ORDER BY seat)
          FROM round_players WHERE round_id = rounds.id) AS players,
         (SELECT json_agg(json_build_array(seat, moves) ORDER BY seat)
          FROM blackjack_hands WHERE round_id = rounds.id) AS hands
       FROM rounds JOIN tables ON tables.id = table_id
       JOIN round_details ON round_details.round_id = rounds.id
       WHERE rounds.id IN
         (SELECT round_id FROM round_players WHERE user_id = ANY ($1::uuid[]))`,
      [[three.guest.id, five.guest.id]],
    );
    expect(rows).toEqual([
      {
        tableId: LOBBY_BLACKJACK,
        game: "blackjack",
        summary,
        endedAt: new Date(endedAt * 1000),
        players: [
          [3, three.guest.id, threeRef, BET_CENTS, BET_CENTS],
          [5, five.guest.id, fiveRef, BET_CENTS, BET_CENTS],
        ],
        hands: [
          [3, "S"],
          [5, "S"],
        ],
      },
    ]);
  });
});
