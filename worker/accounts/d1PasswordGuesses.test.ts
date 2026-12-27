import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";

import { GUESS_WINDOW_SECONDS } from "../../apiContract.ts";
import {
  forgetGuesses,
  MAX_GUESSES_PER_EMAIL,
  MAX_GUESSES_PER_EMAIL_AND_IP,
  MAX_GUESSES_PER_IP,
  reserveGuess,
} from "./d1PasswordGuesses.ts";

const START = Date.parse("2026-12-22T12:00:00Z");
const EMAIL = "ada@example.com";
const IP = "198.51.100.1";

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM password_guesses").run();
});

function reserve({
  email = EMAIL,
  ip = IP,
  afterSeconds = 0,
}: { email?: string; ip?: string; afterSeconds?: number } = {}) {
  return reserveGuess(env.DB, email, ip, new Date(START + afterSeconds * 1000));
}

async function reserveTimes(
  count: number,
  options: (index: number) => Parameters<typeof reserve>[0] = () => ({}),
): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    expect(await reserve(options(index))).toBe(true);
  }
}

const fromNewIp = (index: number) => ({ ip: `192.0.2.${index}` });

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
  await reserveTimes(MAX_GUESSES_PER_IP, (index) => ({
    email: `player${index}@example.com`,
  }));

  expect(await reserve()).toBe(false);
});

test("guesses that arrive together can't pass the limit", async () => {
  const reservations = await Promise.all(
    Array.from({ length: MAX_GUESSES_PER_EMAIL + 5 }, (_, index) =>
      reserve(fromNewIp(index)),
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

    await forgetGuesses(env.DB, EMAIL, IP);

    expect(await reserve()).toBe(true);
  });

  test("leaves the guesses made from elsewhere", async () => {
    await reserveTimes(MAX_GUESSES_PER_EMAIL, fromNewIp);

    await forgetGuesses(env.DB, EMAIL, "203.0.113.9");

    expect(await reserve()).toBe(false);
  });
});
