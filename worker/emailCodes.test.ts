import type { PlayerWallet } from "@aceface/engine";
import { emailOTP } from "better-auth/plugins";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  CODE_ATTEMPTS,
  EMAIL_CODE_PATHS,
  TURNSTILE_EMAIL_PATHS,
  UNUSED_EMAIL_PATHS,
} from "./emailCodes.ts";
import { MAX_PER_INBOX_HOUR, MAX_PER_IP_DAY } from "./emailLimits.ts";
import {
  cookiesFrom,
  ORIGIN,
  signInAsGuest,
  stubTurnstile,
} from "./testing/guest.ts";
import { changeBalance } from "./testing/ledger.ts";

type Me = {
  user: { id: string; isAnonymous: boolean; email: string | null };
  wallet: PlayerWallet;
};
type Email = { to: string; subject: string; text: string };

const REQUEST_SIGN_IN = "/email-otp/send-verification-otp";
const SIGN_IN = "/sign-in/email-otp";
const REQUEST_ADD_EMAIL = "/email-otp/request-email-change";
const ADD_EMAIL = "/email-otp/change-email";
const WRONG_CODE = "not-it";

let emails: Array<Email>;
let requestCount = 0;

beforeEach(async () => {
  stubTurnstile(true);
  await env.DB.prepare("DELETE FROM email_sends").run();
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
  }: { cookie?: string; token?: string | null; ip?: string } = {},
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
    },
    body: JSON.stringify(body),
  });
}

async function me(cookie: string): Promise<Me> {
  const response = await exports.default.fetch(`${ORIGIN}/api/me`, {
    headers: { cookie },
  });
  return response.json<Me>();
}

/** A guest whose wallet has moved, so a reset or a merge would show. */
async function newGuest(): Promise<Me & { cookie: string }> {
  const cookie = cookiesFrom(await signInAsGuest());
  const { user } = await me(cookie);
  await changeBalance(user.id, 12_345);
  return { ...(await me(cookie)), cookie };
}

function lastCode(): string {
  const code = /\b\d{6}\b/.exec(emails.at(-1)?.text ?? "")?.[0];
  if (code === undefined) {
    throw new Error("The last email has no code");
  }
  return code;
}

async function addEmail(cookie: string, email: string): Promise<Response> {
  await post(REQUEST_ADD_EMAIL, { newEmail: email }, { cookie });
  return post(ADD_EMAIL, { newEmail: email, otp: lastCode() }, { cookie });
}

async function newAccount(email: string): Promise<Me & { cookie: string }> {
  const guest = await newGuest();
  const cookie = cookiesFrom(await addEmail(guest.cookie, email));
  return { ...(await me(cookie)), cookie };
}

function requestSignIn(email: string, cookie?: string): Promise<Response> {
  return post(REQUEST_SIGN_IN, { email, type: "sign-in" }, { cookie });
}

function guess(email: string, otp: string): Promise<Response> {
  return post(SIGN_IN, { email, otp });
}

async function guessWrong(email: string, times: number): Promise<void> {
  for (let count = 0; count < times; count += 1) {
    await guess(email, WRONG_CODE);
  }
}

/** A guest with a code for an email another player adds first. */
async function outrunGuest(newEmail: string) {
  const guest = await newGuest();
  await post(REQUEST_ADD_EMAIL, { newEmail }, { cookie: guest.cookie });
  const otp = lastCode();
  await newAccount(newEmail);
  return { cookie: guest.cookie, otp };
}

function requestFromIp(ip: string): Promise<Response> {
  return post(
    REQUEST_SIGN_IN,
    { email: "ipv6@example.com", type: "sign-in" },
    { ip },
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
    `SELECT "email", "emailVerified", "isAnonymous" FROM "user" WHERE "id" = ?1`,
  )
    .bind(userId)
    .first();
}

async function answer(response: Response) {
  return { status: response.status, body: await response.json() };
}

