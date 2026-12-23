import { describe, expect, it } from "vitest";

import {
  bankruptcyOutcomeText,
  bankruptcyText,
} from "@/scene/blackjack/BankruptcyDialog";
import { debtText } from "@/scene/blackjack/DebtDialog";
import { rejectionText } from "@/scene/blackjack/rejectionText";
import { repaymentCents, repaymentSchema } from "@/scene/blackjack/repayment";

const MAX_CENTS = 145_000;

/** What the field says about this text, or undefined when it's fine. */
function complaint(credits: string): string | undefined {
  return repaymentSchema(MAX_CENTS).safeParse({ credits }).error?.issues[0]
    ?.message;
}

describe("repaymentSchema", () => {
  it.each(["1", "1450", "1,450", " 20 "])("takes %j", (credits) => {
    expect(complaint(credits)).toBeUndefined();
  });

  it.each(["", "7.50", "-5", "ten"])(
    "asks for whole credits, not %j",
    (text) => {
      expect(complaint(text)).toBe("Enter a whole number of credits");
    },
  );

  it("asks for at least a credit", () => {
    expect(complaint("0")).toBe("Pay back at least 1 credit");
  });

  it("stops at what you can pay", () => {
    expect(complaint("1451")).toBe("You can pay back up to 1,450 credits");
  });
});

describe("repaymentCents", () => {
  it("reads an amount with commas", () => {
    expect(repaymentCents("1,450")).toBe(MAX_CENTS);
  });
});

/** You owe 1,000 credits with an empty wallet. */
const OWING = {
  debtCents: 100_000,
  repayableCents: 0,
  isSeated: false,
  isWalletKnown: true,
};

describe("debtText", () => {
  it("says to leave your seat while you're seated", () => {
    expect(debtText({ ...OWING, isSeated: true })).toContain("leave your seat");
  });

  it("says when there's nothing to pay with", () => {
    expect(debtText(OWING)).toContain("nothing in your wallet");
  });

  it("says when your credits are still on their way", () => {
    expect(debtText({ ...OWING, isWalletKnown: false })).toContain(
      "on their way back",
    );
  });
});

describe("bankruptcyOutcomeText", () => {
  it("says when there's been no answer", () => {
    expect(bankruptcyOutcomeText("unanswered")).toBe(
      "No answer yet. Try again.",
    );
  });

  it("says when it was refused", () => {
    expect(bankruptcyOutcomeText("refused")).toContain("didn’t go through");
  });
});

describe("bankruptcyText", () => {
  it("says what debt it clears", () => {
    expect(bankruptcyText(200_000)).toContain(
      "clears the 2,000 credits you owe",
    );
  });

  it("says what you start again with", () => {
    expect(bankruptcyText(200_000)).toContain("start again with 1,000 credits");
  });
});

describe("rejectionText", () => {
  it("says bets are locked for a bet that came too late", () => {
    const sent = {
      kind: "act",
      seat: 3,
      action: { type: "bet", amountCents: 1000 },
    } as const;

    expect(rejectionText({ id: 1, reason: "wrongPhase", sent })).toBe(
      "Bets are already locked.",
    );
  });

  it("is general for a hand's action at the wrong time", () => {
    const sent = { kind: "act", seat: 3, action: { type: "hit" } } as const;

    expect(rejectionText({ id: 1, reason: "wrongPhase", sent })).toBe(
      "You can’t do that now.",
    );
  });
});
