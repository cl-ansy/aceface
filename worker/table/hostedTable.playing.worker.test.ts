import type { CardName } from "@aceface/engine";
import { blackjack, DEFAULT_TABLE_RULES } from "@aceface/engine/blackjack";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { describe, expect, test, vi } from "vitest";

import { RETRY_MS } from "./retries.ts";
import { createGuest } from "../testing/guest.ts";
import { refuseRounds } from "../testing/ledger.ts";
import { logged } from "../testing/logs.ts";
import {
  alarmTime,
  BET_CENTS,
  BOTH_WIN_SHOE,
  DEAL_LANDED_MS,
  dealtRound,
  join,
  leave,
  LOSING_SHOE,
  refusal,
  runAlarm,
  seated,
  setUpBlackjackTable,
  stored,
  TURN_OVER_MS,
} from "../testing/blackjackTable.ts";
import { blackjackTable, stackTable } from "../testing/seats.ts";
import { LOBBY_BLACKJACK } from "../testing/testLobby.ts";
import { waitFor } from "../testing/waitFor.ts";

const HOLE_CARD = "CT";
const DEALT_FACE_UP = new Set(
  BOTH_WIN_SHOE.slice(0, 6).filter((card) => card !== HOLE_CARD),
);
// Seat 3 has a blackjack against the dealer's ace, with a 7 under it. Seat 5 has 18.
const EVEN_MONEY_SHOE: ReadonlyArray<CardName> = [
  "HA",
  "S9",
  "DA",
  "HK",
  "D9",
  "C7",
];

setUpBlackjackTable();

describe("playing", () => {
  test("tells only the player it refused", async () => {
    const { three, five } = await dealtRound();

    five.player.act(5, { type: "stand" });
    await five.player.next();
    three.player.act(3, { type: "stand" });

    expect(await three.player.next()).toMatchObject({ kind: "update" });
  });

  test("sends an update for an insurance answer, which has no event", async () => {
    await stackTable(EVEN_MONEY_SHOE);
    const three = await seated(3);
    const five = await seated(5);
    three.player.act(3, { type: "bet", amountCents: BET_CENTS });
    five.player.act(5, { type: "bet", amountCents: BET_CENTS });
    await five.player.until("insuranceOffered");
    vi.advanceTimersByTime(DEAL_LANDED_MS);

    five.player.act(5, { type: "insurance", take: false });

    expect(await five.player.next()).toMatchObject({
      kind: "update",
      events: [],
      view: { you: { seats: [{ seat: 5, actions: ["leave"] }] } },
    });
  });

  test("sends each snapshot and update with the table's time", async () => {
    const { player } = await seated(3);
    vi.advanceTimersByTime(1000);
    const sentAt = Date.now();
    const tab = await join((await createGuest()).cookie);

    await leave(player, 3);

    const [snapshot] = tab.received;
    expect(JSON.parse(snapshot ?? "")).toMatchObject({ sentAt });
    expect(await tab.until("seatLeft")).toMatchObject({ sentAt });
  });

  test("goes on after the table wakes", async () => {
    const { three } = await dealtRound();
    await evictDurableObject(blackjackTable());

    three.player.act(3, { type: "stand" });

    expect((await three.player.until("handStood")).view.round).not.toBeNull();
  });

  test("has stored every change it has sent", async () => {
    const { player } = await seated(3);

    player.act(3, { type: "bet", amountCents: BET_CENTS });

    const { view } = await player.next().then((message) => {
      if (message.kind !== "update") {
        throw new Error(`Expected an update, not a ${message.kind}`);
      }
      return message;
    });
    expect((await stored()).state.seq).toBe(view.seq);
  });

  test("never sends a card before it's dealt face up", async () => {
    const spectator = await join((await createGuest()).cookie);
    const { three, five } = await dealtRound();
    three.player.act(3, { type: "stand" });
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    const everyone = [spectator, three.player, five.player];
    await Promise.all(everyone.map((player) => player.until("roundEnded")));

    // One deck, so a card's name can't stand for another copy of it.
    for (const { received } of everyone) {
      const reveal = received.findIndex((message) =>
        message.includes('"type":"holeCardRevealed"'),
      );
      const beforeReveal = received.slice(0, reveal);
      expect(cardsIn(beforeReveal)).toEqual(DEALT_FACE_UP);
      expect(cardsIn(received)).toEqual(new Set(BOTH_WIN_SHOE));
    }
  });

  test("sends whoever connects mid-round only the cards that are face up", async () => {
    const { three } = await dealtRound();

    const newcomer = await join((await createGuest()).cookie);
    const playersOwn = await join(three.guest.cookie);

    for (const { received } of [newcomer, playersOwn]) {
      const [snapshot = ""] = received;
      expect(JSON.parse(snapshot)).toMatchObject({
        kind: "snapshot",
        view: { round: { dealer: ["D6", "hidden"], holeCardRevealed: false } },
      });
      expect(cardsIn([snapshot])).toEqual(DEALT_FACE_UP);
    }
  });
});