describe("a guest who adds an email", () => {
  test("keeps their account and wallet", async () => {
    const guest = await newGuest();

    const response = await addEmail(guest.cookie, "keeps@example.com");

    expect(await me(cookiesFrom(response))).toEqual({
      user: {
        id: guest.user.id,
        isAnonymous: false,
        email: "keeps@example.com",
      },
      wallet: guest.wallet,
    });
  });

  test("stops being a guest", async () => {
    const { user } = await newAccount("stops@example.com");

    expect(await storedUser(user.id)).toEqual({
      email: "stops@example.com",
      emailVerified: 1,
      isAnonymous: 0,
    });
  });

  test("has a wallet its ledger still sums to", async () => {
    const { user, wallet } = await newAccount("sums@example.com");

    expect(await ledgerWallet(user.id)).toEqual(wallet);
  });

  test("can type it with capitals and spaces", async () => {
    const { cookie, user } = await newGuest();
    await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "  Typed@Example.COM " },
      { cookie },
    );

    await post(
      ADD_EMAIL,
      { newEmail: "TYPED@example.com ", otp: lastCode() },
      { cookie },
    );

    expect(await storedUser(user.id)).toMatchObject({
      email: "typed@example.com",
    });
  });

  test("gets one session cookie of each name", async () => {
    const { cookie } = await newGuest();

    const response = await addEmail(cookie, "cookies@example.com");

    const names = response.headers
      .getSetCookie()
      .map((setCookie) => setCookie.split("=")[0]);
    expect(names).toEqual([...new Set(names)]);
  });

  test("can't swap it for another, even with the cookie from before", async () => {
    const guest = await newGuest();
    await addEmail(guest.cookie, "first@example.com");

    const response = await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "second@example.com" },
      { cookie: guest.cookie },
    );

    expect(await answer(response)).toMatchObject({
      status: 403,
      body: { code: "EMAIL_ALREADY_SET" },
    });
  });

  test("has to be signed in", async () => {
    const response = await post(REQUEST_ADD_EMAIL, {
      newEmail: "nobody@example.com",
    });

    expect(response.status).toBe(401);
    expect(emails).toEqual([]);
  });

  test("can't use another guest's code", async () => {
    const [asker, thief] = [await newGuest(), await newGuest()];
    await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "asker@example.com" },
      { cookie: asker.cookie },
    );

    const response = await post(
      ADD_EMAIL,
      { newEmail: "asker@example.com", otp: lastCode() },
      { cookie: thief.cookie },
    );

    expect(response.status).toBe(400);
  });
});

describe("an email that's already in use", () => {
  test("gets the same answer as a free one", async () => {
    await newAccount("taken@example.com");
    const { cookie } = await newGuest();

    const taken = await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "taken@example.com" },
      { cookie },
    );
    const free = await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "free@example.com" },
      { cookie },
    );

    expect(await answer(taken)).toEqual(await answer(free));
  });

  test("is told to sign in instead, with no code", async () => {
    await newAccount("owner@example.com");
    const { cookie } = await newGuest();

    await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "owner@example.com" },
      { cookie },
    );

    expect(emails.at(-1)).toMatchObject({
      to: "owner@example.com",
      subject: "You already have a Gambaly account",
      text: expect.not.stringMatching(/\d{6}/),
    });
  });

  describe("since a guest asked for it", () => {
    test("is refused as in use once they give the right code", async () => {
      const { cookie, otp } = await outrunGuest("outrun@example.com");

      const response = await post(
        ADD_EMAIL,
        { newEmail: "outrun@example.com", otp },
        { cookie },
      );

      expect(await answer(response)).toMatchObject({
        status: 409,
        body: { code: "EMAIL_IN_USE" },
      });
    });

    test("isn't given away by a wrong code", async () => {
      const { cookie } = await outrunGuest("secret@example.com");

      const response = await post(
        ADD_EMAIL,
        { newEmail: "secret@example.com", otp: WRONG_CODE },
        { cookie },
      );

      expect(await answer(response)).toMatchObject({
        status: 400,
        body: { code: "INVALID_OTP" },
      });
    });
  });

  test("goes to one of two guests who confirm it together", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const guests = [await newGuest(), await newGuest()];
    const claims: Array<{ cookie: string; otp: string }> = [];
    for (const { cookie } of guests) {
      await post(
        REQUEST_ADD_EMAIL,
        { newEmail: "both@example.com" },
        { cookie },
      );
      claims.push({ cookie, otp: lastCode() });
    }

    const responses = await Promise.all(
      claims.map(({ cookie, otp }) =>
        post(ADD_EMAIL, { newEmail: "both@example.com", otp }, { cookie }),
      ),
    );

    const refused = responses.find(({ ok }) => !ok);
    expect(refused && (await answer(refused))).toMatchObject({
      status: 409,
      body: { code: "EMAIL_IN_USE" },
    });
    const loser = guests[responses.findIndex(({ ok }) => !ok)];
    expect(responses.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await me(loser?.cookie ?? "")).toEqual({
      user: { id: loser?.user.id, isAnonymous: true, email: null },
      wallet: loser?.wallet,
    });
  });
});

