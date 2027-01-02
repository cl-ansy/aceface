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
  adjustBalance,
  buyIn,
  declareBankruptcy,
  isMovementRefused,
  openWallet,
  readReportedWallet,
  readWallet,
  recordEntries,
  refundBuyIn,
  repayDebt,
  SAVED_BALANCE_CENTS,
  takeMarker,
} from "./money.ts";
import type {
  LedgerEntry,
  LedgerTableSession,
  MarkerResult,
  MoneyResult,
} from "./money.ts";
import {
  ban,
  insertAccount,
  insertUser,
  owe,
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

function tableSessionOf(userId: string, tableId = "main"): LedgerTableSession {
  return { userId, tableId, ref: crypto.randomUUID() };
}

/** A player whose whole wallet is at main. */
async function seatedWith(
  balanceCents: number,
): Promise<{ userId: string; tableSession: LedgerTableSession }> {
  const userId = await playerWith(client, balanceCents);
  const tableSession = tableSessionOf(userId);
  await buyIn(client, tableSession);
  return { userId, tableSession };
}

/** Ends the table session, as a table does once it has paid everything it owes. */
function cashOut(
  tableSession: LedgerTableSession,
  cents: number,
): Promise<void> {
  return recordEntries(client, [payoutEntry(tableSession, "cashOut", cents)]);
}

/** Leaves a hand at the table, and takes the rest of the money. */
function leaveHand(
  tableSession: LedgerTableSession,
  cents: number,
): Promise<void> {
  return recordEntries(client, [
    payoutEntry(tableSession, "earlyCashOut", cents),
  ]);
}

/** Opens a table session beside another one, which `buyIn` refuses to. */
async function openSecond(
  { userId, tableId, ref }: LedgerTableSession,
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
): Promise<{ userId: string; second: LedgerTableSession }> {
  const { userId, tableSession } = await seatedWith(700);
  const second = tableSessionOf(userId, tableId);
  await leaveHand(tableSession, 600);
  await openSecond(second, 600);
  return { userId, second };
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
): Promise<{ userId: string; tableSession: LedgerTableSession }> {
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

async function openTableSessions(
  userId: string,
): Promise<ReadonlyArray<LedgerTableSession>> {
  const { rows } = await client.query<LedgerTableSession>(
    `SELECT user_id AS "userId", table_code AS "tableId", id AS ref
     FROM table_sessions WHERE user_id = $1 AND closed_at IS NULL`,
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

/** A round of roulette at main that the seated player bet 100 cents on. */
async function playRoulette(
  { userId, ref }: LedgerTableSession,
  netCents: number,
): Promise<void> {
  await client.query(
    `SELECT save_round(uuidv7(), 'main', 'roulette', '{}', 1, now(), '17', NULL,
       NULL, $1, '[]', '{}')`,
    [
      JSON.stringify([
        { seat: 1, userId, tableSessionId: ref, wageredCents: 100, netCents },
      ]),
    ],
  );
}

describe("readReportedWallet", () => {
  test("gives null before the wallet is opened", async () => {
    const userId = await insertUser(client);

    expect(await readReportedWallet(client, userId, "roulette")).toBeNull();
  });

  test("has net worth with the chips at a table, and the game's counts", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await playRoulette(tableSession, 300);
    await playRoulette(tableSession, -100);
    await playRoulette(tableSession, 0);

    expect(await readReportedWallet(client, userId, "roulette")).toEqual({
      ...wallet(0, 0, "main"),
      netWorthCents: 900,
      peakNetWorthCents: 1000,
      gameStats: {
        rounds: 3,
        wageredCents: 300,
        netCents: 200,
        wins: 1,
        losses: 1,
        pushes: 1,
        biggestWinCents: 300,
      },
    });
  });

  test("has 0 for every count at a game the player hasn't played", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await playRoulette(tableSession, 300);

    expect(await readReportedWallet(client, userId, "blackjack")).toMatchObject(
      {
        netWorthCents: 1000,
        gameStats: {
          rounds: 0,
          wageredCents: 0,
          netCents: 0,
          wins: 0,
          losses: 0,
          pushes: 0,
          biggestWinCents: 0,
        },
      },
    );
  });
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
    await owe(client, userId);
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

/** What the ledger and the record of changes have of the player's adjustments. */
async function adjustments(userId: string) {
  const { rows: entries } = await client.query<{ cents: number }>(
    `SELECT balance_change_cents AS cents FROM ledger
     WHERE user_id = $1 AND kind = 'adjustment' ORDER BY id`,
    [userId],
  );
  const { rows: changes } = await client.query(
    `SELECT admin_id AS "adminId", action, reason, cents FROM admin_changes
     WHERE target = $1 ORDER BY id`,
    [userId],
  );
  return { entries, changes };
}

describe("adjustBalance", () => {
  let by: { readonly adminId: string; readonly reason: string };

  beforeEach(async () => {
    by = { adminId: await insertUser(client), reason: "A round went missing" };
  });

  function recorded(...amounts: ReadonlyArray<number>) {
    return {
      entries: amounts.map((cents) => ({ cents })),
      changes: amounts.map((cents) => ({
        ...by,
        action: "adjustCredits",
        cents,
      })),
    };
  }

  test("gives credits and takes them, with a row in the record for each", async () => {
    const userId = await playerWith(client, 1000);

    const given = await adjustBalance(client, userId, "a", 500, by);
    const taken = await adjustBalance(client, userId, "b", -1500, by);

    expect([given, taken]).toEqual([applied(1500, 0), applied(0, 0)]);
    expect(await adjustments(userId)).toEqual(recorded(500, -1500));
  });

  test("applies once for a retried key", async () => {
    const userId = await playerWith(client, 1000);
    await adjustBalance(client, userId, "a", -600, by);

    expect(await adjustBalance(client, userId, "a", -600, by)).toEqual(
      alreadyApplied(400, 0),
    );
    expect(await adjustments(userId)).toEqual(recorded(-600));
  });

  test("refuses a key already used for another amount", async () => {
    const userId = await playerWith(client, 1000);
    await adjustBalance(client, userId, "a", 500, by);

    expect(await adjustBalance(client, userId, "a", 600, by)).toEqual({
      ok: false,
      reason: "keyReused",
    });
    expect(await adjustments(userId)).toEqual(recorded(500));
  });

  test("refuses to take more than the balance", async () => {
    const userId = await playerWith(client, 1000);

    expect(await adjustBalance(client, userId, "a", -1001, by)).toEqual({
      ok: false,
      reason: "insufficientFunds",
    });
    expect(await adjustments(userId)).toEqual(recorded());
  });

  test("takes only the first of two that don't both fit", async () => {
    const userId = await playerWith(client, 1000);

    const results = await race(holdWallet(userId), [
      (own) => adjustBalance(own, userId, "a", -600, by),
      (own) => adjustBalance(own, userId, "b", -600, by),
    ]);

    expect(results).toEqual([
      applied(400, 0),
      { ok: false, reason: "insufficientFunds" },
    ]);
    expect(await adjustments(userId)).toEqual(recorded(-600));
  });

  test("is refused right behind a buy-in", async () => {
    const userId = await playerWith(client, 1000);

    const results = await race<unknown>(holdWallet(userId), [
      (own) => buyIn(own, tableSessionOf(userId)),
      (own) => adjustBalance(own, userId, "a", 500, by),
    ]);

    expect(results).toEqual([1000, { ok: false, reason: "atTable" }]);
    expect(await adjustments(userId)).toEqual(recorded());
  });

  test("is refused while the player has credits at a table", async () => {
    const { userId } = await seatedWith(1000);

    expect(await adjustBalance(client, userId, "a", 500, by)).toEqual({
      ok: false,
      reason: "atTable",
    });
    expect(await adjustments(userId)).toEqual(recorded());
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

    expect(await buyIn(client, tableSessionOf(userId))).toBe(700);
    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });

  test("a buy-in from an empty wallet takes 0", async () => {
    const userId = await playerWith(client, 0);

    expect(await buyIn(client, tableSessionOf(userId))).toBe(0);
  });

  test("a banned player's buy-in takes nothing", async () => {
    const userId = await playerWith(client, 700);
    await ban(client, userId);

    expect(await buyIn(client, tableSessionOf(userId))).toBeNull();
    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a retried buy-in takes nothing more", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await setBalance(client, userId, 50);

    expect(await buyIn(client, tableSession)).toBe(700);
    expect(await readWallet(client, userId)).toEqual(wallet(50, 0, "main"));
  });

  test("a buy-in is refused while a hand is left at another table", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await leaveHand(tableSession, 600);

    expect(await buyIn(client, tableSessionOf(userId, "other"))).toBeNull();
    expect(await readWallet(client, userId)).toEqual(wallet(600, 0, "main"));
  });

  test("a refused buy-in's refund moves nothing", async () => {
    const { userId, tableSession } = await seatedWith(700);
    const second = tableSessionOf(userId, "other");
    await leaveHand(tableSession, 600);
    await buyIn(client, second);

    await refundBuyIn(client, second);

    expect(await readWallet(client, userId)).toEqual(wallet(600, 0, "main"));
    expect(await openTableSessions(userId)).toEqual([tableSession]);
  });

  test("only the first of two buy-ins gets the player's money", async () => {
    const userId = await playerWith(client, 700);

    const taken = await race(holdWallet(userId), [
      (own) => buyIn(own, tableSessionOf(userId, "main")),
      (own) => buyIn(own, tableSessionOf(userId, "other")),
    ]);

    expect(taken).toEqual([700, null]);
  });

  test("a refund right behind its buy-in gives the money back", async () => {
    const userId = await playerWith(client, 700);
    const tableSession = tableSessionOf(userId);

    await race<number | null | void>(holdWallet(userId), [
      (own) => buyIn(own, tableSession),
      (own) => refundBuyIn(own, tableSession),
    ]);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a buy-in right behind its refund takes nothing", async () => {
    const userId = await playerWith(client, 700);
    const tableSession = tableSessionOf(userId);

    const [, taken] = await race<number | null | void>(holdWallet(userId), [
      (own) => refundBuyIn(own, tableSession),
      (own) => buyIn(own, tableSession),
    ]);

    expect(taken).toBeNull();
    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a refund sent twice gives the buy-in back once", async () => {
    const { userId, tableSession } = await seatedWith(700);

    await refundBuyIn(client, tableSession);
    await refundBuyIn(client, tableSession);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("a refund of a table session that has paid out moves nothing", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await cashOut(tableSession, 600);

    await refundBuyIn(client, tableSession);

    expect(await readWallet(client, userId)).toEqual(wallet(600));
  });

  test("a refund for a player with no wallet leaves them without one", async () => {
    const userId = await insertUser(client);

    await refundBuyIn(client, tableSessionOf(userId));

    expect(await readWallet(client, userId)).toBeNull();
  });

  test("a refund for a player from before Postgres, whose id isn't a uuid, does nothing", async () => {
    const refund = refundBuyIn(client, tableSessionOf("u".repeat(32)));

    await expect(refund).resolves.toBeUndefined();
  });

  test("a refund the database couldn't be asked for fails", async () => {
    const { tableSession } = await seatedWith(700);
    const dropped = new Error("Connection terminated unexpectedly");
    vi.spyOn(client, "query").mockRejectedValueOnce(dropped);

    await expect(refundBuyIn(client, tableSession)).rejects.toBe(dropped);
  });

  test("a refund that breaks a table's own CHECK fails", async () => {
    const { tableSession } = await seatedWith(700);
    const broken = checkViolation();
    broken.constraint = "ledger_signs_check";
    vi.spyOn(client, "query").mockRejectedValue(broken);

    await expect(refundBuyIn(client, tableSession)).rejects.toBe(broken);
    vi.restoreAllMocks();
  });

  test("a buy-in that read the ledger too early is sent again", async () => {
    const userId = await playerWith(client, 700);
    vi.spyOn(client, "query").mockRejectedValueOnce(checkViolation());

    expect(await buyIn(client, tableSessionOf(userId))).toBe(700);
  });

  test("a refund that read the ledger too early is sent again", async () => {
    const { userId, tableSession } = await seatedWith(700);
    vi.spyOn(client, "query").mockRejectedValueOnce(checkViolation());

    await refundBuyIn(client, tableSession);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("keeps a player from bankruptcy", async () => {
    const userId = await playerInDebt();
    await buyIn(client, tableSessionOf(userId));

    expect(await declareBankruptcy(client, userId, TODAY)).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });

  test("leaves a player who cashed out nothing broke", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await cashOut(tableSession, 0);

    expect(await takeMarker(client, userId, "a")).toEqual(
      applied(MARKER_CENTS, MARKER_CENTS),
    );
  });

  test("counts a second table session after the first is over", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await cashOut(tableSession, 700);
    const second = tableSessionOf(userId);
    await buyIn(client, second);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      tableSession: second,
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

    expect(await buyIn(client, tableSessionOf(userId))).toBeNull();
  });
});

describe("a marker at a table", () => {
  test("goes to the table session that has the player's money", async () => {
    const { userId, tableSession } = await seatedWith(700);

    expect(await takeMarker(client, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      tableSession,
    });
  });

  test("is known in the next table session once it's lent", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await recordEntries(client, [
      seatMarkerEntry(tableSession, "a"),
      payoutEntry(tableSession, "cashOut", 0),
    ]);
    await buyIn(client, tableSessionOf(userId));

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
        tableSession: second,
      });
    },
  );

  test("has no table session to go to after a refund", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await refundBuyIn(client, tableSession);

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
    const { userId, tableSession } = await seatedWith(700);

    await cashOut(tableSession, 700);

    expect(await readWallet(client, userId)).toEqual(wallet(700));
  });

  test("is the other one once the first of two table sessions ends", async () => {
    const { userId, tableSession } = await seatedWith(700);
    await openSecond(tableSessionOf(userId, "other"), 0);

    await cashOut(tableSession, 700);

    expect(await readWallet(client, userId)).toEqual(wallet(700, 0, "other"));
  });
});

