import { blackjack, viewFor } from "@aceface/engine/blackjack";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import { RETRY_MS } from "./retries.ts";
import { SIT_ANSWER_MS } from "./seating.ts";
import { buyIn } from "../money.ts";
import { createGuest } from "../testing/guest.ts";
import { holdAnswer, holdQuery, newHold } from "../testing/holds.ts";
import type { Hold } from "../testing/holds.ts";
import { acceptAll, changeBalance, refuseLedger } from "../testing/ledger.ts";
import { muteTables } from "../testing/lobbies.ts";
import { failures, logged } from "../testing/logs.ts";
import {
  alarmTime,
  AT_TABLE_WALLET,
  BET_CENTS,
  db,
  FULL_WALLET,
  join,
  leave,
  NAMES_READ,
  outboxSent,
  refusal,
  runAlarm,
  seated,
  setUpBlackjackTable,
  stored,
  wallet,
  WALLET_READ,
} from "../testing/blackjackTable.ts";
import { failNextQuery, watchQueries } from "../testing/queries.ts";
import { SEAT_COUNT_WRITE } from "../testing/seatCounts.ts";
import { crashWithPendingSit, blackjackTable } from "../testing/seats.ts";
import { LOBBY_BLACKJACK } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

const BUY_IN = /buy_in/;
const REFUND = /refund\(/;

setUpBlackjackTable();

/** Waits until a sit that didn't finish is settled. */
async function sitSettled(): Promise<void> {
  await waitFor(async () => {
    expect((await stored()).pendingSit).toBeNull();
  });
}

describe("sitting down", () => {
  test("puts the whole wallet in the seat", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);

    player.sit(3);

    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
    expect(view.you?.seats.map(({ seat }) => seat)).toEqual([3]);
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);
  });

  test("is refused under the minimum bet", async () => {
    const guest = await createGuest();
    const { balanceCents } = await wallet(guest);
    await changeBalance(guest.id, 1 - balanceCents);
    const player = await join(guest.cookie);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "balanceTooLow",
    });
  });

  test("is refused as busy when Postgres can't open the wallet", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    await wallet(guest);
    const player = await join(guest.cookie);
    await player.nextWallet();
    failNextQuery(WALLET_READ);

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "tableBusy",
    });
    expect(logged(log)).toMatchObject([{ log: "sitFailed", user: guest.id }]);
  });

  test("asks Postgres for nothing once the player has their seat", async () => {
    vi.spyOn(console, "info").mockReturnValue();
    muteTables();
    const queries = watchQueries();
    const { player } = await seated(3);
    // What the table tells pages about the sit, some of it after the player has their seat.
    await player.nextWallet();
    await waitFor(() => {
      const sent = queries.sent();
      const afterSit = sent.slice(sent.findIndex((sql) => BUY_IN.test(sql)));
      expect(afterSit.join()).toMatch(NAMES_READ);
      // The last of what telling the player's other tables asks.
      expect(afterSit.join()).toContain("FROM lobby_visits");
    });
    const before = queries.sent();

    player.sit(5);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "seatLimit",
    });
    expect(queries.sent()).toEqual(before);
  });

  test("sends Postgres no seat count from a lobby's table, which has no row for it", async () => {
    const { sent } = watchQueries();

    const { player } = await seated(3);
    await leave(player, 3);
    await outboxSent();

    expect(sent().filter((sql) => SEAT_COUNT_WRITE.test(sql))).toEqual([]);
  });

  test("seats one of two players racing for a seat", async () => {
    const guests = [await createGuest(), await createGuest()];
    const racers = await Promise.all(guests.map(({ cookie }) => join(cookie)));

    for (const racer of racers) {
      racer.sit(3);
    }

    await waitFor(async () => {
      expect((await stored()).tableSessions).toHaveLength(1);
    });
    const wallets = await Promise.all(guests.map(wallet));
    expect(wallets).toContainEqual(FULL_WALLET);
    expect(wallets).toContainEqual(AT_TABLE_WALLET);
  });

  test("gives one player in two tabs one seat", async () => {
    const guest = await createGuest();
    const tabs = [await join(guest.cookie), await join(guest.cookie)] as const;

    tabs[0].sit(3);
    tabs[1].sit(5);

    await Promise.all(tabs.map((tab) => tab.next()));
    const { state, pendingSit } = await stored();
    expect(Object.values(viewFor(state, []).seats)).toMatchObject([
      { balanceCents: STARTING_GRANT_CENTS },
    ]);
    expect(pendingSit).toBeNull();
  });

  test("lets the player's other tab see the seat and act in it", async () => {
    const { guest, player } = await seated(3);
    const tab = await join(guest.cookie);

    tab.act(3, { type: "bet", amountCents: BET_CENTS });

    const updates = [await player.until("betPlaced"), await tab.next()];
    for (const update of updates) {
      expect(update).toMatchObject({ view: { you: { seats: [{ seat: 3 }] } } });
    }
  });
});

