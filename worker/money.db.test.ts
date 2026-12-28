import type { PlayerWallet } from "@aceface/engine";
import {
  canTakeMarker,
  DEFAULT_TABLE_RULES,
  MARKER_CENTS,
} from "@aceface/engine/blackjack";
import { DatabaseError } from "pg";
import type { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../apiContract.ts";
import { payoutEntry, seatMarkerEntry } from "./ledgerEntries.ts";
import {
  buyIn,
  declareBankruptcy,
  isMovementRefused,
  openWallet,
  readWallet,
  recordEntries,
  refundBuyIn,
  repayDebt,
  SAVED_BALANCE_CENTS,
  takeMarker,
} from "./money.ts";
import type {
  LedgerEntry,
  LedgerSitting,
  MarkerResult,
  MoneyResult,
} from "./money.ts";
import {
  insertAccount,
  insertUser,
  playerWith,
  savedGrants,
  setBalance,
} from "./testing/postgresPlayers.ts";
import {
  atOnce,
  connect,
  endClients,
  holdWallet,
  race,
} from "./testing/postgresRaces.ts";

const TODAY = new Date("2026-12-22T09:00:00Z");
const TONIGHT = new Date("2026-12-22T23:59:59Z");
const TOMORROW = new Date("2026-12-23T00:00:00Z");
const { minBetCents } = DEFAULT_TABLE_RULES;
const LOW_CENTS = 5000;
const RICH_CENTS = SAVED_BALANCE_CENTS + 5000;
/** One sorts before `main` and one after, so the order of the keys can't pass for the rule. */
const SECOND_TABLES = ["another", "other"];

let client: Client;

beforeEach(async () => {
  client = await connect();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  const wrong = await walletsOffTheirLedger();
  await endClients();
  expect(wrong).toEqual([]);
});

/** Players whose wallet, or a running total in their ledger, isn't the sum of their rows. */
async function walletsOffTheirLedger(): Promise<
  ReadonlyArray<{ readonly user_id: string }>
> {
  const { rows } = await client.query<{ user_id: string }>(
    `WITH running AS (
       SELECT user_id, balance_after_cents, debt_after_cents,
         sum(balance_change_cents) OVER by_player AS balance_sum_cents,
         sum(debt_change_cents) OVER by_player AS debt_sum_cents
       FROM ledger
       WINDOW by_player AS (PARTITION BY user_id ORDER BY id)
     ), sums AS (
       SELECT user_id, sum(balance_change_cents) AS balance_cents,
         sum(debt_change_cents) AS debt_cents
       FROM ledger GROUP BY user_id
     )
     SELECT user_id FROM running
     WHERE balance_after_cents <> balance_sum_cents
       OR debt_after_cents <> debt_sum_cents
     UNION
     SELECT user_id FROM wallets LEFT JOIN sums USING (user_id)
     WHERE wallets.balance_cents IS DISTINCT FROM sums.balance_cents
       OR wallets.debt_cents IS DISTINCT FROM sums.debt_cents`,
  );
  return rows;
}

/** Holds one marker and owes it. */
async function playerInDebt(): Promise<string> {
  const userId = await playerWith(client, 0);
  await takeMarker(client, userId, "marker");
  return userId;
}

/** Has lost all of a marker but these cents. */
async function brokeInDebt(balanceCents = 0): Promise<string> {
  const userId = await playerInDebt();
  await setBalance(client, userId, balanceCents);
  return userId;
}

function sittingOf(userId: string, tableId = "main"): LedgerSitting {
  return { userId, tableId, ref: crypto.randomUUID() };
}

/** A player whose whole wallet is at main. */
async function seatedWith(
  balanceCents: number,
): Promise<{ userId: string; sitting: LedgerSitting }> {
  const userId = await playerWith(client, balanceCents);
  const sitting = sittingOf(userId);
  await buyIn(client, sitting);
  return { userId, sitting };
}

/** Ends the sitting, as a table does once it has paid everything it owes. */
function cashOut(sitting: LedgerSitting, cents: number): Promise<void> {
  return recordEntries(client, [payoutEntry(sitting, "cashOut", cents)]);
}

/** Leaves a hand at the table, and takes the rest of the money. */
function leaveHand(sitting: LedgerSitting, cents: number): Promise<void> {
  return recordEntries(client, [payoutEntry(sitting, "earlyCashOut", cents)]);
}

/** Opens a sitting beside another one, which `buyIn` refuses to. */
async function openSecond(
  { userId, tableId, ref }: LedgerSitting,
  cents: number,
): Promise<void> {
  await client.query(
    `INSERT INTO ledger
       (user_id, table_code, ref, kind, balance_change_cents, debt_change_cents)
     VALUES ($1, $2, $3, 'buyIn', $4, 0)`,
    [userId, tableId, ref, -cents],
  );
}

/** Left a hand at main, and took the rest of their money to a second table. */
async function playerWhoMovedTo(
  tableId: string,
): Promise<{ userId: string; second: LedgerSitting }> {
  const { userId, sitting } = await seatedWith(700);
  const second = sittingOf(userId, tableId);
  await leaveHand(sitting, 600);
  await openSecond(second, 600);
  return { userId, second };
}

/** Adds a marker's debt, and none of its credits. */
function owe(userId: string): Promise<void> {
  return recordEntries(client, [
    seatMarkerEntry(sittingOf(userId), crypto.randomUUID()),
  ]);
}

/** Saves a player's account and gives its id. */
async function save(userId: string): Promise<string> {
  await client.query("BEGIN");
  const accountId = await insertAccount(client, userId);
  await savedGrants(client, userId, accountId);
  await client.query("COMMIT");
  return accountId;
}

/** A saved player whose money is all at a table. */
async function savedAtTable(
  balanceCents: number,
): Promise<{ userId: string; sitting: LedgerSitting }> {
  const seated = await seatedWith(balanceCents);
  await save(seated.userId);
  return seated;
}

async function entryCount(userId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    "SELECT count(*) AS n FROM ledger WHERE user_id = $1",
    [userId],
  );
  return rows[0]?.n ?? 0;
}

