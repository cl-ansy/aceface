import type { Mock } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GameStats } from "@aceface/engine";
import type {
  PlayerAction,
  Hand,
  SeatNumber,
  ServerMessage,
  TableView,
} from "@aceface/engine/blackjack";
import { HIDDEN_CARD, MARKER_CENTS } from "@aceface/engine/blackjack";

import { LOCAL_SEAT, localBlackjack } from "@/connection/blackjack";
import type { TableConnection } from "@/connection/blackjack";
import { createLocalTable, NO_GAME_STATS } from "@/connection/LocalTable";
import type { Wallet } from "@/connection/TableConnection";
import { MAIN_TABLE } from "@/connection/tablePath";
import { stackedBlackjack } from "@/connection/testing/stackedBlackjack";

import { STARTING_GRANT_CENTS } from "../../apiContract.ts";

// The same loss again: 5 and 6 against a dealer 9 with 7 in the hole, who draws 2.
const SECOND_LOSS: Hand = ["C5", "D9", "S6", "H7", "C2"];
// Seat 3 gets 5 and 6 against a dealer 9 with 7 in the hole. A hit draws 2.
const SHOE_TOP: Hand = ["H5", "S9", "D6", "C7", "H2"];
const BET_CENTS = 1000;
const ONE_CREDIT_CENTS = 100;
const OTHER_SEAT = 5;
const DAY_MS = 86_400_000;
const NOON = Date.UTC(2026, 11, 22, 12);
const REPAYMENT_KEY = "5e0c1f0a-8f0e-4b52-9d0f-6f3f0c8f2a11";
const MARKER_KEY = "0b7d3c52-1f64-4e0e-8a35-9c1d2e7f4b60";
// The first shuffle emits shoeShuffled, then the local join emits seatJoined.
const SEQ_AFTER_JOIN = 2;

type Listener = Mock<(message: ServerMessage) => void>;

type OpenTable = {
  readonly table: TableConnection;
  readonly listener: Listener;
};

const flushMicrotasks = () => Promise.resolve();

/** Longer than any deal to one seat takes to land. */
const DEAL_LANDED_MS = 10_000;

/** Waits out an action's delivery, then the deal it may have started. */
async function flushDeal(): Promise<void> {
  await flushMicrotasks();
  vi.advanceTimersByTime(DEAL_LANDED_MS);
}

async function subscribed(table: TableConnection): Promise<OpenTable> {
  const listener: Listener = vi.fn();
  table.subscribe(listener);
  await flushMicrotasks();
  return { table, listener };
}

function openTable(): Promise<OpenTable> {
  return subscribed(createLocalTable(stackedBlackjack(SHOE_TOP)));
}

async function betAndDeal(table: TableConnection): Promise<void> {
  table.send(LOCAL_SEAT, { type: "bet", amountCents: BET_CENTS });
  await flushMicrotasks();
}

/** Bets, then sends each action, waiting out its delivery. */
async function playRound(
  table: TableConnection,
  actions: ReadonlyArray<PlayerAction>,
): Promise<void> {
  const bet: PlayerAction = { type: "bet", amountCents: BET_CENTS };
  for (const action of [bet, ...actions]) {
    table.send(LOCAL_SEAT, action);
    await flushDeal();
  }
}

function lastEventTypes(listener: Listener): Array<string> {
  const message = lastMessage(listener);
  return message?.kind === "update"
    ? message.events.map(({ type }) => type)
    : [];
}

function eventTypes(listener: Listener): Array<string> {
  return listener.mock.calls.flatMap(([message]) =>
    message.kind === "update" ? message.events.map(({ type }) => type) : [],
  );
}

/** Loses the whole starting balance on one hand: 5 and 6 stand against 9, 7 and 2. */
async function goBroke(): Promise<OpenTable> {
  const opened = await openTable();
  await loseAll(opened.table, STARTING_GRANT_CENTS);
  return opened;
}

