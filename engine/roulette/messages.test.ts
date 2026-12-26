import { describe, expect, it } from "vitest";

import type { PlayerAction, PlayerActionType } from "./intents.ts";
import { clientMessageSchema } from "./messages.ts";
import { SPOTS } from "./spots.ts";

/** The Worker closes a socket that sends more, in `worker/table/tableObject.ts`. */
const MAX_MESSAGE_BYTES = 4096;
const TEN_THOUSAND_CREDITS_CENTS = 1_000_000;

const ACTIONS: { [Type in PlayerActionType]: PlayerAction & { type: Type } } = {
  setBets: { type: "setBets", bets: { "17": 1000, "00-2-3": 500, red: 100 } },
  ready: { type: "ready" },
  leave: { type: "leave" },
};

function act(action: unknown) {
  return { type: "act", seat: 8, seq: 7, action };
}

function parses(message: unknown): boolean {
  return clientMessageSchema.safeParse(message).success;
}

describe("clientMessageSchema", () => {
  it.each(Object.values(ACTIONS))("takes $type for a seat", (action) => {
    expect(clientMessageSchema.parse(act(action))).toEqual(act(action));
  });

  it("takes a seat to sit in", () => {
    const message = { type: "sit", seat: 8, seq: 7 };

    expect(clientMessageSchema.parse(message)).toEqual(message);
  });

  it("takes a bet on every spot in one message a table accepts", () => {
    const bets = Object.fromEntries(
      SPOTS.map(({ id }) => [id, TEN_THOUSAND_CREDITS_CENTS]),
    );
    const message = {
      ...act({ type: "setBets", bets }),
      seq: Number.MAX_SAFE_INTEGER,
    };

    expect(parses(message)).toBe(true);
    expect(JSON.stringify(message).length).toBeLessThan(MAX_MESSAGE_BYTES);
  });

  it.each([
    { type: "join", balanceCents: 1000 },
    { type: "credit", amountCents: 1000 },
    { type: "timerExpired", deadlineId: 1 },
  ])("refuses the host's $type", (action) => {
    expect(parses(act(action))).toBe(false);
  });

  it.each(["0-00-1-2-3", "37", "18-17", "3-4", "", "toString"])(
    "refuses a bet on the unknown spot %j",
    (spotId) => {
      const bets = Object.fromEntries([[spotId, 1000]]);

      expect(parses(act({ type: "setBets", bets }))).toBe(false);
    },
  );

  it("drops a __proto__ from the layout", () => {
    const bets = Object.fromEntries([
      ["__proto__", 1000],
      ["red", 1000],
    ]);

    expect(clientMessageSchema.parse(act({ type: "setBets", bets }))).toEqual(
      act({ type: "setBets", bets: { red: 1000 } }),
    );
  });

  it.each([0.5, Number.NaN, Infinity, "1000", null])(
    "refuses an amount of %s",
    (amount) => {
      expect(parses(act({ type: "setBets", bets: { red: amount } }))).toBe(
        false,
      );
    },
  );

  it.each([
    ["seat 0", { type: "sit", seat: 0, seq: 7 }],
    ["seat 9", { type: "sit", seat: 9, seq: 7 }],
    ["a sit with no seq", { type: "sit", seat: 1 }],
    ["bets with no layout", act({ type: "setBets" })],
    ["an extra field in the action", act({ type: "ready", seat: 5 })],
  ])("refuses %s", (_, message) => {
    expect(parses(message)).toBe(false);
  });
});
