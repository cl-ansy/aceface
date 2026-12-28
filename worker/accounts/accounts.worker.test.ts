import type { PlayerWallet } from "@aceface/engine";
import { env, exports } from "cloudflare:workers";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { durationText, LINK_SECONDS } from "../../apiContract.ts";
import { ACCOUNT_PATHS, TURNSTILE_ACCOUNT_PATHS } from "./accounts.ts";
import { finishLink, storeLink } from "./accountWrites.ts";
import type { AccountLink } from "./accountWrites.ts";
import { AUTH_ROUTES, createAuth } from "./auth.ts";
import { MAX_PER_INBOX_HOUR, MAX_PER_IP_DAY } from "./emailLimits.ts";
import { readWallet, SAVED_BALANCE_CENTS } from "../money.ts";
import {
  MAX_GUESSES_PER_EMAIL,
  MAX_GUESSES_PER_EMAIL_AND_IP,
  reserveGuess,
} from "./passwordGuesses.ts";
import { requestPool, withClient } from "../postgres.ts";
import { createTable } from "../table/tableCodes.ts";
import {
  cookiesFrom,
  ORIGIN,
  signInAsGuest,
  stubTurnstile,
} from "../testing/guest.ts";
import { asOwner, changeBalance } from "../testing/ledger.ts";
import {
  endClients,
  holdUser,
  holdWallet,
  raceRequests,
} from "../testing/postgresRaces.ts";
import {
  failNextQuery,
  interceptQuery,
  watchQueries,
} from "../testing/queries.ts";
import { acceptSocket, requestSocket } from "../testing/socket.ts";

type Me = {
  user: {
    id: string;
    isAnonymous: boolean;
    email: string | null;
    name: string;
  };
  wallet: PlayerWallet | null;
};
type Email = { to: string; subject: string; text: string };
type Player = Me & { cookie: string };

const REQUEST_SAVE = "/request-save";
const REQUEST_RESET = "/request-password-reset";
const SIGN_IN = "/sign-in/email";
const SET_PASSWORD = "/set-password";
const CHANGE_PASSWORD = "/change-password";
const UPDATE_USER = "/update-user";
const PASSWORD = "correct horse";
const NEW_PASSWORD = "battery staple";
const WRONG_PASSWORD = "not the password";
const POLICY_VIOLATION = 1008;
const HOUR_MS = 60 * 60 * 1000;
const SESSION_READ = /from "session"/i;

const db = requestPool();

let passwordHash: string;
let emails: Array<Email>;
let requestCount = 0;

beforeAll(async () => {
  const { password } = await createAuth(env, ORIGIN, db).$context;
  passwordHash = await password.hash(PASSWORD);
});

beforeEach(async () => {
  stubTurnstile(true);
  await db.query("DELETE FROM email_sends");
  await db.query("DELETE FROM password_guesses");
  emails = [];
  vi.spyOn(env.EMAIL, "send").mockImplementation(async (message) => {
    if (!("subject" in message) || typeof message.to !== "string") {
      throw new TypeError("The Worker sends one plain email at a time");
    }
    emails.push({
      to: message.to,
      subject: message.subject,
      text: message.text ?? "",
    });
    return { messageId: "sent" };
  });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await endClients();
});

afterAll(() => db.end());

