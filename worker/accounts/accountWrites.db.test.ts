import { DatabaseError } from "pg";
import type { Client } from "pg";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { LINK_SECONDS } from "../../apiContract.ts";
import {
  canSessionPlay,
  findLink,
  finishLink,
  isEmailTaken,
  keepSession,
  replacePassword,
  storeLink,
} from "./accountWrites.ts";
import type { AccountLink } from "./accountWrites.ts";
import { reserveGuess } from "./passwordGuesses.ts";
import { readWallet, SAVED_BALANCE_CENTS } from "../money.ts";
import {
  ban,
  insertSession,
  insertUser,
  owe,
  playerWith,
  savedPlayer,
} from "../testing/postgresPlayers.ts";
import {
  atOnce,
  connect,
  endClients,
  holdWrites,
  race,
} from "../testing/postgresRaces.ts";

const OLD_HASH = "the old password's hash";
const NEW_HASH = "the new password's hash";
const THIRD_HASH = "a third password's hash";
const NO_SESSION = "no session";
const LOW_CENTS = 5000;
const IP = "198.51.100.1";

type StoredUser = {
  readonly email: string;
  readonly emailVerified: boolean;
  readonly isAnonymous: boolean;
  readonly passwords: ReadonlyArray<string>;
};
type SentLink = { readonly link: AccountLink; readonly token: string };

let client: Client;

beforeEach(async () => {
  client = await connect();
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await endClients();
});

async function send(link: AccountLink): Promise<SentLink> {
  const token = crypto.randomUUID();
  await storeLink(client, link, token);
  return { link, token };
}

function sendSaveLink(
  userId: string,
  email = `${crypto.randomUUID()}@example.com`,
): Promise<SentLink> {
  return send({ purpose: "save", userId, email });
}

function sendResetLink(player: {
  readonly userId: string;
  readonly email: string;
}): Promise<SentLink> {
  return send({ purpose: "reset", ...player });
}

/** Uses a link, and keeps no session. */
function use(
  { link, token }: SentLink,
  hash = NEW_HASH,
  own = client,
): Promise<boolean> {
  return finishLink(own, link, token, hash, NO_SESSION);
}

/** Changes the password from the old one, and keeps no session. */
function change(
  { userId, email }: { readonly userId: string; readonly email: string },
  own = client,
): Promise<boolean> {
  return replacePassword(own, userId, email, OLD_HASH, NEW_HASH, NO_SESSION);
}

async function storedUser(userId: string) {
  const { rows } = await client.query<StoredUser>(
    `SELECT "email", "emailVerified", "isAnonymous",
       ARRAY(SELECT "password" FROM "account"
             WHERE "userId" = "user"."id") AS passwords
     FROM "user" WHERE "id" = $1`,
    [userId],
  );
  return rows[0];
}

async function sessionTokens(userId: string): Promise<ReadonlyArray<string>> {
  const { rows } = await client.query<{ token: string }>(
    `SELECT "token" FROM "session" WHERE "userId" = $1`,
    [userId],
  );
  return rows.map(({ token }) => token);
}

async function guessCount(email: string): Promise<number | undefined> {
  const { rows } = await client.query<{ n: number }>(
    "SELECT count(*) AS n FROM password_guesses WHERE email = $1",
    [email],
  );
  return rows[0]?.n;
}

describe("a stored link", () => {
  test("is found by its token", async () => {
    const { link, token } = await sendSaveLink(await insertUser(client));

    expect(await findLink(client, token)).toEqual(link);
  });

  test("isn't found by another token", async () => {
    await sendSaveLink(await insertUser(client));

    expect(await findLink(client, crypto.randomUUID())).toBeNull();
  });

  test("has its token in a form a database reader can't use", async () => {
    const { token } = await sendSaveLink(await insertUser(client));

    const { rows } = await client.query(`SELECT * FROM "verification"`);

    expect(rows).not.toEqual([]);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  test("isn't found once its time is up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { token } = await sendSaveLink(await insertUser(client));
    vi.setSystemTime(Date.now() + LINK_SECONDS * 1000);

    expect(await findLink(client, token)).toBeNull();
  });

  test("is deleted by the next one once its time is up", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { link } = await sendSaveLink(await insertUser(client));
    vi.setSystemTime(Date.now() + LINK_SECONDS * 1000);

    await sendSaveLink(await insertUser(client));

    const { rows } = await client.query(
      `SELECT FROM "verification" WHERE "value" LIKE '%' || $1 || '%'`,
      [link.email],
    );
    expect(rows).toEqual([]);
  });
});

