import { describe, expect, test } from "vitest";

import {
  findSeated,
  hasLeftUnpaid,
  isOwed,
  isPlaying,
  isSeatTaken,
  isSettling,
  movedPlayers,
  seatedSittings,
  seatsOf,
  sittingInRound,
  sittingsAfter,
} from "./sittings.ts";
import type { Sitting } from "./sittings.ts";

const SEATED: Sitting<number> = {
  ref: "a",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
};
const SETTLING: Sitting<number> = { ...SEATED, status: "settling" };
const OWED: Sitting<number> = { ...SEATED, status: "owed" };
const OTHER_PLAYER: Sitting<number> = {
  ...SEATED,
  ref: "b",
  seat: 5,
  userId: "bob",
};

describe("a player who leaves with two hands in the round", () => {
  test("gets one early payment and one last, with both hands in it", () => {
    const left = sittingsAfter(
      [SEATED],
      [{ kind: "cashOut", seat: 3, cents: 500 }],
      [3],
    );
    const firstPaid = sittingsAfter(
      left.sittings,
      [{ kind: "settlement", seat: 3, cents: 20 }],
      [3],
    );
    const over = sittingsAfter(
      firstPaid.sittings,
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
  const { sittings, payments } = sittingsAfter(
    [SEATED, OTHER_PLAYER],
    [{ kind: "cashOut", seat: 3, cents: 500 }],
    [],
  );

  test("gets what's in the seat, as their last payment", () => {
    expect(payments).toEqual([
      {
        sitting: expect.objectContaining({ ref: "a" }),
        kind: "cashOut",
        cents: 500,
      },
    ]);
  });

  test("is owed until Postgres has it", () => {
    expect(sittings).toEqual([OWED, OTHER_PLAYER]);
  });
});

describe("a player who leaves a hand in the round", () => {
  const left = sittingsAfter(
    [SEATED, OTHER_PLAYER],
    [{ kind: "cashOut", seat: 3, cents: 500 }],
    [3],
  );

  test("gets what's in the seat at once, with more to come", () => {
    expect(left.payments).toEqual([
      {
        sitting: expect.objectContaining({ ref: "a" }),
        kind: "earlyCashOut",
        cents: 500,
      },
    ]);
  });

  test("is settling, with nothing owed twice", () => {
    expect(left.sittings).toEqual([SETTLING, OTHER_PLAYER]);
  });

  test("gets nothing more while the round goes on", () => {
    expect(sittingsAfter(left.sittings, [], [3])).toEqual({
      sittings: left.sittings,
      payments: [],
    });
  });

  test("gets what the hand won once the round ends", () => {
    const { payments } = sittingsAfter(
      left.sittings,
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toEqual([
      {
        sitting: expect.objectContaining({ ref: "a" }),
        kind: "cashOut",
        cents: 200,
      },
    ]);
  });

  test("gets a last payment of nothing when the hand lost", () => {
    const { sittings, payments } = sittingsAfter(
      left.sittings,
      [{ kind: "settlement", seat: 3, cents: 0 }],
      [],
    );

    expect(payments).toMatchObject([{ kind: "cashOut", cents: 0 }]);
    expect(sittings).toEqual([OWED, OTHER_PLAYER]);
  });

  test("gets a last payment of nothing when the hand was already paid", () => {
    const { payments } = sittingsAfter(left.sittings, [], []);

    expect(payments).toMatchObject([
      { sitting: { ref: "a" }, kind: "cashOut", cents: 0 },
    ]);
  });
});

describe("a player whose leave ends the round", () => {
  test("gets the seat and the hand in one payment", () => {
    const { payments } = sittingsAfter(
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
  const SECOND: Sitting<number> = { ...SEATED, ref: "c", userId: "cat" };
  const left = sittingsAfter(
    [SETTLING, SECOND],
    [{ kind: "cashOut", seat: 3, cents: 800 }],
    [3, 3],
  );

  test("gets one last payment as they leave", () => {
    expect(left.payments).toMatchObject([
      { sitting: { userId: "cat" }, kind: "cashOut", cents: 800 },
    ]);
  });

  test("leaves the hand to the first", () => {
    const { payments } = sittingsAfter(
      left.sittings,
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toMatchObject([
      { sitting: { userId: "ann" }, kind: "cashOut", cents: 200 },
    ]);
  });

  test("keeps the seat when the first one's hand is paid", () => {
    const { sittings, payments } = sittingsAfter(
      [SETTLING, SECOND],
      [{ kind: "settlement", seat: 3, cents: 200 }],
      [],
    );

    expect(payments).toMatchObject([
      { sitting: { userId: "ann" }, cents: 200 },
    ]);
    expect(sittings).toEqual([OWED, SECOND]);
  });
});

test("a player who's owed isn't paid again", () => {
  expect(sittingsAfter([OWED, OTHER_PLAYER], [], [])).toEqual({
    sittings: [OWED, OTHER_PLAYER],
    payments: [],
  });
});

test("a player who sits isn't paid", () => {
  const buyIn = { kind: "buyIn", seat: 3, cents: -500 } as const;

  expect(sittingsAfter([SEATED], [buyIn], [])).toEqual({
    sittings: [SEATED],
    payments: [],
  });
});

test.each(["cashOut", "settlement"] as const)(
  "a %s at a seat with no player for it throws",
  (kind) => {
    expect(() =>
      sittingsAfter([OTHER_PLAYER], [{ kind, seat: 3, cents: 500 }], []),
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
      move: "has no sitting any more",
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

describe("the sitting that played a seat's hand", () => {
  test("is the player's who's still there", () => {
    expect(sittingInRound([OTHER_PLAYER, SEATED], 3)).toBe(SEATED);
  });

  test("is the first to leave, not whoever sat there since", () => {
    const later: Sitting<number> = { ...SEATED, ref: "c", userId: "cat" };

    expect(sittingInRound([SETTLING, later], 3)).toBe(SETTLING);
  });
});

describe("what a sitting says about its player", () => {
  test.each([
    { sitting: SEATED, seats: [3] },
    { sitting: SETTLING, seats: [] },
    { sitting: OWED, seats: [] },
  ])("$sitting.status: seatsOf is $seats", ({ sitting, seats }) => {
    expect(seatsOf([OTHER_PLAYER, sitting], "ann")).toEqual(seats);
  });

  test.each([
    { sitting: SEATED, seated: [OTHER_PLAYER, SEATED] },
    { sitting: SETTLING, seated: [OTHER_PLAYER] },
    { sitting: OWED, seated: [OTHER_PLAYER] },
  ])(
    "$sitting.status: seatedSittings has $seated.length",
    ({ sitting, seated }) => {
      expect(seatedSittings([OTHER_PLAYER, sitting])).toEqual(seated);
    },
  );

  test.each([
    { sitting: SEATED, isTaken: true },
    { sitting: SETTLING, isTaken: false },
    { sitting: OWED, isTaken: false },
  ])("$sitting.status: isSeatTaken is $isTaken", ({ sitting, isTaken }) => {
    expect(isSeatTaken([OTHER_PLAYER, sitting], 3)).toBe(isTaken);
  });

  test.each([
    { check: isPlaying, sitting: SEATED, expected: true },
    { check: isPlaying, sitting: SETTLING, expected: true },
    { check: isPlaying, sitting: OWED, expected: false },
    { check: isSettling, sitting: SEATED, expected: false },
    { check: isSettling, sitting: SETTLING, expected: true },
    { check: isSettling, sitting: OWED, expected: false },
    { check: isOwed, sitting: SEATED, expected: false },
    { check: isOwed, sitting: SETTLING, expected: false },
    { check: isOwed, sitting: OWED, expected: true },
    { check: hasLeftUnpaid, sitting: SEATED, expected: false },
    { check: hasLeftUnpaid, sitting: SETTLING, expected: true },
    { check: hasLeftUnpaid, sitting: OWED, expected: true },
  ])(
    "$sitting.status: $check.name is $expected",
    ({ check, sitting, expected }) => {
      expect(check([OTHER_PLAYER, sitting], "ann")).toBe(expected);
    },
  );

  test.each([
    { check: isPlaying, sitting: SEATED },
    { check: isSettling, sitting: SETTLING },
    { check: isOwed, sitting: OWED },
    { check: hasLeftUnpaid, sitting: OWED },
  ])(
    "$check.name says nothing of another player's sitting",
    ({ check, sitting }) => {
      expect(check([sitting], "bob")).toBe(false);
    },
  );
});

describe("the seated sitting with a ref", () => {
  test("is the stored one itself", () => {
    expect(
      findSeated([OTHER_PLAYER, SEATED], { ref: "a", userId: "ann" }),
    ).toBe(SEATED);
  });

  test.each([
    { why: "has another ref", sitting: SEATED, ref: "z", userId: "ann" },
    { why: "is another player's", sitting: SEATED, ref: "a", userId: "bob" },
    { why: "is settling", sitting: SETTLING, ref: "a", userId: "ann" },
    { why: "is owed", sitting: OWED, ref: "a", userId: "ann" },
  ])("isn't found when it $why", ({ sitting, ref, userId }) => {
    expect(findSeated([sitting], { ref, userId })).toBeUndefined();
  });
});