describe("signing in with an email", () => {
  test("reaches the account from a guest's session", async () => {
    const account = await newAccount("reach@example.com");
    const guest = await newGuest();
    await requestSignIn("reach@example.com", guest.cookie);

    const response = await post(
      SIGN_IN,
      { email: "reach@example.com", otp: lastCode() },
      { cookie: guest.cookie },
    );

    expect(await me(cookiesFrom(response))).toEqual({
      user: account.user,
      wallet: account.wallet,
    });
  });

  test("leaves the guest and their wallet as they were", async () => {
    await newAccount("leaves@example.com");
    const guest = await newGuest();
    await requestSignIn("leaves@example.com", guest.cookie);

    await post(
      SIGN_IN,
      { email: "leaves@example.com", otp: lastCode() },
      { cookie: guest.cookie },
    );

    expect(await me(guest.cookie)).toEqual({
      user: guest.user,
      wallet: guest.wallet,
    });
    expect(await ledgerWallet(guest.user.id)).toEqual(guest.wallet);
  });

  test("takes the email with capitals and spaces", async () => {
    await newAccount("shouty@example.com");
    await requestSignIn(" SHOUTY@example.com");

    const response = await post(SIGN_IN, {
      email: "Shouty@Example.com ",
      otp: lastCode(),
    });

    expect(response.status).toBe(200);
  });

  test("answers the same when no account has the email", async () => {
    await newAccount("known@example.com");

    const known = await requestSignIn("known@example.com");
    const unknown = await requestSignIn("unknown@example.com");

    expect(await answer(unknown)).toEqual(await answer(known));
  });

  test("tells an email with no account so, with no code", async () => {
    await requestSignIn("stranger@example.com");

    expect(emails).toEqual([
      {
        to: "stranger@example.com",
        subject: "Signing in to Gambaly",
        text: expect.not.stringMatching(/\d{6}/),
      },
    ]);
  });

  test.each(["email-verification", "forget-password", "change-email"])(
    "sends no %s code",
    async (type) => {
      await newAccount(`${type}@example.com`);
      emails = [];

      const response = await post(REQUEST_SIGN_IN, {
        email: `${type}@example.com`,
        type,
      });

      expect(response.status).toBe(400);
      expect(emails).toEqual([]);
    },
  );
});