describe("a guest who uses a link to save", () => {
  test("has a confirmed email and a password, and isn't a guest", async () => {
    const userId = await insertUser(client);
    const sent = await sendSaveLink(userId);

    expect(await use(sent)).toBe(true);

    expect(await storedUser(userId)).toEqual({
      email: sent.link.email,
      emailVerified: true,
      isAnonymous: false,
      passwords: [NEW_HASH],
    });
  });

  test("has no debt, and a low balance topped up", async () => {
    const userId = await playerWith(client, LOW_CENTS);
    await owe(client, userId);

    await use(await sendSaveLink(userId));

    expect(await readWallet(client, userId)).toMatchObject({
      balanceCents: SAVED_BALANCE_CENTS,
      debtCents: 0,
    });
  });

  test("keeps only the session given", async () => {
    const userId = await insertUser(client);
    await insertSession(client, userId);
    const kept = await insertSession(client, userId);
    const { link, token } = await sendSaveLink(userId);

    await finishLink(client, link, token, NEW_HASH, kept.token);

    expect(await sessionTokens(userId)).toEqual([kept.token]);
  });

  test("leaves another player's session", async () => {
    const other = await insertUser(client);
    const { token } = await insertSession(client, other);

    await use(await sendSaveLink(await insertUser(client)));

    expect(await sessionTokens(other)).toEqual([token]);
  });

  test("can't use another link after it", async () => {
    const userId = await insertUser(client);
    const typo = await sendSaveLink(userId);
    const right = await sendSaveLink(userId);
    await use(right);

    expect(await use(typo, THIRD_HASH)).toBe(false);

    expect(await storedUser(userId)).toMatchObject({
      email: right.link.email,
      passwords: [NEW_HASH],
    });
  });

  test("fails in a way that says so when another account has the email", async () => {
    const { email } = await savedPlayer(client, OLD_HASH);
    const sent = await sendSaveLink(await insertUser(client), email);

    await expect(use(sent)).rejects.toSatisfy(isEmailTaken);
  });

  test("is left as they were when another account has the email", async () => {
    const { email } = await savedPlayer(client, OLD_HASH);
    const userId = await playerWith(client, LOW_CENTS);
    const { token: session } = await insertSession(client, userId);
    const before = await storedUser(userId);
    const { link, token } = await sendSaveLink(userId, email);

    await expect(use({ link, token })).rejects.toThrow();

    expect({
      user: await storedUser(userId),
      sessions: await sessionTokens(userId),
      balanceCents: (await readWallet(client, userId))?.balanceCents,
      link: await findLink(client, token),
    }).toEqual({
      user: before,
      sessions: [session],
      balanceCents: LOW_CENTS,
      link,
    });
  });
});

test("another unique key's error doesn't say the email is taken", async () => {
  const [one, two] = [await insertUser(client), await insertUser(client)];

  const naming = client.query(
    `UPDATE "user" SET "username" = 'ada' WHERE "id" IN ($1, $2)`,
    [one, two],
  );

  await expect(naming).rejects.toMatchObject({ code: "23505" });
  await expect(naming).rejects.not.toSatisfy(isEmailTaken);
});