async function openSittings(
  userId: string,
): Promise<ReadonlyArray<LedgerSitting>> {
  const { rows } = await client.query<LedgerSitting>(
    `SELECT user_id AS "userId", table_code AS "tableId", ref
     FROM open_sittings WHERE user_id = $1`,
    [userId],
  );
  return rows;
}

function wallet(
  balanceCents: number,
  debtCents = 0,
  tableId: string | null = null,
): PlayerWallet {
  return { balanceCents, debtCents, isBankruptToday: false, tableId };
}

function applied(
  balanceCents: number,
  debtCents: number,
  isBankruptToday = false,
): MoneyResult {
  return {
    ok: true,
    applied: true,
    wallet: { ...wallet(balanceCents, debtCents), isBankruptToday },
  };
}

function alreadyApplied(
  balanceCents: number,
  debtCents: number,
  isBankruptToday = false,
): MoneyResult {
  return {
    ok: true,
    applied: false,
    wallet: { ...wallet(balanceCents, debtCents), isBankruptToday },
  };
}

/** What the ledger raises for a call that read it too early. */
function checkViolation(): DatabaseError {
  const error = new DatabaseError(
    "refund is not what its buy-in took",
    0,
    "error",
  );
  error.code = "23514";
  return error;
}

describe("openWallet", () => {
  test("starts with the grant and no debt", async () => {
    const userId = await insertUser(client);

    expect(await openWallet(client, userId)).toEqual(
      wallet(STARTING_GRANT_CENTS),
    );
  });

  test("grants once when opened many times at once", async () => {
    const userId = await insertUser(client);

    await atOnce(
      Array.from({ length: 5 }, () => (own: Client) => openWallet(own, userId)),
    );

    expect(await readWallet(client, userId)).toEqual(
      wallet(STARTING_GRANT_CENTS),
    );
  });

  test("says whether the player went bankrupt today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: TONIGHT });
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TONIGHT);

    const tonight = await openWallet(client, userId);
    vi.setSystemTime(TOMORROW);
    const tomorrow = await openWallet(client, userId);

    expect([tonight, tomorrow]).toMatchObject([
      { isBankruptToday: true },
      { isBankruptToday: false },
    ]);
  });

  test("fails for a user who doesn't exist", async () => {
    await expect(openWallet(client, crypto.randomUUID())).rejects.toMatchObject(
      { code: "23503" },
    );
  });
});