async function loseAll(
  table: TableConnection,
  balanceCents: number,
): Promise<void> {
  for (const action of [
    { type: "bet", amountCents: balanceCents },
    { type: "stand" },
  ] as const) {
    table.send(LOCAL_SEAT, action);
    await flushDeal();
  }
}

/** Loses the starting balance, then a marker's credits too. */
async function goBrokeInDebt(
  laterCards: Hand = [],
  markerKey: string = crypto.randomUUID(),
): Promise<OpenTable> {
  const opened = await subscribed(
    createLocalTable(
      stackedBlackjack([...SHOE_TOP, ...SECOND_LOSS, ...laterCards]),
    ),
  );
  await loseAll(opened.table, STARTING_GRANT_CENTS);
  await opened.table.takeMarker(markerKey);
  await loseAll(opened.table, MARKER_CENTS);
  return opened;
}

/** Goes bankrupt, then loses the new credits and another marker's, and leaves. */
async function goBrokeAfterBankruptcy(): Promise<TableConnection> {
  const { table } = await goBrokeInDebt([...SECOND_LOSS, ...SECOND_LOSS]);
  await leave(table);
  await table.declareBankruptcy();
  await sit(table, LOCAL_SEAT);
  await loseAll(table, STARTING_GRANT_CENTS);
  await table.takeMarker(crypto.randomUUID());
  await loseAll(table, MARKER_CENTS);
  await leave(table);
  return table;
}

async function walletOf(table: TableConnection): Promise<Wallet | undefined> {
  const wallet = vi.fn<(wallet: Wallet) => void>();
  table.subscribeWallet(wallet);
  await flushMicrotasks();
  return wallet.mock.lastCall?.[0];
}

/** How often the wallet was told by the time `ask` returned, and by its answer. */
async function walletCallsAround(
  table: TableConnection,
  ask: () => Promise<boolean>,
): Promise<[atReturn: number, atAnswer: number]> {
  const wallet = vi.fn<(wallet: Wallet) => void>();
  table.subscribeWallet(wallet);
  await flushMicrotasks();
  wallet.mockClear();
  const answer = ask();
  const atReturn = wallet.mock.calls.length;
  await answer;
  return [atReturn, wallet.mock.calls.length];
}

/** Runs `act` and gives back the microtask it queued, for a test to run itself. */
function queuedBy(act: () => void): () => void {
  const queue = vi
    .spyOn(globalThis, "queueMicrotask")
    .mockImplementation(() => undefined);
  act();
  const queued = queue.mock.lastCall?.[0];
  queue.mockRestore();
  if (queued === undefined) {
    throw new Error("No microtask was queued");
  }
  return queued;
}

function lastMessage(listener: Listener): ServerMessage | undefined {
  return listener.mock.lastCall?.[0];
}

function lastView(listener: Listener): TableView | undefined {
  const message = lastMessage(listener);
  return message?.kind === "rejected" ? undefined : message?.view;
}

async function leave(table: TableConnection): Promise<void> {
  table.send(LOCAL_SEAT, { type: "leave" });
  await flushMicrotasks();
}

/** A player with no seat who owes one marker and has it in their wallet. */
async function inDebt(): Promise<OpenTable> {
  const opened = await goBroke();
  await leave(opened.table);
  await opened.table.takeMarker(crypto.randomUUID());
  return opened;
}

async function sit(table: TableConnection, seat: SeatNumber): Promise<void> {
  table.sit(seat);
  await flushMicrotasks();
}

type MidRoundLeave = {
  readonly at: string;
  /** Seat, dealer up, seat, dealer hole, then draws. */
  readonly shoeTop: Hand;
  /** After the bet, before leaving. */
  readonly actions: ReadonlyArray<PlayerAction>;
  /** What the round comes to, played out with every hand standing. */
  readonly netCents: number;
};

