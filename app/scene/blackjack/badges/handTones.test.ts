import { describe, expect, it } from "vitest";

import type { HandRow } from "@/scene/blackjack/badges/handRows";
import { amountTone, badgeTone } from "@/scene/blackjack/badges/handTones";

const PLAYING: HandRow = {
  key: 0,
  seat: 3,
  cards: ["H9", "S7"],
  isNatural: false,
  isActing: true,
  betCents: 2500,
  result: null,
  netCents: null,
  departed: false,
  isSplit: false,
};

const BUSTED: HandRow = {
  ...PLAYING,
  cards: ["H9", "S7", "DK"],
  isActing: false,
  result: "bust",
};

const WON: HandRow = {
  ...PLAYING,
  isActing: false,
  betCents: null,
  result: "win",
  netCents: 2500,
};

const LOST: HandRow = { ...WON, result: "lose", netCents: -2500 };
const PUSHED: HandRow = { ...WON, result: "push", netCents: 0 };

describe("badgeTone", () => {
  it("is brass while the hand is played, outline included", () => {
    expect(badgeTone(PLAYING, false)).toBe(
      "border-accent bg-accent text-accent-text",
    );
  });

  it("is brick for a bust before the round settles", () => {
    expect(badgeTone(BUSTED, true)).toBe("bg-loss text-loss-text");
  });

  it("is brass for your win", () => {
    expect(badgeTone(WON, true)).toContain("bg-accent text-accent-text");
  });

  it("stays dark for someone else's win", () => {
    expect(badgeTone(WON, false)).toBe("bg-surface text-text");
  });

  it("stays dark for a loss", () => {
    expect(badgeTone(LOST, true)).toBe("bg-surface text-text");
  });
});

describe("amountTone", () => {
  it("is dark while the bet is out", () => {
    expect(amountTone(PLAYING)).toBe("bg-surface text-text");
  });

  it("is brass for a win", () => {
    expect(amountTone(WON)).toBe("bg-accent text-accent-text");
  });

  it("is brick for a loss", () => {
    expect(amountTone(LOST)).toBe("bg-loss text-loss-text");
  });

  it("is dark for a push", () => {
    expect(amountTone(PUSHED)).toBe("bg-surface text-text");
  });
});