test("readWallet gives null before the wallet is opened", async () => {
  const userId = await insertUser(client);

  expect(await readWallet(client, userId)).toBeNull();
});

describe("takeMarker", () => {
  test("lends a marker to a broke player", async () => {
    const userId = await playerWith(client, 50);

    expect(await takeMarker(client, userId, "a")).toEqual(
      applied(50 + MARKER_CENTS, MARKER_CENTS),
    );
  });

  test.each([0, minBetCents - 1, minBetCents])(
    "agrees with the engine's rule for a seat holding %i cents",
    async (balanceCents) => {
      const userId = await playerWith(client, balanceCents);

      const { ok } = await takeMarker(client, userId, "a");

      expect(ok).toBe(
        canTakeMarker(
          {
            rules: DEFAULT_TABLE_RULES,
            round: null,
            seats: { 1: { balanceCents, betCents: null } },
          },
          1,
        ),
      );
    },
  );

  test("records nothing when refused", async () => {
    const userId = await playerWith(client, minBetCents);
    const entriesBefore = await entryCount(userId);

    const result = await takeMarker(client, userId, "a");

    expect(result).toEqual({ ok: false, reason: "notBroke" });
    expect(await entryCount(userId)).toBe(entriesBefore);
  });

  test("lends once for a retried key", async () => {
    const userId = await playerWith(client, 0);
    await takeMarker(client, userId, "a");

    expect(await takeMarker(client, userId, "a")).toEqual(
      alreadyApplied(MARKER_CENTS, MARKER_CENTS),
    );
  });

  test("doesn't lend again when a late retry finds the player broke", async () => {
    const userId = await playerWith(client, 0);
    await takeMarker(client, userId, "a");
    await setBalance(client, userId, 0);

    expect(await takeMarker(client, userId, "a")).toEqual(
      alreadyApplied(0, MARKER_CENTS),
    );
  });

  test("lends one marker to two requests with their own keys", async () => {
    const userId = await playerWith(client, 0);

    const results = await race(holdWallet(userId), [
      (own) => takeMarker(own, userId, "a"),
      (own) => takeMarker(own, userId, "b"),
    ]);

    expect(results).toEqual([
      applied(MARKER_CENTS, MARKER_CENTS),
      { ok: false, reason: "notBroke" },
    ]);
  });

  test("keeps two players' identical keys apart", async () => {
    const one = await playerWith(client, 0);
    const two = await playerWith(client, 0);
    await takeMarker(client, one, "a");

    expect(await takeMarker(client, two, "a")).toEqual(
      applied(MARKER_CENTS, MARKER_CENTS),
    );
  });
});

describe("repayDebt", () => {
  test("pays part of the debt from the balance", async () => {
    const userId = await playerInDebt();

    expect(await repayDebt(client, userId, "a", 30_000)).toEqual(
      applied(MARKER_CENTS - 30_000, MARKER_CENTS - 30_000),
    );
  });

  test("pays once for a retried key", async () => {
    const userId = await playerInDebt();
    await repayDebt(client, userId, "a", 60_000);

    expect(await repayDebt(client, userId, "a", 60_000)).toEqual(
      alreadyApplied(MARKER_CENTS - 60_000, MARKER_CENTS - 60_000),
    );
  });

  test("refuses a key already used for another amount", async () => {
    const userId = await playerInDebt();
    await repayDebt(client, userId, "a", 10_000);

    expect(await repayDebt(client, userId, "a", 20_000)).toEqual({
      ok: false,
      reason: "keyReused",
    });
  });

  test("refuses more than the debt", async () => {
    const userId = await playerInDebt();
    await setBalance(client, userId, 2 * MARKER_CENTS);

    expect(await repayDebt(client, userId, "a", MARKER_CENTS + 1)).toEqual({
      ok: false,
      reason: "moreThanDebt",
    });
  });

  test("refuses more than the balance", async () => {
    const userId = await playerInDebt();
    await setBalance(client, userId, MARKER_CENTS - 1);

    expect(await repayDebt(client, userId, "a", MARKER_CENTS)).toEqual({
      ok: false,
      reason: "insufficientFunds",
    });
  });

  test("pays only the first of two that don't both fit", async () => {
    const userId = await playerInDebt();
    await setBalance(client, userId, 2 * MARKER_CENTS);
    await owe(userId);
    await setBalance(client, userId, MARKER_CENTS);

    const results = await race(holdWallet(userId), [
      (own) => repayDebt(own, userId, "a", 60_000),
      (own) => repayDebt(own, userId, "b", 60_000),
    ]);

    expect(results).toEqual([
      applied(MARKER_CENTS - 60_000, 2 * MARKER_CENTS - 60_000),
      { ok: false, reason: "insufficientFunds" },
    ]);
  });
});

