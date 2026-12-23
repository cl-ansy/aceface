import type { PlayerWallet } from "@aceface/engine";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ACCOUNT_PATHS, TURNSTILE_ACCOUNT_PATHS } from "./accounts.ts";
import { AUTH_ROUTES, createAuth } from "./auth.ts";
import { MAX_PER_INBOX_HOUR, MAX_PER_IP_DAY } from "./emailLimits.ts";
import {
  MAX_GUESSES_PER_EMAIL,
  MAX_GUESSES_PER_EMAIL_AND_IP,
  reserveGuess,
} from "./passwordGuesses.ts";
import {
  cookiesFrom,
  ORIGIN,
  signInAsGuest,
  stubTurnstile,
} from "./testing/guest.ts";
import { runBeforeWrite } from "./testing/interleave.ts";
import { changeBalance } from "./testing/ledger.ts";
import { acceptSocket, requestSocket } from "./testing/socket.ts";

type Me = {
  user: {
    id: string;
    isAnonymous: boolean;
    email: string | null;
    isEmailConfirmed: boolean;
  };
  wallet: PlayerWallet;
};
type Email = { to: string; subject: string; text: string };
type Player = Me & { cookie: string };

const SAVE = "/save-account";
const SIGN_IN = "/sign-in/email";
const CORRECT_EMAIL = "/correct-email";
const SEND_CONFIRMATION = "/send-confirmation";
const CONFIRM = "/confirm-email";
const REQUEST_RESET = "/request-password-reset";
const RESET = "/reset-password";
const CHANGE_PASSWORD = "/change-password";
const PASSWORD = "correct horse";
const NEW_PASSWORD = "battery staple";
const WRONG_PASSWORD = "not the password";
const POLICY_VIOLATION = 1008;
const HOUR_MS = 60 * 60 * 1000;

let emails: Array<Email>;
let requestCount = 0;

beforeEach(async () => {
  stubTurnstile(true);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM email_sends"),
    env.DB.prepare("DELETE FROM password_guesses"),
  ]);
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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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
  const response = await getMe(cookie);
  return response.json<Me>();
}

/** A guest whose wallet has moved, so a reset or a merge would show. */
async function newGuest(): Promise<Player> {
  const cookie = cookiesFrom(await signInAsGuest());
  const { user } = await me(cookie);
  await changeBalance(user.id, 12_345);
  return { ...(await me(cookie)), cookie };
}

function save(
  cookie: string,
  email: string,
  password = PASSWORD,
): Promise<Response> {
  return post(SAVE, { email, password }, { cookie });
}

async function newAccount(email: string, password?: string): Promise<Player> {
  const guest = await newGuest();
  const cookie = cookiesFrom(await save(guest.cookie, email, password));
  return { ...(await me(cookie)), cookie };
}

function signIn(
  email: string,
  password = PASSWORD,
  options: Parameters<typeof post>[2] = {},
): Promise<Response> {
  return post(SIGN_IN, { email, password }, options);
}

/** What the last email's link gives the page. */
function lastLink(): URLSearchParams {
  const link = /https:\S+/.exec(emails.at(-1)?.text ?? "")?.[0];
  if (link === undefined) {
    throw new Error("The last email has no link");
  }
  return new URLSearchParams(new URL(link).hash.slice(1));
}

function confirm(token: string | null): Promise<Response> {
  return post(CONFIRM, { token }, { token: null });
}

async function requestReset(email: string): Promise<string | null> {
  await post(REQUEST_RESET, { email });
  return lastLink().get("reset");
}

