import { describe, expect, it } from "vitest";

import type { PlayerAction, PlayerActionType } from "./intents.ts";
import { clientMessageSchema } from "./messages.ts";

const ACTIONS: { [Type in PlayerActionType]: PlayerAction & { type: Type } } = {
  bet: { type: "bet", amountCents: 1000 },
  withdrawBet: { type: "withdrawBet" },
  sitOut: { type: "sitOut" },
  leave: { type: "leave" },
  insurance: { type: "insurance", take: true },
  evenMoney: { type: "evenMoney", take: false },
  hit: { type: "hit" },
  stand: { type: "stand" },
  double: { type: "double" },
  split: { type: "split" },
  surrender: { type: "surrender" },
};

function parses(message: unknown): boolean {
  return clientMessageSchema.safeParse(message).success;
}

describe("clientMessageSchema", () => {
  it.each(Object.values(ACTIONS))("takes $type for a seat", (action) => {
    const message = { type: "act", seat: 3, seq: 7, action };

    expect(clientMessageSchema.parse(message)).toEqual(message);
  });

  it("takes a seat to sit in", () => {
    const message = { type: "sit", seat: 3, seq: 7 };

    expect(clientMessageSchema.parse(message)).toEqual(message);
  });

  const HOST_INTENTS = [
    { type: "join", balanceCents: 1000 },
    { type: "credit", amountCents: 1000 },
    { type: "timerExpired", deadlineId: 1 },
    { type: "shuffle", order: ["HA"] },
  ];

  it.each(HOST_INTENTS)("refuses the host's $type", (action) => {
    expect(parses({ type: "act", seat: 3, seq: 7, action })).toBe(false);
  });

  const MALFORMED: ReadonlyArray<[string, unknown]> = [
    ["no seat", { type: "act", seq: 7, action: { type: "hit" } }],
    ["seat 0", { type: "act", seat: 0, seq: 7, action: { type: "hit" } }],
    ["seat 8", { type: "act", seat: 8, seq: 7, action: { type: "hit" } }],
    [
      "a seat as text",
      { type: "act", seat: "3", seq: 7, action: { type: "hit" } },
    ],
    ["no action", { type: "act", seat: 3, seq: 7 }],
    ["a sit with no seat", { type: "sit", seq: 7 }],
    ["a sit at seat 8", { type: "sit", seat: 8, seq: 7 }],
    [
      "a sit with an amount",
      { type: "sit", seat: 3, seq: 7, amountCents: 1000 },
    ],
    ["a sit with no seq", { type: "sit", seat: 3 }],
    [
      "an action with no seq",
      { type: "act", seat: 3, action: { type: "hit" } },
    ],
    ["a seq below zero", { type: "sit", seat: 3, seq: -1 }],
    ["a seq as text", { type: "sit", seat: 3, seq: "7" }],
    ["another message type", { type: "hit", seat: 3, seq: 7 }],
    [
      "a bet as text",
      {
        type: "act",
        seat: 3,
        seq: 7,
        action: { type: "bet", amountCents: "1000" },
      },
    ],
    [
      "a bet of part of a cent",
      {
        type: "act",
        seat: 3,
        seq: 7,
        action: { type: "bet", amountCents: 0.5 },
      },
    ],
    [
      "an insurance answer that says neither",
      { type: "act", seat: 3, seq: 7, action: { type: "insurance" } },
    ],
    [
      "an extra field",
      {
        type: "act",
        seat: 3,
        seq: 7,
        action: { type: "hit" },
        balanceCents: 1,
      },
    ],
    [
      "an extra field in the action",
      { type: "act", seat: 3, seq: 7, action: { type: "hit", seat: 5 } },
    ],
  ];

  const UNSAFE_AMOUNTS = [Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1];

  it.each(UNSAFE_AMOUNTS)("refuses a bet of %s", (amountCents) => {
    const action = { type: "bet", amountCents };

    expect(parses({ type: "act", seat: 3, seq: 7, action })).toBe(false);
  });

  it.each(MALFORMED)("refuses %s", (_, message) => {
    expect(parses(message)).toBe(false);
  });
});
