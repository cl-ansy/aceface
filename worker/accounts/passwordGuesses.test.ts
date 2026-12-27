import { DatabaseError } from "pg";
import type { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GUESS_WINDOW_SECONDS } from "../../apiContract.ts";
import {
  forgetGuesses,
  MAX_GUESSES_PER_EMAIL,
  MAX_GUESSES_PER_EMAIL_AND_IP,
  MAX_GUESSES_PER_IP,
  reserveGuess,
} from "./passwordGuesses.ts";
import {
  atOnce,
  connect,
  endClients,
  holdWrites,
  race,
} from "../testing/postgresRaces.ts";

const START = Date.parse("2026-12-22T12:00:00Z");
const EMAIL = "ada@example.com";
const IP = "198.51.100.1";
const BURST_LENGTH = 5;

type Guess = { email?: string; ip?: string; afterSeconds?: number };

let client: Client;

beforeEach(async () => {
  client = await connect();
  await client.query("DELETE FROM password_guesses");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await endClients();
});

function reserve(
  { email = EMAIL, ip = IP, afterSeconds = 0 }: Guess = {},
  own = client,
) {
  return reserveGuess(own, email, ip, new Date(START + afterSeconds * 1000));
}

async function reserveTimes(
  count: number,
  options: (index: number) => Guess = () => ({}),
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    expect(await reserve(options(index))).toBe(true);
  }
}

const fromNewIp = (index: number) => ({ ip: `192.0.2.${index}` });
const atNewEmail = (index: number) => ({ email: `player${index}@example.com` });

/** Makes guesses that all get past the reads before any of them is written. */
function burst(options: (index: number) => Guess) {
  return race(
    holdWrites("password_guesses"),
    Array.from(
      { length: BURST_LENGTH },
      (_, index) => (own: Client) => reserve(options(index), own),
    ),
  );
}

test("one IP gets its limit of guesses at an email", async () => {
  await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP);

  expect(await reserve()).toBe(false);
});

test("a stranger at that limit doesn't use up the owner's guesses", async () => {
  await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP);

  expect(await reserve({ ip: "203.0.113.9" })).toBe(true);
});

test("an email gets its limit of guesses, whoever makes them", async () => {
  await reserveTimes(MAX_GUESSES_PER_EMAIL, fromNewIp);

  expect(await reserve()).toBe(false);
});

test("one IP gets its limit of guesses, whatever the email", async () => {
  await reserveTimes(MAX_GUESSES_PER_IP, atNewEmail);

  expect(await reserve()).toBe(false);
});

test("guesses that arrive together can't pass the limit", async () => {
  const reservations = await atOnce(
    Array.from(
      { length: MAX_GUESSES_PER_EMAIL + 5 },
      (_, index) => (own: Client) => reserve(fromNewIp(index), own),
    ),
  );

  expect(reservations.filter(Boolean)).toHaveLength(MAX_GUESSES_PER_EMAIL);
});

test("guesses stop counting once the window has passed", async () => {
  await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP);

  expect(await reserve({ afterSeconds: GUESS_WINDOW_SECONDS })).toBe(true);
});

test("a refused guess doesn't make the wait longer", async () => {
  await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP);
  await reserve({ afterSeconds: GUESS_WINDOW_SECONDS - 1 });

  expect(await reserve({ afterSeconds: GUESS_WINDOW_SECONDS })).toBe(true);
});

describe("a right password", () => {
  test("gives its IP all its guesses back", async () => {
    await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP);

    await forgetGuesses(client, EMAIL, IP);

    expect(await reserve()).toBe(true);
  });

  test("leaves the guesses made from elsewhere", async () => {
    await reserveTimes(MAX_GUESSES_PER_EMAIL, fromNewIp);

    await forgetGuesses(client, EMAIL, "203.0.113.9");

    expect(await reserve()).toBe(false);
  });
});

describe("a burst of guesses at the last place", () => {
  test("of one IP at an email gets one in", async () => {
    await reserveTimes(MAX_GUESSES_PER_EMAIL_AND_IP - 1);

    const counted = await burst(() => ({}));

    expect(counted.filter(Boolean)).toHaveLength(1);
  });

  test("of an email gets one in", async () => {
    await reserveTimes(MAX_GUESSES_PER_EMAIL - 1, fromNewIp);

    const counted = await burst((index) =>
      fromNewIp(MAX_GUESSES_PER_EMAIL + index),
    );

    expect(counted.filter(Boolean)).toHaveLength(1);
  });

  test("of an IP gets one in", async () => {
    await reserveTimes(MAX_GUESSES_PER_IP - 1, atNewEmail);

    const counted = await burst((index) =>
      atNewEmail(MAX_GUESSES_PER_IP + index),
    );

    expect(counted.filter(Boolean)).toHaveLength(1);
  });
});

describe("a call that lost a deadlock", () => {
  beforeEach(() => {
    const deadlock = new DatabaseError("deadlock detected", 0, "error");
    deadlock.code = "40P01";
    vi.spyOn(client, "query").mockRejectedValueOnce(deadlock);
  });

  test("counts its guess once it's sent again", async () => {
    expect(await reserve()).toBe(true);
  });

  test("forgets the guesses once it's sent again", async () => {
    const other = await connect();
    await reserve({}, other);

    await forgetGuesses(client, EMAIL, IP);

    const { rows } = await other.query("SELECT email FROM password_guesses");
    expect(rows).toEqual([]);
  });
});
