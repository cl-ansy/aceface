import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { TableRules } from "@game/blackjack/rules";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatAmount } from "@/lib/currency";
import { addChip, clampBetCents } from "@/scene/blackjack/betAmount";
import { CHIP_DENOMINATIONS } from "@/scene/blackjack/chips";
import { latestBalanceCentsAtom, sendIntentAtom } from "@/state/blackjackAtoms";

const CHIPS_SMALLEST_FIRST = CHIP_DENOMINATIONS.toReversed();

/** What a typed amount comes to: nothing when cleared, else whole credits within the limits. */
function typedAmountCents(
  text: string,
  rules: TableRules,
  balanceCents: number,
): number {
  const credits = Number(text);
  if (text.trim() === "" || credits === 0) {
    return 0;
  }
  return clampBetCents(credits * CENTS_PER_CREDIT, rules, balanceCents);
}

/** Chips that add to the amount, the amount itself, Clear and the bet. */
export function BetControls({
  rules,
  amountCents,
  onAmountCents,
}: {
  rules: TableRules;
  amountCents: number;
  onAmountCents: (cents: number) => void;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  // The table refuses a bet over the balance it holds, which can be ahead
  // of the one shown while a result is still landing.
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
  const [draft, setDraft] = useState<string | null>(null);
  const canBet =
    amountCents >= rules.minBetCents && balanceCents >= rules.minBetCents;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1.5">
        {CHIPS_SMALLEST_FIRST.map((credits) => {
          const next = addChip(amountCents, credits, rules, balanceCents);
          return (
            <Button
              key={credits}
              variant="neutral"
              size="icon"
              aria-label={`Add ${credits}`}
              className="size-11 rounded-full"
              disabled={next === amountCents}
              onClick={() => onAmountCents(next)}
            >
              {credits}
            </Button>
          );
        })}
      </div>
      <Input
        aria-label="Bet amount"
        className="h-11 w-20 text-base"
        inputMode="numeric"
        value={draft ?? String(amountCents / CENTS_PER_CREDIT)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== null) {
            onAmountCents(typedAmountCents(draft, rules, balanceCents));
            setDraft(null);
          }
        }}
      />
      <Button
        variant="link"
        className="h-11"
        disabled={amountCents === 0}
        onClick={() => onAmountCents(0)}
      >
        Clear
      </Button>
      <Button
        className="h-11 min-w-24 text-base"
        disabled={!canBet}
        onClick={() => sendIntent({ type: "bet", amountCents })}
      >
        Bet {formatAmount(amountCents)}
      </Button>
    </div>
  );
}
