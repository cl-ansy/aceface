import type { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { postgresClient, requestPool, withClient } from "./postgres.ts";

let client: Client;

beforeEach(async () => {
  client = postgresClient();
  await client.connect();
});

afterEach(() => client.end());

test("reads back a row it wrote", async () => {
  await client.query(
    "INSERT INTO email_sends (inbox, ip, sent_at) VALUES ($1, $2, now())",
    ["ann@example.com", "192.0.2.1"],
  );

  const { rows } = await client.query("SELECT inbox, ip FROM email_sends");

  expect(rows).toEqual([{ inbox: "ann@example.com", ip: "192.0.2.1" }]);
});

test("connects as aceface_worker", async () => {
  const { rows } = await client.query("SELECT current_user");

  expect(rows).toEqual([{ current_user: "aceface_worker" }]);
});

test("uses a database of the test file's own", async () => {
  const { rows } = await client.query<{ name: string }>(
    "SELECT current_database() AS name",
  );

  expect(rows[0]?.name).toMatch(/^aceface_test_[0-9a-f]{8}_[0-9a-f]{8}$/);
});

test.each([Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER])(
  "reads the bigint %d as a number",
  async (value) => {
    const { rows } = await client.query("SELECT $1::bigint AS value", [value]);

    expect(rows).toEqual([{ value }]);
  },
);

test.each(["9007199254740992", "-9007199254740992"])(
  "refuses the bigint %s, which a number can't hold safely",
  async (value) => {
    const reading = client.query("SELECT $1::bigint AS value", [value]);

    await expect(reading).rejects.toThrow(RangeError);
  },
);

test("reads a sum cast to bigint as a number", async () => {
  const { rows } = await client.query(
    "SELECT sum(cents)::bigint AS total FROM unnest($1::bigint[]) AS cents",
    [[1000, -250]],
  );

  expect(rows).toEqual([{ total: 750 }]);
});

test("leaves the row that broke a constraint off its error", async () => {
  const taking = client.query(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified")
     VALUES (gen_random_uuid(), 'Ann', 'taken@example.com', false),
            (gen_random_uuid(), 'Bob', 'taken@example.com', false)`,
  );

  await expect(taking).rejects.not.toHaveProperty("detail");
});

test("logs a connection that drops while the client is in use", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { rows } = await client.query<{ pid: number }>(
    "SELECT pg_backend_pid() AS pid",
  );
  const other = postgresClient();
  await other.connect();

  await other.query("SELECT pg_terminate_backend($1)", [rows[0]?.pid]);

  await vi.waitFor(() =>
    expect(log).toHaveBeenCalledWith(
      "A Postgres connection dropped",
      expect.any(Error),
    ),
  );
  await other.end();
});

test("doesn't log the error a client emits as it ends", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const emitted = vi.fn<(error: Error) => void>();
  client.on("error", emitted);

  await client.end();

  await vi.waitFor(() => expect(emitted).toHaveBeenCalled());
  expect(log).not.toHaveBeenCalled();
});

describe("a request's pool", () => {
  test("sends one query after another on one connection", async () => {
    const pool = requestPool();
    const connected = vi.fn<() => void>();
    pool.on("connect", connected);

    await pool.query("SELECT 1");
    await pool.query("SELECT 2");

    expect(connected).toHaveBeenCalledOnce();
    await pool.end();
  });

  test("reads a bigint as a number", async () => {
    const pool = requestPool();

    const { rows } = await pool.query("SELECT 7::bigint AS value");

    expect(rows).toEqual([{ value: 7 }]);
    await pool.end();
  });

  test("goes on after a query fails", async () => {
    const pool = requestPool();
    await expect(pool.query("SELECT 1 / 0")).rejects.toThrow("division");

    const { rows } = await pool.query("SELECT 1 AS value");

    expect(rows).toEqual([{ value: 1 }]);
    await pool.end();
  });

  test("logs nothing as it ends", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    const pool = requestPool();
    const removed = vi.fn<() => void>();
    pool.on("remove", removed);
    await pool.query("SELECT 1");

    await pool.end();

    await vi.waitFor(() => expect(removed).toHaveBeenCalled());
    expect(log).not.toHaveBeenCalled();
  });
});

describe("a client for one piece of work", () => {
  test("gives what the work does", async () => {
    const { rows } = await withClient((own) => own.query("SELECT 1 AS value"));

    expect(rows).toEqual([{ value: 1 }]);
  });

  test("ends when the work fails", async () => {
    let used: Client | undefined;
    const ended = vi.fn<() => void>();

    const work = withClient(async (own) => {
      used = own;
      own.on("end", ended);
      await own.query("SELECT 1 / 0");
    });

    await expect(work).rejects.toThrow("division");
    await vi.waitFor(() => expect(ended).toHaveBeenCalled());
    await expect(used?.query("SELECT 1")).rejects.toThrow();
  });
});