function refuseNextJoin(): void {
  vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
    kind: "rejected",
    reason: "seatTaken",
  });
}

function fakeTimeouts(): void {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    now: Date.now(),
  });
}

describe("a sit that doesn't finish", () => {
  test("leaves the wallet alone when it stopped before the buy-in", async () => {
    const guest = await createGuest();
    await wallet(guest);
    await crashWithPendingSit(guest.id);

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({
      pendingSit: null,
      tableSessions: [],
    });
  });

  test("keeps out a buy-in that arrives after the refund", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const ref = await crashWithPendingSit(guest.id);
    await runAlarm();
    await sitSettled();

    await buyIn(db, { userId: guest.id, tableId: LOBBY_BLACKJACK, ref });

    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("gives the wallet back when it stopped after the buy-in", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const ref = await crashWithPendingSit(guest.id);
    await buyIn(db, { userId: guest.id, tableId: LOBBY_BLACKJACK, ref });

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({
      pendingSit: null,
      tableSessions: [],
    });
  });

  test("gives the wallet back when the game refuses the join", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });

    player.sit(3);

    expect(await player.next()).toEqual({
      kind: "rejected",
      reason: "seatTaken",
    });
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({
      pendingSit: null,
      tableSessions: [],
    });
  });

  test("gives the wallet back when the join throws", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce(() => {
      throw new Error("The join broke");
    });

    player.sit(3);

    expect(await player.next()).toMatchObject({ kind: "rejected" });
    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(log).toHaveBeenCalledOnce();
  });

  test("gives the wallet back later when the refund fails too", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });
    await refuseLedger("NEW.kind = 'refund'");
    player.sit(3);
    await player.next();
    await acceptAll();
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);

    await runAlarm();
    await sitSettled();

    expect(await wallet(guest)).toEqual(FULL_WALLET);
    expect(await stored()).toMatchObject({
      pendingSit: null,
      tableSessions: [],
    });
  });

  test("is refunded after the same wait however often that fails", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const guest = await createGuest();
    await wallet(guest);
    await crashWithPendingSit(guest.id);
    await refuseLedger("NEW.kind = 'refund'");
    const waits: Array<number> = [];

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await runAlarm();
      waits.push(((await alarmTime()) ?? 0) - Date.now());
      await failures(log, attempt);
    }

    expect(waits).toEqual([RETRY_MS, RETRY_MS, RETRY_MS]);
  });

  test("is left alone by an alarm while its buy-in is on the way", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    const hold = holdQuery(BUY_IN);
    player.sit(3);
    await hold.held();
    const connect = vi.spyOn(Client.prototype, "connect");

    await runAlarm();

    // A refund would be connecting by now, and one that lands first keeps the buy-in out.
    expect(connect).not.toHaveBeenCalled();
    hold.release();
    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
    expect(await wallet(guest)).toEqual(AT_TABLE_WALLET);
  });

  test("can be tried again", async () => {
    const guest = await createGuest();
    const player = await join(guest.cookie);
    vi.spyOn(blackjack, "applyIntent").mockReturnValueOnce({
      kind: "rejected",
      reason: "seatTaken",
    });
    player.sit(3);
    await player.next();

    player.sit(3);

    const { view } = await player.until("seatJoined");
    expect(view.seats[3]?.balanceCents).toBe(STARTING_GRANT_CENTS);
  });

  describe("while an answer from Postgres is held back", () => {
    let hold: Hold;
    let nextHold: Hold;

    beforeEach(() => {
      hold = newHold();
      nextHold = newHold();
    });

    afterEach(async () => {
      hold.release();
      nextHold.release();
      await sitSettled();
    });

    /** Runs out the table's wait for the answer that's held. */
    async function runOutAnswerLimit(): Promise<void> {
      await hold.held();
      await runInDurableObject(blackjackTable(), () => {
        vi.advanceTimersByTime(SIT_ANSWER_MS);
      });
    }

    test("gives the wallet back when the buy-in's answer never comes", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const guest = await createGuest();
      const player = await join(guest.cookie);
      holdAnswer(BUY_IN, hold);
      player.sit(3);

      await runOutAnswerLimit();

      expect(await player.next()).toEqual({
        kind: "rejected",
        reason: "tableBusy",
      });
      expect(await wallet(guest)).toEqual(FULL_WALLET);
      expect(await stored()).toMatchObject({
        pendingSit: null,
        tableSessions: [],
      });
    });

    test("lets someone else sit once a buy-in has hung", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const guest = await createGuest();
      const player = await join(guest.cookie);
      const other = await join((await createGuest()).cookie);
      holdAnswer(BUY_IN, hold);
      player.sit(3);
      await runOutAnswerLimit();
      await player.next();

      other.sit(3);

      const { view } = await other.until("seatJoined");
      expect(view.you?.seats.map(({ seat }) => seat)).toEqual([3]);
    });

    test("is refunded by the alarm while an earlier refund hangs", async () => {
      const guest = await createGuest();
      const player = await join(guest.cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);
      await hold.held();

      await runAlarm();
      await sitSettled();

      expect(await wallet(guest)).toEqual(FULL_WALLET);
      hold.release();
      await player.next();
      expect(await wallet(guest)).toEqual(FULL_WALLET);
    });

    test("doesn't cost the next player their refund when its own lands late", async () => {
      const guest = await createGuest();
      const next = await createGuest();
      const player = await join(guest.cookie);
      const nextPlayer = await join(next.cookie);
      holdQuery(REFUND, hold);
      refuseNextJoin();
      player.sit(3);
      await hold.held();
      await runAlarm();
      await sitSettled();
      refuseNextJoin();
      holdQuery(BUY_IN, nextHold);
      nextPlayer.sit(3);
      await nextHold.held();

      hold.release();
      await player.next();
      nextHold.release();

      expect(await nextPlayer.next()).toEqual({
        kind: "rejected",
        reason: "seatTaken",
      });
      expect(await wallet(next)).toEqual(FULL_WALLET);
    });

    test("keeps its refund's time when something else is stored", async () => {
      const five = await seated(5);
      const player = await join((await createGuest()).cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);
      await hold.held();
      const refundAt = Date.now() + RETRY_MS;

      vi.advanceTimersByTime(1000);
      five.player.act(5, { type: "bet", amountCents: BET_CENTS });
      await five.player.until("turnStarted");

      expect(await alarmTime()).toBe(refundAt);
    });

    test("is answered when its refund never comes back", async () => {
      fakeTimeouts();
      vi.spyOn(console, "error").mockReturnValue();
      const player = await join((await createGuest()).cookie);
      refuseNextJoin();
      holdQuery(REFUND, hold);
      player.sit(3);

      await runOutAnswerLimit();

      expect(await player.next()).toEqual({
        kind: "rejected",
        reason: "tableBusy",
      });
    });
  });
});