describe("declareBankruptcy", () => {
  test("clears the debt and adds the starting grant", async () => {
    const userId = await brokeInDebt(40);

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual(
      applied(STARTING_GRANT_CENTS + 40, 0, true),
    );
  });

  test("is followed by a marker once the new credits are gone", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TODAY);
    await setBalance(client, userId, 0);

    expect(await takeMarker(client, userId, "next")).toMatchObject({
      applied: true,
      wallet: { balanceCents: MARKER_CENTS, debtCents: MARKER_CENTS },
    });
  });

  test("is refused with a minimum bet left", async () => {
    const userId = await brokeInDebt(minBetCents);

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });

  test("is refused with no debt to clear", async () => {
    const userId = await playerWith(client, 0);

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual({
      ok: false,
      reason: "noDebt",
    });
  });

  test("applies once when sent again", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TODAY);

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual(
      alreadyApplied(STARTING_GRANT_CENTS, 0, true),
    );
  });

  test("clears the debt once for two sent either side of midnight", async () => {
    const userId = await brokeInDebt();

    const results = await race(holdWallet(userId), [
      (own) => declareBankruptcy(own, userId, TODAY),
      (own) => declareBankruptcy(own, userId, TOMORROW),
    ]);

    expect(results).toEqual([
      applied(STARTING_GRANT_CENTS, 0, true),
      { ok: false, reason: "noDebt" },
    ]);
  });

  test("is refused after taking on a new debt the same UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TODAY);
    await setBalance(client, userId, 0);
    await takeMarker(client, userId, "next");

    expect(await declareBankruptcy(client, userId, TONIGHT)).toEqual({
      ok: false,
      reason: "alreadyBankruptToday",
    });
  });

  test("is refused a second time the same UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TODAY);
    await setBalance(client, userId, 0);
    await takeMarker(client, userId, "next");
    await setBalance(client, userId, 0);

    expect(await declareBankruptcy(client, userId, TONIGHT)).toEqual({
      ok: false,
      reason: "alreadyBankruptToday",
    });
  });

  test("is allowed again the next UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, TONIGHT);
    await setBalance(client, userId, 0);
    await takeMarker(client, userId, "next");
    await setBalance(client, userId, 0);

    expect(await declareBankruptcy(client, userId, TOMORROW)).toEqual(
      applied(STARTING_GRANT_CENTS, 0, true),
    );
  });
});

