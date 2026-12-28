import type { CardName, PlayerWallet } from "@aceface/engine";
import { MARKER_CENTS } from "@aceface/engine/blackjack";
import type { SeatNumber } from "@aceface/engine/blackjack";
import { env, exports } from "cloudflare:workers";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { payoutEntry, seatMarkerEntry } from "./ledgerEntries.ts";
import {
  buyIn,
  declareBankruptcy,
  openWallet,
  recordEntries,
  refundBuyIn,
  SAVED_BALANCE_CENTS,
} from "./money.ts";
import type { LedgerSitting } from "./money.ts";
import { requestPool } from "./postgres.ts";
import {
  cookiesFrom,
  createGuest,
  ORIGIN,
  stubTurnstile,
} from "./testing/guest.ts";
import type { Guest } from "./testing/guest.ts";
import { changeBalance } from "./testing/ledger.ts";
import { joinTable, stackTable } from "./testing/seats.ts";
import type { TablePlayer } from "./testing/seats.ts";
import {
  endClients,
  holdWallet,
  raceRequests,
} from "./testing/postgresRaces.ts";

const LOW_CENTS = 5000;
const RICH_CENTS = SAVED_BALANCE_CENTS + 5000;
/** Longer than any deal takes to land, and shorter than a turn. */
const DEAL_LANDED_MS = 10_000;
// Seats 3 and 5 get 20 and 18. The dealer shows 6 with a 10 under it and busts on the 9.
const BOTH_WIN_SHOE: ReadonlyArray<CardName> = [
  "ST",
  "S9",
  "D6",
  "HT",
  "D9",
  "CT",
  "C9",
];
const db = requestPool();

let lastEmail = "";
let requestCount = 0;
let players: Array<TablePlayer> = [];

afterAll(() => db.end());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
  stubTurnstile(true);
  await db.query("DELETE FROM email_sends");
  await stackTable(BOTH_WIN_SHOE);
  vi.spyOn(env.EMAIL, "send").mockImplementation(async (message) => {
    lastEmail = "text" in message ? (message.text ?? "") : "";
    return { messageId: "sent" };
  });
});

