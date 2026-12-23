import { describe, expect, it } from "vitest";

import type { SeatNumber, Hand } from "@aceface/engine/blackjack";
import { DEFAULT_TABLE_RULES, MARKER_CENTS } from "@aceface/engine/blackjack";

import type { TableMessage } from "@/connection/TableConnection";
import { formatCredits } from "@/lib/currency";
import { announce, announcement, spokenCard } from "@/scene/blackjack/announce";
import { messageTable } from "@/scene/blackjack/timeline/testing";
import { createTimeline } from "@/scene/blackjack/timeline/timeline";
import type { LandedEvent } from "@/scene/blackjack/timeline/timeline";

const SEAT = 3;
const OTHER_SEAT = 4;
const LATER_MS = 60_000;
const BET = formatCredits(DEFAULT_TABLE_RULES.minBetCents);
// 10-6 against the dealer's 7 up and 8 in the hole, then a king.
const TEN_SIX_SHOE: Hand = ["ST", "D7", "H6", "C8", "SK"];
// 10-6 against an ace up, with a king in the hole.
const ACE_UP_SHOE: Hand = ["ST", "HA", "H6", "SK"];
// 10-6 against a king up, with a 7 or an ace in the hole.
const PEEK_CLEARS_SHOE: Hand = ["ST", "HK", "H6", "C7"];
const DEALER_BLACKJACK_SHOE: Hand = ["ST", "HK", "H6", "SA"];
const NO_DEALER_BLACKJACK = "The dealer doesn't have blackjack.";
// A blackjack against an ace up.
const EVEN_MONEY_SHOE: Hand = ["SA", "HA", "SK", "C8"];

type Table = ReturnType<typeof messageTable>;
type Step = (table: Table) => TableMessage;

const bet: Step = (table) => table.bet();
const hit: Step = (table) => table.act({ type: "hit" });
const stand: Step = (table) => table.act({ type: "stand" });
const theirBet: Step = (table) => table.bet(OTHER_SEAT);
const credit: Step = (table) => table.credit(MARKER_CENTS);
const theirCredit: Step = (table) => table.credit(MARKER_CENTS, OTHER_SEAT);
const takeInsurance: Step = (table) =>
  table.act({ type: "insurance", take: true });

/** Plays the steps through a timeline and returns every event that landed, with its view. */
function landed(
  shoe: Hand,
  steps: ReadonlyArray<Step>,
  seats: ReadonlyArray<SeatNumber> = [SEAT],
): ReadonlyArray<LandedEvent> {
  const table = messageTable(seats, shoe);
  const timeline = createTimeline({ onWake: () => undefined });
  const all: Array<LandedEvent> = [];
  timeline.subscribe((_view, events) => {
    all.push(...events);
  });
  timeline.receive(table.snapshot(), 0);
  for (const [index, step] of steps.entries()) {
    const now = (index + 1) * LATER_MS;
    timeline.receive(step(table), now);
    timeline.advance(now + LATER_MS / 2);
  }
  return all;
}

function spoken(
  shoe: Hand,
  steps: ReadonlyArray<Step>,
): ReadonlyArray<string | null> {
  return landed(shoe, steps).map(({ event, view }) =>
    announce(event, view, SEAT),
  );
}

describe("spokenCard", () => {
  it("names a ten", () => {
    expect(spokenCard("ST")).toBe("ten of spades");
  });

  it("names an ace", () => {
    expect(spokenCard("HA")).toBe("ace of hearts");
  });
});

