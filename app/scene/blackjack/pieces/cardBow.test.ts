import { describe, expect, it } from "vitest";

import { publicView } from "@aceface/engine/blackjack";

import { cardBow } from "@/scene/blackjack/pieces/cardBow";
import { FACE_DOWN_BOW } from "@/scene/blackjack/pieces/cardRests";
import { cardLayout, SHOE_POSE } from "@/scene/blackjack/pieces/layout";
import {
  FACE_DOWN_ROLL,
  FACE_UP_ROLL,
  isFaceDown,
} from "@/scene/blackjack/pieces/pose";
import { DRAWN_POSE } from "@/scene/blackjack/timeline/paths";
import { messageTable } from "@/scene/blackjack/timeline/testing";

const SEAT = 3;
// Seat 3 hits to five cards against the dealer's hole card.
const FIVE_CARD_SHOE = ["H2", "D7", "H3", "C8", "S2", "C3", "D4"] as const;

describe("cardBow", () => {
  it("keeps the shoe's card flat", () => {
    expect(cardBow(SHOE_POSE)).toBeCloseTo(0);
  });

  it("bows a card lying face up whole", () => {
    expect(cardBow({ ...DRAWN_POSE, roll: FACE_UP_ROLL })).toBe(1);
  });

  it("keeps a card lying face down nearly flat", () => {
    expect(cardBow(DRAWN_POSE)).toBe(FACE_DOWN_BOW);
  });

  it("flattens a card standing on its edge as it turns", () => {
    expect(
      cardBow({ ...DRAWN_POSE, roll: (FACE_UP_ROLL + FACE_DOWN_ROLL) / 2 }),
    ).toBeCloseTo(0);
  });

  it("bows every face-up card resting in a hand, however it tilts", () => {
    const table = messageTable([SEAT], [...FIVE_CARD_SHOE]);
    table.bet();
    table.act({ type: "hit" });
    const hit = table.act({ type: "hit" });
    const cards = [...cardLayout(publicView(hit.view)).entries()].filter(
      ([key, { pose }]) => key !== "shoe" && !isFaceDown(pose),
    );

    expect(cards.map(([, { pose }]) => cardBow(pose))).toEqual(
      cards.map(() => 1),
    );
  });
});