describe("money at a table", () => {
  test("a buy-in takes what the wallet holds", async () => {
    const userId = await playerWith(client, 700);

    expect(await buyIn(client, sittingOf(userId))).toBe(700);
    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });

  test("a buy-in from an empty wallet takes 0", async () => {
    const userId = await playerWith(client, 0);

    expect(await buyIn(client, sittingOf(userId))).toBe(0);
  });

  test("a retried buy-in takes nothing more", async () => {
    const { userId, sitting } = await seatedWith(700);
    await setBalance(client, userId, 50);

    expect(await buyIn(client, sitting)).toBe(700);
    expect(await readWallet(client, userId)).toEqual(wallet(50, 0, "main"));
  });

  test("a buy-in is refused while a hand is left at another table", async () => {
    const { userId, sitting } = await seatedWith(700);
    await leaveHand(sitting, 600);

    expect(await buyIn(client, sittingOf(userId, "other"))).toBeNull();
    expect(await readWallet(client, userId)).toEqual(wallet(600, 0, "main"));
  });

  test("a refused buy-in's refund moves nothing", async () => {
    const { userId, sitting } = await seatedWith(700);
    const second = sittingOf(userId, "other");
    await leaveHand(sitting, 600);
    await buyIn(client, second);

    await refundBuyIn(client, second);

    expect(await readWallet(client, userId)).toEqual(wallet(600, 0, "main"));
    expect(await openSittings(userId)).toEqual([sitting]);
  });

  test("only the first of two buy-ins gets the player's money", async () => {
    const userId = await playerWith(client, 700);

    const taken = await race(holdWallet(userId), [
      (own) => buyIn(own, sittingOf(userId, "main")),
      (own) => buyIn(own, sittingOf(userId, "other")),
    ]);

    expect(taken).toEqual([700, null]);
  });

  test("a refund right behind its buy-in gives the money back", async () => {
    const userId = await playerWith(client, 700);
    const sitting = sittingOf(userId);

    await race<number | null | void>(holdWallet(userId), [
      (own) => buyIn(own, sitting),
      (own) => refundBuyIn(own, sitting),
    ]);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a buy-in right behind its refund takes nothing", async () => {
    const userId = await playerWith(client, 700);
    const sitting = sittingOf(userId);

    const [, taken] = await race<number | null | void>(holdWallet(userId), [
      (own) => refundBuyIn(own, sitting),
      (own) => buyIn(own, sitting),
    ]);

    expect(taken).toBeNull();
    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a refund sent twice gives the buy-in back once", async () => {
    const { userId, sitting } = await seatedWith(700);

    await refundBuyIn(client, sitting);
    await refundBuyIn(client, sitting);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a refund of a sitting that has paid out moves nothing", async () => {
    const { userId, sitting } = await seatedWith(700);
    await cashOut(sitting, 600);

    await refundBuyIn(client, sitting);

    expect(await readWallet(client, userId)).toEqual(wallet(600));
  });

  test("a refund for a player with no wallet leaves them without one", async () => {
    const userId = await insertUser(client);

    await refundBuyIn(client, sittingOf(userId));

    expect(await readWallet(client, userId)).toBeNull();
  });

  test("a refund for a player from before Postgres, whose id isn't a uuid, does nothing", async () => {
    const refund = refundBuyIn(client, sittingOf("u".repeat(32)));

    await expect(refund).resolves.toBeUndefined();
  });

  test("a refund the database couldn't be asked for fails", async () => {
    const { sitting } = await seatedWith(700);
    const dropped = new Error("Connection terminated unexpectedly");
    vi.spyOn(client, "query").mockRejectedValueOnce(dropped);

    await expect(refundBuyIn(client, sitting)).rejects.toBe(dropped);
  });

  test("a refund that breaks a table's own CHECK fails", async () => {
    const { sitting } = await seatedWith(700);
    const broken = checkViolation();
    broken.constraint = "ledger_signs_check";
    vi.spyOn(client, "query").mockRejectedValue(broken);

    await expect(refundBuyIn(client, sitting)).rejects.toBe(broken);
    vi.restoreAllMocks();
  });

  test("a buy-in that read the ledger too early is sent again", async () => {
    const userId = await playerWith(client, 700);
    vi.spyOn(client, "query").mockRejectedValueOnce(checkViolation());

    expect(await buyIn(client, sittingOf(userId))).toBe(700);
  });

  test("a refund that read the ledger too early is sent again", async () => {
    const { userId, sitting } = await seatedWith(700);
    vi.spyOn(client, "query").mockRejectedValueOnce(checkViolation());

    await refundBuyIn(client, sitting);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("keeps a player from bankruptcy", async () => {
    const userId = await playerInDebt();
    await buyIn(client, sittingOf(userId));

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });

  test("leaves a player who cashed out nothing broke", async () => {
    const { userId, sitting } = await seatedWith(700);
    await cashOut(sitting, 0);

    expect(await takeMarker(client, userId, "a")).toEqual(
      applied(MARKER_CENTS, MARKER_CENTS),
    );
  });

  test("counts a second sitting after the first is over", async () => {
    const { userId, sitting } = await seatedWith(700);
    await cashOut(sitting, 700);
    const second = sittingOf(userId);
    await buyIn(client, second);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      sitting: second,
    });
  });
});

