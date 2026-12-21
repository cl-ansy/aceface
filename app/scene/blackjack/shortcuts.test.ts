import { describe, expect, it } from "vitest";

import type { LegalAction } from "@aceface/engine/blackjack";

import {
  isTextEntry,
  shortcutAction,
  SHORTCUTS,
} from "@/scene/blackjack/shortcuts";

describe("SHORTCUTS", () => {
  it("gives each key one action", () => {
    const keys = SHORTCUTS.map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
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
  ] as const)("sends %s as %s when it's legal", (key, action) => {
    expect(shortcutAction(key, [action])).toEqual({ type: action });
  });

  it.each(["H", "S", "D", "P", "R", "W", "I", "N"])(
    "does nothing for %s when its action isn't legal",
    (key) => {
      const actions: ReadonlyArray<LegalAction> = ["sitOut"];

      expect(shortcutAction(key, actions)).toBeNull();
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
