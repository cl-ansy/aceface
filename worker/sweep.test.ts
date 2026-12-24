import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import worker from "./index.ts";
import { openWallet } from "./money.ts";
import { sendEntries } from "./outbox.ts";
import type { RoundEntry } from "./outbox.ts";
import { BATCH_ROWS } from "./sweep.ts";
import { createGuest, stubTurnstile } from "./testing/guest.ts";
import { runBeforeWrite } from "./testing/interleave.ts";

const NOW = new Date("2027-03-01T12:17:00.000Z");
const THIRTY_DAYS_BEFORE = new Date("2027-01-30T12:17:00.000Z");
const CUTOFF_SECONDS = THIRTY_DAYS_BEFORE.getTime() / 1000;
const D1_ERROR = new Error("D1 is down");

beforeEach(async () => {
  stubTurnstile(true);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM round_players"),
    env.DB.prepare("DELETE FROM rounds"),
    env.DB.prepare(`DELETE FROM "session"`),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function runCron(): Promise<void> {
  await worker.scheduled(
    createScheduledController({ scheduledTime: NOW }),
    env,
  );
}

function round(
  ref: string,
  endedAtSeconds: number,
  players: RoundEntry["players"] = [],
): RoundEntry {
  return {
    kind: "round",
    ref,
    tableId: "main",
    endedAtSeconds,
    summary: {},
    players,
  };
}

function oldRounds(count: number): ReadonlyArray<RoundEntry> {
  return Array.from({ length: count }, (_, index) =>
    round(`old-${index}`, CUTOFF_SECONDS),
  );
}

async function guestWithSession(expiresAt: Date): Promise<string> {
  const { id } = await createGuest();
  await setExpiry(id, expiresAt);
  return id;
}

async function setExpiry(userId: string, expiresAt: Date): Promise<void> {
  await env.DB.prepare(
    `UPDATE "session" SET "expiresAt" = ?1 WHERE "userId" = ?2`,
  )
    .bind(expiresAt.toISOString(), userId)
    .run();
}

async function rowCount(
  table: "rounds" | "round_players" | "session",
): Promise<number | null> {
  return env.DB.prepare(`SELECT count(*) AS n FROM "${table}"`).first<number>(
    "n",
  );
}

describe("old rounds", () => {
  test("a round past its age goes with its players", async () => {
    const { id: userId } = await createGuest();
    await openWallet(env.DB, userId);
    await sendEntries(env.DB, [
      round("old", CUTOFF_SECONDS, [{ seat: 0, userId, netCents: 500 }]),
    ]);

    await runCron();

    expect({
      rounds: await rowCount("rounds"),
      players: await rowCount("round_players"),
    }).toEqual({ rounds: 0, players: 0 });
  });

  test("a younger round stays", async () => {
    const { id: userId } = await createGuest();
    await openWallet(env.DB, userId);
    await sendEntries(env.DB, [
      round("young", CUTOFF_SECONDS + 1, [{ seat: 0, userId, netCents: 500 }]),
    ]);

    await runCron();

    expect({
      rounds: await rowCount("rounds"),
      players: await rowCount("round_players"),
    }).toEqual({ rounds: 1, players: 1 });
  });

  test("more rounds than a batch all go in one run", async () => {
    await sendEntries(env.DB, oldRounds(BATCH_ROWS + 1));

    await runCron();

    expect(await rowCount("rounds")).toBe(0);
  });

  test("a run that fails partway is finished by the next", async () => {
    await sendEntries(env.DB, oldRounds(BATCH_ROWS + 1));
    vi.spyOn(console, "error").mockReturnValue();
    const batch = env.DB.batch.bind(env.DB);
    vi.spyOn(env.DB, "batch")
      .mockImplementationOnce(batch)
      .mockRejectedValueOnce(D1_ERROR);

    await runCron();
    const leftByFirst = await rowCount("rounds");
    await runCron();

    expect({ leftByFirst, leftByNext: await rowCount("rounds") }).toEqual({
      leftByFirst: 1,
      leftByNext: 0,
    });
  });
});

describe("expired sessions", () => {
  test("a session past its expiry goes", async () => {
    await guestWithSession(NOW);

    await runCron();

    expect(await rowCount("session")).toBe(0);
  });

  test("a session that hasn't expired stays", async () => {
    await guestWithSession(new Date(NOW.getTime() + 1));

    await runCron();

    expect(await rowCount("session")).toBe(1);
  });

  test("a session with the expiry its sign-in wrote stays", async () => {
    await createGuest();

    await runCron();

    expect(await rowCount("session")).toBe(1);
  });

  test("a session renewed right before the delete stays", async () => {
    const userId = await guestWithSession(NOW);
    runBeforeWrite(/DELETE FROM "session"/, () =>
      setExpiry(userId, new Date(NOW.getTime() + 1)),
    );

    await runCron();

    expect(await rowCount("session")).toBe(1);
  });

  test("expired sessions go when the rounds fail", async () => {
    await guestWithSession(NOW);
    vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(env.DB, "batch").mockRejectedValueOnce(D1_ERROR);

    await runCron();

    expect(await rowCount("session")).toBe(0);
  });
});

describe("the log", () => {
  test("a failure is logged as an error", async () => {
    const errors = vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(env.DB, "batch").mockRejectedValueOnce(D1_ERROR);

    await runCron();

    expect(errors).toHaveBeenCalledWith(D1_ERROR);
  });

  test("the log says how many rows went", async () => {
    await sendEntries(env.DB, oldRounds(2));
    await guestWithSession(NOW);
    const info = vi.spyOn(console, "info").mockReturnValue();

    await runCron();

    expect(info.mock.calls).toEqual([
      [JSON.stringify({ log: "oldRowsDeleted", rounds: 2, sessions: 1 })],
    ]);
  });
});