const MID_ROUND_LEAVES: ReadonlyArray<MidRoundLeave> = [
  {
    at: "a turn that goes on to lose",
    shoeTop: ["H5", "S9", "D6", "C7", "H2"],
    actions: [],
    netCents: -BET_CENTS,
  },
  {
    at: "a turn that goes on to win",
    shoeTop: ["ST", "D6", "HT", "CT", "C9"],
    actions: [],
    netCents: BET_CENTS,
  },
  {
    at: "a turn that goes on to push",
    shoeTop: ["ST", "DT", "HT", "CT"],
    actions: [],
    netCents: 0,
  },
  {
    at: "a turn after a hit",
    shoeTop: ["H5", "D6", "D6", "CT", "H4", "C9"],
    actions: [{ type: "hit" }],
    netCents: BET_CENTS,
  },
  {
    at: "the first of two split hands",
    shoeTop: ["S8", "D6", "H8", "CT", "D3", "C2", "H9"],
    actions: [{ type: "split" }],
    netCents: 2 * BET_CENTS,
  },
  {
    at: "the second split hand, the first one doubled",
    shoeTop: ["S8", "D6", "H8", "CT", "D3", "HT", "C2", "H9"],
    actions: [{ type: "split" }, { type: "double" }],
    netCents: 3 * BET_CENTS,
  },
  {
    at: "an open insurance offer",
    shoeTop: ["ST", "DA", "H7", "C9"],
    actions: [],
    netCents: -BET_CENTS,
  },
  {
    at: "an open insurance offer the dealer's blackjack would have paid",
    shoeTop: ["ST", "DA", "H7", "CK"],
    actions: [],
    netCents: -BET_CENTS,
  },
  {
    at: "a turn with insurance taken",
    shoeTop: ["ST", "DA", "H9", "C7"],
    actions: [{ type: "insurance", take: true }],
    netCents: BET_CENTS - BET_CENTS / 2,
  },
  {
    at: "an open even money offer",
    shoeTop: ["SA", "DA", "HK", "C7"],
    actions: [],
    netCents: 1.5 * BET_CENTS,
  },
];

/** Plays to the point of leaving, then leaves. */
async function leaveMidRound({
  shoeTop,
  actions,
}: MidRoundLeave): Promise<OpenTable> {
  const opened = await subscribed(createLocalTable(stackedBlackjack(shoeTop)));
  await playRound(opened.table, actions);
  if (lastView(opened.listener)?.round === null) {
    throw new Error("The round ended before the player left");
  }
  await leave(opened.table);
  return opened;
}