/** Seat 5 is taken while a viewer has a view that throws. The newest socket is told first, so the viewer connects after seat 3. */
async function failedUpdate() {
  const log = vi.spyOn(console, "error").mockReturnValue();
  const { player } = await seated(3);
  const guest = await createGuest();
  const viewer = await join(guest.cookie);
  // Workerd holds a close event back for ten seconds from a client that has sent nothing.
  // https://github.com/cloudflare/workerd/issues/7566
  viewer.socket.send("ping");
  const other = await join((await createGuest()).cookie);
  const viewFor = blackjack.viewFor;
  vi.spyOn(blackjack, "viewFor").mockImplementation((state, seats) => {
    if (seats.length === 0) {
      throw new Error("The view broke");
    }
    return viewFor(state, seats);
  });
  other.sit(5);
  return { log, guest, viewer, player };
}

describe("an update one socket can't be sent", () => {
  test("still reaches the players", async () => {
    const { player } = await failedUpdate();

    const { view } = await player.until("seatJoined");

    expect(view.seats[5]).toBeDefined();
  });

  test("is followed by the names", async () => {
    const { player } = await failedUpdate();
    await player.until("seatJoined");

    const names = await player.nextNames();

    expect(names.map(({ seat }) => seat)).toEqual([3, 5]);
  });

  test("closes that socket", async () => {
    const { viewer } = await failedUpdate();

    expect(await viewer.socket.closed).toEqual({ code: 1011 });
  });

  test("is logged with whose it was", async () => {
    const { log, guest, player } = await failedUpdate();

    await player.until("seatJoined");

    // The lobby is told from the same view, and has a line of its own.
    const unsent = logged(log).filter((line) => line.log !== "lobbyUntold");
    expect(unsent).toEqual([
      {
        log: "updateUnsent",
        table: LOBBY_BLACKJACK,
        user: guest.id,
        error: expect.stringContaining("The view broke"),
      },
    ]);
  });
});

/** Seat 3 alone in a round, to act once the deal has landed. */
async function dealtAlone(shoeTop: ReadonlyArray<CardName>) {
  await stackTable(shoeTop);
  const { guest, player } = await seated(3);
  player.act(3, { type: "bet", amountCents: BET_CENTS });
  await player.until("turnStarted");
  vi.advanceTimersByTime(DEAL_LANDED_MS);
  return { guest, player };
}

async function cardsInHands(): Promise<ReadonlyArray<number>> {
  const { round } = (await stored()).state;
  return round?.hands.map(({ cards }) => cards.length) ?? [];
}

describe("an action that arrives late", () => {
  test("doesn't hit again from the socket a player lost", async () => {
    const { guest, player: lost } = await dealtAlone(LOSING_SHOE);
    const back = await join(guest.cookie);
    back.act(3, { type: "hit" });
    await back.until("turnStarted");

    lost.act(3, { type: "hit" });

    expect(await refusal(lost)).toBe("tooLate");
    expect(await cardsInHands()).toEqual([3]);
  });

  test("doesn't leave a seat taken since", async () => {
    const { guest, player } = await seated(3);
    const lost = await join(guest.cookie);
    await leave(player, 3);
    player.sit(3);
    await player.until("seatJoined");

    lost.act(3, { type: "leave" });

    expect(await refusal(lost)).toBe("tooLate");
    expect((await stored()).state.seats[3]).toBeDefined();
  });
});

describe("a message from a view the table hasn't reached", () => {
  test("is ignored as invalid", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);
    const before = await stored();

    player.act(3, { type: "leave" }, player.seq() + 1);

    await waitFor(() => {
      expect(logged(log)).toContainEqual({
        log: "invalidMessage",
        table: LOBBY_BLACKJACK,
        user: guest.id,
      });
    });
    expect(await stored()).toEqual(before);
  });
});

function cardsIn(messages: ReadonlyArray<string>): Set<string> {
  return new Set(
    messages
      .flatMap((message) => [...message.matchAll(/"([HSCD][2-9TJQKA])"/g)])
      .map(([, card]) => card ?? ""),
  );
}