afterEach(async () => {
  for (const { socket } of players) {
    socket.close();
  }
  players = [];
  await endClients();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function post(path: string, body: unknown, cookie = ""): Promise<Response> {
  requestCount += 1;
  return exports.default.fetch(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: {
      origin: ORIGIN,
      cookie,
      "content-type": "application/json",
      "cf-connecting-ip": `10.1.0.${requestCount}`,
      "x-captcha-response": "token",
    },
    body: JSON.stringify(body),
  });
}

/** Asks for a link to an email no other test has, and gives its token. */
async function link(path: string, email: string, cookie = ""): Promise<string> {
  await post(path, { email }, cookie);
  const token = /#(?:save|reset)=([\w-]+)&/.exec(lastEmail)?.[1];
  if (token === undefined) {
    throw new Error("The last email has no link");
  }
  return token;
}

function setPassword(token: string): Promise<Response> {
  return post("/set-password", { token, newPassword: "battery staple" });
}

function newEmail(): string {
  return `${crypto.randomUUID()}@example.com`;
}

/** Saves a guest, who goes on with the cookie it gives. */
async function save(guest: Guest, email = newEmail()): Promise<string> {
  const response = await setPassword(
    await link("/request-save", email, guest.cookie),
  );
  expect(response.status).toBe(200);
  return cookiesFrom(response);
}

async function owe(userId: string): Promise<void> {
  await recordEntries(db, [
    seatMarkerEntry(sittingOf(userId), crypto.randomUUID()),
  ]);
}

async function setBalance(userId: string, cents: number): Promise<void> {
  const { balanceCents } = await openWallet(db, userId);
  await changeBalance(userId, cents - balanceCents);
}

async function guestWith({
  balanceCents,
  isInDebt = false,
}: {
  balanceCents: number;
  isInDebt?: boolean;
}): Promise<Guest> {
  const guest = await createGuest();
  await setBalance(guest.id, balanceCents);
  if (isInDebt) {
    await owe(guest.id);
  }
  return guest;
}

function walletOf(userId: string): Promise<PlayerWallet> {
  return openWallet(db, userId);
}

/** What saving has given the player, in order. */
async function grantsOf(userId: string): Promise<ReadonlyArray<string>> {
  const { rows } = await db.query<{ ref: string }>(
    `SELECT ref FROM ledger
     WHERE user_id = $1 AND kind = 'grant' AND ref LIKE 'save-%'
     ORDER BY id`,
    [userId],
  );
  return rows.map(({ ref }) => ref);
}

function wallet(
  balanceCents: number,
  debtCents = 0,
  tableId: string | null = null,
): PlayerWallet {
  return { balanceCents, debtCents, isBankruptToday: false, tableId };
}

async function join(cookie: string): Promise<TablePlayer> {
  const player = await joinTable(cookie);
  players.push(player);
  return player;
}

async function sit(guest: Guest, seat: SeatNumber): Promise<TablePlayer> {
  const player = await join(guest.cookie);
  player.sit(seat);
  await player.until("seatJoined");
  return player;
}

function sittingOf(userId: string): LedgerSitting {
  return { userId, tableId: "main", ref: crypto.randomUUID() };
}

describe("saving an account with no seat", () => {
  test.each([
    ["in debt and low", LOW_CENTS, true, SAVED_BALANCE_CENTS],
    ["in debt and rich", RICH_CENTS, true, RICH_CENTS],
    ["with no debt and low", LOW_CENTS, false, SAVED_BALANCE_CENTS],
    ["with no debt and rich", RICH_CENTS, false, RICH_CENTS],
  ])(
    "leaves a player %s with no debt and enough",
    async (_name, balanceCents, isInDebt, expectedCents) => {
      const guest = await guestWith({ balanceCents, isInDebt });

      await save(guest);

      expect(await walletOf(guest.id)).toEqual(wallet(expectedCents));
    },
  );

  test("is worth the same after a bankruptcy that day", async () => {
    const guest = await guestWith({ balanceCents: 0, isInDebt: true });
    await declareBankruptcy(db, guest.id, new Date());
    await setBalance(guest.id, LOW_CENTS);
    await owe(guest.id);

    await save(guest);

    expect(await walletOf(guest.id)).toEqual({
      ...wallet(SAVED_BALANCE_CENTS),
      isBankruptToday: true,
    });
  });

  test("pays once for two links used at once", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS, isInDebt: true });
    const first = await link("/request-save", newEmail(), guest.cookie);
    const second = await link("/request-save", newEmail(), guest.cookie);

    const responses = await raceRequests(holdWallet(guest.id), [
      () => setPassword(first),
      () => setPassword(second),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 400]);
    expect(await grantsOf(guest.id)).toEqual(["save-debt", "save-top-up"]);
  });

  test("pays nothing when the link is gone by then", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS, isInDebt: true });
    const token = await link("/request-save", newEmail(), guest.cookie);

    await raceRequests(
      async (holder) => {
        await holdWallet(guest.id)(holder);
        await holder.query(`DELETE FROM "verification"`);
      },
      [() => setPassword(token)],
    );

    expect(await walletOf(guest.id)).toEqual(wallet(LOW_CENTS, MARKER_CENTS));
  });

  test("tells the page its new wallet as it connects again", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS, isInDebt: true });
    const before = await join(guest.cookie);

    const cookie = await save(guest);

    await before.socket.closed;
    const after = await join(cookie);
    expect(await after.nextWallet()).toEqual(wallet(SAVED_BALANCE_CENTS));
  });
});

test("a reset pays nothing", async () => {
  const guest = await createGuest();
  const email = newEmail();
  await save(guest, email);
  await setBalance(guest.id, LOW_CENTS);
  await owe(guest.id);

  await setPassword(await link("/request-password-reset", email));

  expect(await walletOf(guest.id)).toEqual(wallet(LOW_CENTS, MARKER_CENTS));
});

