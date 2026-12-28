import { describe, expect, it } from "vitest";

import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";

import {
  describeSessions,
  play,
  SESSIONS,
} from "@/scene/blackjack/timeline/purseSimulation";

describeSessions(1);

describe("the random sessions", () => {
  it("credit a seat whose purse still holds chips", () => {
    const credited = SESSIONS.some((session) =>
      play(session).events.some(
        (event) =>
          event.type === "seatCredited" &&
          event.balanceCents - event.amountCents >= CENTS_PER_CREDIT,
      ),
    );

    expect(credited).toBe(true);
  });
});
