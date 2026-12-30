import type { CardName } from "@aceface/engine";
import { MARKER_CENTS } from "@aceface/engine/blackjack";
import { evictDurableObject } from "cloudflare:test";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import { readNames } from "../accounts/playerNames.ts";
import { INTERNAL_ERROR } from "../playerSockets.ts";
import { createGuest, saveGuest, updateUser } from "../testing/guest.ts";
import type { Guest } from "../testing/guest.ts";
import { holdAnswer, newHold } from "../testing/holds.ts";
import type { Hold } from "../testing/holds.ts";
import { asOwner, changeBalance, refuseLedger } from "../testing/ledger.ts";
import { muteTables } from "../testing/lobbies.ts";
import { failures, logged } from "../testing/logs.ts";
import {
  AT_TABLE_WALLET,
  BET_CENTS,
  brokeAtSeat,
  db,
  dealtRound,
  EMPTY_WALLET,
  FULL_WALLET,
  idleSeatsReleased,
  isRetryWait,
  join,
  leave,
  leftUnpaid,
  NAMES_READ,
  outboxSent,
  postMarker,
  runNextAlarm,
  seated,
  setUpBlackjackTable,
  skipRetryWait,
  stored,
  wallet,
  WALLET_READ,
} from "../testing/blackjackTable.ts";
import {
  failNextQuery,
  interceptQuery,
  watchQueries,
} from "../testing/queries.ts";
import { blackjackTable } from "../testing/seats.ts";
import type { TablePlayer } from "../testing/seats.ts";

// Seats 3 and 5 get 11 and 18, and lose to the dealer's 19.
const BOTH_LOSE_SHOE: ReadonlyArray<CardName> = [
  "H5",
  "S9",
  "DT",
  "C6",
  "D9",
  "C9",
];

setUpBlackjackTable();

beforeEach(muteTables);

/** Seat 3, released while seat 5 plays on. */
async function releasedForMissedBets() {
  const three = await seated(3);
  const five = await seated(5);
  for (let missed = 0; missed < 3; missed += 1) {
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("betPlaced");
    await outboxSent();
    do {
      await runNextAlarm();
    } while ((await stored()).state.round !== null);
    await five.player.until("roundEnded");
  }
  await outboxSent();
  return { three, five };
}

/** Seat 3 has left a hand that seat 5's turn keeps in the round. */
async function leftMidHand(shoeTop?: ReadonlyArray<CardName>) {
  const { three, five } = await dealtRound(shoeTop);
  await leave(three.player, 3);
  await outboxSent();
  return { three, five };
}

