import { describe, expect, it } from "vitest";

import { publicView, viewFor } from "@aceface/engine/blackjack";
import type { Hand, SeatNumber, TableIntent } from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import { roundTitle } from "@/scene/blackjack/bar/roundTitle";

const YOU = 3;
const OTHER = 5;
// Seat 3 gets 10-9 and seat 5 gets 10-8, against the dealer's 7 or ace.
const SEVEN_UP: Hand = ["ST", "HT", "D7", "S9", "H8", "CT"];
const ACE_UP: Hand = ["ST", "HT", "DA", "S9", "H8", "C7"];

function bet(seat: SeatNumber): TableIntent {
  return { type: "bet", seat, amountCents: 1000 };
}

/** Your title after these intents, at a table you share with seat 5. */
function titleAfter(
  intents: ReadonlyArray<TableIntent>,
  { shoeTop = SEVEN_UP, isRoundOpen = true } = {},
): string {
  let state = seatedTable([YOU, OTHER], { shoeTop });
  for (const intent of intents) {
    state = applied(state, intent).state;
  }
  return roundTitle(publicView(viewFor(state, [YOU])), YOU, isRoundOpen);
}

const DEALT = [bet(YOU), bet(OTHER)];
const STAND = { type: "stand", seat: YOU } as const;
const OTHER_STANDS = { type: "stand", seat: OTHER } as const;

describe("roundTitle", () => {
  it("asks for a bet before anyone has placed one", () => {
    expect(titleAfter([])).toBe("Place a bet");
  });

  it("asks for a bet once someone else has opened the window", () => {
    expect(titleAfter([bet(OTHER)])).toBe("Place a bet");
  });

  it("waits for the others once your bet is in", () => {
    expect(titleAfter([bet(YOU)])).toBe("Waiting for other bets");
  });

  it("says you're sitting out", () => {
    const other = { type: "join", seat: 6, balanceCents: 100_000 } as const;

    expect(titleAfter([other, bet(OTHER), { type: "sitOut", seat: YOU }])).toBe(
      "Sitting out",
    );
  });

  it("is Dealing until the round opens", () => {
    expect(titleAfter(DEALT, { isRoundOpen: false })).toBe("Dealing");
  });

  it("is your move on your turn", () => {
    expect(titleAfter(DEALT)).toBe("Your move");
  });

  it("is another player's turn once you've stood", () => {
    expect(titleAfter([...DEALT, STAND])).toBe("Another player’s turn");
  });

  it("offers you insurance", () => {
    expect(titleAfter(DEALT, { shoeTop: ACE_UP })).toBe("Insurance");
  });

  it("waits for the others once you've answered insurance", () => {
    const decline = { type: "insurance", seat: YOU, take: false } as const;

    expect(titleAfter([...DEALT, decline], { shoeTop: ACE_UP })).toBe(
      "Waiting for other players",
    );
  });

  it("says when you can bet while a round goes on without you", () => {
    expect(titleAfter([bet(OTHER), { type: "sitOut", seat: YOU }])).toBe(
      "You can bet next round",
    );
  });

  it("isn't your move for the hand of whoever had your seat before", () => {
    const leave = { type: "leave", seat: YOU } as const;
    const join = { type: "join", seat: YOU, balanceCents: 100_000 } as const;

    expect(titleAfter([...DEALT, leave, join])).toBe("You can bet next round");
  });

  it("says the round is over", () => {
    expect(titleAfter([...DEALT, STAND, OTHER_STANDS])).toBe("Round over");
  });

  it("asks for a bet when the next window opens over the last round", () => {
    expect(titleAfter([...DEALT, STAND, OTHER_STANDS, bet(OTHER)])).toBe(
      "Place a bet",
    );
  });
});
