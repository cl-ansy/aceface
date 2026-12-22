import { describe, expect, test } from "vitest";

import { sittingsAfter } from "./sittings.ts";
import type { Sitting } from "./sittings.ts";

const SEATED: Sitting<number> = {
  ref: "a",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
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
