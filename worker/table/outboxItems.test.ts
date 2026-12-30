import { blackjack } from "@aceface/engine/blackjack";
import type {
  Hand,
  SeatNumber,
  TableIntent,
  TableState,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";
import { describe, expect, test } from "vitest";

import { payoutEntry } from "../ledgerEntries.ts";
import {
  isUnsent,
  MAX_UNSENT_ROUNDS,
  MAX_WHOLE_ROUNDS,
  nextSend,
  owedAfterIntent,
  owedAfterSend,
} from "./outboxItems.ts";
import type { OutboxEntry, OutboxItem, RoundEntry } from "./outboxItems.ts";
import { RETRY_MS } from "./retries.ts";
import type { TableSession } from "./tableSessions.ts";
import type { TableRecord } from "./tableStorage.ts";

const NOW = 1_800_000_000_700;
const NOW_SECONDS = 1_800_000_000;
const TABLE_ID = "ABC234";
const SEAT_CENTS = 10_000;
const BET_CENTS = 1000;

const ANN: TableSession<SeatNumber> = {
  ref: "ann-session",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
};
const BOB: TableSession<SeatNumber> = {
  ...ANN,
  ref: "bob-session",
  seat: 5,
  userId: "bob",
};
/** Takes Ann's seat once she's left it. */
const CAT: TableSession<SeatNumber> = {
  ...ANN,
  ref: "cat-session",
  userId: "cat",
};

// Ann and Bob get 20 and 18. The dealer shows 6 with a 10 under it and busts on the 9.
const BOTH_WIN_SHOE: Hand = ["ST", "S9", "D6", "HT", "D9", "CT", "C9"];
// They get 11 and 18, and lose to the dealer's 19.
const BOTH_LOSE_SHOE: Hand = ["H5", "S9", "DT", "C6", "D9", "C9"];
// Ann has a blackjack against the dealer's ace, with a 7 under it. Bob has 18 too.
const EVEN_MONEY_SHOE: Hand = ["HA", "S9", "DA", "HK", "D9", "C7"];

type Table = Pick<
  TableRecord<TableState, SeatNumber>,
  "instanceId" | "state" | "tableSessions" | "outbox"
>;

function afterIntent(table: Table, intent: TableIntent): Table {
  const step = applied(table.state, intent);
  const { tableSessions, outbox } = owedAfterIntent(
    TABLE_ID,
    table,
    blackjack,
    step,
    NOW,
  );
  return { ...table, state: step.state, tableSessions, outbox };
}

function after(table: Table, ...intents: ReadonlyArray<TableIntent>): Table {
  return intents.reduce(afterIntent, table);
}

/** Ann in seat 3 and Bob in seat 5. */
function seated(shoeTop: Hand = []): Table {
  return {
    instanceId: "instance",
    state: seatedTable([3, 5], { shoeTop, balanceCents: SEAT_CENTS }),
    tableSessions: [ANN, BOB],
    outbox: [],
  };
}

/** The two of them in a round, with Ann to act. */
function dealt(shoeTop: Hand): Table {
  return after(
    seated(shoeTop),
    { type: "bet", seat: 3, amountCents: BET_CENTS },
    { type: "bet", seat: 5, amountCents: BET_CENTS },
  );
}

function catSits(table: Table): Table {
  return after(
    { ...table, tableSessions: [...table.tableSessions, CAT] },
    { type: "join", seat: 3, balanceCents: SEAT_CENTS },
  );
}

/** Runs out the table's timers until the round is over. */
function roundTimedOut(table: Table): Table {
  const { nextDeadline } = table.state;
  if (nextDeadline === null) {
    throw new Error("The table has no timer");
  }
  const next = after(table, {
    type: "timerExpired",
    deadlineId: nextDeadline.id,
  });
  return next.state.round === null ? next : roundTimedOut(next);
}

/** Each payment in the outbox, as whose it is, for which table session, its kind and its cents. */
function payouts({ outbox }: Pick<Table, "outbox">) {
  return outbox.flatMap(({ entry }) =>
    entry.kind === "round"
      ? []
      : [[entry.userId, entry.ref, entry.kind, entry.balanceChangeCents]],
  );
}

function roundsOf({ outbox }: Pick<Table, "outbox">) {
  return outbox.flatMap(({ entry }) => (entry.kind === "round" ? [entry] : []));
}

const LEAVE_3 = { type: "leave", seat: 3 } as const;
const LEAVE_5 = { type: "leave", seat: 5 } as const;
const STAND_5 = { type: "stand", seat: 5 } as const;

describe("what a table pays", () => {
  test("is the seat's money, for a leave between rounds", () => {
    expect(payouts(after(seated(), LEAVE_3))).toEqual([
      ["ann", "ann-session", "cashOut", 10_000],
    ]);
  });

  test("is nothing while both players stay", () => {
    const over = after(
      dealt(BOTH_WIN_SHOE),
      { type: "stand", seat: 3 },
      STAND_5,
    );

    expect(payouts(over)).toEqual([]);
  });

  test("is the seat at once and the winning hand once the round ends", () => {
    const left = after(dealt(BOTH_WIN_SHOE), LEAVE_3);
    const over = after(left, STAND_5);

    expect([payouts(left), payouts(over)]).toEqual([
      [["ann", "ann-session", "earlyCashOut", 9000]],
      [
        ["ann", "ann-session", "earlyCashOut", 9000],
        ["ann", "ann-session", "cashOut", 2000],
      ],
    ]);
  });

  test("ends in a cashOut of nothing for a hand that loses", () => {
    const over = after(dealt(BOTH_LOSE_SHOE), LEAVE_3, STAND_5);

    expect(payouts(over)).toEqual([
      ["ann", "ann-session", "earlyCashOut", 9000],
      ["ann", "ann-session", "cashOut", 0],
    ]);
  });

  test("goes to who left the hand, not to who left the seat later", () => {
    const annLeft = after(dealt(BOTH_WIN_SHOE), LEAVE_3);

    const over = after(catSits(annLeft), LEAVE_3, STAND_5);

    expect(payouts(over)).toEqual([
      ["ann", "ann-session", "earlyCashOut", 9000],
      ["cat", "cat-session", "cashOut", 10_000],
      ["ann", "ann-session", "cashOut", 2000],
    ]);
  });

  test("has no even money twice", () => {
    const over = after(
      dealt(EVEN_MONEY_SHOE),
      { type: "evenMoney", seat: 3, take: true },
      LEAVE_3,
      LEAVE_5,
    );

    // Bob's 18 pushes.
    expect(payouts(over)).toEqual([
      ["ann", "ann-session", "earlyCashOut", 11_000],
      ["ann", "ann-session", "cashOut", 0],
      ["bob", "bob-session", "cashOut", 10_000],
    ]);
  });

  test("is one payment when the leave ends the round", () => {
    const over = after(dealt(BOTH_WIN_SHOE), LEAVE_3, LEAVE_5);

    expect(payouts(over)).toEqual([
      ["ann", "ann-session", "earlyCashOut", 9000],
      ["ann", "ann-session", "cashOut", 2000],
      ["bob", "bob-session", "cashOut", 11_000],
    ]);
  });
});

function threeMissed(): Table {
  let table = seated();
  for (let missed = 0; missed < 3; missed += 1) {
    table = roundTimedOut(
      after(table, { type: "bet", seat: 5, amountCents: BET_CENTS }),
    );
  }
  return table;
}

describe("a player who misses three bets", () => {
  test("is paid all of their money", () => {
    expect(payouts(threeMissed())).toEqual([
      ["ann", "ann-session", "cashOut", 10_000],
    ]);
  });

  test("leaves the other in their seat", () => {
    expect(threeMissed().tableSessions).toEqual([
      { ...ANN, status: "owed" },
      BOB,
    ]);
  });
});

describe("a round that's over", () => {
  test("is owed to Postgres once", () => {
    const over = after(
      dealt(BOTH_WIN_SHOE),
      { type: "stand", seat: 3 },
      STAND_5,
    );

    expect(roundsOf(over)).toMatchObject([
      {
        ref: `instance:${over.state.seq}`,
        tableId: TABLE_ID,
        endedAtSeconds: NOW_SECONDS,
        outcome: "bust",
      },
    ]);
  });

  test("has who held each seat when bets locked", () => {
    const annLeft = after(dealt(BOTH_WIN_SHOE), LEAVE_3);

    const over = after(catSits(annLeft), STAND_5);

    expect(roundsOf(over).map(({ players }) => players)).toEqual([
      [
        {
          seat: 3,
          userId: "ann",
          tableSessionId: "ann-session",
          wageredCents: 1000,
          netCents: 1000,
        },
        {
          seat: 5,
          userId: "bob",
          tableSessionId: "bob-session",
          wageredCents: 1000,
          netCents: 1000,
        },
      ],
    ]);
  });
});

function item(entry: OutboxEntry, changes: Partial<OutboxItem> = {}) {
  return { entry, attempts: 0, dueAt: NOW, ...changes };
}

function paid(
  userId: string,
  kind: "earlyCashOut" | "cashOut" = "cashOut",
): OutboxEntry {
  return payoutEntry(
    { userId, tableId: TABLE_ID, ref: `${userId}-session` },
    kind,
    1,
  );
}

function strippedRound(index: number): RoundEntry {
  return {
    kind: "round",
    ref: `instance:${index}`,
    tableId: TABLE_ID,
    endedAtSeconds: 0,
    players: [
      {
        seat: 3,
        userId: "ann",
        tableSessionId: "ann-session",
        wageredCents: 1000,
        netCents: -1000,
      },
    ],
    outcome: "17",
    shoe: { cardsLeft: 40, hiLoCount: 0 },
  };
}

function round(index: number): RoundEntry {
  return { ...strippedRound(index), summary: {}, hands: [{ hand: 0 }] };
}

/** The last leave of a round, with this many older rounds unsent and a payout that's older still. */
function overWithUnsent(roundCount: number, sending: Partial<OutboxItem> = {}) {
  const table = after(dealt(BOTH_WIN_SHOE), LEAVE_3);
  return owedAfterIntent(
    TABLE_ID,
    {
      ...table,
      outbox: [
        item(paid("cat")),
        ...Array.from({ length: roundCount }, (_, index) =>
          item(round(index), sending),
        ),
      ],
    },
    blackjack,
    applied(table.state, LEAVE_5),
    NOW,
  );
}

describe("what an intent adds to the outbox", () => {
  test("comes after what's there, to be sent for the first time", () => {
    const waiting = item(paid("cat"), { attempts: 4 });

    const { outbox } = after({ ...seated(), outbox: [waiting] }, LEAVE_3);

    expect(outbox).toEqual([
      waiting,
      {
        entry: expect.objectContaining({ userId: "ann", kind: "cashOut" }),
        attempts: 0,
        dueAt: NOW + RETRY_MS,
      },
    ]);
  });

  test("leaves every round whole up to the cap on those", () => {
    const { outbox } = overWithUnsent(MAX_WHOLE_ROUNDS - 1);

    expect(roundsOf({ outbox })).toHaveLength(MAX_WHOLE_ROUNDS);
    expect(roundsOf({ outbox }).every((entry) => "summary" in entry)).toBe(
      true,
    );
  });

  test("takes only its details off the oldest round past that", () => {
    const [oldest, next] = roundsOf(overWithUnsent(MAX_WHOLE_ROUNDS));

    expect(oldest).toStrictEqual(strippedRound(0));
    expect(next).toStrictEqual(round(1));
  });

  test("leaves a round's next try as it was when its details go", () => {
    const waiting = { attempts: 4, dueAt: NOW + 7 };

    const { outbox } = overWithUnsent(MAX_WHOLE_ROUNDS, waiting);

    expect(
      outbox.find(({ entry }) => entry.ref === "instance:0"),
    ).toMatchObject(waiting);
  });

  test("leaves a round with no details as the same entry, so a send on its way still counts", () => {
    const stripped = item(strippedRound(0));
    const table = after(dealt(BOTH_WIN_SHOE), LEAVE_3);
    const whole = Array.from({ length: MAX_WHOLE_ROUNDS }, (_, index) =>
      item(round(index + 1)),
    );

    const { outbox } = after(
      { ...table, outbox: [stripped, ...whole] },
      LEAVE_5,
    );

    expect(outbox[0]?.entry).toBe(stripped.entry);
  });

  test("drops nothing up to the cap", () => {
    const { outbox, dropped } = overWithUnsent(MAX_UNSENT_ROUNDS - 1);

    expect(roundsOf({ outbox })).toHaveLength(MAX_UNSENT_ROUNDS);
    expect(dropped).toEqual([]);
  });

  test("drops the oldest round past the cap", () => {
    const { outbox, dropped } = overWithUnsent(MAX_UNSENT_ROUNDS);

    expect(dropped.map(({ entry }) => entry.ref)).toEqual(["instance:0"]);
    expect(roundsOf({ outbox })).toHaveLength(MAX_UNSENT_ROUNDS);
    expect(roundsOf({ outbox })[0]?.ref).toBe("instance:1");
  });

  test("never drops a payout for the cap, however old", () => {
    expect(payouts(overWithUnsent(MAX_UNSENT_ROUNDS))).toEqual([
      ["cat", "cat-session", "cashOut", 1],
      ["ann", "ann-session", "cashOut", 2000],
      ["bob", "bob-session", "cashOut", 11_000],
    ]);
  });
});

describe("what's sent", () => {
  test("is what's wanted, with the rest for the same wallet in order", () => {
    const early = item(paid("ann", "earlyCashOut"), { attempts: 2 });
    const bobs = item(paid("bob"), { attempts: 1 });
    const last = item(paid("ann"));

    const { sent } = nextSend([early, bobs, last], isUnsent, NOW);

    expect(sent).toEqual([early, last]);
  });

  test("is one round without the others", () => {
    const old = item(round(0), { attempts: 3 });
    const latest = item(round(1));

    expect(nextSend([old, latest], isUnsent, NOW).sent).toEqual([latest]);
  });

  test("is nothing when nothing's wanted", () => {
    const outbox = [item(paid("ann"), { attempts: 1 })];

    expect(nextSend(outbox, isUnsent, NOW)).toEqual({ sent: [], outbox });
  });

  test("waits longer and longer for its next try, up to five minutes", () => {
    let outbox: ReadonlyArray<OutboxItem> = [item(paid("ann"))];
    const waits: Array<number> = [];

    for (let attempt = 1; attempt <= 8; attempt += 1) {
      ({ outbox } = nextSend(outbox, () => true, NOW));
      waits.push(...outbox.map(({ dueAt }) => dueAt - NOW));
    }

    expect(waits).toEqual([
      5000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000,
    ]);
  });

  test("doesn't wait as long as an older entry that keeps failing", () => {
    const failing = item(paid("ann"), { attempts: 7, dueAt: NOW + 300_000 });

    const { outbox } = nextSend([failing, item(paid("bob"))], isUnsent, NOW);

    expect(outbox).toEqual([
      failing,
      { entry: paid("bob"), attempts: 1, dueAt: NOW + 5000 },
    ]);
  });
});

describe("what's left after a send", () => {
  const LEFT: TableSession<SeatNumber> = { ...ANN, status: "owed" };

  test("is no table session once Postgres has its cashOut", () => {
    const cashOut = paid("ann");

    const left = owedAfterSend(
      { tableSessions: [LEFT, BOB], outbox: [item(cashOut)] },
      [cashOut],
    );

    expect(left).toEqual({ tableSessions: [BOB], outbox: [] });
  });

  test("is the table session while its cashOut is still to come", () => {
    const early = paid("ann", "earlyCashOut");
    const settling: TableSession<SeatNumber> = { ...ANN, status: "settling" };

    const left = owedAfterSend(
      { tableSessions: [settling], outbox: [item(early)] },
      [early],
    );

    expect(left).toEqual({ tableSessions: [settling], outbox: [] });
  });

  test("is everything Postgres didn't take", () => {
    const record = { tableSessions: [LEFT], outbox: [item(paid("ann"))] };

    expect(owedAfterSend(record, [])).toEqual(record);
  });

  test("is what was added while Postgres answered", () => {
    const sent = paid("ann", "earlyCashOut");
    const added = item(paid("ann"));

    const { outbox } = owedAfterSend(
      { tableSessions: [LEFT], outbox: [item(sent), added] },
      [sent],
    );

    expect(outbox).toEqual([added]);
  });
});