describe("a code", () => {
  test("isn't stored in a form a database reader could undo", async () => {
    await newAccount("hashed@example.com");
    await requestSignIn("hashed@example.com");

    const stored = await env.DB.prepare(
      `SELECT "value" FROM "verification" WHERE "identifier" LIKE '%hashed@example.com'`,
    ).first<string>("value");

    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(lastCode()),
    );
    const plainHash = btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace("=", "");
    expect(stored).not.toContain(lastCode());
    expect(stored).not.toContain(plainHash);
  });

  test("works once", async () => {
    await newAccount("once@example.com");
    await requestSignIn("once@example.com");
    await guess("once@example.com", lastCode());

    const response = await guess("once@example.com", lastCode());

    expect(response.status).toBe(400);
  });

  test("survives fewer wrong guesses than its limit", async () => {
    await newAccount("typo@example.com");
    await requestSignIn("typo@example.com");
    await guessWrong("typo@example.com", CODE_ATTEMPTS - 1);

    const response = await guess("typo@example.com", lastCode());

    expect(response.status).toBe(200);
  });

  test("dies at its limit of wrong guesses, each from its own IP", async () => {
    await newAccount("guessed@example.com");
    await requestSignIn("guessed@example.com");
    await guessWrong("guessed@example.com", CODE_ATTEMPTS);

    const response = await guess("guessed@example.com", lastCode());

    expect(response.status).toBe(400);
  });

  test("is compared with no more wrong guesses than its limit when they arrive together", async () => {
    await newAccount("parallel@example.com");
    await requestSignIn("parallel@example.com");
    const sign = vi.spyOn(crypto.subtle, "sign");

    for (let batch = 0; batch <= CODE_ATTEMPTS; batch += 1) {
      await Promise.all(
        Array.from({ length: 5 }, () =>
          guess("parallel@example.com", WRONG_CODE),
        ),
      );
    }

    // A guess is hashed only to compare it with the stored code.
    const compared = sign.mock.calls.filter(
      ([, , data]) => new TextDecoder().decode(data) === WRONG_CODE,
    );
    expect(compared).toHaveLength(CODE_ATTEMPTS);
    const response = await guess("parallel@example.com", lastCode());
    expect(response.status).toBe(400);
  });

  test("isn't used up by guesses without a Turnstile token", async () => {
    await newAccount("tokenless@example.com");
    await requestSignIn("tokenless@example.com");
    for (let count = 0; count < CODE_ATTEMPTS; count += 1) {
      const refused = await post(
        SIGN_IN,
        { email: "tokenless@example.com", otp: WRONG_CODE },
        { token: null },
      );
      expect(refused.status).toBe(400);
    }

    const response = await guess("tokenless@example.com", lastCode());

    expect(response.status).toBe(200);
  });

  test("dies at its limit when a guest is adding an email", async () => {
    const { cookie } = await newGuest();
    const newEmail = "claimed@example.com";
    await post(REQUEST_ADD_EMAIL, { newEmail }, { cookie });
    for (let count = 0; count < CODE_ATTEMPTS; count += 1) {
      await post(ADD_EMAIL, { newEmail, otp: WRONG_CODE }, { cookie });
    }

    const response = await post(
      ADD_EMAIL,
      { newEmail, otp: lastCode() },
      { cookie },
    );

    expect(response.status).toBe(400);
  });

  test("stops working once a newer one is sent", async () => {
    await newAccount("newer@example.com");
    await requestSignIn("newer@example.com");
    const older = lastCode();
    await requestSignIn("newer@example.com");

    const response = await guess("newer@example.com", older);

    expect(response.status).toBe(400);
  });

  test("fails alike when it's wrong, expired, used up or never sent", async () => {
    await newAccount("alike@example.com");
    await requestSignIn("alike@example.com");
    const wrong = await answer(await guess("alike@example.com", WRONG_CODE));
    await guessWrong("alike@example.com", CODE_ATTEMPTS - 1);
    const usedUp = await answer(await guess("alike@example.com", WRONG_CODE));
    await requestSignIn("alike@example.com");
    await env.DB.prepare(
      `UPDATE "verification" SET "expiresAt" = '2020-01-01T00:00:00.000Z'
       WHERE "identifier" LIKE '%alike@example.com'`,
    ).run();
    const expired = await answer(await guess("alike@example.com", lastCode()));

    const neverSent = await answer(
      await guess("no-account@example.com", WRONG_CODE),
    );

    expect([wrong, usedUp, expired]).toEqual([neverSent, neverSent, neverSent]);
  });
});

describe("requesting too many emails", () => {
  test("is refused", async () => {
    for (let count = 0; count < MAX_PER_INBOX_HOUR; count += 1) {
      await requestSignIn("flooded@example.com");
    }

    const response = await requestSignIn("flooded@example.com");

    expect(await answer(response)).toMatchObject({
      status: 429,
      body: { code: "TOO_MANY_EMAILS" },
    });
    expect(emails).toHaveLength(MAX_PER_INBOX_HOUR);
  });

  test("leaves the last code working", async () => {
    await newAccount("last@example.com");
    for (let count = 1; count < MAX_PER_INBOX_HOUR; count += 1) {
      await requestSignIn("last@example.com");
    }
    await requestSignIn("last@example.com");

    const response = await post(SIGN_IN, {
      email: "last@example.com",
      otp: lastCode(),
    });

    expect(response.status).toBe(200);
  });
});