describe("a sit that arrives late", () => {
  test("is still late once the table has slept", async () => {
    const guest = await createGuest();
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    back.sit(3);
    await back.until("seatJoined");
    await leave(back, 3);
    await outboxSent();
    await evictDurableObject(blackjackTable());

    lost.sit(5);

    expect(await refusal(lost)).toBe("tooLate");
  });

  test("doesn't seat a player who sat and left while Postgres answered", async () => {
    const guest = await createGuest();
    await wallet(guest);
    const [lost, back] = [await join(guest.cookie), await join(guest.cookie)];
    await Promise.all([lost.nextWallet(), back.nextWallet()]);
    const answer = holdQuery(WALLET_READ);
    lost.sit(5);
    await answer.held();
    back.sit(3);
    await back.until("seatJoined");
    await leave(back, 3);
    await outboxSent();

    answer.release();

    expect(await refusal(lost)).toBe("tooLate");
    expect(await wallet(guest)).toEqual(FULL_WALLET);
  });

  test("still seats a player when only others have come and gone", async () => {
    const player = await join((await createGuest()).cookie);
    const seq = player.seq();
    const other = await seated(3);
    await leave(other.player, 3);

    player.sit(3, seq);

    await player.until("seatLeft");
    const { view } = await player.until("seatJoined");
    expect(view.you?.seats).toMatchObject([{ seat: 3 }]);
  });
});
