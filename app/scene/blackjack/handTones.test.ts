import { describe, expect, it } from "vitest";

import type { HandRow } from "@/scene/blackjack/handRows";
import { amountTagTone, badgeTone } from "@/scene/blackjack/handTones";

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
  it("colors a bust before the round settles", () => {
    expect(badgeTone(BUSTED)).toBe("bg-negative text-negative-text");
  });

  it("leaves a settled hand's badge neutral", () => {
    expect(badgeTone(WON)).toBe("");
  });
});

describe("amountTagTone", () => {
  it("keeps the dark tag while the bet is out", () => {
    expect(amountTagTone(PLAYING)).toBe("bg-black/60 text-white");
  });

  it("keeps a win's text color on its fill", () => {
    expect(amountTagTone(WON)).toBe("bg-positive text-positive-text");
  });

  it("keeps a loss's text color on its fill", () => {
    expect(amountTagTone(LOST)).toBe("bg-negative text-negative-text");
  });

  it("gives a push the neutral colors", () => {
    expect(amountTagTone(PUSHED)).toBe("bg-surface text-text");
  });
});