describe("a player who uses a link to reset", () => {
  test("has only the new password", async () => {
    const player = await savedPlayer(client, OLD_HASH);

    expect(await use(await sendResetLink(player))).toBe(true);

    expect(await storedUser(player.userId)).toEqual({
      email: player.email,
      emailVerified: true,
      isAnonymous: false,
      passwords: [NEW_HASH],
    });
  });

  test("can't use it again", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const sent = await sendResetLink(player);
    await use(sent);

    expect(await use(sent, THIRD_HASH)).toBe(false);

    expect(await storedUser(player.userId)).toMatchObject({
      passwords: [NEW_HASH],
    });
  });

  test("keeps only the session given", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    await insertSession(client, player.userId);
    const kept = await insertSession(client, player.userId);
    const { link, token } = await sendResetLink(player);

    await finishLink(client, link, token, NEW_HASH, kept.token);

    expect(await sessionTokens(player.userId)).toEqual([kept.token]);
  });

  test("ends the other links that were sent", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const older = await sendResetLink(player);

    await use(await sendResetLink(player));

    expect(await findLink(client, older.token)).toBeNull();
  });

  test("forgets the guesses at the old password", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    await reserveGuess(client, player.email, IP, new Date());

    await use(await sendResetLink(player));

    expect(await guessCount(player.email)).toBe(0);
  });

  test("changes nothing while they're a guest", async () => {
    const userId = await insertUser(client);
    const before = await storedUser(userId);
    const sent = await sendResetLink({ userId, email: "guest@example.com" });

    expect(await use(sent)).toBe(false);

    expect(await storedUser(userId)).toEqual(before);
  });
});

test("a link that lost a deadlock is used once it's sent again", async () => {
  const userId = await insertUser(client);
  const sent = await sendSaveLink(userId);
  const deadlock = new DatabaseError("deadlock detected", 0, "error");
  deadlock.code = "40P01";
  vi.spyOn(client, "query").mockRejectedValueOnce(deadlock);

  expect(await use(sent)).toBe(true);
});

describe("replacePassword", () => {
  test("changes the password from the old one", async () => {
    const player = await savedPlayer(client, OLD_HASH);

    expect(await change(player)).toBe(true);

    expect(await storedUser(player.userId)).toMatchObject({
      passwords: [NEW_HASH],
    });
  });

  test("keeps only the session given", async () => {
    const { userId, email } = await savedPlayer(client, OLD_HASH);
    await insertSession(client, userId);
    const { token } = await insertSession(client, userId);

    await replacePassword(client, userId, email, OLD_HASH, NEW_HASH, token);

    expect(await sessionTokens(userId)).toEqual([token]);
  });

  test("ends a reset link sent before it", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const { token } = await sendResetLink(player);

    await change(player);

    expect(await findLink(client, token)).toBeNull();
  });

  test("changes nothing from a password that isn't the stored one", async () => {
    const player = await savedPlayer(client, THIRD_HASH);
    const { token: session } = await insertSession(client, player.userId);
    const { link, token } = await sendResetLink(player);

    const isReplaced = await change(player);

    expect({
      isReplaced,
      user: await storedUser(player.userId),
      sessions: await sessionTokens(player.userId),
      link: await findLink(client, token),
    }).toMatchObject({
      isReplaced: false,
      user: { passwords: [THIRD_HASH] },
      sessions: [session],
      link,
    });
  });
});

describe("keepSession", () => {
  test("keeps a session made with the stored password", async () => {
    const { userId } = await savedPlayer(client, OLD_HASH);
    const { token } = await insertSession(client, userId);

    expect(await keepSession(client, token, OLD_HASH)).toBe(true);

    expect(await sessionTokens(userId)).toEqual([token]);
  });

  test("ends a session made with a password that has changed", async () => {
    const { userId } = await savedPlayer(client, NEW_HASH);
    const { token } = await insertSession(client, userId);

    expect(await keepSession(client, token, OLD_HASH)).toBe(false);

    expect(await sessionTokens(userId)).toEqual([]);
  });

  test("is false for a session that has already ended", async () => {
    expect(await keepSession(client, crypto.randomUUID(), OLD_HASH)).toBe(
      false,
    );
  });
});