describe("a wallet's table with two table sessions open", () => {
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
      await openSecond(tableSessionOf(userId, tableId), 0);

      expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
    },
  );
});

describe("recordEntries", () => {
  test("pays two players once each when two tables send them in opposite orders", async () => {
    const seated = [await seatedWith(700), await seatedWith(700)].toSorted(
      (one, two) => (one.userId < two.userId ? -1 : 1),
    );
    const payouts = seated.map(({ tableSession }) =>
      payoutEntry(tableSession, "cashOut", 500),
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
    const { userId, tableSession } = await seatedWith(700);

    const recording = recordEntries(client, [
      payoutEntry(tableSession, "cashOut", 700),
      payoutEntry(tableSessionOf(userId), "cashOut", 1),
    ]);

    await expect(recording).rejects.toMatchObject({ code: "23514" });
    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });
});

function refusedFor(userId: string) {
  return (error: unknown) => isMovementRefused(error, userId);
}

/** As a table stored one before Postgres. */
function markerWithNoTableSession(userId: string): LedgerEntry {
  return {
    ...seatMarkerEntry(tableSessionOf(userId), crypto.randomUUID()),
    tableSessionId: undefined,
  };
}

describe("isMovementRefused", () => {
  test("is true for a cash-out whose table session isn't open", async () => {
    const userId = await playerWith(client, 700);

    const recording = cashOut(tableSessionOf(userId), 1);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is true for a cash-out of a player with no wallet", async () => {
    const userId = await insertUser(client);

    const recording = cashOut(tableSessionOf(userId), 1);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is true for a marker from before Postgres, whose player's id isn't a uuid", async () => {
    const userId = "u".repeat(32);

    const recording = recordEntries(client, [markerWithNoTableSession(userId)]);

    await expect(recording).rejects.toSatisfy(refusedFor(userId));
  });

  test("is false for a value that isn't a uuid when the player's id is one", async () => {
    const { userId, tableSession } = await seatedWith(700);

    const recording = recordEntries(client, [
      { ...seatMarkerEntry(tableSession, "a"), tableSessionId: "not a uuid" },
    ]);

    await expect(recording).rejects.toMatchObject({ code: "22P02" });
    await expect(recording).rejects.not.toSatisfy(refusedFor(userId));
  });

  test.each<[string, (tableSession: LedgerTableSession) => LedgerEntry]>([
    [
      "wallets_balance_check",
      (tableSession) => payoutEntry(tableSession, "cashOut", -1),
    ],
    ["ledger_signs_check", ({ userId }) => markerWithNoTableSession(userId)],
    [
      "ledger_table_code_check",
      (tableSession) => ({
        ...seatMarkerEntry(tableSession, "a"),
        tableId: "main",
      }),
    ],
  ])("is false for one that breaks %s", async (constraint, entryFor) => {
    const { userId, tableSession } = await seatedWith(700);

    const recording = recordEntries(client, [entryFor(tableSession)]);

    await expect(recording).rejects.toMatchObject({
      code: "23514",
      constraint,
    });
    await expect(recording).rejects.not.toSatisfy(refusedFor(userId));
  });

  test("is false when the wallet was locked for too long", async () => {
    const { userId, tableSession } = await seatedWith(700);
    const holder = await connect();
    await holder.query("BEGIN");
    await holdWallet(userId)(holder);
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '50ms'");

    const recording = cashOut(tableSession, 700);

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
        await owe(client, userId);
      }

      await save(userId);

      expect(await readWallet(client, userId)).toEqual(wallet(expectedCents));
    },
  );

  test("is worth the same after a bankruptcy that day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(client, userId, new Date());
    await setBalance(client, userId, LOW_CENTS);
    await owe(client, userId);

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
    await owe(client, userId);

    await savedGrants(client, userId, accountId);

    expect(await readWallet(client, userId)).toEqual(wallet(0, MARKER_CENTS));
  });

  test("pays nothing without the account's row", async () => {
    const userId = await playerWith(client, LOW_CENTS);
    await owe(client, userId);

    await savedGrants(client, userId, crypto.randomUUID());

    expect(await readWallet(client, userId)).toEqual(
      wallet(LOW_CENTS, MARKER_CENTS),
    );
  });

  test("from a seat clears the debt and leaves the top-up for later", async () => {
    const { userId } = await seatedWith(LOW_CENTS);
    await owe(client, userId);

    await save(userId);

    expect(await readWallet(client, userId)).toEqual(wallet(0, 0, "main"));
  });
});