describe("an IPv6 network at its daily limit", () => {
  beforeEach(async () => {
    await requestFromIp("2001:db8:1:1::1");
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
    const response = await requestFromIp("2001:db8:1:2::1");

    expect(await answer(response)).toMatchObject({
      status: 429,
      body: { code: "TOO_MANY_EMAILS" },
    });
  });

  test("doesn't stop another /48", async () => {
    const response = await requestFromIp("2001:db8:2:1::1");

    expect(response.status).toBe(200);
  });
});

describe("when the Email Service refuses an email", () => {
  let logged: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logged = vi.spyOn(console, "error").mockReturnValue();
    vi.mocked(env.EMAIL.send).mockRejectedValueOnce(
      Object.assign(new Error("Domain not available for sending"), {
        code: "E_SENDER_DOMAIN_NOT_AVAILABLE",
      }),
    );
  });

  test("the player is told", async () => {
    const { cookie } = await newGuest();

    const response = await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "unsent@example.com" },
      { cookie },
    );

    expect(await answer(response)).toMatchObject({
      status: 503,
      body: { code: "EMAIL_NOT_SENT" },
    });
  });

  test("an email with no account gets the same answer", async () => {
    const response = await requestSignIn("unsent-stranger@example.com");

    expect(await answer(response)).toMatchObject({
      status: 503,
      body: { code: "EMAIL_NOT_SENT" },
    });
  });

  test("the player can try again", async () => {
    const { cookie } = await newGuest();
    await post(
      REQUEST_ADD_EMAIL,
      { newEmail: "retried@example.com" },
      { cookie },
    );

    const response = await addEmail(cookie, "retried@example.com");

    expect(response.status).toBe(200);
  });

  test("the error is logged", async () => {
    await requestSignIn("logged@example.com");

    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }),
    );
  });

  test("a guest can still sign in and play", async () => {
    await requestSignIn("down@example.com");

    const { wallet } = await newGuest();

    expect(wallet.balanceCents).toBeGreaterThan(0);
  });
});

test.each(["not-an-email", "a@b", `${"a".repeat(250)}@example.com`, 7, null])(
  "%s isn't an email",
  async (email) => {
    const response = await post(REQUEST_SIGN_IN, { email, type: "sign-in" });

    expect(response.status).toBe(400);
    expect(emails).toEqual([]);
  },
);

describe.each(TURNSTILE_EMAIL_PATHS)("Turnstile on %s", (path) => {
  const body = {
    email: "bot@example.com",
    newEmail: "bot@example.com",
    type: "sign-in",
  };

  test("refuses a request without a token", async () => {
    const { cookie } = await newGuest();

    const response = await post(path, body, { cookie, token: null });

    expect(response.status).toBe(400);
    expect(emails).toEqual([]);
  });

  test("refuses a bad token", async () => {
    const { cookie } = await newGuest();
    stubTurnstile(false);

    const response = await post(path, body, { cookie });

    expect(response.status).toBe(403);
    expect(emails).toEqual([]);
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

    await post(spelling, body, { cookie, token: null });

    expect(emails).toEqual([]);
  });
});

describe("the plugin's other endpoints", () => {
  test.each(UNUSED_EMAIL_PATHS)("%s is off", async (path) => {
    const response = await post(path, {});

    expect(response.status).toBe(404);
  });

  test("are all accounted for", () => {
    const { endpoints } = emailOTP({ sendVerificationOTP: async () => {} });

    const paths = Object.values(endpoints)
      .map((endpoint) => endpoint.path)
      .filter((path) => path !== undefined);

    expect(paths.sort()).toEqual(
      [...EMAIL_CODE_PATHS, ...UNUSED_EMAIL_PATHS].sort(),
    );
  });
});