describe("announce", () => {
  it("speaks your card with your total", () => {
    expect(spoken(TEN_SIX_SHOE, [bet])).toContain(
      "You're dealt the six of hearts. 16.",
    );
  });

  it("speaks the dealer's upcard", () => {
    expect(spoken(TEN_SIX_SHOE, [bet])).toContain(
      "The dealer shows the seven of diamonds.",
    );
  });

  it("says nothing about the hole card when it's dealt", () => {
    const dealtFaceDown = landed(TEN_SIX_SHOE, [bet]).find(
      ({ event }) => event.type === "cardDealt" && event.faceDown,
    );

    expect(
      dealtFaceDown && announce(dealtFaceDown.event, dealtFaceDown.view, SEAT),
    ).toBeNull();
  });

  it("speaks your turn", () => {
    expect(spoken(TEN_SIX_SHOE, [bet])).toContain("Your turn.");
  });

  it("speaks your bust once, with the card that busts you", () => {
    const busts = spoken(TEN_SIX_SHOE, [bet, hit]).filter((line) =>
      line?.toLowerCase().includes("bust"),
    );

    expect(busts).toEqual(["You're dealt the king of spades. Bust."]);
  });

  it("speaks a peek that finds no blackjack", () => {
    expect(spoken(PEEK_CLEARS_SHOE, [bet])).toContain(NO_DEALER_BLACKJACK);
  });

  it("leaves a dealer blackjack to the hole card's reveal", () => {
    const lines = spoken(DEALER_BLACKJACK_SHOE, [bet]);

    expect(lines.filter((line) => line?.includes("lackjack"))).toEqual([
      "The dealer turns over the ace of spades. Blackjack.",
    ]);
  });

  it("speaks the hole card's reveal with the dealer's total", () => {
    expect(spoken(TEN_SIX_SHOE, [bet, stand])).toContain(
      "The dealer turns over the eight of clubs. 15.",
    );
  });

  it("speaks the dealer's draw with the dealer's total", () => {
    expect(spoken(TEN_SIX_SHOE, [bet, stand])).toContain(
      "The dealer draws the king of spades. Bust.",
    );
  });

  it("speaks a win with the net", () => {
    expect(spoken(TEN_SIX_SHOE, [bet, stand])).toContain(`You win ${BET}.`);
  });

  it("speaks a loss with the net", () => {
    expect(spoken(TEN_SIX_SHOE, [bet, hit])).toContain(`You lose ${BET}.`);
  });

  it("speaks an insurance offer", () => {
    expect(spoken(ACE_UP_SHOE, [bet])).toContain("Insurance is offered.");
  });

  it("speaks an even money offer", () => {
    expect(spoken(EVEN_MONEY_SHOE, [bet])).toContain("Even money is offered.");
  });

  it("speaks insurance paying", () => {
    expect(
      spoken(ACE_UP_SHOE, [bet, takeInsurance]).some((line) =>
        line?.startsWith("Insurance pays"),
      ),
    ).toBe(true);
  });

  it("speaks a new shoe", () => {
    const { view } = messageTable([SEAT], []).snapshot();

    expect(
      announce({ type: "shoeShuffled", seq: 1, cardCount: 312 }, view, SEAT),
    ).toBe("New shoe.");
  });

  it("says nothing about another seat's card", () => {
    const theirs = landed(
      TEN_SIX_SHOE,
      [theirBet, bet],
      [SEAT, OTHER_SEAT],
    ).find(
      ({ event }) =>
        event.type === "cardDealt" &&
        event.to !== "dealer" &&
        event.to.seat === OTHER_SEAT,
    );

    expect(theirs && announce(theirs.event, theirs.view, SEAT)).toBeNull();
  });

  it("speaks a credit to your seat", () => {
    expect(spoken(TEN_SIX_SHOE, [credit])).toContain(
      `You're credited ${formatCredits(MARKER_CENTS)}.`,
    );
  });

  it("says nothing about another seat's credit", () => {
    const theirs = landed(TEN_SIX_SHOE, [theirCredit], [SEAT, OTHER_SEAT]).find(
      ({ event }) => event.type === "seatCredited",
    );

    expect(theirs && announce(theirs.event, theirs.view, SEAT)).toBeNull();
  });
});

describe("announcement", () => {
  it("joins everything that landed together into one message", () => {
    const deal = landed(TEN_SIX_SHOE, [bet]);

    expect(announcement(deal, () => SEAT)).toBe(
      [
        "You're dealt the ten of spades. 10.",
        "The dealer shows the seven of diamonds.",
        "You're dealt the six of hearts. 16.",
        "Your turn.",
      ].join(" "),
    );
  });

  it("is null when nothing that landed speaks", () => {
    const quiet = landed(TEN_SIX_SHOE, [theirBet], [SEAT, OTHER_SEAT]);

    expect(announcement(quiet, () => SEAT)).toBeNull();
  });
});