describe("saving an account from a seat", () => {
  test("clears the debt and leaves the top-up for later", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS, isInDebt: true });
    await sit(guest, 3);

    const player = await join(await save(guest));

    expect(await player.nextWallet()).toEqual(wallet(0, 0, "main"));
  });

  test.each([
    ["little", LOW_CENTS, SAVED_BALANCE_CENTS],
    ["a lot", RICH_CENTS, RICH_CENTS],
  ])(
    "brings a player who leaves with %s up to enough",
    async (_name, balanceCents, expectedCents) => {
      const guest = await guestWith({ balanceCents, isInDebt: true });
      await sit(guest, 3);
      const player = await join(await save(guest));
      await player.nextWallet();

      player.act(3, { type: "leave" });

      expect(await player.nextWallet()).toEqual(wallet(expectedCents));
    },
  );

  test("waits for a hand still in play", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS, isInDebt: true });
    const three = await sit(guest, 3);
    const five = await sit(await createGuest(), 5);
    three.act(3, { type: "bet", amountCents: LOW_CENTS });
    five.act(5, { type: "bet", amountCents: LOW_CENTS });
    await five.until("turnStarted");
    vi.advanceTimersByTime(DEAL_LANDED_MS);
    const player = await join(await save(guest));
    await player.nextWallet();

    player.act(3, { type: "leave" });

    await five.until("turnStarted");
    const midRound = await walletOf(guest.id);
    five.act(5, { type: "stand" });
    const settled = await player.nextWallet();
    expect(midRound).toEqual(wallet(0, 0, "main"));
    expect(settled).toEqual(wallet(SAVED_BALANCE_CENTS));
  });
});

/** A saved player whose money is all at a table. */
async function savedAtTable(balanceCents: number) {
  const guest = await guestWith({ balanceCents });
  const sitting = sittingOf(guest.id);
  await buyIn(db, sitting);
  await save(guest);
  return { userId: guest.id, sitting };
}

describe("a saved player's sitting that ends in Postgres", () => {
  test("isn't topped up by an earlier payment", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);

    await recordEntries(db, [payoutEntry(sitting, "earlyCashOut", LOW_CENTS)]);

    expect(await walletOf(userId)).toEqual(wallet(LOW_CENTS, 0, "main"));
  });

  test("is topped up once for a cash-out that lands twice", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);
    const cashOut = payoutEntry(sitting, "cashOut", LOW_CENTS);
    await recordEntries(db, [cashOut]);
    await setBalance(userId, 0);

    await recordEntries(db, [cashOut]);

    expect(await walletOf(userId)).toEqual(wallet(0));
  });

  test("is topped up once for a cash-out sent twice at the same time", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);
    const cashOut = payoutEntry(sitting, "cashOut", LOW_CENTS);

    await Promise.all([
      recordEntries(db, [cashOut]),
      recordEntries(db, [cashOut]),
    ]);

    expect(await walletOf(userId)).toEqual(wallet(SAVED_BALANCE_CENTS));
  });

  test("isn't topped up again after a rich one", async () => {
    const { userId, sitting } = await savedAtTable(RICH_CENTS);
    await recordEntries(db, [payoutEntry(sitting, "cashOut", RICH_CENTS)]);
    await setBalance(userId, LOW_CENTS);
    const next = sittingOf(userId);
    await buyIn(db, next);

    await recordEntries(db, [payoutEntry(next, "cashOut", LOW_CENTS)]);

    expect(await walletOf(userId)).toEqual(wallet(LOW_CENTS));
  });

  test("is topped up after a refund too", async () => {
    const { userId, sitting } = await savedAtTable(LOW_CENTS);

    await refundBuyIn(db, sitting);

    expect(await walletOf(userId)).toEqual(wallet(SAVED_BALANCE_CENTS));
  });

  test("isn't topped up while they're still a guest", async () => {
    const guest = await guestWith({ balanceCents: LOW_CENTS });
    const sitting = sittingOf(guest.id);
    await buyIn(db, sitting);

    await recordEntries(db, [payoutEntry(sitting, "cashOut", LOW_CENTS)]);

    expect(await walletOf(guest.id)).toEqual(wallet(LOW_CENTS));
  });
});