describe("a table stored with other time limits", () => {
  const OLD_LIMITS = {
    bettingWindowMs: 15_000,
    insuranceWindowMs: 10_000,
    turnTimeoutMs: 20_000,
  };

  async function restartWithOldLimits(): Promise<void> {
    await runInDurableObject(blackjackTable(), (_, { storage }) => {
      storage.sql.exec(
        `UPDATE table_record
         SET state = json_patch(state, json_object('rules', json(?)))`,
        JSON.stringify(OLD_LIMITS),
      );
    });
    await evictDurableObject(blackjackTable());
  }

  test("plays by its config's limits and its own other rules", async () => {
    const { state } = await stored();
    await restartWithOldLimits();

    const { player } = await seated(3);
    player.act(3, { type: "bet", amountCents: BET_CENTS });
    const { view } = await player.until("turnStarted");

    const { bettingWindowMs, insuranceWindowMs, turnTimeoutMs } =
      DEFAULT_TABLE_RULES;
    expect(state.rules.deckCount).not.toBe(DEFAULT_TABLE_RULES.deckCount);
    expect(view.rules).toEqual({
      ...state.rules,
      bettingWindowMs,
      insuranceWindowMs,
      turnTimeoutMs,
    });
  });

  test("keeps a deadline already set", async () => {
    await dealtRound();
    const { state } = await stored();
    await restartWithOldLimits();

    await join((await createGuest()).cookie);

    expect((await stored()).state.nextDeadline).toEqual(state.nextDeadline);
    expect(await alarmTime()).toBe(state.nextDeadline?.at);
  });
});

describe("the table's alarm", () => {
  test("stands a turn that runs out", async () => {
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);

    await runAlarm();

    const { events } = await three.player.until("handStood");
    expect(events).toContainEqual(
      expect.objectContaining({ type: "handStood", seat: 3 }),
    );
  });

  test("changes nothing before the deadline", async () => {
    await dealtRound();
    const before = await stored();

    await runAlarm();

    expect(await stored()).toEqual(before);
    expect(await alarmTime()).toBe(before.state.nextDeadline?.at);
  });

  test("comes back after it fails", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const { three } = await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce(() => {
      throw new Error("The timer broke");
    });

    await runAlarm();
    expect(await alarmTime()).toBe(Date.now() + RETRY_MS);
    await runAlarm();

    expect(await three.player.until("handStood")).toBeDefined();
  });

  test("waits when its timer changes nothing", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue();
    await dealtRound();
    vi.advanceTimersByTime(TURN_OVER_MS);
    vi.spyOn(blackjack, "applyIntent").mockImplementationOnce((state) => ({
      kind: "applied",
      state: { ...state },
      events: [],
    }));

    await runAlarm();

    expect(await alarmTime()).toBe(Date.now() + RETRY_MS);
    expect(logged(log)).toMatchObject([{ log: "timerFailed" }]);
  });
});

describe("the table's logs", () => {
  test("trace an action to its events", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);

    player.act(3, { type: "bet", amountCents: BET_CENTS });

    const { events } = await player.until("betPlaced");
    expect(logged(log)).toContainEqual({
      log: "applied",
      table: LOBBY_BLACKJACK,
      user: guest.id,
      seat: 3,
      action: "bet",
      events: events.map(({ type }) => type),
      firstSeq: events.at(0)?.seq,
      lastSeq: events.at(-1)?.seq,
    });
  });

  test("say why an action was refused", async () => {
    const log = vi.spyOn(console, "info").mockReturnValue();
    const { guest, player } = await seated(3);

    player.act(3, { type: "hit" });

    expect(await player.next()).toMatchObject({ kind: "rejected" });
    expect(logged(log)).toContainEqual({
      log: "rejected",
      table: LOBBY_BLACKJACK,
      user: guest.id,
      seat: 3,
      action: "hit",
      reason: "wrongPhase",
    });
  });

  test("have a timer that ran out", async () => {
    await dealtRound();
    const log = vi.spyOn(console, "info").mockReturnValue();
    vi.advanceTimersByTime(TURN_OVER_MS);

    await runAlarm();

    expect(logged(log)).toContainEqual(
      expect.objectContaining({
        log: "applied",
        user: null,
        action: "timerExpired",
        events: expect.arrayContaining(["handStood"]),
      }),
    );
  });

  test("never have a card, even when the round can't be stored", async () => {
    const logs = [
      vi.spyOn(console, "info").mockReturnValue(),
      vi.spyOn(console, "error").mockReturnValue(),
    ];
    const { three, five } = await dealtRound();
    three.player.act(3, { type: "stand" });
    await refuseRounds();
    await five.player.until("turnStarted");
    five.player.act(5, { type: "stand" });
    await five.player.until("roundEnded");
    await waitFor(() => {
      expect(logs.flatMap(logged)).toContainEqual(
        expect.objectContaining({ log: "outboxEntryFailed", kind: "round" }),
      );
    });

    const lines = JSON.stringify(logs.flatMap(({ mock }) => mock.calls));
    expect(lines).toContain("holeCardRevealed");
    expect(lines).not.toMatch(/\b[HSCD][2-9TJQKA]\b/);
  });
});