describe("a player with no wallet yet", () => {
  test("gets one from a marker, which isn't lent", async () => {
    const userId = await insertUser(client);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "notBroke",
    });
    expect(await readWallet(client, userId)).toEqual(
      wallet(STARTING_GRANT_CENTS),
    );
  });

  test("has no debt to repay", async () => {
    const userId = await insertUser(client);

    expect(await repayDebt(client, userId, "a", 1)).toEqual({
      ok: false,
      reason: "moreThanDebt",
    });
  });

  test("has no debt to go bankrupt with", async () => {
    const userId = await insertUser(client);

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual({
      ok: false,
      reason: "noDebt",
    });
  });

  test("has nothing to take to a table", async () => {
    const userId = await insertUser(client);

    expect(await buyIn(client, sittingOf(userId))).toBeNull();
  });
});

describe("a marker at a table", () => {
  test("goes to the sitting that has the player's money", async () => {
    const { userId, sitting } = await seatedWith(700);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      sitting,
    });
  });

  test("is known in the next sitting once it's lent", async () => {
    const { userId, sitting } = await seatedWith(700);
    await recordEntries(client, [
      seatMarkerEntry(sitting, "a"),
      payoutEntry(sitting, "cashOut", 0),
    ]);
    await buyIn(client, sittingOf(userId));

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: true,
      applied: false,
      wallet: wallet(0, MARKER_CENTS, "main"),
    });
  });

  test.each(SECOND_TABLES)(
    "goes to a seat at %s before a hand left at main",
    async (tableId) => {
      const { userId, second } = await playerWhoMovedTo(tableId);

      expect(await takeMarker(client, userId, "a")).toEqual({
        ok: false,
        reason: "atTable",
        sitting: second,
      });
    },
  );

  test("has no sitting to go to after a refund", async () => {
    const { userId, sitting } = await seatedWith(700);
    await refundBuyIn(client, sitting);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });
});

