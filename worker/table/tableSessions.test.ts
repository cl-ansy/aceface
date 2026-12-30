import { describe, expect, test } from "vitest";

import {
  findSeated,
  hasLeftUnpaid,
  isOwed,
  isPlaying,
  isSeatTaken,
  isSettling,
  movedPlayers,
  seatedTableSessions,
  seatsOf,
  tableSessionInRound,
  tableSessionsAfter,
} from "./tableSessions.ts";
import type { TableSession } from "./tableSessions.ts";

const SEATED: TableSession<number> = {
  ref: "a",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
};
const SETTLING: TableSession<number> = { ...SEATED, status: "settling" };
const OWED: TableSession<number> = { ...SEATED, status: "owed" };
const OTHER_PLAYER: TableSession<number> = {
  ...SEATED,
  ref: "b",
  seat: 5,
  userId: "bob",
};

describe("a player who leaves with two hands in the round", () => {
  test("gets one early payment and one last, with both hands in it", () => {
    const left = tableSessionsAfter(
      [SEATED],
      [{ kind: "cashOut", seat: 3, cents: 500 }],
      [3],
    );
    const firstPaid = tableSessionsAfter(
      left.tableSessions,
      [{ kind: "settlement", seat: 3, cents: 20 }],
      [3],
    );
    const over = tableSessionsAfter(
      firstPaid.tableSessions,
      [{ kind: "settlement", seat: 3, cents: 30 }],
      [],
    );

    const payments = [left, firstPaid, over].flatMap((step) =>
      step.payments.map(({ kind, cents }) => ({ kind, cents })),
    );
    expect(payments).toEqual([
      { kind: "earlyCashOut", cents: 500 },
      { kind: "cashOut", cents: 50 },
    ]);
  });
});

describe("a player who leaves with no hand in the round", () => {
  const { tableSessions, payments } = tableSessionsAfter(
    [SEATED, OTHER_PLAYER],
    [{ kind: "cashOut", seat: 3, cents: 500 }],
    [],
  );

  test("gets what's in the seat, as their last payment", () => {
    expect(payments).toEqual([
      {
        tableSession: expect.objectContaining({ ref: "a" }),
        kind: "cashOut",
        cents: 500,
      },
    ]);
  });

  test("is owed until Postgres has it", () => {
    expect(tableSessions).toEqual([OWED, OTHER_PLAYER]);
  });
});

