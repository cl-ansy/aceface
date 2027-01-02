import { describe, expect, test } from "vitest";

import { actionRefusal, isHeldBack, sitRefusal } from "./refusals.ts";
import type { TableSession } from "./tableSessions.ts";

const SEQ = 40;
const ANN = { userId: "ann", movedSeq: 0 };

const ANN_SEATED: TableSession<number> = {
  ref: "a",
  seat: 3,
  userId: "ann",
  status: "seated",
  owedCents: 0,
  markerKeys: [],
};
const ANN_SETTLING: TableSession<number> = {
  ...ANN_SEATED,
  status: "settling",
};
const ANN_OWED: TableSession<number> = { ...ANN_SEATED, status: "owed" };
const BOB_SEATED: TableSession<number> = {
  ...ANN_SEATED,
  ref: "b",
  seat: 5,
  userId: "bob",
};
const BOB_SITTING_DOWN = { ref: "c", seat: 7, userId: "bob" };

describe("a sit", () => {
  const EMPTY = { tableSessions: [], pendingSit: null };

  test("is let through at a free seat", () => {
    const record = { ...EMPTY, tableSessions: [BOB_SEATED] };

    expect(sitRefusal(record, ANN, { seat: 3, seq: SEQ })).toBeNull();
  });

  test("is refused in a taken seat", () => {
    const record = { ...EMPTY, tableSessions: [BOB_SEATED] };

    expect(sitRefusal(record, ANN, { seat: 5, seq: SEQ })).toBe("seatTaken");
  });

  test("is let through where a player has left a hand in the round", () => {
    const record = {
      ...EMPTY,
      tableSessions: [{ ...BOB_SEATED, status: "settling" as const }],
    };

    expect(sitRefusal(record, ANN, { seat: 5, seq: SEQ })).toBeNull();
  });

  test("is refused while the player's last hand is in the round", () => {
    const record = { ...EMPTY, tableSessions: [ANN_SETTLING] };

    expect(sitRefusal(record, ANN, { seat: 1, seq: SEQ })).toBe(
      "handUnsettled",
    );
  });

  test("is refused while the player's payout is on its way", () => {
    const record = { ...EMPTY, tableSessions: [ANN_OWED] };

    expect(sitRefusal(record, ANN, { seat: 1, seq: SEQ })).toBe("tableBusy");
  });

  test("isn't held up by another player's payout", () => {
    const record = {
      ...EMPTY,
      tableSessions: [{ ...BOB_SEATED, status: "owed" as const }],
    };

    expect(sitRefusal(record, ANN, { seat: 5, seq: SEQ })).toBeNull();
  });

  test("is refused while another player is sitting down", () => {
    const record = { ...EMPTY, pendingSit: BOB_SITTING_DOWN };

    expect(sitRefusal(record, ANN, { seat: 3, seq: SEQ })).toBe("tableBusy");
  });

  test("is late from before the player last sat or left", () => {
    const moved = { ...ANN, movedSeq: SEQ + 1 };

    expect(sitRefusal(EMPTY, moved, { seat: 3, seq: SEQ })).toBe("tooLate");
  });

  test("isn't late from the view the player last sat or left in", () => {
    const moved = { ...ANN, movedSeq: SEQ };

    expect(sitRefusal(EMPTY, moved, { seat: 3, seq: SEQ })).toBeNull();
  });

  describe("with more than one thing wrong", () => {
    const record = {
      tableSessions: [ANN_SETTLING, BOB_SEATED],
      pendingSit: BOB_SITTING_DOWN,
    };

    test("is late first", () => {
      const moved = { ...ANN, movedSeq: SEQ + 1 };

      expect(sitRefusal(record, moved, { seat: 5, seq: SEQ })).toBe("tooLate");
    });

    test("has an unsettled hand before a taken seat", () => {
      expect(sitRefusal(record, ANN, { seat: 5, seq: SEQ })).toBe(
        "handUnsettled",
      );
    });

    test("has a taken seat before a busy table", () => {
      const cat = { ...ANN, userId: "cat" };

      expect(sitRefusal(record, cat, { seat: 5, seq: SEQ })).toBe("seatTaken");
    });
  });
});

describe("an action", () => {
  const RECORD = { tableSessions: [ANN_SEATED, BOB_SEATED] };

  test("is let through at the player's own seat", () => {
    const refusal = actionRefusal(RECORD, ANN, { seat: 3, seq: SEQ }, false);

    expect(refusal).toBeNull();
  });

  test("is refused at another player's seat", () => {
    const refusal = actionRefusal(RECORD, ANN, { seat: 5, seq: SEQ }, false);

    expect(refusal).toBe("notSeated");
  });

  test.each([ANN_SETTLING, ANN_OWED])(
    "is refused at a seat the player has left, while they're $status",
    (tableSession) => {
      const refusal = actionRefusal(
        { tableSessions: [tableSession] },
        ANN,
        { seat: 3, seq: SEQ },
        false,
      );

      expect(refusal).toBe("notSeated");
    },
  );

  test("is late when the game says so", () => {
    const refusal = actionRefusal(RECORD, ANN, { seat: 3, seq: SEQ }, true);

    expect(refusal).toBe("tooLate");
  });

  test("is late from before the player left and sat again", () => {
    const moved = { ...ANN, movedSeq: SEQ + 1 };

    const refusal = actionRefusal(RECORD, moved, { seat: 3, seq: SEQ }, false);

    expect(refusal).toBe("tooLate");
  });

  test("isn't late from the view the player last sat in", () => {
    const moved = { ...ANN, movedSeq: SEQ };

    const refusal = actionRefusal(RECORD, moved, { seat: 3, seq: SEQ }, false);

    expect(refusal).toBeNull();
  });

  test("has the wrong seat before being late", () => {
    const refusal = actionRefusal(RECORD, ANN, { seat: 5, seq: SEQ }, true);

    expect(refusal).toBe("notSeated");
  });
});

describe("a table that isn't open", () => {
  const BETWEEN = { seq: SEQ, rules: {}, round: null, nextDeadline: null };
  const IN_ROUND = { ...BETWEEN, round: { departedSeats: [] } };

  test.each(["paused", "closing", "closed"] as const)(
    "holds back a bet between rounds while it's %s",
    (standing) => {
      const record = { standing, state: BETWEEN };

      expect(isHeldBack(record, { type: "bet" })).toBe(true);
    },
  );

  test("lets a round in play go on", () => {
    const record = { standing: "closing", state: IN_ROUND } as const;

    expect(isHeldBack(record, { type: "hit" })).toBe(false);
  });

  test("lets a player leave between rounds", () => {
    const record = { standing: "paused", state: BETWEEN } as const;

    expect(isHeldBack(record, { type: "leave" })).toBe(false);
  });
});

test("an open table holds nothing back", () => {
  const state = { seq: SEQ, rules: {}, round: null, nextDeadline: null };

  expect(isHeldBack({ standing: "open", state }, { type: "bet" })).toBe(false);
});