describe("a saved player's table session that ends", () => {
  test("isn't topped up by an earlier payment", async () => {
    const { userId, tableSession } = await savedAtTable(LOW_CENTS);

    await leaveHand(tableSession, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(
      wallet(LOW_CENTS, 0, "main"),
    );
  });

  test("is topped up once for a cash-out that lands twice", async () => {
    const { userId, tableSession } = await savedAtTable(LOW_CENTS);
    await cashOut(tableSession, LOW_CENTS);
    await setBalance(client, userId, 0);

    await cashOut(tableSession, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(0));
  });

  test("is topped up once for a cash-out sent twice at the same time", async () => {
    const { userId, tableSession } = await savedAtTable(LOW_CENTS);
    const payouts = [payoutEntry(tableSession, "cashOut", LOW_CENTS)];

    await race(holdWallet(userId), [
      (own) => recordEntries(own, payouts),
      (own) => recordEntries(own, payouts),
    ]);

    expect(await readWallet(client, userId)).toEqual(
      wallet(SAVED_BALANCE_CENTS),
    );
  });

  test("isn't topped up again after a rich one", async () => {
    const { userId, tableSession } = await savedAtTable(RICH_CENTS);
    await cashOut(tableSession, RICH_CENTS);
    await setBalance(client, userId, LOW_CENTS);
    const next = tableSessionOf(userId);
    await buyIn(client, next);

    await cashOut(next, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(LOW_CENTS));
  });

  test("is topped up after a refund too", async () => {
    const { userId, tableSession } = await savedAtTable(LOW_CENTS);

    await refundBuyIn(client, tableSession);

    expect(await readWallet(client, userId)).toEqual(
      wallet(SAVED_BALANCE_CENTS),
    );
  });

  test("isn't topped up while they're still a guest", async () => {
    const { userId, tableSession } = await seatedWith(LOW_CENTS);

    await cashOut(tableSession, LOW_CENTS);

    expect(await readWallet(client, userId)).toEqual(wallet(LOW_CENTS));
  });
});

test.each<
  [
    string,
    (
      tableSession: LedgerTableSession,
    ) => Promise<
      | MarkerResult
      | Awaited<ReturnType<typeof adjustBalance>>
      | number
      | null
      | void
    >,
  ]
>([
  ["takeMarker", ({ userId }) => takeMarker(client, userId, "a")],
  ["repayDebt", ({ userId }) => repayDebt(client, userId, "a", 1)],
  [
    "adjustBalance",
    ({ userId }) =>
      adjustBalance(client, userId, "a", 1, {
        adminId: userId,
        reason: "Test",
      }),
  ],
  [
    "declareBankruptcy",
    ({ userId }) => declareBankruptcy(client, userId, TODAY),
  ],
  ["buyIn", (tableSession) => buyIn(client, tableSession)],
  ["refundBuyIn", (tableSession) => refundBuyIn(client, tableSession)],
  [
    "recordEntries",
    ({ userId }) =>
      recordEntries(client, [
        {
          ...markerWithNoTableSession(userId),
          balanceChangeCents: MARKER_CENTS,
        },
      ]),
  ],
  [
    "savedGrants",
    ({ userId }) => savedGrants(client, userId, crypto.randomUUID()),
  ],
])("%s takes one statement", async (_name, run) => {
  const tableSession = tableSessionOf(await brokeInDebt(minBetCents - 1));
  const query = vi.spyOn(client, "query");

  await run(tableSession);

  expect(query).toHaveBeenCalledOnce();
});

test("the ledger adds up to the wallet after movements of every kind at once", async () => {
  const { userId, tableSession } = await seatedWith(LOW_CENTS);

  await atOnce<unknown>([
    (own) => recordEntries(own, [payoutEntry(tableSession, "cashOut", 0)]),
    (own) => takeMarker(own, userId, "a"),
    (own) => takeMarker(own, userId, "b"),
    (own) => repayDebt(own, userId, "a", 25_000),
    (own) => repayDebt(own, userId, "a", 25_000),
    (own) => declareBankruptcy(own, userId, TODAY),
    (own) => buyIn(own, tableSessionOf(userId)),
    (own) => refundBuyIn(own, tableSessionOf(userId)),
  ]);

  expect(await walletsOffTheirLedger()).toEqual([]);
});
