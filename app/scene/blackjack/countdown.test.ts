import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type {
  Hand,
  PublicView,
  SeatNumber,
  TableIntent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { openCountdown, timeWarningText } from "@/scene/blackjack/countdown";

const YOU = 3;
const OTHER = 5;
const STILL_TO_BET = 7;
const BET_CENTS = 1000;
const LEFT_SECONDS = 10;
// You get 10-9 and seat 5 gets 10-8, against the dealer's ace and 7.
const ACE_UP: Hand = ["ST", "HT", "DA", "S9", "H8", "C7"];
// The same hands against the dealer's 7 and 10.
const SEVEN_UP: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: BET_CENTS };
}

function viewAfter(
  shoeTop: Hand,
  intents: ReadonlyArray<TableIntent>,
  seats: ReadonlyArray<SeatNumber> = [YOU, OTHER],
): PublicView {
  let state = seatedTable(seats, { shoeTop });
  for (const intent of intents) {
    state = applied(state, intent).state;
  }
  return publicView(viewFor(state, []));
}

const BOTH_BET = [bet(YOU), bet(OTHER)];

describe("openCountdown", () => {
  it("is null before anyone bets", () => {
    expect(openCountdown(viewAfter(SEVEN_UP, []), YOU)).toBeNull();
  });

  it("is yours until you've bet", () => {
    const view = viewAfter(SEVEN_UP, [bet(OTHER)]);

    expect(openCountdown(view, YOU)).toMatchObject({
      timer: "betting",
      lengthMs: view.rules.bettingWindowMs,
      isYours: true,
    });
  });

  it("isn't yours once you've bet", () => {
    const view = viewAfter(SEVEN_UP, [bet(OTHER)]);

    expect(openCountdown(view, OTHER)?.isYours).toBe(false);
  });

  it("isn't yours once you sit out", () => {
    const view = viewAfter(
      SEVEN_UP,
      [bet(OTHER), { type: "sitOut", seat: YOU }],
      [YOU, OTHER, STILL_TO_BET],
    );

    expect(openCountdown(view, YOU)?.isYours).toBe(false);
  });

  it("is yours while your insurance answer is open", () => {
    const view = viewAfter(ACE_UP, BOTH_BET);

    expect(openCountdown(view, YOU)).toMatchObject({
      timer: "insurance",
      lengthMs: view.rules.insuranceWindowMs,
      isYours: true,
    });
  });

  it("isn't yours once you've answered", () => {
    const view = viewAfter(ACE_UP, [
      ...BOTH_BET,
      { type: "insurance", seat: YOU, take: false },
    ]);

    expect(openCountdown(view, YOU)?.isYours).toBe(false);
  });

  it("is yours on your turn", () => {
    const view = viewAfter(SEVEN_UP, BOTH_BET);

    expect(openCountdown(view, YOU)).toMatchObject({
      timer: "turn",
      lengthMs: view.rules.turnTimeoutMs,
      isYours: true,
    });
  });

  it("isn't yours on another player's turn", () => {
    expect(openCountdown(viewAfter(SEVEN_UP, BOTH_BET), OTHER)?.isYours).toBe(
      false,
    );
  });

  it("isn't yours while you watch", () => {
    expect(openCountdown(viewAfter(SEVEN_UP, BOTH_BET), null)?.isYours).toBe(
      false,
    );
  });
});

describe("timeWarningText", () => {
  it.each([
    { timer: "betting", text: "10 seconds left to bet." },
    { timer: "insurance", text: "10 seconds left to answer." },
    { timer: "turn", text: "10 seconds left to play your hand." },
  ] as const)("names what the $timer window is for", ({ timer, text }) => {
    expect(timeWarningText(timer, LEFT_SECONDS)).toBe(text);
  });

  it("counts one second as one", () => {
    expect(timeWarningText("turn", 1)).toContain("1 second left");
  });
});