describe("a wallet's table", () => {
  test("is null for a player who hasn't sat", async () => {
    const userId = await playerWith(client, 700);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("is the one the player bought in at", async () => {
    const { userId } = await seatedWith(700);

    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });

  test("is null again after the cash-out", async () => {
    const { userId, sitting } = await seatedWith(700);

    await cashOut(sitting, 700);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("is the other one once the first of two sittings ends", async () => {
    const { userId, sitting } = await seatedWith(700);
    await openSecond(sittingOf(userId, "other"), 0);

    await cashOut(sitting, 700);

    expect(await readWallet(client, userId)).toEqual(wallet(700, 0, "other"));
  });
});

describe("a wallet's table with two sittings open", () => {
  test.each(SECOND_TABLES)(
    "is a seat at %s before a hand left at main",
    async (tableId) => {
      const { userId } = await playerWhoMovedTo(tableId);

      expect(await readWallet(client, userId)).toEqual(wallet(0, 0, tableId));
    },
  );

  test.each(SECOND_TABLES)(
    "is main when a later buy-in at %s took nothing",
    async (tableId) => {
      const { userId } = await seatedWith(700);
      await openSecond(sittingOf(userId, tableId), 0);

      expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
    },
  );
});

describe("recordEntries", () => {
  test("pays two players once each when two tables send them in opposite orders", async () => {
    const seated = [await seatedWith(700), await seatedWith(700)].toSorted(
      (one, two) => (one.userId < two.userId ? -1 : 1),
    );
    const payouts = seated.map(({ sitting }) =>
      payoutEntry(sitting, "cashOut", 500),
    );
    const [low] = seated;

    await race(holdWallet(low?.userId ?? ""), [
      (own) => recordEntries(own, payouts),
      (own) => recordEntries(own, payouts.toReversed()),
    ]);

    const wallets = await Promise.all(
      seated.map(({ userId }) => readWallet(client, userId)),
    );
    expect(wallets).toEqual([wallet(500), wallet(500)]);
  });

  test("writes none of its entries when one fails", async () => {
    const { userId, sitting } = await seatedWith(700);

    const recording = recordEntries(client, [
      payoutEntry(sitting, "cashOut", 700),
      payoutEntry(sittingOf(userId), "cashOut", 1),
    ]);

    await expect(recording).rejects.toMatchObject({ code: "23514" });
    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });
});

function refusedFor(userId: string) {
  return (error: unknown) => isMovementRefused(error, userId);
}

/** As a table stored one before Postgres. */
function markerWithNoSitting(userId: string): LedgerEntry {
  return {
    ...seatMarkerEntry(sittingOf(userId), crypto.randomUUID()),
    sittingRef: undefined,
  };
}

describe("isMovementRefused", () => {
  test("is true for a cash-out whose sitting isn't open", async () => {
    const userId = await playerWith(client, 700);

    const recording = cashOut(sittingOf(userId), 1);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is true for a cash-out of a player with no wallet", async () => {
    const userId = await insertUser(client);

    const recording = cashOut(sittingOf(userId), 1);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is true for a marker from before Postgres, whose player's id isn't a uuid", async () => {
    const userId = "u".repeat(32);

    const recording = recordEntries(client, [markerWithNoSitting(userId)]);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is false for a value that isn't a uuid when the player's id is one", async () => {
    const { userId, sitting } = await seatedWith(700);

    const recording = recordEntries(client, [
      { ...seatMarkerEntry(sitting, "a"), sittingRef: "not a uuid" },
    ]);

    await expect(recording).rejects.toMatchObject({ code: "22P02" });
    await expect(recording).rejects.not.toSatisfy(refusedFor(userId));
  });

  test.each<[string, (sitting: LedgerSitting) => LedgerEntry]>([
    ["wallets_balance_check", (sitting) => payoutEntry(sitting, "cashOut", -1)],
    ["ledger_signs_check", ({ userId }) => markerWithNoSitting(userId)],
    [
      "ledger_table_code_check",
      (sitting) => ({ ...seatMarkerEntry(sitting, "a"), tableId: "main" }),
    ],
  ])("is false for one that breaks %s", async (constraint, entryFor) => {
    const { userId, sitting } = await seatedWith(700);

    const recording = recordEntries(client, [entryFor(sitting)]);

    await expect(recording).rejects.toMatchObject({
      code: "23514",
      constraint,
    });
    await expect(recording).rejects.not.toSatisfy(refusedFor(userId));
  });

  test("is false when the wallet was locked for too long", async () => {
    const { userId, sitting } = await seatedWith(700);
    const holder = await connect();
    await holder.query("BEGIN");
    await holdWallet(userId)(holder);
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '50ms'");

    const recording = cashOut(sitting, 700);

    await expect(recording).rejects.toMatchObject({ code: "55P03" });
    await expect(recording).rejects.not.toSatisfy(refusedFor(userId));
    await client.query("ROLLBACK");
  });
});

describe("saving an account", () => {
  test.each([
    ["in debt and low", LOW_CENTS, true, SAVED_BALANCE_CENTS],
    ["in debt and rich", RICH_CENTS, true, RICH_CENTS],
    ["with no debt and low", LOW_CENTS, false, SAVED_BALANCE_CENTS],
    ["with no debt and rich", RICH_CENTS, false, RICH_CENTS],
  ])(
    "leaves a player %s with no debt and enough",
    async (_name, balanceCents, isInDebt, expectedCents) => {
      const userId = await playerWith(client, balanceCents);
      if (isInDebt) {
        await owe(userId);
      }

      await save(userId);

      expect(await readWallet(client, userId)).toEqual(wallet(expectedCents));
    },
  );

  test("is worth the same after a bankruptcy that day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, new Date());
    await setBalance(client, userId, LOW_CENTS);
    await owe(userId);

    await save(userId);

    expect(await readWallet(client, userId)).toEqual({
      ...wallet(SAVED_BALANCE_CENTS),
      isBankruptToday: true,
    });
  });

  test("pays once when it's sent again", async () => {
    const userId = await playerWith(client, LOW_CENTS);
    const accountId = await save(userId);
    await setBalance(client, userId, 0);
    await owe(userId);

    await savedGrants(client, userId, accountId);

    expect(await readWallet(client, userId)).toEqual(wallet(0, MARKER_CENTS));
  });

  test("pays nothing without the account's row", async () => {
    const userId = await playerWith(client, LOW_CENTS);
    await owe(userId);

    await savedGrants(client, userId, crypto.randomUUID());

    expect(await readWallet(client, userId)).toEqual(
      wallet(LOW_CENTS, MARKER_CENTS),
    );
  });

  test("from a seat clears the debt and leaves the top-up for later", async () => {
    const { userId } = await seatedWith(LOW_CENTS);
    await owe(userId);

    await save(userId);

    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });
});

describe("a saved player's sitting that ends", () => {
  test("isn't topped up by an earlier payment", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);

    await leaveHand(sitting, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(
      wallet(LOW_CENTS, 0, "main"),
    );
  });

  test("is topped up once for a cash-out that lands twice", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);
    await cashOut(sitting, LOW_CENTS);
    await setBalance(client, userId, 0);

    await cashOut(sitting, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(0));
  });

  test("is topped up once for a cash-out sent twice at the same time", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);
    const payouts = [payoutEntry(sitting, "cashOut", LOW_CENTS)];

    await race(holdWallet(userId), [
      (own) => recordEntries(own, payouts),
      (own) => recordEntries(own, payouts),
    ]);

    expect(await readWallet(client, userId)).toEqual(
      wallet(SAVED_BALANCE_CENTS),
    );
  });

  test("isn't topped up again after a rich one", async () => {
    const { userId, sitting } = await savedAtTable(RICH_CENTS);
    await cashOut(sitting, RICH_CENTS);
    await setBalance(client, userId, LOW_CENTS);
    const next = sittingOf(userId);
    await buyIn(client, next);

    await cashOut(next, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(LOW_CENTS));
  });

  test("is topped up after a refund too", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);

    await refundBuyIn(client, sitting);

    expect(await readWallet(client, userId)).toEqual(
      wallet(SAVED_BALANCE_CENTS),
    );
  });

  test("isn't topped up while they're still a guest", async () => {
    const { userId, sitting } = await seatedWith(LOW_CENTS);

    await cashOut(sitting, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(LOW_CENTS));
  });
});