describe("a player's wallet", () => {
  test("is reported to a page that connects", async () => {
    const guest = await createGuest();
    await wallet(guest);

    const player = await join(guest.cookie);

    expect(await player.nextWallet()).toMatchObject(FULL_WALLET);
  });

  test("is reported once it's at the seat", async () => {
    const { player } = await seated(3);

    expect(await player.nextWallet()).toMatchObject(AT_TABLE_WALLET);
  });

  test("is reported to all the player's tabs", async () => {
    const { guest, player } = await seated(3);
    const tab = await join(guest.cookie);
    await tab.nextWallet();

    await leave(player, 3);

    expect(await tab.nextWallet()).toMatchObject(FULL_WALLET);
  });

  test("is told to nobody else", async () => {
    const { player } = await seated(3);
    const other = await join((await createGuest()).cookie);

    await leave(player, 3);
    await player.nextWallet();
    await other.until("seatLeft");
    await other.nextNames();
    other.socket.send("ping");

    expect(await other.socket.next()).toBe("pong");
  });

  test("goes out after the seat is empty, with the money back", async () => {
    const { player } = await seated(3);
    await player.nextWallet();

    player.act(3, { type: "leave" });
    const { view } = await player.until("seatLeft");

    expect(view.you).toBeNull();
    expect(await player.nextWallet()).toMatchObject(FULL_WALLET);
  });

  test("is reported after leaving with nothing", async () => {
    const { player } = await brokeAtSeat();

    await leave(player, 3);

    expect(await player.nextWallet()).toMatchObject(EMPTY_WALLET);
  });

  test("is reported to every player an idle table releases", async () => {
    const { three, five } = await idleSeatsReleased();

    expect(await three.player.nextWallet()).toMatchObject(FULL_WALLET);
    expect(await five.player.nextWallet()).toMatchObject(FULL_WALLET);
  });

  describe("of a player who left a hand in the round", () => {
    test("waits for the hand, then is reported once", async () => {
      const { three, five } = await leftMidHand();

      await leave(five.player, 5);

      expect(await three.player.nextWallet()).toMatchObject({
        ...FULL_WALLET,
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
      expect(three.player.wallets).toHaveLength(2);
    });

    test("is reported when the hand paid nothing", async () => {
      const { three, five } = await leftMidHand(BOTH_LOSE_SHOE);

      await leave(five.player, 5);

      expect(await three.player.nextWallet()).toMatchObject({
        ...FULL_WALLET,
        balanceCents: STARTING_GRANT_CENTS - BET_CENTS,
      });
    });

    test("waits for the hand on a page that connects meanwhile", async () => {
      const { three, five } = await leftMidHand();
      three.player.socket.close();
      const back = await join(three.guest.cookie);
      await blackjackTable().reportWallet(three.guest.id);
      const beforeTheRoundEnds = back.wallets.length;

      await leave(five.player, 5);

      expect(await back.nextWallet()).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
      expect([beforeTheRoundEnds, back.wallets.length]).toEqual([0, 1]);
    });

    test("is reported on connecting when the round ended without them", async () => {
      const { three, five } = await leftMidHand();
      three.player.socket.close();
      await leave(five.player, 5);
      await outboxSent();

      const back = await join(three.guest.cookie);

      expect(await back.nextWallet()).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
    });

    test("comes after the update that ends the round", async () => {
      const { three, five } = await leftMidHand();

      five.player.act(5, { type: "leave" });
      await three.player.nextWallet();

      const [ended, last] = three.player.received
        .filter((message) => !message.includes('"kind":"names"'))
        .slice(-2);
      expect(ended).toContain('"roundEnded"');
      expect(last).toContain('"kind":"wallet"');
    });
  });

  test("is reported after a payout the table died on", async () => {
    const guest = await leftUnpaid();
    await evictDurableObject(blackjackTable());
    const back = await join(guest.cookie);

    await runNextAlarm();

    expect(await back.nextWallet()).toMatchObject(FULL_WALLET);
    expect(back.wallets).toHaveLength(1);
  });

  test("is reported after three missed bets", async () => {
    const { three } = await releasedForMissedBets();
    await three.player.nextWallet();

    expect(await three.player.nextWallet()).toMatchObject(FULL_WALLET);
  });

  test("has a marker's debt once Postgres does", async () => {
    const { guest, player } = await brokeAtSeat();

    await postMarker(guest, crypto.randomUUID());

    expect(await player.nextWallet()).toMatchObject({
      ...AT_TABLE_WALLET,
      debtCents: MARKER_CENTS,
    });
  });

  test("isn't reported empty while Postgres won't take the payout", async () => {
    const guest = await leftUnpaid();
    const back = await join(guest.cookie);
    await blackjackTable().reportWallet(guest.id);

    await runNextAlarm();

    expect(await back.nextWallet()).toMatchObject(FULL_WALLET);
    expect(back.wallets).toMatchObject([FULL_WALLET]);
  });

  test("isn't reported from a read the leave overtook", async () => {
    const { guest, player } = await seated(3);
    await player.nextWallet();
    const slow = holdAnswer(WALLET_READ);
    const early = blackjackTable().reportWallet(guest.id);
    await slow.held();

    await leave(player, 3);
    const reported = await player.nextWallet();
    slow.release();
    await early;
    player.socket.send("ping");

    expect(reported).toMatchObject(FULL_WALLET);
    expect(await player.socket.next()).toBe("pong");
  });

  test("isn't reported from a read when Postgres won't take a leave made since", async () => {
    const { guest, player } = await seated(3);
    await player.nextWallet();
    const slow = holdAnswer(WALLET_READ);
    const early = blackjackTable().reportWallet(guest.id);
    await slow.held();
    vi.spyOn(console, "error").mockReturnValue();
    await refuseLedger("TRUE");

    await leave(player, 3);
    slow.release();
    await early;

    const messages = await unreadMessages(player);
    expect(
      messages.filter((message) => message.includes('"kind":"wallet"')),
    ).toEqual([]);
  });

  test("is read again after Postgres couldn't answer", async () => {
    skipRetryWait();
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await player.nextWallet();
    failNextQuery(WALLET_READ);

    await blackjackTable().reportWallet(guest.id);

    expect(await player.nextWallet()).toMatchObject(AT_TABLE_WALLET);
    expect(logged(log)).toMatchObject([
      { log: "walletUnread", user: guest.id },
    ]);
  });
});

/** Seats 3 and 5 in a round they both win once seat 5 stands. */
async function lastTurn() {
  const { three, five } = await dealtRound();
  three.player.act(3, { type: "stand" });
  await five.player.until("turnStarted");
  return { three, five };
}

describe("a round Postgres has", () => {
  test("is in the wallet its players hear next, with the chips at the table", async () => {
    const { three, five } = await lastTurn();

    five.player.act(5, { type: "stand" });

    expect(await three.player.walletAfterRound()).toEqual({
      ...AT_TABLE_WALLET,
      netWorthCents: STARTING_GRANT_CENTS + BET_CENTS,
      peakNetWorthCents: STARTING_GRANT_CENTS + BET_CENTS,
      gameStats: {
        rounds: 1,
        wageredCents: BET_CENTS,
        netCents: BET_CENTS,
        wins: 1,
        losses: 0,
        pushes: 0,
        biggestWinCents: BET_CENTS,
      },
    });
  });

  test("has its players' wallets read on one client", async () => {
    const { three, five } = await lastTurn();
    // Ends any read their buy-ins still had on its way.
    await evictDurableObject(blackjackTable());
    const queries = watchQueries();

    five.player.act(5, { type: "stand" });
    await three.player.walletAfterRound();
    await five.player.walletAfterRound();

    expect(queries.clientsOf(WALLET_READ)).toBe(1);
  });

  test("isn't told to a player whose payout Postgres refused", async () => {
    const { three, five } = await leftMidHand();
    await five.player.until("turnStarted");
    vi.spyOn(console, "error").mockReturnValue();
    await refuseLedger("TRUE");

    five.player.act(5, { type: "stand" });
    await five.player.walletAfterRound();

    const messages = await unreadMessages(three.player);
    expect(
      messages.filter((message) => message.includes('"rounds":1')),
    ).toEqual([]);
  });
});

async function nameOf({ id }: Guest): Promise<string | undefined> {
  return (await readNames(db, [id])).get(id);
}

/** Gives a player rounds of a game, as if the triggers had counted them. */
async function countRounds(
  guest: Guest,
  game: GameName,
  rounds: number,
): Promise<void> {
  await wallet(guest);
  await asOwner(
    `INSERT INTO game_stats
       (user_id, game, rounds, wagered_cents, net_cents, wins, losses, pushes,
        biggest_win_cents)
     VALUES ('${guest.id}', '${game}', ${rounds}, 0, 0, 0, 0, 0, 0)`,
  );
}

/** The names the player's own page hears once they're in seat 3. */
async function namesOnceSeated({ cookie }: Guest) {
  const player = await join(cookie);
  await player.nextNames();
  player.sit(3);
  await player.until("seatJoined");
  return player.nextNames();
}

/** Every message the test hasn't read that was sent before now. */
async function unreadMessages({
  socket,
}: TablePlayer): Promise<ReadonlyArray<string>> {
  socket.send("ping");
  const messages = [];
  let message = await socket.next();
  while (message !== "pong") {
    messages.push(message);
    message = await socket.next();
  }
  return messages;
}

describe("the names of who's seated", () => {
  test("are none at an empty table", async () => {
    const viewer = await join((await createGuest()).cookie);

    expect(await viewer.nextNames()).toEqual([]);
  });

  test("go to a viewer who connects", async () => {
    const { guest } = await seated(3);

    const viewer = await join((await createGuest()).cookie);

    expect(await viewer.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("go to a viewer when someone sits", async () => {
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    const { guest } = await seated(3);
    await viewer.until("seatJoined");

    expect(await viewer.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("go to a viewer when someone leaves", async () => {
    const three = await seated(3);
    const five = await seated(5);
    const viewer = await join((await createGuest()).cookie);

    await leave(three.player, 3);
    await viewer.until("seatLeft");

    expect(await viewer.nextNames()).toEqual([
      { seat: 5, name: await nameOf(five.guest) },
    ]);
  });

  test("go to a viewer when someone picks a username", async () => {
    const { guest } = await seated(3);
    await saveGuest(guest, "picker@example.com");
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    await updateUser(guest, { username: "Lucky Ada" });

    expect(await viewer.nextNames()).toEqual([{ seat: 3, name: "lucky ada" }]);
  });

  test("come with a saved player's rounds of the table's game", async () => {
    const guest = await createGuest();
    await saveGuest(guest, "regular@example.com");
    await countRounds(guest, "blackjack", 12);

    expect(await namesOnceSeated(guest)).toEqual([
      { seat: 3, name: await nameOf(guest), rounds: 12 },
    ]);
  });

  test("come without a guest's rounds", async () => {
    const guest = await createGuest();
    await countRounds(guest, "blackjack", 12);

    expect(await namesOnceSeated(guest)).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("come without a saved player's rounds of another game", async () => {
    const guest = await createGuest();
    await saveGuest(guest, "roulette@example.com");
    await countRounds(guest, "roulette", 12);

    expect(await namesOnceSeated(guest)).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("are still right once the table has slept", async () => {
    const { guest, player } = await seated(3);
    await player.nextNames();
    await evictDurableObject(blackjackTable());

    await join((await createGuest()).cookie);

    expect(await player.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
  });

  test("come with no email or user id", async () => {
    const { guest, player } = await seated(3);
    await saveGuest(guest, "private@example.com");
    const viewer = await join((await createGuest()).cookie);
    await viewer.nextNames();

    await leave(player, 3);
    await viewer.until("seatLeft");
    await viewer.nextNames();

    const received = viewer.received.join("");
    expect(received).not.toContain(guest.id);
    expect(received).not.toContain("@");
  });

  test("aren't sent from a read a newer one overtook", async () => {
    const { player } = await seated(3);
    await player.nextNames();
    interceptQuery(NAMES_READ, async (read) => {
      await blackjackTable().reportNames();
      return read();
    });

    await blackjackTable().reportNames();

    const received = await unreadMessages(player);
    expect(
      received.filter((message) => message.includes('"kind":"names"')),
    ).toHaveLength(1);
  });

  test("are read again after Postgres couldn't answer", async () => {
    skipRetryWait();
    const log = vi.spyOn(console, "error").mockReturnValue();
    const { guest, player } = await seated(3);
    await player.nextNames();
    failNextQuery(NAMES_READ);

    await blackjackTable().reportNames();

    expect(await player.nextNames()).toEqual([
      { seat: 3, name: await nameOf(guest) },
    ]);
    expect(logged(log)).toMatchObject([{ log: "namesUnread" }]);
  });
});

const CROWD_SIZE = 20;

/** Viewers with a wallet each, no two alike. */
async function newCrowd(size: number): Promise<ReadonlyArray<Guest>> {
  const guests = await Promise.all(Array.from({ length: size }, createGuest));
  await Promise.all(
    guests.map(async (guest, index) => {
      await wallet(guest);
      await changeBalance(guest.id, (index + 1) * 100);
    }),
  );
  return guests;
}

/** A crowd that connects while the first of its reads waits for Postgres. */
async function crowdArrived() {
  const { guest: seatedGuest } = await seated(3);
  await evictDurableObject(blackjackTable());
  const crowd = await newCrowd(CROWD_SIZE);
  const walletRead = holdAnswer(WALLET_READ);
  const namesRead = holdAnswer(NAMES_READ);
  const queries = watchQueries();
  const viewers = await Promise.all(crowd.map(({ cookie }) => join(cookie)));
  walletRead.release();
  namesRead.release();
  return { seatedGuest, viewers, queries };
}

const FAILED_CROWD_SIZE = 5;

/** Holds the next wallet read, which fails at the release. */
function holdFailingWalletRead(): Hold {
  const hold = newHold();
  interceptQuery(WALLET_READ, async () => {
    await hold.wait();
    throw new Error("Postgres is down");
  });
  return hold;
}

/** A crowd queued behind a wallet read that fails. */
async function crowdFailed() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const crowd = await newCrowd(FAILED_CROWD_SIZE);
  const slow = holdFailingWalletRead();
  const viewers = await Promise.all(crowd.map(({ cookie }) => join(cookie)));
  await slow.held();
  skipRetryWait();
  slow.release();
  await failures(log, crowd.length);
  return { viewers };
}

/** Has the next wallet the table sends fail to go out. */
function failNextWalletSend(): void {
  const send: (this: WebSocket, message: string) => void =
    WebSocket.prototype.send;
  let hasFailed = false;
  vi.spyOn(WebSocket.prototype, "send").mockImplementation(function (
    this: WebSocket,
    message,
  ) {
    const text = String(message);
    if (!hasFailed && text.includes('"kind":"wallet"')) {
      hasFailed = true;
      throw new Error("The socket broke");
    }
    send.call(this, text);
  });
}

/** Two viewers whose wallets are read in turn, the first of which can't be sent. */
async function firstWalletUnsent() {
  vi.spyOn(console, "error").mockReturnValue();
  const [first, second] = [await createGuest(), await createGuest()];
  await wallet(first);
  await wallet(second);
  const slow = holdAnswer(WALLET_READ);
  const broken = await join(first.cookie);
  const next = await join(second.cookie);
  await slow.held();
  failNextWalletSend();
  slow.release();
  return { broken, next };
}

describe("a crowd that connects at once", () => {
  test("has its wallets read on one client", async () => {
    const { viewers, queries } = await crowdArrived();

    await Promise.all(viewers.map((viewer) => viewer.nextWallet()));

    expect(queries.clientsOf(WALLET_READ)).toBe(1);
  });

  test("has the names read on one client", async () => {
    const { viewers, queries } = await crowdArrived();

    await Promise.all(viewers.map((viewer) => viewer.nextNames()));

    expect(queries.clientsOf(NAMES_READ)).toBe(1);
  });

  test("hears each player's own wallet", async () => {
    const { viewers } = await crowdArrived();

    const heard = await Promise.all(
      viewers.map((viewer) => viewer.nextWallet()),
    );

    expect(heard).toMatchObject(
      viewers.map((_, index) => ({
        ...FULL_WALLET,
        balanceCents: STARTING_GRANT_CENTS + (index + 1) * 100,
      })),
    );
  });

  test("hears no other player's wallet", async () => {
    const { viewers } = await crowdArrived();
    await Promise.all(viewers.map((viewer) => viewer.nextWallet()));

    const unread = await Promise.all(viewers.map(unreadMessages));

    expect(
      unread.flat().filter((message) => message.includes('"kind":"wallet"')),
    ).toEqual([]);
    expect(viewers.every(({ wallets }) => wallets.length === 1)).toBe(true);
  });

  test("hears who's seated", async () => {
    const { seatedGuest, viewers } = await crowdArrived();

    const heard = await Promise.all(
      viewers.map((viewer) => viewer.nextNames()),
    );

    const names = [{ seat: 3, name: await nameOf(seatedGuest) }];
    expect(heard).toEqual(viewers.map(() => names));
  });

  test("doesn't hold up the wallet of a player who leaves", async () => {
    const { player } = await seated(3);
    await player.nextWallet();
    const [arriving] = await newCrowd(1);
    const slow = holdAnswer(WALLET_READ);
    await join(arriving?.cookie ?? "");
    await slow.held();

    await leave(player, 3);
    const reported = await player.nextWallet();
    slow.release();

    expect(reported).toMatchObject(FULL_WALLET);
  });

  test("hears its wallets when one before them can't be sent", async () => {
    const { next } = await firstWalletUnsent();

    expect(await next.nextWallet()).toMatchObject(FULL_WALLET);
  });

  test("has the socket closed that a wallet can't be sent to", async () => {
    const { broken } = await firstWalletUnsent();

    expect(await broken.socket.closed).toEqual({ code: INTERNAL_ERROR });
  });

  describe("whose first wallet read fails", () => {
    test("tries each player again after a wait of their own", async () => {
      await crowdFailed();

      const waits = vi
        .mocked(globalThis.setTimeout)
        .mock.calls.map(([, ms]) => ms)
        .filter(isRetryWait);
      expect(waits).toHaveLength(FAILED_CROWD_SIZE);
      expect(new Set(waits).size).toBe(FAILED_CROWD_SIZE);
    });

    test("isn't logged for a player who has heard their wallet since", async () => {
      const log = vi.spyOn(console, "error").mockReturnValue();
      const [first, second] = [await createGuest(), await createGuest()];
      await wallet(first);
      await wallet(second);
      const slow = holdFailingWalletRead();
      await join(first.cookie);
      const queued = await join(second.cookie);
      await slow.held();
      await blackjackTable().reportWallet(second.id);
      await queued.nextWallet();
      skipRetryWait();

      slow.release();
      await failures(log, 1);

      expect(logged(log)).toEqual([
        expect.objectContaining({ log: "walletUnread", user: first.id }),
      ]);
    });

    test("still hears every wallet", async () => {
      const { viewers } = await crowdFailed();

      const heard = await Promise.all(
        viewers.map((viewer) => viewer.nextWallet()),
      );

      expect(heard.map(({ balanceCents }) => balanceCents)).toEqual(
        viewers.map((_, index) => STARTING_GRANT_CENTS + (index + 1) * 100),
      );
    });
  });
});
