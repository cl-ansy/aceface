import type { Client } from "pg";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { postgresClient } from "./postgres.ts";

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
