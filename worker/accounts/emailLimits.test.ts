import type { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  MAX_PER_DAY,
  MAX_PER_INBOX_DAY,
  MAX_PER_INBOX_HOUR,
  MAX_PER_IP_DAY,
  reserveEmail,
} from "./emailLimits.ts";
import {
  atOnce,
  connect,
  endClients,
  holdWrites,
  race,
} from "../testing/postgresRaces.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BURST_LENGTH = 5;
const START = Date.parse("2026-12-22T12:00:00Z");

type Send = { email?: string; ip?: string; afterMs?: number };

let client: Client;
let ipCount = 0;

beforeEach(async () => {
  client = await connect();
  await client.query("DELETE FROM email_sends");
});

afterEach(endClients);

function newIp(): string {
  ipCount += 1;
  return `198.51.100.${ipCount}`;
}

function reserve(
  { email = "ada@example.com", ip = newIp(), afterMs = 0 }: Send = {},
  own = client,
) {
  return reserveEmail(own, email, ip, new Date(START + afterMs));
}

async function reserveTimes(
  count: number,
  options: (index: number) => Send,
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    expect(await reserve(options(index))).toBe("reserved");
  }
}

/** Asks for emails that all get past the reads before any of them is written. */
function burst(options: (index: number) => Send) {
  return race(
    holdWrites("email_sends"),
    Array.from(
      { length: BURST_LENGTH },
      (_, index) => (own: Client) => reserve(options(index), own),
    ),
  );
}

/** Sends from as many addresses and IPs. */
async function fillDay(count: number): Promise<void> {
  await client.query(
    `INSERT INTO email_sends (inbox, ip, sent_at)
     SELECT 'player' || n || '@example.com', 'ip' || n, $2
     FROM generate_series(1, $1::integer) AS n`,
    [count, new Date(START)],
  );
}

describe("an address", () => {
  test("gets no more than its hourly limit, whoever asks", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR, () => ({}));

    expect(await reserve()).toBe("tooManyEmails");
  });

  test("gets more once an hour has passed", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR, () => ({}));

    expect(await reserve({ afterMs: HOUR_MS })).toBe("reserved");
  });

  test("gets no more than its daily limit", async () => {
    await reserveTimes(MAX_PER_INBOX_DAY, (index) => ({
      afterMs: index * HOUR_MS,
    }));

    expect(await reserve({ afterMs: MAX_PER_INBOX_DAY * HOUR_MS })).toBe(
      "tooManyEmails",
    );
  });

  test("gets more once a day has passed", async () => {
    await reserveTimes(MAX_PER_INBOX_DAY, (index) => ({
      afterMs: index * HOUR_MS,
    }));

    expect(await reserve({ afterMs: DAY_MS })).toBe("reserved");
  });

  test("doesn't share its limit with its plus addresses", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR, () => ({
      email: "ada+1@example.com",
    }));

    expect(await reserve({ email: "ada@example.com" })).toBe("reserved");
  });

  test("takes only its limit of requests that arrive together", async () => {
    const answers = await atOnce(
      Array.from(
        { length: MAX_PER_INBOX_HOUR * 3 },
        () => (own: Client) => reserve({}, own),
      ),
    );

    expect(answers.filter((answer) => answer === "reserved")).toHaveLength(
      MAX_PER_INBOX_HOUR,
    );
  });
});

test("an IP gets no more than its daily limit, whatever the address", async () => {
  const ip = newIp();
  await reserveTimes(MAX_PER_IP_DAY, (index) => ({
    ip,
    email: `player${index}@example.com`,
  }));

  expect(await reserve({ ip, email: "another@example.com" })).toBe(
    "tooManyEmails",
  );
});

describe("everyone together", () => {
  beforeEach(() => fillDay(MAX_PER_DAY));

  test("get no more than the daily cap", async () => {
    expect(await reserve()).toBe("dailyCapReached");
  });

  test("get more once a day has passed", async () => {
    expect(await reserve({ afterMs: DAY_MS })).toBe("reserved");
  });
});

test("the next email deletes the rows over a day old", async () => {
  await reserve({ email: "ada@example.com" });

  await reserve({ email: "grace@example.com", afterMs: DAY_MS });

  const { rows } = await client.query("SELECT inbox FROM email_sends");
  expect(rows).toEqual([{ inbox: "grace@example.com" }]);
});

describe("a burst of emails at the last place", () => {
  test("of one address gets one out", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR - 1, () => ({}));

    const answers = await burst(() => ({}));

    expect(answers.toSorted()).toEqual([
      "reserved",
      ...Array.from({ length: BURST_LENGTH - 1 }, () => "tooManyEmails"),
    ]);
  });

  test("of everyone's day gets one out, whatever the addresses", async () => {
    await fillDay(MAX_PER_DAY - 1);

    const answers = await burst((index) => ({
      email: `burst${index}@example.com`,
    }));

    expect(answers.toSorted()).toEqual([
      ...Array.from({ length: BURST_LENGTH - 1 }, () => "dailyCapReached"),
      "reserved",
    ]);
  });
});