test.each<
  [
    string,
    (sitting: LedgerSitting) => Promise<MarkerResult | number | null | void>,
  ]
>([
  ["takeMarker", ({ userId }) => takeMarker(client, userId, "a")],
  ["repayDebt", ({ userId }) => repayDebt(client, userId, "a", 1)],
  [
    "declareBankruptcy",
    ({ userId }) => declareBankruptcy(client, userId, TODAY),
  ],
  ["buyIn", (sitting) => buyIn(client, sitting)],
  ["refundBuyIn", (sitting) => refundBuyIn(client, sitting)],
  [
    "recordEntries",
    (sitting) => recordEntries(client, [seatMarkerEntry(sitting, "a")]),
  ],
  [
    "savedGrants",
    ({ userId }) => savedGrants(client, userId, crypto.randomUUID()),
  ],
])("%s takes one statement", async (_name, run) => {
  const sitting = sittingOf(await brokeInDebt(minBetCents - 1));
  const query = vi.spyOn(client, "query");

  await run(sitting);

  expect(query).toHaveBeenCalledOnce();
});

test("the ledger adds up to the wallet after movements of every kind at once", async () => {
  const { userId, sitting } = await seatedWith(LOW_CENTS);

  await atOnce<unknown>([
    (own) => recordEntries(own, [payoutEntry(sitting, "cashOut", 0)]),
    (own) => takeMarker(own, userId, "a"),
    (own) => takeMarker(own, userId, "b"),
    (own) => repayDebt(own, userId, "a", 25_000),
    (own) => repayDebt(own, userId, "a", 25_000),
    (own) => declareBankruptcy(own, userId, TODAY),
    (own) => buyIn(own, sittingOf(userId)),
    (own) => refundBuyIn(own, sittingOf(userId)),
  ]);

  expect(await walletsOffTheirLedger()).toEqual([]);
});
