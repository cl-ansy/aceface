import type { PlayerWallet } from "@aceface/engine";
import {
  canTakeMarker,
  DEFAULT_TABLE_RULES,
  MARKER_CENTS,
} from "@aceface/engine/blackjack";
import { env } from "cloudflare:workers";
import { describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../apiContract.ts";
import {
  buyIn,
  declareBankruptcy,
  ledgerInsert,
  openWallet,
  readWallet,
  payoutEntry,
  refundBuyIn,
  repayDebt,
  seatMarkerEntry,
  takeMarker,
} from "./d1Money.ts";
import type { LedgerSitting, MarkerResult, MoneyResult } from "./d1Money.ts";
import { changeBalance } from "./testing/ledger.ts";

const TODAY = new Date("2026-12-22T09:00:00Z");
const TONIGHT = new Date("2026-12-22T23:59:59Z");
const TOMORROW = new Date("2026-12-23T00:00:00Z");
const { minBetCents } = DEFAULT_TABLE_RULES;
/** One sorts before `main` and one after, so the order of the keys can't pass for the rule. */
const SECOND_TABLES = ["another", "other"];

const db = env.DB;

async function insertUser(): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
       VALUES (?1, 'Guest', ?1, 0, 0, 0)`,
    )
    .bind(id)
    .run();
  return id;
}

async function playerWith(balanceCents: number): Promise<string> {
  const userId = await insertUser();
  await openWallet(db, userId);
  await changeBalance(userId, balanceCents - STARTING_GRANT_CENTS);
  return userId;
}

/** Holds one marker and owes it. */
async function playerInDebt(): Promise<string> {
  const userId = await playerWith(0);
  await takeMarker(db, userId, "marker");
  return userId;
}

/** Has lost all of a marker but these cents. */
async function brokeInDebt(balanceCents = 0): Promise<string> {
  const userId = await playerInDebt();
  await changeBalance(userId, balanceCents - MARKER_CENTS);
  return userId;
}

type Sums = Omit<PlayerWallet, "isBankruptToday" | "tableId">;

async function ledgerSum(userId: string): Promise<Sums | null> {
  return db
    .prepare(
      `SELECT sum(balance_change_cents) AS balanceCents,
         sum(debt_change_cents) AS debtCents
       FROM ledger WHERE user_id = ?1`,
    )
    .bind(userId)
    .first<Sums>();
}

async function entryCount(userId: string): Promise<number> {
  const count = await db
    .prepare("SELECT count(*) AS n FROM ledger WHERE user_id = ?1")
    .bind(userId)
    .first<number>("n");
  return count ?? 0;
}

function sittingOf(userId: string): LedgerSitting {
  return { userId, tableId: "main", ref: "a" };
}

/** Ends the sitting, as a table does once it has paid everything it owes. */
async function cashOut(userId: string, cents: number): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ledger
         (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
       VALUES (?1, 'main', 'a', 'cashOut', ?2, 0)`,
    )
    .bind(userId, cents)
    .run();
}