describe("canSessionPlay", () => {
  test("is true for a session that's there", async () => {
    const { id } = await insertSession(client, await insertUser(client));

    expect(await canSessionPlay(client, id)).toBe(true);
  });

  test("is false for one that has ended", async () => {
    expect(await canSessionPlay(client, crypto.randomUUID())).toBe(false);
  });

  test("is false for a banned player's", async () => {
    const userId = await insertUser(client);
    const { id } = await insertSession(client, userId);
    await ban(client, userId);

    expect(await canSessionPlay(client, id)).toBe(false);
  });
});

describe("two requests at once", () => {
  test("use a reset link once", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const sent = await sendResetLink(player);

    const results = await race(holdWrites("account"), [
      (own) => use(sent, NEW_HASH, own),
      (own) => use(sent, THIRD_HASH, own),
    ]);

    expect(results).toEqual([true, false]);
    expect(await storedUser(player.userId)).toMatchObject({
      passwords: [NEW_HASH],
    });
  });

  test("save a guest with the first of two links", async () => {
    const userId = await playerWith(client, LOW_CENTS);
    const first = await sendSaveLink(userId);
    const second = await sendSaveLink(userId);

    const results = await race(holdWrites("account"), [
      (own) => use(first, NEW_HASH, own),
      (own) => use(second, THIRD_HASH, own),
    ]);

    expect(results).toEqual([true, false]);
    expect(await storedUser(userId)).toMatchObject({
      email: first.link.email,
      passwords: [NEW_HASH],
    });
  });

  test("save a guest with no wallet with the first of two links", async () => {
    const userId = await insertUser(client);
    const first = await sendSaveLink(userId);
    const second = await sendSaveLink(userId);

    const results = await race(holdWrites("account"), [
      (own) => use(first, NEW_HASH, own),
      (own) => use(second, THIRD_HASH, own),
    ]);

    expect(results).toEqual([true, false]);
    expect(await storedUser(userId)).toMatchObject({
      email: first.link.email,
      passwords: [NEW_HASH],
    });
  });

  test("give an email to one of two guests", async () => {
    const email = "both@example.com";
    const guests = [await insertUser(client), await insertUser(client)];
    const links = await Promise.all(
      guests.map((userId) => sendSaveLink(userId, email)),
    );

    const results = await atOnce(
      links.map(
        (sent) => (own: Client) =>
          use(sent, NEW_HASH, own).catch((error: unknown) =>
            isEmailTaken(error) ? "emailTaken" : error,
          ),
      ),
    );

    expect(results).toHaveLength(2);
    expect(results).toEqual(expect.arrayContaining([true, "emailTaken"]));
  });

  test("don't let a password change undo a reset", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const sent = await sendResetLink(player);

    const results = await race(holdWrites("verification"), [
      (own) => use(sent, THIRD_HASH, own),
      (own) => change(player, own),
    ]);

    expect(results).toEqual([true, false]);
    expect(await storedUser(player.userId)).toMatchObject({
      passwords: [THIRD_HASH],
    });
  });

  test("don't let a reset link undo a password change", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const sent = await sendResetLink(player);

    const results = await race(holdWrites("verification"), [
      (own) => change(player, own),
      (own) => use(sent, THIRD_HASH, own),
    ]);

    expect(results).toEqual([true, false]);
    expect(await storedUser(player.userId)).toMatchObject({
      passwords: [NEW_HASH],
    });
  });

  test("end a session that was checked just before a password change", async () => {
    const player = await savedPlayer(client, OLD_HASH);
    const { token } = await insertSession(client, player.userId);

    const results = await race(holdWrites("session"), [
      (own) => keepSession(own, token, OLD_HASH),
      (own) => change(player, own),
    ]);

    expect(results).toEqual([true, true]);
    expect(await sessionTokens(player.userId)).toEqual([]);
  });

  test("end a session made while a password change was under way", async () => {
    const player = await savedPlayer(client, OLD_HASH);

    // The change has ended the sessions it found by the time it's held up.
    const results = await race(holdWrites("verification"), [
      (own) => change(player, own),
      async (own) => {
        const { token } = await insertSession(client, player.userId);
        return keepSession(own, token, OLD_HASH);
      },
    ]);

    expect(results).toEqual([true, false]);
    expect(await sessionTokens(player.userId)).toEqual([]);
  });
});
