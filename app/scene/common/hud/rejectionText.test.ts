import { describe, expect, it } from "vitest";

import { rejectionText } from "@/scene/common/hud/rejectionText";

describe("rejectionText", () => {
  it("says when the session has ended", () => {
    expect(rejectionText({ reason: "sessionEnded", sent: null })).toBe(
      "Your session has ended. Refresh the page.",
    );
  });

  it.each([
    ["handInTheWay", "Finish your round before you leave."],
    ["ballRolling", "Wait for the ball to land."],
    ["lobbyFull", "That lobby is full."],
    ["lobbyGone", "That lobby isn’t open."],
  ] as const)("says what held Back for %s", (reason, text) => {
    expect(rejectionText({ reason, sent: null })).toBe(text);
  });

  it("says bets are locked for a bet that came too late", () => {
    const sent = {
      kind: "act",
      seat: 3,
      action: { type: "bet", amountCents: 1000 },
    } as const;

    expect(rejectionText({ reason: "wrongPhase", sent })).toBe(
      "Bets are already locked.",
    );
  });

  it("is general for a hand's action at the wrong time", () => {
    const sent = { kind: "act", seat: 3, action: { type: "hit" } } as const;

    expect(rejectionText({ reason: "wrongPhase", sent })).toBe(
      "You can’t do that now.",
    );
  });
});
