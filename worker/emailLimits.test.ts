import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";

import {
  MAX_PER_DAY,
  MAX_PER_INBOX_DAY,
  MAX_PER_INBOX_HOUR,
  MAX_PER_IP_DAY,
  reserveEmail,
} from "./emailLimits.ts";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const START = Date.parse("2026-12-22T12:00:00Z");

let ipCount = 0;

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM email_sends").run();
});

function newIp(): string {
  ipCount += 1;
  return `198.51.100.${ipCount}`;
}

function reserve({
  email = "ada@example.com",
  ip = newIp(),
  afterMs = 0,
}: { email?: string; ip?: string; afterMs?: number } = {}) {
  return reserveEmail(env.DB, email, ip, new Date(START + afterMs));
}

async function reserveTimes(
  count: number,
  options: (index: number) => Parameters<typeof reserve>[0],
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    expect(await reserve(options(index))).toBe("reserved");
  }
}

describe("an inbox", () => {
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

  test("shares its limit across its plus and dot addresses", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR, (index) => ({
      email: `ada+${index}@example.com`,
    }));

    expect(await reserve({ email: "a.d.a@example.com" })).toBe("tooManyEmails");
  });

  test("doesn't share its limit with another domain", async () => {
    await reserveTimes(MAX_PER_INBOX_HOUR, () => ({}));

    expect(await reserve({ email: "ada@example.org" })).toBe("reserved");
  });

  test("takes only its limit of requests that arrive together", async () => {
    const answers = await Promise.all(
      Array.from({ length: MAX_PER_INBOX_HOUR * 3 }, () => reserve()),
    );

    expect(answers.filter((answer) => answer === "reserved")).toHaveLength(
      MAX_PER_INBOX_HOUR,
    );
  });
});

test("an IP gets no more than its daily limit, whatever the inbox", async () => {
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
  beforeEach(async () => {
    await env.DB.prepare(
      `WITH RECURSIVE sends (n) AS
         (SELECT 1 UNION ALL SELECT n + 1 FROM sends WHERE n < ?1)
       INSERT INTO email_sends (inbox, ip, sent_at)
       SELECT 'player' || n || '@example.com', 'ip' || n, ?2 FROM sends`,
    )
      .bind(MAX_PER_DAY, START / 1000)
      .run();
  });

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

  const { results } = await env.DB.prepare(
    "SELECT inbox FROM email_sends",
  ).all();
  expect(results).toEqual([{ inbox: "grace@example.com" }]);
});