/** Each request comes from its own IP by default, so only limits that follow the account hold. */
function post(
  path: string,
  body: unknown,
  {
    cookie,
    token = "token",
    ip,
    headers,
  }: {
    cookie?: string;
    token?: string | null;
    ip?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  requestCount += 1;
  return exports.default.fetch(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      "content-type": "application/json",
      "cf-connecting-ip":
        ip ?? `10.0.${Math.floor(requestCount / 250)}.${requestCount % 250}`,
      ...(cookie === undefined ? null : { cookie }),
      ...(token === null ? null : { "x-captcha-response": token }),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function getMe(cookie: string): Promise<Response> {
  return exports.default.fetch(`${ORIGIN}/api/me`, { headers: { cookie } });
}

async function me(cookie: string): Promise<Me> {
  const { user } = await (await getMe(cookie)).json<Pick<Me, "user">>();
  return { user, wallet: await readWallet(db, user.id) };
}

/** A guest whose wallet has moved, so a reset or a merge would show. */
async function newGuest(): Promise<Player> {
  const cookie = cookiesFrom(await signInAsGuest());
  const { user } = await me(cookie);
  await changeBalance(user.id, 12_345);
  return { ...(await me(cookie)), cookie };
}

function requestSave(cookie: string, email: string): Promise<Response> {
  return post(REQUEST_SAVE, { email }, { cookie });
}

/** The token of the last email's link. */
function lastToken(): string {
  const token = /#(?:save|reset)=([\w-]+)&/.exec(
    emails.at(-1)?.text ?? "",
  )?.[1];
  if (token === undefined) {
    throw new Error("The last email has no link");
  }
  return token;
}

async function saveLink(guest: Player, email: string): Promise<string> {
  await requestSave(guest.cookie, email);
  return lastToken();
}

async function resetLink(email: string): Promise<string> {
  await post(REQUEST_RESET, { email });
  return lastToken();
}

function setPassword(
  token: string,
  newPassword = NEW_PASSWORD,
): Promise<Response> {
  return post(SET_PASSWORD, { token, newPassword }, { token: null });
}

/** Saves a new guest as a player does, for a test of what that does. */
async function saveAccount(email: string): Promise<Player> {
  const guest = await newGuest();
  const response = await setPassword(await saveLink(guest, email), PASSWORD);
  const cookie = cookiesFrom(response);
  return { ...(await me(cookie)), cookie };
}

/** The same account with no email sent and nothing hashed, for a test that only needs one. */
async function newAccount(email: string): Promise<Player> {
  const guest = await newGuest();
  const link: AccountLink = { purpose: "save", userId: guest.user.id, email };
  const token = crypto.randomUUID();
  await storeLink(db, link, token);
  await finishLink(db, link, token, passwordHash, await sessionToken(guest));

  // The guest's cached session still says they're one.
  const sessionCookie = withoutCachedSession(guest.cookie);
  const cachedSession = cookiesFrom(await getMe(sessionCookie));
  const cookie = `${sessionCookie}; ${cachedSession}`;
  return { ...(await me(cookie)), cookie };
}

async function sessionTokens({ user }: Player): Promise<Array<string>> {
  const { rows } = await db.query<{ token: string }>(
    `SELECT "token" FROM "session" WHERE "userId" = $1`,
    [user.id],
  );
  return rows.map(({ token }) => token);
}

async function sessionToken(player: Player): Promise<string> {
  const [token] = await sessionTokens(player);
  if (token === undefined) {
    throw new Error("The player has no session");
  }
  return token;
}

function signIn(
  email: string,
  password = PASSWORD,
  options: Parameters<typeof post>[2] = {},
): Promise<Response> {
  return post(SIGN_IN, { email, password }, options);
}

function changePassword(
  cookie: string,
  currentPassword = PASSWORD,
): Promise<Response> {
  return post(
    CHANGE_PASSWORD,
    { currentPassword, newPassword: NEW_PASSWORD },
    { cookie, token: null },
  );
}

/** The wallet of a player who has never gone bankrupt or sat down, as their ledger has it. */
async function ledgerWallet(userId: string) {
  const { rows } = await db.query<
    Pick<PlayerWallet, "balanceCents" | "debtCents">
  >(
    `SELECT sum(balance_change_cents)::bigint AS "balanceCents",
       sum(debt_change_cents)::bigint AS "debtCents"
     FROM ledger WHERE user_id = $1`,
    [userId],
  );
  return { ...rows[0], isBankruptToday: false, tableId: null };
}

async function storedUser(userId: string) {
  const { rows } = await db.query<{
    email: string;
    emailVerified: boolean;
    isAnonymous: boolean;
    passwords: number;
  }>(
    `SELECT "email", "emailVerified", "isAnonymous",
       (SELECT count(*) FROM "account" WHERE "userId" = "user"."id") AS passwords
     FROM "user" WHERE "id" = $1`,
    [userId],
  );
  return rows[0];
}

/** Everything stored about a player and what their cookies say, without what differs from one player to the next. */
async function accountShape({ user, cookie }: Player) {
  const { rows } = await db.query(
    `SELECT
       (SELECT to_jsonb("user")
          - ARRAY['id', 'name', 'email', 'createdAt', 'updatedAt']
        FROM "user" WHERE "id" = $1) AS "user",
       (SELECT jsonb_agg(to_jsonb("account")
          - ARRAY['id', 'accountId', 'userId', 'password', 'createdAt', 'updatedAt'])
        FROM "account"
        WHERE "userId" = $1 AND "accountId" = $1::text) AS accounts,
       (SELECT jsonb_agg(to_jsonb("session")
          - ARRAY['id', 'token', 'userId', 'ipAddress', 'createdAt', 'updatedAt', 'expiresAt'])
        FROM "session" WHERE "userId" = $1) AS sessions,
       (SELECT jsonb_agg(jsonb_build_array(kind, balance_change_cents, debt_change_cents)
          ORDER BY id)
        FROM ledger WHERE user_id = $1) AS ledger,
       (SELECT count(*) FROM "verification"
        WHERE "value"::jsonb ->> 'userId' = $1::text) AS links`,
    [user.id],
  );
  const session = await createAuth(env, ORIGIN, db).api.getSession({
    headers: { cookie },
  });
  return {
    stored: rows[0],
    cookies: cookie.split("; ").map((pair) => pair.split("=")[0]),
    isAnonymous: session?.user.isAnonymous,
    emailVerified: session?.user.emailVerified,
    hasOwnEmail: session?.user.email === user.email,
  };
}

async function answer(response: Response) {
  return { status: response.status, body: await response.json() };
}

function refusal(status: number, code: string) {
  return { status, body: expect.objectContaining({ code }) };
}

/** Wrong guesses from other IPs, up to the limit on one email. */
async function useUpGuesses(email: string): Promise<void> {
  for (let count = 0; count < MAX_GUESSES_PER_EMAIL; count += 1) {
    await reserveGuess(db, email, `192.0.2.${count}`, new Date());
  }
}

function askFromIp(ip: string): Promise<Response> {
  return post(REQUEST_RESET, { email: "ipv6@example.com" }, { ip });
}

/** The console.error it leads to, which is kept out of the test's output. */
function refuseNextEmail() {
  vi.mocked(env.EMAIL.send).mockRejectedValueOnce(
    Object.assign(new Error("Domain not available for sending"), {
      code: "E_SENDER_DOMAIN_NOT_AVAILABLE",
    }),
  );
  return vi.spyOn(console, "error").mockReturnValue();
}

async function openSocket(cookie: string, table = "main") {
  const socket = acceptSocket(await requestSocket({ cookie }, table));
  await socket.next();
  return socket;
}

test("an account made for a test is like one a player saves", async () => {
  const saved = await saveAccount("shape-saved@example.com");
  const made = await newAccount("shape-made@example.com");

  expect(await accountShape(made)).toEqual(await accountShape(saved));
});

describe("asking for a link to save an account", () => {
  test("changes nothing about the guest", async () => {
    const guest = await newGuest();

    await requestSave(guest.cookie, "asked@example.com");

    expect(await me(guest.cookie)).toEqual({
      user: guest.user,
      wallet: guest.wallet,
    });
    expect(await storedUser(guest.user.id)).toMatchObject({
      isAnonymous: true,
      passwords: 0,
    });
  });

  test("answers the same when an account has the email", async () => {
    await newAccount("in-use@example.com");
    const { cookie } = await newGuest();

    const answers = [
      await answer(await requestSave(cookie, "in-use@example.com")),
      await answer(await requestSave(cookie, "unused@example.com")),
    ];

    expect(answers[0]).toEqual(answers[1]);
  });

  test("tells an email that has an account so", async () => {
    await newAccount("has-account@example.com");
    const { cookie } = await newGuest();

    await requestSave(cookie, "has-account@example.com");

    expect(emails.at(-1)).toMatchObject({
      to: "has-account@example.com",
      text: expect.stringContaining("a Gambaly account already has it"),
    });
  });

  test("sends an email that has an account a link to reset it", async () => {
    const owner = await newAccount("has-link@example.com");
    const { cookie } = await newGuest();
    await requestSave(cookie, "has-link@example.com");

    const response = await setPassword(lastToken());

    expect((await me(cookiesFrom(response))).user.id).toBe(owner.user.id);
  });

  test("isn't for a saved player", async () => {
    const { cookie } = await newAccount("saved@example.com");

    const response = await requestSave(cookie, "second@example.com");

    expect(await answer(response)).toEqual(refusal(403, "ALREADY_SAVED"));
  });

  test("needs a session", async () => {
    const response = await post(REQUEST_SAVE, { email: "nobody@example.com" });

    expect(response.status).toBe(401);
    expect(emails).toEqual([]);
  });
});

describe("a guest who sets a password from the link", () => {
  test("keeps their id, name and wallet", async () => {
    const guest = await newGuest();
    const token = await saveLink(guest, "keeps@example.com");

    const response = await setPassword(token);

    expect(await me(cookiesFrom(response))).toEqual({
      user: {
        id: guest.user.id,
        isAnonymous: false,
        email: "keeps@example.com",
        name: guest.user.name,
        canPickName: true,
      },
      wallet: guest.wallet,
    });
  });

  test("has a confirmed email and a password, and isn't a guest", async () => {
    const { user } = await saveAccount("stops@example.com");

    expect(await storedUser(user.id)).toEqual({
      email: "stops@example.com",
      emailVerified: true,
      isAnonymous: false,
      passwords: 1,
    });
  });

  test("has a wallet its ledger still sums to", async () => {
    const { user, wallet } = await saveAccount("sums@example.com");

    expect(await ledgerWallet(user.id)).toEqual(wallet);
  });

  test("can type the email with capitals and spaces", async () => {
    const { user } = await saveAccount("  Typed@Example.COM ");

    expect(user.email).toBe("typed@example.com");
  });

  test("isn't a guest in the cookie that keeps their session", async () => {
    const { cookie } = await saveAccount("cookies@example.com");

    const session = await createAuth(env, ORIGIN, db).api.getSession({
      headers: { cookie },
    });

    expect(session?.user).toMatchObject({
      isAnonymous: false,
      email: "cookies@example.com",
    });
  });

  test("is signed out where they asked for it", async () => {
    const guest = await newGuest();

    await setPassword(await saveLink(guest, "elsewhere@example.com"));

    expect((await getMe(guest.cookie)).status).toBe(401);
  });

  test("loses no account to a stranger who typed their email", async () => {
    const stranger = await newGuest();
    const token = await saveLink(stranger, "not-theirs@example.com");
    const socket = await openSocket(stranger.cookie);

    await setPassword(token);

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
    expect((await getMe(stranger.cookie)).status).toBe(401);
  });

  test.each([
    ["7 characters", "a".repeat(7)],
    ["129 characters", "a".repeat(129)],
  ])("can't have a password of %s, and keeps the link", async (name, text) => {
    const guest = await newGuest();
    const token = await saveLink(guest, `length-${name[0]}@example.com`);

    const refused = await setPassword(token, text);

    expect(await answer(refused)).toEqual(refusal(400, "INVALID_BODY"));
    expect((await setPassword(token)).status).toBe(200);
  });
});

describe("a link to save an account", () => {
  test("says so once the guest is saved with another email", async () => {
    const guest = await newGuest();
    const older = await saveLink(guest, "typo@example.com");
    await setPassword(await saveLink(guest, "right@example.com"));

    const response = await setPassword(older, "a third password");

    expect(await answer(response)).toEqual(refusal(403, "ALREADY_SAVED"));
  });

  test("says so once another account has the email", async () => {
    const guest = await newGuest();
    const token = await saveLink(guest, "beaten@example.com");
    await newAccount("beaten@example.com");

    const response = await setPassword(token);

    expect(await answer(response)).toEqual(refusal(409, "EMAIL_IN_USE"));
  });

  test("saves a guest whose wallet nothing has opened", async () => {
    const guest = await signInAsGuest();
    const { user } = await guest.json<{ user: { id: string } }>();
    await requestSave(cookiesFrom(guest), "no-wallet@example.com");
    expect(await readWallet(db, user.id)).toBeNull();

    const response = await setPassword(lastToken());

    expect(response.status).toBe(200);
    expect(await readWallet(db, user.id)).toMatchObject({
      balanceCents: SAVED_BALANCE_CENTS,
    });
  });

  test("doesn't work once the guest is gone", async () => {
    const cookie = cookiesFrom(await signInAsGuest());
    await requestSave(cookie, "gone@example.com");
    await asOwner(
      `DELETE FROM "user"
       WHERE "id" = (SELECT ("value"::jsonb ->> 'userId')::uuid
                     FROM "verification"
                     WHERE "value"::jsonb ->> 'email' = 'gone@example.com')`,
    );

    const response = await setPassword(lastToken());

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("leaves the guest as they were when it's refused", async () => {
    const guest = await newGuest();
    const token = await saveLink(guest, "unchanged@example.com");
    await newAccount("unchanged@example.com");

    await setPassword(token);

    expect(await me(guest.cookie)).toEqual({
      user: guest.user,
      wallet: guest.wallet,
    });
    expect(await storedUser(guest.user.id)).toMatchObject({ passwords: 0 });
  });

  test("used just before another of the same guest's wins", async () => {
    const guest = await newGuest();
    const first = await saveLink(guest, "first@example.com");
    const second = await saveLink(guest, "second@example.com");

    const responses = await raceRequests(holdWallet(guest.user.id), [
      () => setPassword(first, "the first link"),
      () => setPassword(second, "the second link"),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 400]);
    expect(await storedUser(guest.user.id)).toMatchObject({
      email: "first@example.com",
      passwords: 1,
    });
  });

  test("used with another guest's for the same email saves one of them", async () => {
    const [one, other] = [await newGuest(), await newGuest()];
    const first = await saveLink(one, "both@example.com");
    const second = await saveLink(other, "both@example.com");

    const responses = await raceRequests(
      async (holder) => {
        await holdWallet(one.user.id)(holder);
        await holdWallet(other.user.id)(holder);
      },
      [() => setPassword(first), () => setPassword(second)],
    );

    // Either can get to the email first.
    const loser = responses[0]?.status === 200 ? other : one;
    expect(new Set(responses.map(({ status }) => status))).toEqual(
      new Set([200, 409]),
    );
    expect(await storedUser(loser.user.id)).toMatchObject({
      isAnonymous: true,
      passwords: 0,
    });
  });
});

describe("a link in an email", () => {
  test("is to the site that was asked, whatever the headers say", async () => {
    const { cookie } = await newGuest();

    await post(
      REQUEST_SAVE,
      { email: "headers@example.com" },
      {
        cookie,
        headers: {
          "x-forwarded-host": "evil.example",
          "x-forwarded-proto": "http",
          forwarded: "host=evil.example",
          referer: "https://evil.example/",
        },
      },
    );

    expect(emails.at(-1)?.text).toContain(`${ORIGIN}/#save=`);
    expect(emails.at(-1)?.text).not.toContain("evil.example");
  });

  test.each([
    ["http://gambaly.com", "https://gambaly.com"],
    ["http://preview.example.com", "https://preview.example.com"],
    ["http://localhost:5173", "http://localhost:5173"],
  ])("asked for at %s is to %s", async (origin, linkOrigin) => {
    const email = `${new URL(origin).hostname}@example.com`;
    await newAccount(email);

    await exports.default.fetch(`${origin}/api/auth${REQUEST_RESET}`, {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-captcha-response": "token",
      },
      body: JSON.stringify({ email }),
    });

    expect(emails.at(-1)?.text).toMatch(new RegExp(`\\s${linkOrigin}/#reset=`));
  });

  test("says how long it works", async () => {
    await saveLink(await newGuest(), "duration@example.com");

    expect(emails.at(-1)?.text).toContain("for an hour");
    expect(emails.at(-1)?.text).toContain(`for ${durationText(LINK_SECONDS)}`);
  });

  test("isn't in the subject", async () => {
    await saveAccount("subject@example.com");
    await resetLink("subject@example.com");

    expect(emails.map(({ subject }) => subject)).toEqual([
      "Create your Gambaly account",
      "Reset your Gambaly password",
    ]);
  });

  test.each([
    [SIGN_IN, { callbackURL: "/x" }],
    [REQUEST_RESET, { redirectTo: "/x" }],
  ])("%s takes no page to go to after", async (path, extra) => {
    const response = await post(path, {
      email: "redirect@example.com",
      ...(path === SIGN_IN && { password: PASSWORD }),
      ...extra,
    });

    expect(await answer(response)).toEqual(refusal(400, "INVALID_BODY"));
  });
});

describe("signing in", () => {
  test("reaches the account from a guest's session", async () => {
    const account = await newAccount("reach@example.com");
    const guest = await newGuest();

    const response = await signIn("reach@example.com", PASSWORD, {
      cookie: guest.cookie,
    });

    expect(await me(cookiesFrom(response))).toEqual({
      user: account.user,
      wallet: account.wallet,
    });
  });

  test("leaves the guest and their wallet as they were", async () => {
    await newAccount("leaves@example.com");
    const guest = await newGuest();

    await signIn("leaves@example.com", PASSWORD, { cookie: guest.cookie });

    expect(await me(guest.cookie)).toEqual({
      user: guest.user,
      wallet: guest.wallet,
    });
    expect(await ledgerWallet(guest.user.id)).toEqual(guest.wallet);
  });

  test("takes the email with capitals and spaces", async () => {
    await newAccount("shouty@example.com");

    expect((await signIn(" SHOUTY@Example.com")).status).toBe(200);
  });

  test("fails alike with a wrong password and an unknown email", async () => {
    await newAccount("known@example.com");

    const wrong = await answer(
      await signIn("known@example.com", WRONG_PASSWORD),
    );
    const unknown = await answer(await signIn("unknown@example.com"));

    expect(wrong).toEqual(refusal(401, "INVALID_EMAIL_OR_PASSWORD"));
    expect(unknown).toEqual(wrong);
  });
});

/** What a browser sends once the cookie cache has expired. */
function withoutCachedSession(cookie: string): string {
  return cookie
    .split("; ")
    .filter((pair) => !pair.includes("session_data"))
    .join("; ");
}

/** What a browser still sends once its session was ended elsewhere and the cookie cache has expired. */
async function endedCookie(email: string): Promise<string> {
  const { cookie } = await newAccount(email);
  await setPassword(await resetLink(email));
  return withoutCachedSession(cookie);
}

describe("a browser whose session was ended elsewhere", () => {
  test("can sign in", async () => {
    const cookie = await endedCookie("ended@example.com");

    const response = await signIn("ended@example.com", NEW_PASSWORD, {
      cookie,
    });

    expect((await getMe(cookiesFrom(response))).status).toBe(200);
  });

  test("can go on as a new guest", async () => {
    const cookie = await endedCookie("ended-guest@example.com");

    const response = await signInAsGuest({
      "x-captcha-response": "token",
      cookie,
    });

    expect((await getMe(cookiesFrom(response))).status).toBe(200);
  });
});

test("a revoked session is refused while its cookie is still cached", async () => {
  const { cookie } = await newAccount("revoked@example.com");
  await setPassword(await resetLink("revoked@example.com"));

  const response = await changePassword(cookie, NEW_PASSWORD);

  expect(response.status).toBe(401);
});

test("a session past its end in the database is refused", async () => {
  const { user, cookie } = await newAccount("expired@example.com");
  await db.query(`UPDATE "session" SET "expiresAt" = $2 WHERE "userId" = $1`, [
    user.id,
    new Date(Date.now() - HOUR_MS),
  ]);

  const response = await changePassword(cookie);

  expect(await answer(response)).toEqual(refusal(401, "UNAUTHORIZED"));
});

test.each([
  {
    path: REQUEST_SAVE,
    newPlayer: newGuest,
    body: { email: "unread-save@example.com" },
  },
  {
    path: CHANGE_PASSWORD,
    newPlayer: () => newAccount("unread-change@example.com"),
    body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
  },
  {
    path: UPDATE_USER,
    newPlayer: () => newAccount("unread-update@example.com"),
    body: { username: "Unread Session" },
  },
])(
  "$path answers 500 when the database can't read the session",
  async ({ path, newPlayer, body }) => {
    const { cookie } = await newPlayer();
    vi.spyOn(console, "error").mockReturnValue();
    failNextQuery(SESSION_READ);

    const response = await post(path, body, { cookie });

    expect(response.status).toBe(500);
  },
);

test("picking a username reads the session once", async () => {
  const { cookie } = await newAccount("read-once@example.com");
  const queries = watchQueries();

  await post(
    UPDATE_USER,
    { username: "Read Once" },
    { cookie: withoutCachedSession(cookie) },
  );

  const reads = queries.sent().filter((sql) => SESSION_READ.test(sql));
  expect(reads).toHaveLength(1);
});

describe("guesses at a password", () => {
  test("stop at the limit from one IP, a right one included", async () => {
    const ip = "198.51.100.7";
    await newAccount("one-ip@example.com");
    for (let count = 0; count < MAX_GUESSES_PER_EMAIL_AND_IP; count += 1) {
      await reserveGuess(db, "one-ip@example.com", ip, new Date());
    }

    const response = await signIn("one-ip@example.com", PASSWORD, { ip });

    expect(await answer(response)).toEqual(refusal(429, "TOO_MANY_GUESSES"));
  });

  test("from one IP don't keep the owner out of theirs", async () => {
    await newAccount("owner@example.com");
    for (let count = 0; count <= MAX_GUESSES_PER_EMAIL; count += 1) {
      await reserveGuess(db, "owner@example.com", "198.51.100.8", new Date());
    }

    expect((await signIn("owner@example.com")).status).toBe(200);
  });

  test("stop at the email's limit when they arrive together", async () => {
    await newAccount("parallel@example.com");

    const responses = await Promise.all(
      Array.from({ length: MAX_GUESSES_PER_EMAIL + 5 }, () =>
        signIn("parallel@example.com", WRONG_PASSWORD),
      ),
    );

    expect(responses.filter(({ status }) => status === 401)).toHaveLength(
      MAX_GUESSES_PER_EMAIL,
    );
  });

  test("stop alike when no account has the email", async () => {
    await newAccount("limited@example.com");
    await useUpGuesses("limited@example.com");
    await useUpGuesses("limited-stranger@example.com");

    const known = await answer(await signIn("limited@example.com"));
    const unknown = await answer(await signIn("limited-stranger@example.com"));

    expect(unknown).toEqual(known);
  });

  test("don't count without a Turnstile token", async () => {
    await newAccount("tokenless@example.com");
    for (let count = 0; count < MAX_GUESSES_PER_EMAIL; count += 1) {
      await signIn("tokenless@example.com", WRONG_PASSWORD, { token: null });
    }

    expect((await signIn("tokenless@example.com")).status).toBe(200);
  });

  test("are forgotten once the same IP gets it right", async () => {
    const ip = "198.51.100.9";
    await newAccount("forgetful@example.com");
    await signIn("forgetful@example.com", WRONG_PASSWORD, { ip });

    await signIn("forgetful@example.com", PASSWORD, { ip });

    const { rows } = await db.query("SELECT FROM password_guesses");
    expect(rows).toEqual([]);
  });
});

describe("asking for a reset", () => {
  test("answers the same when no account has the email", async () => {
    await newAccount("resets@example.com");

    const known = await post(REQUEST_RESET, { email: "resets@example.com" });
    const unknown = await post(REQUEST_RESET, { email: "stray@example.com" });

    expect(await answer(unknown)).toEqual(await answer(known));
  });

  test("tells an email with no account so, with no link", async () => {
    await post(REQUEST_RESET, { email: "stranger@example.com" });

    expect(emails).toEqual([
      {
        to: "stranger@example.com",
        subject: "Your Gambaly password",
        text: expect.not.stringContaining("http"),
      },
    ]);
  });

  test("stores the token in a form a database reader can't use", async () => {
    await newAccount("hashed@example.com");
    const token = await resetLink("hashed@example.com");

    const { rows } = await db.query(`SELECT * FROM "verification"`);

    expect(rows).not.toEqual([]);
    expect(JSON.stringify(rows)).not.toContain(token);
  });
});

describe("resetting a password", () => {
  test("signs in to the account, with its wallet", async () => {
    const { user, wallet } = await newAccount("forgot@example.com");
    const token = await resetLink("forgot@example.com");

    const response = await setPassword(token);

    expect(await me(cookiesFrom(response))).toEqual({
      user,
      wallet,
    });
  });

  test("replaces the old password", async () => {
    await newAccount("replaced@example.com");
    await setPassword(await resetLink("replaced@example.com"));

    const responses = [
      await signIn("replaced@example.com", PASSWORD),
      await signIn("replaced@example.com", NEW_PASSWORD),
    ];

    expect(responses.map(({ status }) => status)).toEqual([401, 200]);
  });

  test("works once", async () => {
    await newAccount("once@example.com");
    const token = await resetLink("once@example.com");
    await setPassword(token);

    const response = await setPassword(token, "a third password");

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("ends the other links that were sent", async () => {
    await newAccount("several@example.com");
    const older = await resetLink("several@example.com");
    await setPassword(await resetLink("several@example.com"));

    const response = await setPassword(older, "a third password");

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("doesn't work after an hour", async () => {
    await newAccount("expired-link@example.com");
    const token = await resetLink("expired-link@example.com");
    vi.useFakeTimers({ now: Date.now() + HOUR_MS + 1000, toFake: ["Date"] });

    const response = await setPassword(token);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("keeps the link when the new password is too short", async () => {
    await newAccount("short@example.com");
    const token = await resetLink("short@example.com");
    await setPassword(token, "short");

    expect((await setPassword(token)).status).toBe(200);
  });

  test("signs out every other browser", async () => {
    const { cookie } = await newAccount("everywhere@example.com");

    await setPassword(await resetLink("everywhere@example.com"));

    expect((await getMe(cookie)).status).toBe(401);
  });

  test("closes the sockets of whoever was signed in", async () => {
    const { cookie } = await newAccount("watched@example.com");
    const socket = await openSocket(cookie);

    await setPassword(await resetLink("watched@example.com"));

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("lets an owner in while guesses are blocked", async () => {
    await newAccount("blocked@example.com");
    await useUpGuesses("blocked@example.com");
    const token = await resetLink("blocked@example.com");

    await setPassword(token);

    const response = await signIn("blocked@example.com", NEW_PASSWORD);
    expect(response.status).toBe(200);
  });
});

describe("when the database fails during a reset", () => {
  test("nothing has changed, so the link still works", async () => {
    await newAccount("postgres-down@example.com");
    const token = await resetLink("postgres-down@example.com");
    vi.spyOn(console, "error").mockReturnValue();
    failNextQuery(/finish_link/);

    const failed = await setPassword(token);

    const statuses = [
      failed.status,
      (await signIn("postgres-down@example.com", PASSWORD)).status,
      (await setPassword(token)).status,
    ];
    expect(statuses).toEqual([500, 200, 200]);
  });
});

describe("a password that wasn't set leaves no session behind", () => {
  test("when the database fails", async () => {
    const player = await newAccount("no-session-down@example.com");
    const token = await resetLink("no-session-down@example.com");
    const before = await sessionTokens(player);
    vi.spyOn(console, "error").mockReturnValue();
    failNextQuery(/finish_link/);

    await setPassword(token);

    expect(await sessionTokens(player)).toEqual(before);
  });

  test("when the link is used up in the meantime", async () => {
    const player = await newAccount("no-session-used@example.com");
    const token = await resetLink("no-session-used@example.com");
    const before = await sessionTokens(player);
    interceptQuery(/finish_link/, async (send) => {
      await withClient((client) => client.query("DELETE FROM verification"));
      return send();
    });

    const response = await setPassword(token);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
    expect(await sessionTokens(player)).toEqual(before);
  });
});

describe("changing a password", () => {
  test("needs the current one", async () => {
    const { cookie } = await newAccount("change-wrong@example.com");

    const response = await changePassword(cookie, WRONG_PASSWORD);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_PASSWORD"));
  });

  test("replaces it", async () => {
    const { cookie } = await newAccount("changed@example.com");

    await changePassword(cookie);

    const responses = [
      await signIn("changed@example.com", PASSWORD),
      await signIn("changed@example.com", NEW_PASSWORD),
    ];
    expect(responses.map(({ status }) => status)).toEqual([401, 200]);
  });

  test("signs out every other browser, and not this one", async () => {
    const { cookie } = await newAccount("others@example.com");
    const other = cookiesFrom(await signIn("others@example.com"));

    const response = await changePassword(cookie);

    const statuses = [
      (await getMe(other)).status,
      (await getMe(cookiesFrom(response))).status,
    ];
    expect(statuses).toEqual([401, 200]);
  });

  test("ends a reset link sent before it", async () => {
    const { cookie } = await newAccount("link-before@example.com");
    const token = await resetLink("link-before@example.com");
    await changePassword(cookie);

    const response = await setPassword(token, "a third password");

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("closes the other browsers' sockets", async () => {
    const { cookie } = await newAccount("sockets@example.com");
    const other = cookiesFrom(await signIn("sockets@example.com"));
    const socket = await openSocket(other);

    await changePassword(cookie);

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("stops guesses at the current one", async () => {
    const { cookie } = await newAccount("stolen@example.com");
    await useUpGuesses("stolen@example.com");

    const response = await changePassword(cookie);

    expect(await answer(response)).toEqual(refusal(429, "TOO_MANY_GUESSES"));
  });

  test("isn't for guests", async () => {
    const { cookie } = await newGuest();

    const response = await changePassword(cookie);

    expect(await answer(response)).toEqual(refusal(403, "NOT_SAVED"));
  });
});

test("a new password closes the player's sockets at every table they've been to", async () => {
  const { user, cookie } = await newAccount("tables@example.com");
  const newTable = () =>
    createTable(
      db,
      user.id,
      crypto.randomUUID(),
      "192.0.2.1",
      null,
      "blackjack",
      new Date(),
    );
  const codes = [await newTable(), await newTable()];
  const sockets = await Promise.all(
    codes.map((code) => openSocket(cookie, code ?? "")),
  );

  await changePassword(cookie);

  const closed = await Promise.all(sockets.map((socket) => socket.closed));
  expect(closed).toEqual([
    { code: POLICY_VIOLATION },
    { code: POLICY_VIOLATION },
  ]);
});

test("a socket that opens as a reset ends its session is closed", async () => {
  const { cookie } = await newAccount("opening@example.com");
  const token = await resetLink("opening@example.com");
  const getByName = exports.TableObject.getByName.bind(exports.TableObject);
  vi.spyOn(exports.TableObject, "getByName").mockImplementationOnce((name) => {
    const table = getByName(name);
    const fetchTable = table.fetch.bind(table);
    vi.spyOn(table, "fetch").mockImplementation(async (...args) => {
      await setPassword(token);
      return fetchTable(...args);
    });
    return table;
  });

  const socket = acceptSocket(await requestSocket({ cookie }));

  expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
});

describe("a reset just before a write by a thief with the old password", () => {
  test("isn't undone by their password change", async () => {
    const email = "race-change@example.com";
    const thiefsPassword = "the thief's own";
    const thief = await newAccount(email);
    const token = await resetLink(email);

    const [reset, change] = await raceRequests(holdUser(thief.user.id), [
      () => setPassword(token),
      () =>
        post(
          CHANGE_PASSWORD,
          { currentPassword: PASSWORD, newPassword: thiefsPassword },
          { cookie: thief.cookie, token: null },
        ),
    ]);

    const statuses = {
      change: change?.status,
      thief: (await getMe(thief.cookie)).status,
      thiefsPassword: (await signIn(email, thiefsPassword)).status,
      owner: (await getMe(cookiesFrom(reset ?? new Response()))).status,
      ownersPassword: (await signIn(email, NEW_PASSWORD)).status,
    };
    expect(statuses).toEqual({
      change: 400,
      thief: 401,
      thiefsPassword: 401,
      owner: 200,
      ownersPassword: 200,
    });
  });

  test("ends their sign-in, before its session is made", async () => {
    const email = "race-made@example.com";
    await newAccount(email);
    const token = await resetLink(email);
    interceptQuery(/insert into "session"/i, async (makeSession) => {
      await setPassword(token);
      return makeSession();
    });

    const response = await signIn(email);

    expect(await answer(response)).toEqual(
      refusal(401, "INVALID_EMAIL_OR_PASSWORD"),
    );
  });

  test("ends their sign-in, before its session is checked", async () => {
    const email = "race-checked@example.com";
    const { user } = await newAccount(email);
    const token = await resetLink(email);

    const responses = await raceRequests(holdUser(user.id), [
      () => setPassword(token),
      () => signIn(email),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 401]);
  });
});

describe("a reset link", () => {
  test("used just before it's used again sets one password", async () => {
    const email = "race-twice@example.com";
    const { user } = await newAccount(email);
    const token = await resetLink(email);

    const responses = await raceRequests(holdUser(user.id), [
      () => setPassword(token, NEW_PASSWORD),
      () => setPassword(token, "a third password"),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 400]);
    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
  });

  test("used just after a password change doesn't undo it", async () => {
    const email = "race-after@example.com";
    const { user, cookie } = await newAccount(email);
    const token = await resetLink(email);

    const responses = await raceRequests(holdUser(user.id), [
      () => changePassword(cookie),
      () => setPassword(token, "a third password"),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 400]);
    expect((await signIn(email, NEW_PASSWORD)).status).toBe(200);
  });
});

describe("asking for too many emails", () => {
  test("is refused", async () => {
    for (let count = 0; count < MAX_PER_INBOX_HOUR; count += 1) {
      await post(REQUEST_RESET, { email: "flooded@example.com" });
    }

    const response = await post(REQUEST_RESET, {
      email: "flooded@example.com",
    });

    expect(await answer(response)).toEqual(refusal(429, "TOO_MANY_EMAILS"));
    expect(emails).toHaveLength(MAX_PER_INBOX_HOUR);
  });

  test("for an owner's plus addresses doesn't stop their reset", async () => {
    await newAccount("aliased@example.com");
    for (let count = 0; count < MAX_PER_INBOX_HOUR; count += 1) {
      await post(REQUEST_RESET, { email: `aliased+${count}@example.com` });
    }

    const response = await post(REQUEST_RESET, {
      email: "aliased@example.com",
    });

    expect(response.status).toBe(200);
  });

  test("leaves the last reset link working", async () => {
    await saveAccount("last@example.com");
    for (let count = 1; count < MAX_PER_INBOX_HOUR; count += 1) {
      await post(REQUEST_RESET, { email: "last@example.com" });
    }
    const token = lastToken();
    await post(REQUEST_RESET, { email: "last@example.com" });

    expect((await setPassword(token)).status).toBe(200);
  });
});

describe("an IPv6 network at its daily limit", () => {
  beforeEach(async () => {
    await askFromIp("2001:db8:1:1::1");
    await db.query(
      `INSERT INTO email_sends (inbox, ip, sent_at)
       SELECT 'player' || n || '@example.com', ip, sent_at
       FROM generate_series(2, $1::integer) AS n, email_sends`,
      [MAX_PER_IP_DAY],
    );
  });

  test("gets no more from another /64 in its /48", async () => {
    const response = await askFromIp("2001:db8:1:2::1");

    expect(await answer(response)).toMatchObject({
      status: 429,
      body: { code: "TOO_MANY_EMAILS" },
    });
  });

  test("doesn't stop another /48", async () => {
    const response = await askFromIp("2001:db8:2:1::1");

    expect(response.status).toBe(200);
  });
});

describe("when the Email Service refuses an email", () => {
  test.each([
    ["an email with an account", true],
    ["an email with none", false],
  ])("whoever asked for a reset for %s is told", async (_name, hasAccount) => {
    const email = `mail-down-${hasAccount}@example.com`;
    if (hasAccount) {
      await newAccount(email);
    }
    refuseNextEmail();

    const response = await post(REQUEST_RESET, { email });

    expect(await answer(response)).toEqual(refusal(503, "EMAIL_NOT_SENT"));
  });

  test("the error is logged", async () => {
    const logged = refuseNextEmail();

    await post(REQUEST_RESET, { email: "mail-down@example.com" });

    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }),
    );
  });
});

test("no token or password is logged", async () => {
  const logs = (["error", "warn", "info", "log", "debug"] as const).map(
    (level) => vi.spyOn(console, level).mockReturnValue(),
  );
  const { cookie } = await saveAccount("logs@example.com");
  const saveToken = lastToken();
  await signIn("logs@example.com", WRONG_PASSWORD);
  const resetToken = await resetLink("logs@example.com");
  await changePassword(cookie);
  await setPassword(resetToken);
  await setPassword(resetToken);

  const logged = JSON.stringify(logs.flatMap(({ mock }) => mock.calls));

  for (const secret of [
    PASSWORD,
    NEW_PASSWORD,
    WRONG_PASSWORD,
    saveToken,
    resetToken,
  ]) {
    expect(logged).not.toContain(secret);
  }
});

test.each([...AUTH_ROUTES].map((route) => route.replace("POST ", "")))(
  "%s refuses a body too large to be real",
  async (path) => {
    const response = await exports.default.fetch(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ token: "x".repeat(5000) }),
    });

    expect(await answer(response)).toEqual(refusal(413, "BODY_TOO_LARGE"));
  },
);

test.each(["not-an-email", "a@b", `${"a".repeat(250)}@example.com`, 7, null])(
  "%s isn't an email",
  async (email) => {
    const response = await post(REQUEST_RESET, { email });

    expect(await answer(response)).toEqual(refusal(400, "INVALID_EMAIL"));
  },
);

describe.each(TURNSTILE_ACCOUNT_PATHS)("Turnstile on %s", (path) => {
  const body = { email: "bot@example.com", password: PASSWORD };

  test("refuses a request without a token", async () => {
    const { cookie } = await newGuest();

    const response = await post(path, body, { cookie, token: null });

    expect(await answer(response)).toEqual(refusal(400, "MISSING_RESPONSE"));
  });

  test("refuses a bad token", async () => {
    const { cookie } = await newGuest();
    stubTurnstile(false);

    const response = await post(path, body, { cookie });

    expect(await answer(response)).toEqual(refusal(403, "VERIFICATION_FAILED"));
  });
});

test("Turnstile isn't passed by a query string on the path", async () => {
  const response = await post(
    `${SIGN_IN}?x=1`,
    { email: "bot@example.com", password: PASSWORD },
    { token: null },
  );

  expect(await answer(response)).toEqual(refusal(400, "MISSING_RESPONSE"));
});

describe("Better Auth's other routes", () => {
  test.each([
    ["POST", "/sign-up/email"],
    ["POST", "/sign-in/social"],
    ["POST", "/sign-in/username"],
    ["POST", "/is-username-available"],
    ["POST", "/change-email"],
    ["POST", "/send-verification-email"],
    ["POST", "/delete-user"],
    ["POST", "/link-social"],
    ["GET", "/verify-email?token=x"],
    ["GET", "/reset-password/x?callbackURL=/"],
    ["GET", "/get-session"],
  ])("%s %s is off", async (method, path) => {
    const { cookie } = await newGuest();

    const response = await exports.default.fetch(`${ORIGIN}/api/auth${path}`, {
      method,
      headers: { cookie, origin: ORIGIN },
    });

    expect(response.status).toBe(404);
  });

  test("are every one but a guest's sign-in, a sign-out and these", () => {
    expect([...AUTH_ROUTES].sort()).toEqual(
      ["/sign-in/anonymous", "/sign-out", ...ACCOUNT_PATHS]
        .map((path) => `POST /api/auth${path}`)
        .sort(),
    );
  });
});
