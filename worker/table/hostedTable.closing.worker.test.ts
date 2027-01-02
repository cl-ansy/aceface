import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import {
  BET_CENTS,
  db,
  DEAL_LANDED_MS,
  dealtRound,
  FULL_WALLET,
  join,
  outboxSent,
  payouts,
  refusal,
  runNextAlarm,
  seated,
  setUpBlackjackTable,
  wallet,
} from "../testing/blackjackTable.ts";
import { createGuest } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdAnswer, newHold } from "../testing/holds.ts";
import { acceptAll, refuseLedger } from "../testing/ledger.ts";
import { failures } from "../testing/logs.ts";
import {
  blackjackTable,
  joinRoulette,
  stackTable,
  tableNamed,
} from "../testing/seats.ts";
import { LOBBY_ROULETTE } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";
import { RETRY_MS } from "./retries.ts";

const BUY_IN = /buy_in/;
const POLICY_VIOLATION = 1008;
const WON_CENTS = STARTING_GRANT_CENTS + BET_CENTS;
/** Long enough for the leaves, the outbox and the close, one alarm each. */
const CLOSED_MS = 4000;

setUpBlackjackTable();

type Round = Awaited<ReturnType<typeof dealtRound>>;

/** Both stand, and both win. */
async function finishRound({ three, five }: Round): Promise<void> {
  three.player.act(3, { type: "stand" });
  await five.player.until("turnStarted");
  five.player.act(5, { type: "stand" });
  await Promise.all([
    three.player.until("roundEnded"),
    five.player.until("roundEnded"),
  ]);
}

async function standing(): Promise<string> {
  return (await blackjackTable().report()).standing;
}

/** Runs the table's alarms until it has closed. */
async function closed(): Promise<void> {
  await waitFor(
    async () => {
      await runNextAlarm();
      expect(await standing()).toBe("closed");
    },
    { timeout: CLOSED_MS },
  );
}

async function ledgerKinds({ id }: Guest): Promise<ReadonlyArray<string>> {
  const { rows } = await db.query<{ kind: string }>(
    "SELECT kind FROM ledger WHERE user_id = $1 ORDER BY id",
    [id],
  );
  return rows.map(({ kind }) => kind);
}

describe("a table paused with a hand in play", () => {
  let round: Round;

  beforeEach(async () => {
    round = await dealtRound();
    await blackjackTable().setStanding("paused");
  });

  test("plays the hand out and pays it", async () => {
    await finishRound(round);

    for (const { player } of [round.three, round.five]) {
      player.act(player === round.three.player ? 3 : 5, { type: "leave" });
      await player.until("seatLeft");
    }
    await outboxSent();
    expect((await wallet(round.three.guest)).balanceCents).toBe(WON_CENTS);
    expect((await wallet(round.five.guest)).balanceCents).toBe(WON_CENTS);
  });

  test("refuses the next bet", async () => {
    await finishRound(round);

    round.three.player.act(3, { type: "bet", amountCents: BET_CENTS });

    expect(await refusal(round.three.player)).toBe("tableBusy");
  });

  test("refuses a new player's sit", async () => {
    const player = await join((await createGuest()).cookie);

    player.sit(1);

    expect(await refusal(player)).toBe("tableBusy");
  });

  test("stays paused when its object starts again", async () => {
    await evictDurableObject(blackjackTable());

    expect(await standing()).toBe("paused");
  });

  test("takes bets and players again once it's resumed", async () => {
    await finishRound(round);
    await blackjackTable().setStanding("open");
    const player = await join((await createGuest()).cookie);

    player.sit(1);
    await player.until("seatJoined");
    round.three.player.act(3, { type: "bet", amountCents: BET_CENTS });

    await round.three.player.until("betPlaced");
  });
});

describe("a table closed with a hand in play", () => {
  let round: Round;

  beforeEach(async () => {
    round = await dealtRound();
    await blackjackTable().setStanding("closing");
  });

  test("leaves everyone in their seats until the hand is over", async () => {
    await runNextAlarm();

    expect(await blackjackTable().report()).toMatchObject({
      standing: "closing",
      seatsTaken: 2,
    });
  });

  test("pays everyone once, as their last row", async () => {
    await finishRound(round);

    await closed();

    for (const { guest } of [round.three, round.five]) {
      expect(await ledgerKinds(guest)).toEqual(["grant", "buyIn", "cashOut"]);
      expect(await payouts(guest)).toEqual([
        { kind: "cashOut", cents: WON_CENTS },
      ]);
      expect(await wallet(guest)).toEqual({
        ...FULL_WALLET,
        balanceCents: WON_CENTS,
      });
    }
  });

  test("closes everyone's sockets at the end", async () => {
    await finishRound(round);

    await closed();

    for (const { player } of [round.three, round.five]) {
      expect(await player.socket.closed).toEqual({ code: POLICY_VIOLATION });
    }
  });
});

