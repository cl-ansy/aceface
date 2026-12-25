import { describe, expect, it } from "vitest";

import {
  isTextEntry,
  keyAction,
  shortcutAction,
  SHORTCUTS,
  TABLE_KEYS,
} from "@/scene/blackjack/bar/shortcuts";
import type { KeyContext } from "@/scene/blackjack/bar/shortcuts";

describe("SHORTCUTS", () => {
  it("gives each key one action", () => {
    const keys = SHORTCUTS.map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lists every table action's key", () => {
    const listed = SHORTCUTS.map(({ key }) => key);
    const keys = Object.values(TABLE_KEYS).flatMap((actionKeys) =>
      actionKeys === null || typeof actionKeys === "string"
        ? (actionKeys ?? [])
        : [actionKeys.take, actionKeys.decline],
    );

    expect(listed).toEqual(expect.arrayContaining(keys));
  });
});

describe("shortcutAction", () => {
  it.each([
    ["H", "hit"],
    ["S", "stand"],
    ["D", "double"],
    ["P", "split"],
    ["R", "surrender"],
    ["W", "withdrawBet"],
    ["O", "sitOut"],
    ["L", "leave"],
  ] as const)("sends %s as %s when it's legal", (key, action) => {
    expect(shortcutAction(key, [action])).toEqual({ type: action });
  });

  it.each(["H", "S", "D", "P", "R", "W", "O", "L", "I", "N"])(
    "does nothing for %s when its action isn't legal",
    (key) => {
      expect(shortcutAction(key, [])).toBeNull();
    },
  );

  it("takes insurance on I", () => {
    expect(shortcutAction("I", ["insurance"])).toEqual({
      type: "insurance",
      take: true,
    });
  });

  it("declines even money on N when even money is offered", () => {
    expect(shortcutAction("N", ["evenMoney"])).toEqual({
      type: "evenMoney",
      take: false,
    });
  });

  it("ignores a key with no shortcut", () => {
    expect(shortcutAction("Z", ["hit"])).toBeNull();
  });
});

describe("keyAction", () => {
  const IDLE: KeyContext = {
    actions: [],
    betCents: null,
    canTakeMarker: false,
  };

  it("takes a marker on M while you're broke", () => {
    expect(keyAction("M", { ...IDLE, canTakeMarker: true })).toEqual({
      kind: "takeMarker",
    });
  });

  it("does nothing on M while you can still bet", () => {
    expect(keyAction("M", IDLE)).toBeNull();
  });

  it("places the bet on B when there's one to place", () => {
    expect(keyAction("B", { ...IDLE, betCents: 500 })).toEqual({
      kind: "send",
      action: { type: "bet", amountCents: 500 },
    });
  });

  it("does nothing on B with no bet to place", () => {
    expect(keyAction("B", IDLE)).toBeNull();
  });

  it("sends a legal play action", () => {
    expect(keyAction("H", { ...IDLE, actions: ["hit"] })).toEqual({
      kind: "send",
      action: { type: "hit" },
    });
  });
});

describe("isTextEntry", () => {
  it("counts a text input", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "text" })).toBe(true);
  });

  it("counts a numeric input", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "number" })).toBe(true);
  });

  it("leaves out a button", () => {
    expect(isTextEntry({ tagName: "BUTTON" })).toBe(false);
  });

  it("leaves out a checkbox", () => {
    expect(isTextEntry({ tagName: "INPUT", type: "checkbox" })).toBe(false);
  });

  it("counts a select", () => {
    expect(isTextEntry({ tagName: "SELECT" })).toBe(true);
  });

  it("counts an editable element", () => {
    expect(isTextEntry({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
});
