import { describe, expect, test } from "vitest";

import {
  findSeated,
  hasLeftUnpaid,
  isOwed,
  isPlaying,
  isSeatTaken,
  isSettling,
  seatedSittings,
  seatsOf,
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