describe("a player who leaves a hand in the round", () => {
  const left = tableSessionsAfter(
    [SEATED, OTHER_PLAYER],
    [{ kind: "cashOut", seat: 3, cents: 500 }],
    [3],
  );

  test("gets what's in the seat at once, with more to come", () => {
    expect(left.payments).toEqual([
      {
        tableSession: expect.objectContaining({ ref: "a" }),
        kind: "earlyCashOut",
        cents: 500,
      },
    ]);
  });

  test("is settling, with nothing owed twice", () => {
    expect(left.tableSessions).toEqual([SETTLING, OTHER_PLAYER]);
  });

  test("gets nothing more while the round goes on", () => {
    expect(tableSessionsAfter(left.tableSessions, [], [3])).toEqual({
      tableSessions: left.tableSessions,
      payments: [],
    });
  });

  test("gets what the hand won once the round ends", () => {
    const { payments } = tableSessionsAfter(
      left.tableSessions,
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toEqual([
      {
        tableSession: expect.objectContaining({ ref: "a" }),
        kind: "cashOut",
        cents: 200,
      },
    ]);
  });

  test("gets a last payment of nothing when the hand lost", () => {
    const { tableSessions, payments } = tableSessionsAfter(
      left.tableSessions,
      [{ kind: "settlement", seat: 3, cents: 0 }],
      [],
    );

    expect(payments).toMatchObject([{ kind: "cashOut", cents: 0 }]);
    expect(tableSessions).toEqual([OWED, OTHER_PLAYER]);
  });

  test("gets a last payment of nothing when the hand was already paid", () => {
    const { payments } = tableSessionsAfter(left.tableSessions, [], []);

    expect(payments).toMatchObject([
      { tableSession: { ref: "a" }, kind: "cashOut", cents: 0 },
    ]);
  });
});

describe("a player whose leave ends the round", () => {
  test("gets the seat and the hand in one payment", () => {
    const { payments } = tableSessionsAfter(
      [SEATED],
      [
        { kind: "cashOut", seat: 3, cents: 500 },
        { kind: "settlement", seat: 3, cents: 200 },
      ],
      [],
    );

    expect(payments).toMatchObject([{ kind: "cashOut", cents: 700 }]);
  });
});

describe("a second player who takes a seat with a hand left in it", () => {
  const SECOND: TableSession<number> = { ...SEATED, ref: "c", userId: "cat" };
  const left = tableSessionsAfter(
    [SETTLING, SECOND],
    [{ kind: "cashOut", seat: 3, cents: 800 }],
    [3, 3],
  );

  test("gets one last payment as they leave", () => {
    expect(left.payments).toMatchObject([
      { tableSession: { userId: "cat" }, kind: "cashOut", cents: 800 },
    ]);
  });

  test("leaves the hand to the first", () => {
    const { payments } = tableSessionsAfter(
      left.tableSessions,
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toMatchObject([
      { tableSession: { userId: "ann" }, kind: "cashOut", cents: 200 },
    ]);
  });

  test("keeps the seat when the first one's hand is paid", () => {
    const { tableSessions, payments } = tableSessionsAfter(
      [SETTLING, SECOND],
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toMatchObject([
      { tableSession: { userId: "ann" }, cents: 200 },
    ]);
    expect(tableSessions).toEqual([OWED, SECOND]);
  });
});

test("a player who's owed isn't paid again", () => {
  expect(tableSessionsAfter([OWED, OTHER_PLAYER], [], [])).toEqual({
    tableSessions: [OWED, OTHER_PLAYER],
    payments: [],
  });
});

test("a player who sits isn't paid", () => {
  const buyIn = { kind: "buyIn", seat: 3, cents: -500 } as const;

  expect(tableSessionsAfter([SEATED], [buyIn], [])).toEqual({
    tableSessions: [SEATED],
    payments: [],
  });
});

test.each(["cashOut", "settlement"] as const)(
  "a %s at a seat with no player for it throws",
  (kind) => {
    expect(() =>
      tableSessionsAfter([OTHER_PLAYER], [{ kind, seat: 3, cents: 500 }], []),
    ).toThrow(`Seat 3 has a ${kind} and no player for it`);
  },
);

describe("who has moved", () => {
  test.each([
    { move: "sits", before: [OTHER_PLAYER], after: [OTHER_PLAYER, SEATED] },
    {
      move: "leaves a hand",
      before: [SEATED, OTHER_PLAYER],
      after: [SETTLING, OTHER_PLAYER],
    },
    {
      move: "leaves or is released",
      before: [SEATED, OTHER_PLAYER],
      after: [OWED, OTHER_PLAYER],
    },
    {
      move: "has no table session any more",
      before: [SEATED, OTHER_PLAYER],
      after: [OTHER_PLAYER],
    },
  ])("is only the player who $move", ({ before, after }) => {
    expect(movedPlayers(before, after)).toEqual(new Set(["ann"]));
  });

  test("is nobody as a hand left behind is settled", () => {
    expect(movedPlayers([SETTLING], [OWED])).toEqual(new Set());
  });
});

describe("the table session that played a seat's hand", () => {
  test("is the player's who's still there", () => {
    expect(tableSessionInRound([OTHER_PLAYER, SEATED], 3)).toBe(SEATED);
  });

  test("is the first to leave, not whoever sat there since", () => {
    const later: TableSession<number> = { ...SEATED, ref: "c", userId: "cat" };

    expect(tableSessionInRound([SETTLING, later], 3)).toBe(SETTLING);
  });
});

describe("what a table session says about its player", () => {
  test.each([
    { tableSession: SEATED, seats: [3] },
    { tableSession: SETTLING, seats: [] },
    { tableSession: OWED, seats: [] },
  ])("$tableSession.status: seatsOf is $seats", ({ tableSession, seats }) => {
    expect(seatsOf([OTHER_PLAYER, tableSession], "ann")).toEqual(seats);
  });

  test.each([
    { tableSession: SEATED, seated: [OTHER_PLAYER, SEATED] },
    { tableSession: SETTLING, seated: [OTHER_PLAYER] },
    { tableSession: OWED, seated: [OTHER_PLAYER] },
  ])(
    "$tableSession.status: seatedTableSessions has $seated.length",
    ({ tableSession, seated }) => {
      expect(seatedTableSessions([OTHER_PLAYER, tableSession])).toEqual(seated);
    },
  );

  test.each([
    { tableSession: SEATED, isTaken: true },
    { tableSession: SETTLING, isTaken: false },
    { tableSession: OWED, isTaken: false },
  ])(
    "$tableSession.status: isSeatTaken is $isTaken",
    ({ tableSession, isTaken }) => {
      expect(isSeatTaken([OTHER_PLAYER, tableSession], 3)).toBe(isTaken);
    },
  );

  test.each([
    { check: isPlaying, tableSession: SEATED, expected: true },
    { check: isPlaying, tableSession: SETTLING, expected: true },
    { check: isPlaying, tableSession: OWED, expected: false },
    { check: isSettling, tableSession: SEATED, expected: false },
    { check: isSettling, tableSession: SETTLING, expected: true },
    { check: isSettling, tableSession: OWED, expected: false },
    { check: isOwed, tableSession: SEATED, expected: false },
    { check: isOwed, tableSession: SETTLING, expected: false },
    { check: isOwed, tableSession: OWED, expected: true },
    { check: hasLeftUnpaid, tableSession: SEATED, expected: false },
    { check: hasLeftUnpaid, tableSession: SETTLING, expected: true },
    { check: hasLeftUnpaid, tableSession: OWED, expected: true },
  ])(
    "$tableSession.status: $check.name is $expected",
    ({ check, tableSession, expected }) => {
      expect(check([OTHER_PLAYER, tableSession], "ann")).toBe(expected);
    },
  );

  test.each([
    { check: isPlaying, tableSession: SEATED },
    { check: isSettling, tableSession: SETTLING },
    { check: isOwed, tableSession: OWED },
    { check: hasLeftUnpaid, tableSession: OWED },
  ])(
    "$check.name says nothing of another player's table session",
    ({ check, tableSession }) => {
      expect(check([tableSession], "bob")).toBe(false);
    },
  );
});

describe("the seated table session with a ref", () => {
  test("is the stored one itself", () => {
    expect(
      findSeated([OTHER_PLAYER, SEATED], { ref: "a", userId: "ann" }),
    ).toBe(SEATED);
  });

  test.each([
    { why: "has another ref", tableSession: SEATED, ref: "z", userId: "ann" },
    {
      why: "is another player's",
      tableSession: SEATED,
      ref: "a",
      userId: "bob",
    },
    { why: "is settling", tableSession: SETTLING, ref: "a", userId: "ann" },
    { why: "is owed", tableSession: OWED, ref: "a", userId: "ann" },
  ])("isn't found when it $why", ({ tableSession, ref, userId }) => {
    expect(findSeated([tableSession], { ref, userId })).toBeUndefined();
  });
});