test("a table closes only once Postgres has what it owes", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { guest } = await seated(3);
  await refuseLedger("TRUE");
  await blackjackTable().setStanding("closing");
  await runNextAlarm();
  await failures(log, 1);

  await runNextAlarm();

  expect(await blackjackTable().report()).toMatchObject({
    standing: "closing",
    seatsTaken: 0,
    viewers: 1,
  });
  await acceptAll();
  await closed();
  expect(await wallet(guest)).toEqual(FULL_WALLET);
});

test("a bet that hasn't locked comes back as the table closes", async () => {
  const three = await seated(3);
  await seated(5);
  three.player.act(3, { type: "bet", amountCents: BET_CENTS });
  await three.player.until("betPlaced");

  await blackjackTable().setStanding("closing");
  await closed();

  expect(await wallet(three.guest)).toEqual(FULL_WALLET);
});

describe("a table closed with a bet down and a seat that has none", () => {
  let three: Awaited<ReturnType<typeof seated>>;
  let five: Awaited<ReturnType<typeof seated>>;

  // Seat 3 leaves, which locks seat 5's bet and deals a hand.
  beforeEach(async () => {
    // Seat 5 gets 20, and the dealer busts.
    await stackTable(["ST", "D6", "HT", "CT", "C9"]);
    three = await seated(3);
    five = await seated(5);
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("betPlaced");
    await blackjackTable().setStanding("closing");
    await runNextAlarm();
    await five.player.until("turnStarted");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
  });

  async function finishHand(): Promise<void> {
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
  }

  test("plays the hand out and pays each once", async () => {
    await finishHand();

    await closed();

    for (const { guest, cents } of [
      { guest: three.guest, cents: STARTING_GRANT_CENTS },
      { guest: five.guest, cents: WON_CENTS },
    ]) {
      expect(await ledgerKinds(guest)).toEqual(["grant", "buyIn", "cashOut"]);
      expect(await wallet(guest)).toEqual({
        ...FULL_WALLET,
        balanceCents: cents,
      });
    }
  });

  test("goes on with who's left when it's resumed in the hand", async () => {
    await blackjackTable().setStanding("open");
    await finishHand();

    five.player.act(5, { type: "bet", amountCents: BET_CENTS });

    await five.player.until("betPlaced");
    await outboxSent();
    expect(await wallet(three.guest)).toEqual(FULL_WALLET);
    expect(await payouts(three.guest)).toHaveLength(1);
    expect(await payouts(five.guest)).toEqual([]);
  });
});

test("a table closed while a buy-in is on its way gives it back", async () => {
  const guest = await createGuest();
  const player = await join(guest.cookie);
  const hold = newHold();
  holdAnswer(BUY_IN, hold);
  player.sit(3);
  await hold.held();

  await blackjackTable().setStanding("closing");
  hold.release();

  expect(await refusal(player)).toBe("tableBusy");
  expect(await wallet(guest)).toEqual(FULL_WALLET);
});

test("a roulette table paused with a bet down spins, then takes no more", async () => {
  const table = tableNamed(LOBBY_ROULETTE);
  const player = await joinRoulette((await createGuest()).cookie);
  player.sit(1);
  await player.until("seatJoined");
  player.act(1, { type: "setBets", bets: { red: BET_CENTS } });
  await player.until("betsSet");

  await table.setStanding("paused");
  const spinsAt = await runInDurableObject(table, (_, { storage }) =>
    storage.getAlarm(),
  );
  vi.setSystemTime(spinsAt ?? 0);
  await runDurableObjectAlarm(table);
  await player.until("numberDrawn");
  player.act(1, { type: "setBets", bets: { red: BET_CENTS } });

  expect(await player.next()).toEqual({
    kind: "rejected",
    reason: "tableBusy",
  });
  player.socket.close();
});

test("a roulette table closed with a bet down gives it back", async () => {
  const table = tableNamed(LOBBY_ROULETTE);
  await table.setStanding("open");
  const guest = await createGuest();
  const player = await joinRoulette(guest.cookie);
  player.sit(2);
  await player.until("seatJoined");
  player.act(2, { type: "setBets", bets: { red: BET_CENTS } });
  await player.until("betsSet");

  await table.setStanding("closing");
  await waitFor(
    async () => {
      vi.advanceTimersByTime(RETRY_MS);
      await runDurableObjectAlarm(table);
      expect((await table.report()).standing).toBe("closed");
    },
    { timeout: CLOSED_MS },
  );

  expect(await ledgerKinds(guest)).toEqual(["grant", "buyIn", "cashOut"]);
  expect(await wallet(guest)).toEqual(FULL_WALLET);
  player.socket.close();
});