/** Opens a sitting beside another one, which `buyIn` refuses to. */
async function openSecond(
  { userId, tableId, ref }: LedgerSitting,
  cents: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ledger
         (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
       VALUES (?1, ?2, ?3, 'buyIn', ?4, 0)`,
    )
    .bind(userId, tableId, ref, -cents)
    .run();
}

async function openSittings(
  userId: string,
): Promise<ReadonlyArray<LedgerSitting>> {
  const { results } = await db
    .prepare(
      `SELECT user_id AS userId, table_id AS tableId, ref
       FROM open_sittings WHERE user_id = ?1`,
    )
    .bind(userId)
    .all<LedgerSitting>();
  return results;
}

/** Left a hand at main, and took the rest of their money to a second table. */
async function playerWhoMovedTo(
  tableId: string,
): Promise<{ userId: string; second: LedgerSitting }> {
  const userId = await playerWith(700);
  const first = sittingOf(userId);
  const second = { userId, tableId, ref: "b" };
  await buyIn(db, first);
  await ledgerInsert(db, payoutEntry(first, "earlyCashOut", 600)).run();
  await openSecond(second, 600);
  return { userId, second };
}

function applied(
  balanceCents: number,
  debtCents: number,
  isBankruptToday = false,
): MoneyResult {
  return {
    ok: true,
    applied: true,
    wallet: { balanceCents, debtCents, isBankruptToday, tableId: null },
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
    wallet: { balanceCents, debtCents, isBankruptToday, tableId: null },
  };
}

function countAccepted(results: ReadonlyArray<MarkerResult>): number {
  return results.filter(({ ok }) => ok).length;
}

describe("openWallet", () => {
  test("starts with the grant and no debt", async () => {
    const userId = await insertUser();

    expect(await openWallet(db, userId)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      debtCents: 0,
    });
  });

  test("grants once when opened many times at once", async () => {
    const userId = await insertUser();

    await Promise.all(Array.from({ length: 5 }, () => openWallet(db, userId)));

    expect(await openWallet(db, userId)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      debtCents: 0,
    });
  });

  test("says whether the player went bankrupt today", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: TONIGHT });
    const userId = await playerInDebt();
    await changeBalance(userId, -MARKER_CENTS);
    await declareBankruptcy(db, userId, TONIGHT);

    const tonight = await openWallet(db, userId);
    vi.setSystemTime(TOMORROW);
    const tomorrow = await openWallet(db, userId);

    vi.useRealTimers();
    expect([tonight, tomorrow]).toMatchObject([
      { isBankruptToday: true },
      { isBankruptToday: false },
    ]);
  });

  test("fails for a user who doesn't exist", async () => {
    await expect(openWallet(db, "nobody")).rejects.toThrow("FOREIGN KEY");
  });
});

describe("takeMarker", () => {
  test("lends a marker to a broke player", async () => {
    const userId = await playerWith(50);

    expect(await takeMarker(db, userId, "a")).toEqual(
      applied(50 + MARKER_CENTS, MARKER_CENTS),
    );
  });

  test.each([0, minBetCents - 1, minBetCents])(
    "agrees with the engine's rule for a seat holding %i cents",
    async (balanceCents) => {
      const userId = await playerWith(balanceCents);

      const { ok } = await takeMarker(db, userId, "a");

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
    const userId = await playerWith(minBetCents);
    const entriesBefore = await entryCount(userId);

    const result = await takeMarker(db, userId, "a");

    expect(result).toEqual({ ok: false, reason: "notBroke" });
    expect(await entryCount(userId)).toBe(entriesBefore);
  });

  test("lends once for a retried key", async () => {
    const userId = await playerWith(0);
    await takeMarker(db, userId, "a");

    expect(await takeMarker(db, userId, "a")).toEqual(
      alreadyApplied(MARKER_CENTS, MARKER_CENTS),
    );
  });

  test("doesn't lend again when a late retry finds the player broke", async () => {
    const userId = await playerWith(0);
    await takeMarker(db, userId, "a");
    await changeBalance(userId, -MARKER_CENTS);

    expect(await takeMarker(db, userId, "a")).toEqual(
      alreadyApplied(0, MARKER_CENTS),
    );
  });

  test("lends one marker to simultaneous requests with their own keys", async () => {
    const userId = await playerWith(0);

    const results = await Promise.all(
      ["a", "b", "c", "d"].map((key) => takeMarker(db, userId, key)),
    );

    expect(countAccepted(results)).toBe(1);
    expect(await openWallet(db, userId)).toMatchObject({
      balanceCents: MARKER_CENTS,
      debtCents: MARKER_CENTS,
    });
  });

  test("keeps two players' identical keys apart", async () => {
    const [one, two] = [await playerWith(0), await playerWith(0)];
    await takeMarker(db, one, "a");

    expect(await takeMarker(db, two, "a")).toEqual(
      applied(MARKER_CENTS, MARKER_CENTS),
    );
  });
});

describe("repayDebt", () => {
  test("pays part of the debt from the balance", async () => {
    const userId = await playerInDebt();

    expect(await repayDebt(db, userId, "a", 30_000)).toEqual(
      applied(MARKER_CENTS - 30_000, MARKER_CENTS - 30_000),
    );
  });

  test("pays once for a retried key", async () => {
    const userId = await playerInDebt();
    await repayDebt(db, userId, "a", 60_000);

    expect(await repayDebt(db, userId, "a", 60_000)).toEqual(
      alreadyApplied(MARKER_CENTS - 60_000, MARKER_CENTS - 60_000),
    );
  });

  test("refuses a key already used for another amount", async () => {
    const userId = await playerInDebt();
    await repayDebt(db, userId, "a", 10_000);

    expect(await repayDebt(db, userId, "a", 20_000)).toEqual({
      ok: false,
      reason: "keyReused",
    });
  });

  test("refuses more than the debt", async () => {
    const userId = await playerInDebt();
    await changeBalance(userId, MARKER_CENTS);

    expect(await repayDebt(db, userId, "a", MARKER_CENTS + 1)).toEqual({
      ok: false,
      reason: "moreThanDebt",
    });
  });

  test("refuses more than the balance", async () => {
    const userId = await playerInDebt();
    await changeBalance(userId, -1);

    expect(await repayDebt(db, userId, "a", MARKER_CENTS)).toEqual({
      ok: false,
      reason: "insufficientFunds",
    });
  });

  test("pays only what fits of simultaneous requests", async () => {
    const userId = await playerInDebt();

    const results = await Promise.all(
      ["a", "b", "c"].map((key) => repayDebt(db, userId, key, 60_000)),
    );

    expect(countAccepted(results)).toBe(1);
    expect(await openWallet(db, userId)).toMatchObject({
      balanceCents: MARKER_CENTS - 60_000,
      debtCents: MARKER_CENTS - 60_000,
    });
  });
});

describe("declareBankruptcy", () => {
  test("clears the debt and adds the starting grant", async () => {
    const userId = await brokeInDebt(40);

    expect(await declareBankruptcy(db, userId, TODAY)).toEqual(
      applied(STARTING_GRANT_CENTS + 40, 0, true),
    );
  });

  test("is followed by a marker once the new credits are gone", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(db, userId, TODAY);
    await changeBalance(userId, -STARTING_GRANT_CENTS);

    expect(await takeMarker(db, userId, "next")).toMatchObject({
      applied: true,
      wallet: { balanceCents: MARKER_CENTS, debtCents: MARKER_CENTS },
    });
  });

  test("is refused with a minimum bet left", async () => {
    const userId = await brokeInDebt(minBetCents);

    expect(await declareBankruptcy(db, userId, TODAY)).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });

  test("is refused with no debt to clear", async () => {
    const userId = await playerWith(0);

    expect(await declareBankruptcy(db, userId, TODAY)).toEqual({
      ok: false,
      reason: "noDebt",
    });
  });

  test("applies once when sent again", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(db, userId, TODAY);

    expect(await declareBankruptcy(db, userId, TODAY)).toEqual(
      alreadyApplied(STARTING_GRANT_CENTS, 0, true),
    );
  });

  test("applies once when sent twice at the same time", async () => {
    const userId = await brokeInDebt();
    const entriesBefore = await entryCount(userId);

    const results = await Promise.all([
      declareBankruptcy(db, userId, TODAY),
      declareBankruptcy(db, userId, TODAY),
    ]);

    expect(results).toEqual(
      expect.arrayContaining([
        applied(STARTING_GRANT_CENTS, 0, true),
        alreadyApplied(STARTING_GRANT_CENTS, 0, true),
      ]),
    );
    expect(await entryCount(userId)).toBe(entriesBefore + 1);
  });

  test("is refused after taking on a new debt the same UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(db, userId, TODAY);
    await changeBalance(userId, -STARTING_GRANT_CENTS);
    await takeMarker(db, userId, "next");

    expect(await declareBankruptcy(db, userId, TONIGHT)).toEqual({
      ok: false,
      reason: "alreadyBankruptToday",
    });
  });

  test("is refused a second time the same UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(db, userId, TODAY);
    await changeBalance(userId, -STARTING_GRANT_CENTS);
    await takeMarker(db, userId, "next");
    await changeBalance(userId, -MARKER_CENTS);

    expect(await declareBankruptcy(db, userId, TONIGHT)).toEqual({
      ok: false,
      reason: "alreadyBankruptToday",
    });
  });

  test("is allowed again the next UTC day", async () => {
    const userId = await brokeInDebt();
    await declareBankruptcy(db, userId, TONIGHT);
    await changeBalance(userId, -STARTING_GRANT_CENTS);
    await takeMarker(db, userId, "next");
    await changeBalance(userId, -MARKER_CENTS);

    expect(await declareBankruptcy(db, userId, TOMORROW)).toEqual(
      applied(STARTING_GRANT_CENTS, 0, true),
    );
  });
});

describe("money at a table", () => {
  test("a buy-in takes what the wallet holds", async () => {
    const userId = await playerWith(700);

    expect(await buyIn(db, sittingOf(userId))).toBe(700);
    expect((await openWallet(db, userId)).balanceCents).toBe(0);
  });

  test("a retried buy-in takes nothing more", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await changeBalance(userId, 50);

    expect(await buyIn(db, sittingOf(userId))).toBe(700);
    expect((await openWallet(db, userId)).balanceCents).toBe(50);
  });

  test("a buy-in is refused while a hand is left at another table", async () => {
    const userId = await playerWith(700);
    const first = sittingOf(userId);
    await buyIn(db, first);
    await ledgerInsert(db, payoutEntry(first, "earlyCashOut", 600)).run();

    expect(await buyIn(db, { userId, tableId: "other", ref: "b" })).toBeNull();
    expect((await openWallet(db, userId)).balanceCents).toBe(600);
  });

  test("a refused buy-in's refund moves nothing", async () => {
    const userId = await playerWith(700);
    const first = sittingOf(userId);
    const second = { userId, tableId: "other", ref: "b" };
    await buyIn(db, first);
    await ledgerInsert(db, payoutEntry(first, "earlyCashOut", 600)).run();
    await buyIn(db, second);

    await refundBuyIn(db, second);

    expect((await openWallet(db, userId)).balanceCents).toBe(600);
    expect(await openSittings(userId)).toEqual([first]);
  });

  test("only one of two buy-ins at once gets the player's money", async () => {
    const userId = await playerWith(700);

    const taken = await Promise.all(
      ["main", "other"].map((tableId) =>
        buyIn(db, { userId, tableId, ref: "a" }),
      ),
    );

    expect(taken).toEqual(expect.arrayContaining([700, null]));
  });

  test("a refund sent twice gives the buy-in back once", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));

    await refundBuyIn(db, sittingOf(userId));
    await refundBuyIn(db, sittingOf(userId));

    expect((await openWallet(db, userId)).balanceCents).toBe(700);
  });

  test("keeps a player from a marker and from bankruptcy", async () => {
    const userId = await playerInDebt();
    await buyIn(db, sittingOf(userId));

    expect(await takeMarker(db, userId, "a")).toMatchObject({ ok: false });
    expect(await declareBankruptcy(db, userId, TODAY)).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });

  test("leaves a player who cashed out nothing broke", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await cashOut(userId, 0);

    expect(await takeMarker(db, userId, "a")).toEqual(
      applied(MARKER_CENTS, MARKER_CENTS),
    );
  });

  test("counts a second sitting after the first is over", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await cashOut(userId, 700);
    const second = { ...sittingOf(userId), ref: "b" };
    await buyIn(db, second);

    expect(await takeMarker(db, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      sitting: second,
    });
  });
});

describe("a marker for a player with no wallet yet", () => {
  test("opens one, which isn't broke", async () => {
    const userId = await insertUser();

    expect(await takeMarker(db, userId, "a")).toEqual({
      ok: false,
      reason: "notBroke",
    });
    expect(await readWallet(db, userId)).toMatchObject({
      balanceCents: STARTING_GRANT_CENTS,
      debtCents: 0,
    });
  });
});

describe("a marker at a table", () => {
  test("goes to the sitting that has the player's money", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));

    expect(await takeMarker(db, userId, "a")).toEqual({
      ok: false,
      reason: "atTable",
      sitting: sittingOf(userId),
    });
  });

  test("is known in the next sitting once it's lent", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await ledgerInsert(db, seatMarkerEntry(userId, "a")).run();
    await cashOut(userId, 0);
    await buyIn(db, { ...sittingOf(userId), ref: "b" });

    expect(await takeMarker(db, userId, "a")).toEqual({
      ok: true,
      applied: false,
      wallet: {
        balanceCents: 0,
        debtCents: MARKER_CENTS,
        isBankruptToday: false,
        tableId: "main",
      },
    });
  });

  test.each(SECOND_TABLES)(
    "goes to a seat at %s before a hand left at main",
    async (tableId) => {
      const { userId, second } = await playerWhoMovedTo(tableId);

      expect(await takeMarker(db, userId, "a")).toEqual({
        ok: false,
        reason: "atTable",
        sitting: second,
      });
    },
  );

  test("has no sitting to go to after a refund", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await refundBuyIn(db, sittingOf(userId));

    expect(await takeMarker(db, userId, "a")).toEqual({
      ok: false,
      reason: "notBroke",
    });
  });
});

describe("a wallet's table", () => {
  test("is null for a player who hasn't sat", async () => {
    const userId = await playerWith(700);

    expect((await openWallet(db, userId)).tableId).toBeNull();
  });

  test("is the one the player bought in at", async () => {
    const userId = await playerWith(700);

    await buyIn(db, sittingOf(userId));

    expect((await openWallet(db, userId)).tableId).toBe("main");
  });

  test("is null again after the cash-out", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));

    await cashOut(userId, 700);

    expect((await openWallet(db, userId)).tableId).toBeNull();
  });

  test("is the other one once the first of two sittings ends", async () => {
    const userId = await playerWith(700);
    await buyIn(db, sittingOf(userId));
    await openSecond({ userId, tableId: "other", ref: "b" }, 0);

    await cashOut(userId, 700);

    expect((await openWallet(db, userId)).tableId).toBe("other");
  });
});

describe("a wallet's table with two sittings open", () => {
  test.each(SECOND_TABLES)(
    "is a seat at %s before a hand left at main",
    async (tableId) => {
      const { userId } = await playerWhoMovedTo(tableId);

      expect((await openWallet(db, userId)).tableId).toBe(tableId);
    },
  );

  test.each(SECOND_TABLES)(
    "is main when a later buy-in at %s took nothing",
    async (tableId) => {
      const userId = await playerWith(700);
      await buyIn(db, sittingOf(userId));
      await openSecond({ userId, tableId, ref: "b" }, 0);

      expect((await openWallet(db, userId)).tableId).toBe("main");
    },
  );
});

describe("reading a wallet", () => {
  test("costs D1 the same however often the player has sat", async () => {
    const userId = await playerWith(0);
    const prepare = vi.spyOn(db, "prepare");
    await openWallet(db, userId);
    const [sql = ""] = prepare.mock.calls[0] ?? [];
    prepare.mockRestore();
    const rowsRead = async () => {
      const { meta } = await db.prepare(sql).bind(userId, "2026-12-22").run();
      return meta.rows_read;
    };
    const before = await rowsRead();
    for (let sitting = 0; sitting < 10; sitting += 1) {
      const at = { ...sittingOf(userId), ref: `sitting-${sitting}` };
      await buyIn(db, at);
      await ledgerInsert(db, payoutEntry(at, "cashOut", 0)).run();
    }

    expect(await rowsRead()).toBe(before);
  });
});

describe("the ledger", () => {
  test("adds up to the wallet after every kind of movement", async () => {
    const userId = await playerWith(0);
    await Promise.all([
      takeMarker(db, userId, "a"),
      takeMarker(db, userId, "b"),
    ]);
    await Promise.all([
      repayDebt(db, userId, "a", 25_000),
      repayDebt(db, userId, "a", 25_000),
      repayDebt(db, userId, "b", 90_000),
    ]);
    const { balanceCents } = await openWallet(db, userId);
    await changeBalance(userId, 7 - balanceCents);
    await Promise.all([
      declareBankruptcy(db, userId, TODAY),
      takeMarker(db, userId, "c"),
    ]);
    await repayDebt(db, userId, "c", 1);

    expect(await openWallet(db, userId)).toMatchObject({
      ...(await ledgerSum(userId)),
    });
  });

  test("an overdraft fails its whole batch", async () => {
    const userId = await playerWith(500);
    const entriesBefore = await entryCount(userId);
    const insert = db.prepare(
      `INSERT INTO ledger
         (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
       VALUES (?1, 'test', ?2, 'grant', ?3, 0)`,
    );

    const batch = db.batch([
      insert.bind(userId, "first", 100),
      insert.bind(userId, "overdraft", -601),
    ]);

    await expect(batch).rejects.toThrow("CHECK");
    expect(await entryCount(userId)).toBe(entriesBefore);
    expect(await openWallet(db, userId)).toMatchObject({
      balanceCents: 500,
      debtCents: 0,
    });
  });

  test("a debt below zero fails its insert", async () => {
    const userId = await playerWith(500);

    const insert = db
      .prepare(
        `INSERT INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         VALUES (?1, 'test', 'a', 'repayment', -1, -1)`,
      )
      .bind(userId)
      .run();

    await expect(insert).rejects.toThrow("CHECK");
  });

  test("INSERT OR IGNORE can't record an overdraft", async () => {
    const userId = await playerWith(500);
    const entriesBefore = await entryCount(userId);

    const insert = db
      .prepare(
        `INSERT OR IGNORE INTO ledger
           (user_id, table_id, ref, kind, balance_change_cents, debt_change_cents)
         VALUES (?1, 'test', 'a', 'grant', -501, 0)`,
      )
      .bind(userId)
      .run();

    await expect(insert).rejects.toThrow("ledger entry not applied");
    expect(await entryCount(userId)).toBe(entriesBefore);
  });
});