function reset(
  token: string | null,
  newPassword = NEW_PASSWORD,
  cookie?: string,
): Promise<Response> {
  return post(RESET, { token, newPassword }, { cookie, token: null });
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

/** The wallet of a player who has never gone bankrupt, as their ledger has it. */
async function ledgerWallet(userId: string) {
  const sums = await env.DB.prepare(
    `SELECT sum(balance_change_cents) AS balanceCents,
       sum(debt_change_cents) AS debtCents
     FROM ledger WHERE user_id = ?1`,
  )
    .bind(userId)
    .first();
  return { ...sums, isBankruptToday: false };
}

async function storedUser(userId: string) {
  return env.DB.prepare(
    `SELECT "email", "emailVerified", "isAnonymous",
       (SELECT count(*) FROM "account" WHERE "userId" = "user"."id") AS passwords
     FROM "user" WHERE "id" = ?1`,
  )
    .bind(userId)
    .first();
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
    await reserveGuess(env.DB, email, `192.0.2.${count}`, new Date());
  }
}

function correctEmail(
  cookie: string,
  email: string,
  password = PASSWORD,
): Promise<Response> {
  return post(CORRECT_EMAIL, { email, password }, { cookie });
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

async function openSocket(cookie: string) {
  const socket = acceptSocket(await requestSocket({ cookie }));
  await socket.next();
  return socket;
}

describe("a guest who saves their account", () => {
  test("keeps their id and wallet", async () => {
    const guest = await newGuest();

    const response = await save(guest.cookie, "keeps@example.com");

    expect(await me(cookiesFrom(response))).toEqual({
      user: {
        id: guest.user.id,
        isAnonymous: false,
        email: "keeps@example.com",
        isEmailConfirmed: false,
      },
      wallet: guest.wallet,
    });
  });

  test("has an email and a password, and isn't a guest", async () => {
    const { user } = await newAccount("stops@example.com");

    expect(await storedUser(user.id)).toEqual({
      email: "stops@example.com",
      emailVerified: 0,
      isAnonymous: 0,
      passwords: 1,
    });
  });

  test("has a wallet its ledger still sums to", async () => {
    const { user, wallet } = await newAccount("sums@example.com");

    expect(await ledgerWallet(user.id)).toEqual(wallet);
  });

  test("can sign in with it before confirming the email", async () => {
    const { user } = await newAccount("early@example.com");

    const response = await signIn("early@example.com");

    expect(await me(cookiesFrom(response))).toMatchObject({ user });
  });

  test("can type the email with capitals and spaces", async () => {
    const { user } = await newAccount("  Typed@Example.COM ");

    expect(user.email).toBe("typed@example.com");
  });

  test("isn't a guest in the cookie that keeps their session", async () => {
    const { cookie } = await newGuest();

    const response = await save(cookie, "cookies@example.com");

    // A browser keeps the last cookie of each name.
    const kept = new Map(
      cookiesFrom(response)
        .split("; ")
        .map((pair) => [pair.split("=")[0], pair]),
    );
    const session = await createAuth(env, ORIGIN).api.getSession({
      headers: { cookie: [...kept.values()].join("; ") },
    });
    expect(session?.user).toMatchObject({
      isAnonymous: false,
      email: "cookies@example.com",
    });
  });

  test("can't save it again, even with the cookie from before", async () => {
    const guest = await newGuest();
    await save(guest.cookie, "first@example.com");

    const response = await save(guest.cookie, "second@example.com");

    expect(await answer(response)).toEqual(refusal(403, "ALREADY_SAVED"));
  });

  test("from two tabs at once gets the email and password of one", async () => {
    const guest = await newGuest();
    const attempts = [
      { email: "tab-1@example.com", password: "the first tab" },
      { email: "tab-2@example.com", password: "the second tab" },
    ];

    const saves = await Promise.all(
      attempts.map(({ email, password }) =>
        save(guest.cookie, email, password),
      ),
    );

    const signIns = await Promise.all(
      attempts.map(({ email, password }) => signIn(email, password)),
    );
    expect(saves.filter(({ ok }) => ok)).toHaveLength(1);
    expect(signIns.map(({ ok }) => ok)).toEqual(saves.map(({ ok }) => ok));
  });

  test("has to be signed in", async () => {
    const response = await post(SAVE, {
      email: "nobody@example.com",
      password: PASSWORD,
    });

    expect(response.status).toBe(401);
    expect(emails).toEqual([]);
  });

  test.each([
    ["7 characters", "a".repeat(7)],
    ["129 characters", "a".repeat(129)],
  ])("can't have a password of %s", async (_name, password) => {
    const guest = await newGuest();

    const response = await save(guest.cookie, "length@example.com", password);

    expect(response.status).toBe(400);
    expect((await me(guest.cookie)).user).toEqual(guest.user);
  });

  test("keeps the account when the email can't be sent", async () => {
    const { cookie } = await newGuest();
    refuseNextEmail();

    const response = await save(cookie, "unsent@example.com");

    expect(await answer(response)).toEqual({
      status: 200,
      body: { isLinkSent: false },
    });
    expect((await signIn("unsent@example.com")).status).toBe(200);
  });
});

describe("an email that's already in use", () => {
  test("can't be saved again", async () => {
    await newAccount("taken@example.com");
    const { cookie } = await newGuest();

    const response = await save(cookie, "taken@example.com");

    expect(await answer(response)).toEqual(refusal(409, "EMAIL_IN_USE"));
  });

  test("leaves the guest as they were", async () => {
    await newAccount("leaves-guest@example.com");
    const guest = await newGuest();

    await save(guest.cookie, "leaves-guest@example.com");

    expect(await me(guest.cookie)).toEqual({
      user: guest.user,
      wallet: guest.wallet,
    });
    expect(await storedUser(guest.user.id)).toMatchObject({ passwords: 0 });
  });

  test("goes to one of two guests who save it together", async () => {
    const guests = [await newGuest(), await newGuest()];

    const responses = await Promise.all(
      guests.map(({ cookie }) => save(cookie, "both@example.com")),
    );

    const statuses = responses.map(({ status }) => status);
    expect(statuses.toSorted((one, other) => one - other)).toEqual([200, 409]);
  });
});

describe("confirming an email", () => {
  test("works from the link, in a browser that isn't signed in", async () => {
    const { cookie } = await newAccount("confirms@example.com");

    const response = await confirm(lastLink().get("confirm"));

    expect(response.status).toBe(200);
    expect((await me(cookie)).user.isEmailConfirmed).toBe(true);
  });

  test("works again when the link is opened twice", async () => {
    await newAccount("twice@example.com");
    const token = lastLink().get("confirm");
    await confirm(token);

    expect((await confirm(token)).status).toBe(200);
  });

  test("doesn't work a day later", async () => {
    await newAccount("late@example.com");
    const token = lastLink().get("confirm");
    vi.useFakeTimers({ now: Date.now() + 25 * HOUR_MS, toFake: ["Date"] });

    const response = await confirm(token);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("doesn't work with a token we didn't sign", async () => {
    await newAccount("forged@example.com");
    const token = lastLink().get("confirm") ?? "";

    const response = await confirm(`${token.slice(0, -4)}AAAA`);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("can be asked for again", async () => {
    const { cookie } = await newAccount("again@example.com");
    emails = [];

    await post(SEND_CONFIRMATION, {}, { cookie });

    expect((await confirm(lastLink().get("confirm"))).status).toBe(200);
  });

  test("isn't offered once it's confirmed", async () => {
    const { cookie } = await newAccount("done@example.com");
    await confirm(lastLink().get("confirm"));

    const response = await post(SEND_CONFIRMATION, {}, { cookie });

    expect(await answer(response)).toEqual(refusal(403, "ALREADY_CONFIRMED"));
  });

  test("isn't for guests", async () => {
    const { cookie } = await newGuest();

    const response = await post(SEND_CONFIRMATION, {}, { cookie });

    expect(await answer(response)).toEqual(refusal(403, "NOT_SAVED"));
  });
});

describe("a link in an email", () => {
  test("is to the site that was asked, whatever the headers say", async () => {
    const { cookie } = await newGuest();

    await post(
      SAVE,
      { email: "headers@example.com", password: PASSWORD },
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

    expect(emails.at(-1)?.text).toContain(`${ORIGIN}/#confirm=`);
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

  test("isn't in the subject", async () => {
    await newAccount("subject@example.com");
    await requestReset("subject@example.com");

    expect(emails.map(({ subject }) => subject)).toEqual([
      "Confirm your email for Gambaly",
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

describe("correcting an email that isn't confirmed", () => {
  test("moves the account to the new one", async () => {
    const { cookie, user } = await newAccount("mistyped@example.com");

    await correctEmail(cookie, "corrected@example.com");

    const response = await signIn("corrected@example.com");
    expect((await me(cookiesFrom(response))).user).toEqual({
      ...user,
      email: "corrected@example.com",
    });
  });

  test("sends the new one a link that confirms it", async () => {
    const { cookie } = await newAccount("old-inbox@example.com");
    await correctEmail(cookie, "new-inbox@example.com");

    await confirm(lastLink().get("confirm"));

    expect(emails.at(-1)?.to).toBe("new-inbox@example.com");
    expect((await me(cookie)).user.isEmailConfirmed).toBe(true);
  });

  test("needs the password", async () => {
    const { cookie, user } = await newAccount("guarded@example.com");

    const response = await correctEmail(
      cookie,
      "x@example.com",
      WRONG_PASSWORD,
    );

    expect(await answer(response)).toEqual(refusal(400, "INVALID_PASSWORD"));
    expect((await me(cookie)).user).toEqual(user);
  });

  test("stops guesses at the password", async () => {
    const { cookie } = await newAccount("probed@example.com");
    await useUpGuesses("probed@example.com");

    const response = await correctEmail(cookie, "y@example.com");

    expect(await answer(response)).toEqual(refusal(429, "TOO_MANY_GUESSES"));
  });

  test("isn't possible once it's confirmed", async () => {
    const { cookie } = await newAccount("settled@example.com");
    await confirm(lastLink().get("confirm"));

    const response = await correctEmail(cookie, "z@example.com");

    expect(await answer(response)).toEqual(refusal(403, "ALREADY_CONFIRMED"));
  });

  test("says when the new one is in use", async () => {
    await newAccount("in-use@example.com");
    const { cookie } = await newAccount("moving@example.com");

    const response = await correctEmail(cookie, "in-use@example.com");

    expect(await answer(response)).toEqual(refusal(409, "EMAIL_IN_USE"));
  });

  test("ends the links sent to the old one", async () => {
    const { cookie } = await newAccount("stranger-inbox@example.com");
    const confirmToken = lastLink().get("confirm");
    const resetToken = await requestReset("stranger-inbox@example.com");

    await correctEmail(cookie, "my-inbox@example.com");

    const responses = [await confirm(confirmToken), await reset(resetToken)];
    expect(await Promise.all(responses.map(answer))).toEqual([
      refusal(400, "INVALID_TOKEN"),
      refusal(400, "INVALID_TOKEN"),
    ]);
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

describe("guesses at a password", () => {
  test("stop at the limit from one IP, a right one included", async () => {
    const ip = "198.51.100.7";
    await newAccount("one-ip@example.com");
    for (let count = 0; count < MAX_GUESSES_PER_EMAIL_AND_IP; count += 1) {
      await reserveGuess(env.DB, "one-ip@example.com", ip, new Date());
    }

    const response = await signIn("one-ip@example.com", PASSWORD, { ip });

    expect(await answer(response)).toEqual(refusal(429, "TOO_MANY_GUESSES"));
  });

  test("from one IP don't keep the owner out of theirs", async () => {
    await newAccount("owner@example.com");
    for (let count = 0; count <= MAX_GUESSES_PER_EMAIL; count += 1) {
      await reserveGuess(
        env.DB,
        "owner@example.com",
        "198.51.100.8",
        new Date(),
      );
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

    const left = await env.DB.prepare(
      "SELECT count(*) AS n FROM password_guesses",
    ).first("n");
    expect(left).toBe(0);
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
    const token = await requestReset("hashed@example.com");

    const { results } = await env.DB.prepare(
      `SELECT * FROM "verification"`,
    ).all();

    expect(results).not.toEqual([]);
    expect(JSON.stringify(results)).not.toContain(token);
  });
});

describe("resetting a password", () => {
  test("signs in to the account, with its wallet", async () => {
    const { user, wallet } = await newAccount("forgot@example.com");
    const token = await requestReset("forgot@example.com");

    const response = await reset(token);

    expect(await me(cookiesFrom(response))).toEqual({
      user: { ...user, isEmailConfirmed: true },
      wallet,
    });
  });

  test("replaces the old password", async () => {
    await newAccount("replaced@example.com");
    await reset(await requestReset("replaced@example.com"));

    const responses = [
      await signIn("replaced@example.com", PASSWORD),
      await signIn("replaced@example.com", NEW_PASSWORD),
    ];

    expect(responses.map(({ status }) => status)).toEqual([401, 200]);
  });

  test("works once", async () => {
    await newAccount("once@example.com");
    const token = await requestReset("once@example.com");
    await reset(token);

    const response = await reset(token, "a third password");

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("ends the other links that were sent", async () => {
    await newAccount("several@example.com");
    const older = await requestReset("several@example.com");
    await reset(await requestReset("several@example.com"));

    const response = await reset(older, "a third password");

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("doesn't work after an hour", async () => {
    await newAccount("expired@example.com");
    const token = await requestReset("expired@example.com");
    vi.useFakeTimers({ now: Date.now() + HOUR_MS + 1000, toFake: ["Date"] });

    const response = await reset(token);

    expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
  });

  test("keeps the link when the new password is too short", async () => {
    await newAccount("short@example.com");
    const token = await requestReset("short@example.com");
    await reset(token, "short");

    expect((await reset(token)).status).toBe(200);
  });

  test("takes the account from someone who saved it with this email", async () => {
    const squatter = await newAccount("victim@example.com");

    const response = await reset(await requestReset("victim@example.com"));

    const [theirs, victims] = [
      await getMe(squatter.cookie),
      await me(cookiesFrom(response)),
    ];
    expect(theirs.status).toBe(401);
    expect(victims.user.id).toBe(squatter.user.id);
  });

  test("closes the sockets of whoever was signed in", async () => {
    const squatter = await newAccount("watched@example.com");
    const socket = await openSocket(squatter.cookie);

    await reset(await requestReset("watched@example.com"));

    expect(await socket.closed).toEqual({ code: POLICY_VIOLATION });
  });

  test("lets an owner in while guesses are blocked", async () => {
    await newAccount("blocked@example.com");
    await useUpGuesses("blocked@example.com");
    const token = await requestReset("blocked@example.com");

    await reset(token);

    const response = await signIn("blocked@example.com", NEW_PASSWORD);
    expect(response.status).toBe(200);
  });
});

describe("when the database fails during a reset", () => {
  test("nothing has changed, so the link still works", async () => {
    await newAccount("d1-down@example.com");
    const token = await requestReset("d1-down@example.com");
    vi.spyOn(console, "error").mockReturnValue();
    vi.spyOn(env.DB, "batch").mockRejectedValueOnce(new Error("D1 is down"));

    const failed = await reset(token);

    const statuses = [
      failed.status,
      (await signIn("d1-down@example.com", PASSWORD)).status,
      (await reset(token)).status,
    ];
    expect(statuses).toEqual([500, 200, 200]);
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

describe("a reset just before a write by whoever saved the account", () => {
  test("isn't undone by their password change", async () => {
    const email = "race-change@example.com";
    const squattersPassword = "the squatter's own";
    const squatter = await newAccount(email);
    const token = await requestReset(email);
    let owner = "";
    runBeforeWrite(/update "account"/i, async () => {
      owner = cookiesFrom(await reset(token));
    });

    const change = await post(
      CHANGE_PASSWORD,
      { currentPassword: PASSWORD, newPassword: squattersPassword },
      { cookie: squatter.cookie, token: null },
    );

    const statuses = {
      squatter: (await getMe(cookiesFrom(change))).status,
      squattersPassword: (await signIn(email, squattersPassword)).status,
      owner: (await getMe(owner)).status,
      ownersPassword: (await signIn(email, NEW_PASSWORD)).status,
    };
    expect(statuses).toEqual({
      squatter: 401,
      squattersPassword: 401,
      owner: 200,
      ownersPassword: 200,
    });
  });

  // The session it makes, then the check on that session.
  test.each([
    ["made", /insert into "session"/i],
    ["checked", /delete from "session"/i],
  ])("ends their sign-in, before its session is %s", async (step, sql) => {
    const email = `race-${step}@example.com`;
    await newAccount(email);
    const token = await requestReset(email);
    runBeforeWrite(sql, async () => {
      await reset(token);
    });

    const response = await signIn(email);

    expect(await answer(response)).toEqual(
      refusal(401, "INVALID_EMAIL_OR_PASSWORD"),
    );
  });
});

test("a reset can't sign its owner in to another email's account", async () => {
  const squatter = await newAccount("race-move@example.com");
  const token = await requestReset("race-move@example.com");
  runBeforeWrite(/update "account"/i, async () => {
    await correctEmail(squatter.cookie, "race-moved@example.com");
  });

  const response = await reset(token);

  expect(await answer(response)).toEqual(refusal(400, "INVALID_TOKEN"));
});

test("a reset asked for as the email changes can't confirm the new one", async () => {
  const own = "race-own@example.com";
  const { cookie, user } = await newAccount(own);
  runBeforeWrite(/insert into "verification"/i, async () => {
    await correctEmail(cookie, "race-not-mine@example.com");
  });
  await post(REQUEST_RESET, { email: own });
  const token = /#reset=([\w-]+)/.exec(emails.at(-1)?.text ?? "")?.[1] ?? null;

  await reset(token);

  expect(await storedUser(user.id)).toMatchObject({
    email: "race-not-mine@example.com",
    emailVerified: 0,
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

  test("leaves the last reset link working", async () => {
    await newAccount("last@example.com");
    for (let count = 1; count < MAX_PER_INBOX_HOUR; count += 1) {
      await post(REQUEST_RESET, { email: "last@example.com" });
    }
    const token = lastLink().get("reset");
    await post(REQUEST_RESET, { email: "last@example.com" });

    expect((await reset(token)).status).toBe(200);
  });
});

describe("an IPv6 network at its daily limit", () => {
  beforeEach(async () => {
    await askFromIp("2001:db8:1:1::1");
    await env.DB.prepare(
      `WITH RECURSIVE sends (n) AS
         (SELECT 2 UNION ALL SELECT n + 1 FROM sends WHERE n < ?1)
       INSERT INTO email_sends (inbox, ip, sent_at)
       SELECT 'player' || n || '@example.com', ip, sent_at
       FROM sends, (SELECT ip, sent_at FROM email_sends)`,
    )
      .bind(MAX_PER_IP_DAY)
      .run();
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
  const { cookie } = await newAccount("logs@example.com");
  const confirmToken = lastLink().get("confirm");
  await signIn("logs@example.com", WRONG_PASSWORD);
  await confirm(confirmToken);
  const resetToken = await requestReset("logs@example.com");
  await changePassword(cookie);
  await reset(resetToken);
  await reset(resetToken);

  const logged = JSON.stringify(logs.flatMap(({ mock }) => mock.calls));

  for (const secret of [
    PASSWORD,
    NEW_PASSWORD,
    WRONG_PASSWORD,
    confirmToken,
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

  test.each([
    `${path}/`,
    `/${path}`,
    path.replaceAll("-", "%2D"),
    path.toUpperCase(),
    `${path}?x=1`,
    `/x/..${path}`,
  ])("can't be passed through %s", async (spelling) => {
    const { cookie } = await newGuest();

    const response = await post(spelling, body, { cookie, token: null });

    expect(response.ok).toBe(false);
  });
});

describe("Better Auth's other routes", () => {
  test.each([
    ["POST", "/sign-up/email"],
    ["POST", "/sign-in/social"],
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