describe("createLocalTable", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("seats the local player with the starting balance", async () => {
    const { listener } = await openTable();

    expect(lastView(listener)?.seats[LOCAL_SEAT]?.balanceCents).toBe(
      STARTING_GRANT_CENTS,
    );
  });

  it("starts the snapshot at the table's seq after the join", async () => {
    const { listener } = await openTable();

    expect(lastView(listener)?.seq).toBe(SEQ_AFTER_JOIN);
  });

  it("gives an update the seq of its last event", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    const message = lastMessage(listener);
    const lastEvent =
      message?.kind === "update" ? message.events.at(-1) : undefined;
    expect(lastView(listener)?.seq).toBe(lastEvent?.seq);
  });

  it("deals as soon as the only player bets", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    expect(lastView(listener)?.phase).toBe("playing");
  });

  it("sets no timers", async () => {
    const { table } = await openTable();

    await betAndDeal(table);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("takes a bet from a player who left the table idle for a day", async () => {
    const { table, listener } = await openTable();
    vi.advanceTimersByTime(DAY_MS);

    await betAndDeal(table);

    expect(lastEventTypes(listener)[0]).toBe("betPlaced");
  });

  it("sends the hole card face down and hidden", async () => {
    const { table, listener } = await openTable();

    await betAndDeal(table);

    const message = lastMessage(listener);
    const holeCards =
      message?.kind === "update"
        ? message.events.flatMap((event) =>
            event.type === "cardDealt" && event.faceDown ? [event.card] : [],
          )
        : [];
    expect(holeCards).toEqual([HIDDEN_CARD]);
  });

  it("refuses a turn the player takes before the deal lands", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);

    table.send(LOCAL_SEAT, { type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).not.toContain("roundEnded");
  });

  it("plays a turn the player takes once the deal lands", async () => {
    const { table, listener } = await openTable();
    await betAndDeal(table);
    vi.advanceTimersByTime(DEAL_LANDED_MS);

    table.send(LOCAL_SEAT, { type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).toContain("roundEnded");
  });

  it("answers a refused action with the reason", async () => {
    const { table, listener } = await openTable();

    table.send(LOCAL_SEAT, { type: "stand" });
    await flushMicrotasks();

    expect(lastMessage(listener)).toEqual({
      kind: "rejected",
      reason: "wrongPhase",
    });
  });

  it("sends no update for a refused action", async () => {
    const { table, listener } = await openTable();

    table.send(LOCAL_SEAT, { type: "stand" });
    await flushMicrotasks();

    expect(eventTypes(listener)).toEqual([]);
  });

  it("acts on no deadline", () => {
    expect(createLocalTable(localBlackjack()).hasTimeLimits).toBe(false);
  });

  it.each([
    {
      name: "a send",
      ask: (table: TableConnection) => {
        table.send(LOCAL_SEAT, { type: "stand" });
      },
    },
    {
      name: "a sit",
      ask: (table: TableConnection) => {
        table.sit(OTHER_SEAT);
      },
    },
  ])("answers $name only after it returns", async ({ ask }) => {
    const { table, listener } = await openTable();
    listener.mockClear();

    ask(table);
    const callsAtReturn = listener.mock.calls.length;
    await flushMicrotasks();

    expect([callsAtReturn, listener.mock.calls.length]).toEqual([0, 1]);
  });

  it("stops delivery after close", async () => {
    const table = createLocalTable(localBlackjack());
    const listener: Listener = vi.fn();
    table.subscribe(listener);

    table.close();
    table.send(LOCAL_SEAT, { type: "bet", amountCents: BET_CENTS });
    await flushMicrotasks();

    expect(listener).not.toHaveBeenCalled();
  });

  describe("a player who leaves between rounds", () => {
    it("takes their whole balance back", async () => {
      const { table } = await openTable();

      await leave(table);

      expect((await walletOf(table))?.balanceCents).toBe(STARTING_GRANT_CENTS);
    });

    it("gets a spectator's view", async () => {
      const { table, listener } = await openTable();

      await leave(table);

      expect(lastView(listener)?.you).toBeNull();
    });

    it("can't act at the seat they left", async () => {
      const { table, listener } = await openTable();
      await leave(table);

      await betAndDeal(table);

      expect(lastMessage(listener)).toEqual({
        kind: "rejected",
        reason: "notSeated",
      });
    });
  });

  describe.each(MID_ROUND_LEAVES)("a player who leaves at $at", (point) => {
    it("gets what the round settles for", async () => {
      const { table } = await leaveMidRound(point);

      expect((await walletOf(table))?.balanceCents).toBe(
        STARTING_GRANT_CENTS + point.netCents,
      );
    });
  });

  it("pays out a player who leaves before the deal lands", async () => {
    const { table } = await openTable();
    await betAndDeal(table);

    await leave(table);

    expect((await walletOf(table))?.balanceCents).toBe(
      STARTING_GRANT_CENTS - BET_CENTS,
    );
  });

  describe("sitting down", () => {
    it("moves the whole balance to the seat", async () => {
      const { table, listener } = await openTable();
      await leave(table);

      await sit(table, OTHER_SEAT);

      expect(lastView(listener)?.seats).toEqual({
        [OTHER_SEAT]: {
          balanceCents: STARTING_GRANT_CENTS,
          betCents: null,
          satOut: false,
        },
      });
    });

    it("puts the wallet's money at the table", async () => {
      const { table } = await openTable();

      expect((await walletOf(table))?.tableId).toBe(MAIN_TABLE);
    });

    it("empties the wallet", async () => {
      const { table } = await openTable();
      await leave(table);

      await sit(table, OTHER_SEAT);

      expect((await walletOf(table))?.balanceCents).toBe(0);
    });

    it("sends the view of the seat they took", async () => {
      const { table, listener } = await openTable();
      await leave(table);

      await sit(table, OTHER_SEAT);

      expect(lastView(listener)?.you?.seats.map(({ seat }) => seat)).toEqual([
        OTHER_SEAT,
      ]);
    });

    it("is refused in a second seat", async () => {
      const { table, listener } = await openTable();

      await sit(table, OTHER_SEAT);

      expect(lastMessage(listener)).toEqual({
        kind: "rejected",
        reason: "seatLimit",
      });
    });

    it("is refused while broke", async () => {
      const { table, listener } = await goBroke();
      await leave(table);

      await sit(table, OTHER_SEAT);

      expect(lastMessage(listener)).toEqual({
        kind: "rejected",
        reason: "balanceTooLow",
      });
    });

    it("takes a marker's credits along", async () => {
      const { table, listener } = await goBroke();
      await leave(table);
      await table.takeMarker(crypto.randomUUID());

      await sit(table, OTHER_SEAT);

      expect(lastView(listener)?.seats[OTHER_SEAT]?.balanceCents).toBe(
        MARKER_CENTS,
      );
    });
  });

  describe("markers", () => {
    it("credits a broke seat with a marker", async () => {
      const { table, listener } = await goBroke();

      await table.takeMarker(crypto.randomUUID());

      expect(lastView(listener)?.seats[LOCAL_SEAT]?.balanceCents).toBe(
        MARKER_CENTS,
      );
    });

    it("sends the credit as seatCredited", async () => {
      const { table, listener } = await goBroke();

      await table.takeMarker(crypto.randomUUID());

      expect(lastEventTypes(listener)).toEqual(["seatCredited"]);
    });

    it("says a broke player's marker was lent", async () => {
      const { table } = await goBroke();

      expect(await table.takeMarker(crypto.randomUUID())).toBe(true);
    });

    it("says no to a player who can still bet", async () => {
      expect(
        await createLocalTable(localBlackjack()).takeMarker(
          crypto.randomUUID(),
        ),
      ).toBe(false);
    });

    it("lends once however often it's asked with one key", async () => {
      const { table } = await goBrokeInDebt([], MARKER_KEY);

      await table.takeMarker(MARKER_KEY);

      expect((await walletOf(table))?.debtCents).toBe(MARKER_CENTS);
    });

    it("answers a repeated key with a yes", async () => {
      const { table } = await goBroke();
      await table.takeMarker(MARKER_KEY);

      expect(await table.takeMarker(MARKER_KEY)).toBe(true);
    });

    it("says no however often a closed table is asked with one key", async () => {
      const { table } = await goBroke();
      table.close();

      const answers = [
        await table.takeMarker(MARKER_KEY),
        await table.takeMarker(MARKER_KEY),
      ];

      expect(answers).toEqual([false, false]);
    });

    it("adds the marker to the debt", async () => {
      const { table } = await goBroke();

      await table.takeMarker(crypto.randomUUID());

      expect((await walletOf(table))?.debtCents).toBe(MARKER_CENTS);
    });

    it("tells a wallet listener of each marker as it's taken", async () => {
      const { table } = await goBroke();
      const debts: Array<number> = [];
      table.subscribeWallet(({ debtCents }) => debts.push(debtCents));
      await flushMicrotasks();

      await table.takeMarker(crypto.randomUUID());

      expect(debts).toEqual([0, MARKER_CENTS]);
    });

    it("tells a wallet listener of a seat left with nothing in it", async () => {
      const { table } = await goBroke();
      const wallet = vi.fn<(wallet: Wallet) => void>();
      table.subscribeWallet(wallet);
      await flushMicrotasks();
      wallet.mockClear();

      await leave(table);

      expect(wallet).toHaveBeenCalledOnce();
    });

    it("lends to a broke player who has left their seat", async () => {
      const { table } = await goBroke();
      await leave(table);

      await table.takeMarker(crypto.randomUUID());

      expect(await walletOf(table)).toMatchObject({
        balanceCents: MARKER_CENTS,
        debtCents: MARKER_CENTS,
        isBankruptToday: false,
        tableId: null,
      });
    });

    it("lends nothing to a player with no seat who can still bet", async () => {
      const { table } = await openTable();
      await leave(table);

      await table.takeMarker(crypto.randomUUID());

      expect(await walletOf(table)).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS,
        debtCents: 0,
        isBankruptToday: false,
        tableId: null,
      });
    });

    it("sends nothing to a seat that can still bet", async () => {
      const { table, listener } = await openTable();
      const calls = listener.mock.calls.length;

      await table.takeMarker(crypto.randomUUID());

      expect(listener.mock.calls.length).toBe(calls);
    });

    it("lends nothing to a seat that can still bet", async () => {
      const { table } = await openTable();

      await table.takeMarker(crypto.randomUUID());

      expect((await walletOf(table))?.debtCents).toBe(0);
    });
  });

  describe("paying back", () => {
    it("takes the payment from the wallet and the debt", async () => {
      const { table } = await inDebt();

      await table.repayDebt(MARKER_CENTS / 2, REPAYMENT_KEY);

      expect(await walletOf(table)).toMatchObject({
        balanceCents: MARKER_CENTS / 2,
        debtCents: MARKER_CENTS / 2,
      });
    });

    it("pays once however often it's asked with one key", async () => {
      const { table } = await inDebt();
      await table.repayDebt(MARKER_CENTS / 4, REPAYMENT_KEY);

      await table.repayDebt(MARKER_CENTS / 4, REPAYMENT_KEY);

      expect((await walletOf(table))?.debtCents).toBe((MARKER_CENTS / 4) * 3);
    });

    it("answers a repeated key with a yes", async () => {
      const { table } = await inDebt();
      await table.repayDebt(MARKER_CENTS, REPAYMENT_KEY);

      expect(await table.repayDebt(MARKER_CENTS, REPAYMENT_KEY)).toBe(true);
    });

    it("refuses more than the debt", async () => {
      const { table } = await openTable();
      await leave(table);

      expect(await table.repayDebt(1, REPAYMENT_KEY)).toBe(false);
    });

    it.each([0, -1, 0.5])("refuses %d cents", async (amountCents) => {
      const { table } = await inDebt();

      expect(await table.repayDebt(amountCents, REPAYMENT_KEY)).toBe(false);
    });

    it("refuses while the wallet is at the seat", async () => {
      const { table } = await inDebt();
      await sit(table, OTHER_SEAT);

      expect(await table.repayDebt(MARKER_CENTS, REPAYMENT_KEY)).toBe(false);
    });
  });

  describe("bankruptcy", () => {
    it("clears the debt and gives the starting credits again", async () => {
      const { table } = await goBrokeInDebt();
      await leave(table);

      await table.declareBankruptcy();

      expect(await walletOf(table)).toMatchObject({
        balanceCents: STARTING_GRANT_CENTS,
        debtCents: 0,
        isBankruptToday: true,
        tableId: null,
      });
    });

    it("is refused with no debt to clear", async () => {
      const { table } = await goBroke();
      await leave(table);

      expect(await table.declareBankruptcy()).toBe(false);
    });

    it("is refused while seated", async () => {
      const { table } = await goBrokeInDebt();

      expect(await table.declareBankruptcy()).toBe(false);
    });

    it("is refused again the same day", async () => {
      vi.setSystemTime(NOON);
      const table = await goBrokeAfterBankruptcy();

      expect(await table.declareBankruptcy()).toBe(false);
    });

    it("is allowed again the next day", async () => {
      vi.setSystemTime(NOON);
      const table = await goBrokeAfterBankruptcy();
      vi.advanceTimersByTime(DAY_MS);

      expect(await table.declareBankruptcy()).toBe(true);
    });

    it("is refused to a player who isn't broke", async () => {
      const { table } = await inDebt();

      expect(await table.declareBankruptcy()).toBe(false);
    });
  });

  describe("net worth and stats", () => {
    // 10 and 10 stand against a dealer 6 with 10 in the hole, who draws 9 and busts.
    const WIN: Hand = ["ST", "D6", "HT", "CT", "C9"];

    const STANDING_ROUNDS: ReadonlyArray<{
      result: string;
      shoeTop: Hand;
      netCents: number;
      peakCents: number;
      counts: Partial<GameStats>;
    }> = [
      {
        result: "win",
        shoeTop: WIN,
        netCents: BET_CENTS,
        peakCents: STARTING_GRANT_CENTS + BET_CENTS,
        counts: { wins: 1, biggestWinCents: BET_CENTS },
      },
      {
        result: "loss",
        shoeTop: SHOE_TOP,
        netCents: -BET_CENTS,
        peakCents: STARTING_GRANT_CENTS,
        counts: { losses: 1 },
      },
      {
        result: "push",
        shoeTop: ["ST", "DT", "HT", "CT"],
        netCents: 0,
        peakCents: STARTING_GRANT_CENTS,
        counts: { pushes: 1 },
      },
    ];

    it("start at the starting credits with no rounds", async () => {
      const { table } = await openTable();

      expect(await walletOf(table)).toMatchObject({
        netWorthCents: STARTING_GRANT_CENTS,
        peakNetWorthCents: STARTING_GRANT_CENTS,
        gameStats: NO_GAME_STATS,
      });
    });

    it.each(STANDING_ROUNDS)(
      "count a $result",
      async ({ shoeTop, netCents, peakCents, counts }) => {
        const table = createLocalTable(stackedBlackjack(shoeTop));

        await playRound(table, [{ type: "stand" }]);

        expect(await walletOf(table)).toMatchObject({
          netWorthCents: STARTING_GRANT_CENTS + netCents,
          peakNetWorthCents: peakCents,
          gameStats: {
            ...NO_GAME_STATS,
            rounds: 1,
            wageredCents: BET_CENTS,
            netCents,
            ...counts,
          },
        });
      },
    );

    it("keep the peak through a loss after a win", async () => {
      const table = createLocalTable(
        stackedBlackjack([...WIN, ...SECOND_LOSS]),
      );

      await playRound(table, [{ type: "stand" }]);
      await playRound(table, [{ type: "stand" }]);

      expect(await walletOf(table)).toMatchObject({
        netWorthCents: STARTING_GRANT_CENTS,
        peakNetWorthCents: STARTING_GRANT_CENTS + BET_CENTS,
      });
    });

    it("don't change with a bet", async () => {
      const { table } = await openTable();

      await betAndDeal(table);

      expect((await walletOf(table))?.netWorthCents).toBe(STARTING_GRANT_CENTS);
    });

    it.each(MID_ROUND_LEAVES)("count a round left at $at", async (point) => {
      const { table } = await leaveMidRound(point);

      expect(await walletOf(table)).toMatchObject({
        netWorthCents: STARTING_GRANT_CENTS + point.netCents,
        gameStats: { rounds: 1, netCents: point.netCents },
      });
    });

    it("don't change with a marker", async () => {
      const { table } = await goBroke();

      await table.takeMarker(MARKER_KEY);

      expect((await walletOf(table))?.netWorthCents).toBe(0);
    });

    it("don't change with a marker taken with no seat", async () => {
      const { table } = await inDebt();

      expect((await walletOf(table))?.netWorthCents).toBe(0);
    });

    it("don't change with a repayment", async () => {
      const { table } = await inDebt();

      await table.repayDebt(MARKER_CENTS / 2, REPAYMENT_KEY);

      expect((await walletOf(table))?.netWorthCents).toBe(0);
    });

    it("go below zero once a marker's credits are lost", async () => {
      const { table } = await goBrokeInDebt();

      expect((await walletOf(table))?.netWorthCents).toBe(-MARKER_CENTS);
    });

    it("start over from the new credits at a bankruptcy, with the peak and the counts kept", async () => {
      const { table } = await goBrokeInDebt();
      await leave(table);
      const before = await walletOf(table);

      await table.declareBankruptcy();

      expect(await walletOf(table)).toMatchObject({
        netWorthCents: STARTING_GRANT_CENTS,
        peakNetWorthCents: STARTING_GRANT_CENTS,
        gameStats: before?.gameStats,
      });
    });

    it("count what was left in the wallet at a bankruptcy", async () => {
      const table = createLocalTable(
        stackedBlackjack([
          ...SHOE_TOP.slice(0, 4),
          ...SECOND_LOSS,
          ...SECOND_LOSS,
        ]),
      );
      table.send(LOCAL_SEAT, { type: "bet", amountCents: ONE_CREDIT_CENTS });
      await flushDeal();
      table.send(LOCAL_SEAT, { type: "surrender" });
      await flushDeal();
      await loseAll(table, STARTING_GRANT_CENTS - ONE_CREDIT_CENTS);
      await table.takeMarker(MARKER_KEY);
      await loseAll(table, MARKER_CENTS);
      await leave(table);
      const before = await walletOf(table);

      await table.declareBankruptcy();

      expect(before?.balanceCents).toBe(50);
      expect((await walletOf(table))?.netWorthCents).toBe(100_050);
    });

    it("are reported after the message that ends the round", async () => {
      const { table } = await openTable();
      await playRound(table, []);
      const heard: Array<string> = [];
      table.subscribe(() => heard.push("message"));
      table.subscribeWallet(({ gameStats }) =>
        heard.push(`wallet after ${gameStats.rounds}`),
      );
      await flushMicrotasks();
      heard.length = 0;

      table.send(LOCAL_SEAT, { type: "stand" });
      await flushDeal();

      expect(heard).toEqual(["message", "wallet after 1"]);
    });
  });

  describe("a message listener that throws", () => {
    const BUG = new Error("A bug in the scene");

    function throwOnce(listener: Listener): void {
      listener.mockImplementationOnce(() => {
        throw BUG;
      });
    }

    it("doesn't lose the money a leave brings back", async () => {
      const { table, listener } = await openTable();
      throwOnce(listener);
      const deliver = queuedBy(() => {
        table.send(LOCAL_SEAT, { type: "leave" });
      });

      expect(deliver).toThrow(BUG);

      expect((await walletOf(table))?.balanceCents).toBe(STARTING_GRANT_CENTS);
    });

    it("doesn't lose a marker's debt", async () => {
      const { table, listener } = await goBroke();
      throwOnce(listener);

      await expect(table.takeMarker(crypto.randomUUID())).rejects.toThrow(BUG);

      expect((await walletOf(table))?.debtCents).toBe(MARKER_CENTS);
    });
  });

  it("tells the wallet only after repayDebt returns", async () => {
    const { table } = await inDebt();

    const calls = await walletCallsAround(table, () =>
      table.repayDebt(MARKER_CENTS, REPAYMENT_KEY),
    );

    expect(calls).toEqual([0, 1]);
  });

  it("tells the wallet only after declareBankruptcy returns", async () => {
    const { table } = await goBrokeInDebt();
    await leave(table);

    const calls = await walletCallsAround(table, () =>
      table.declareBankruptcy(),
    );

    expect(calls).toEqual([0, 1]);
  });

  const CHANGING_LISTENERS = [
    {
      kind: "message",
      subscribe: (table: TableConnection, listener: () => void) =>
        table.subscribe(listener),
    },
    {
      kind: "wallet",
      subscribe: (table: TableConnection, listener: () => void) =>
        table.subscribeWallet(listener),
    },
  ];

  describe.each([
    ...CHANGING_LISTENERS,
    {
      kind: "status",
      subscribe: (table: TableConnection, listener: () => void) =>
        table.subscribeStatus(listener),
    },
  ])("a $kind listener", ({ subscribe }) => {
    it("hears nothing when it subscribes after close", async () => {
      const { table } = await openTable();
      const listener = vi.fn();
      table.close();

      subscribe(table, listener);
      await flushMicrotasks();

      expect(listener).not.toHaveBeenCalled();
    });
  });

  it("is online from the start", async () => {
    const { table } = await openTable();
    const statuses: Array<string> = [];

    table.subscribeStatus((status) => statuses.push(status));
    await flushMicrotasks();

    expect(statuses).toEqual(["online"]);
  });
});
