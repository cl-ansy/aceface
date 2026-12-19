import { useRef, useState } from "react";
import type { Dispatch, SetStateAction, WheelEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { TableRules } from "@game/blackjack/rules";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatAmount } from "@/lib/currency";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import {
  addChip,
  betToPlace,
  clampBetCents,
  removeChip,
} from "@/scene/blackjack/betAmount";
import { CHIP_FACES } from "@/scene/blackjack/chipFace";
import { CHIP_DENOMINATIONS } from "@/scene/blackjack/chips";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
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
  onAmountCents: Dispatch<SetStateAction<number>>;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  // The table refuses a bet over the balance it holds, which can be ahead
  // of the one shown while a result is still landing.
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
  const [draft, setDraft] = useState<string | null>(null);
  const bet = betToPlace(amountCents, rules, balanceCents);
  const wheelCarry = useRef(0);

  // Updates from the latest amount, since wheel events can come faster
  // than renders.
  function stepChip(credits: number, steps: number) {
    onAmountCents((amount) => {
      let next = amount;
      for (let step = 0; step < Math.abs(steps); step++) {
        next =
          steps > 0
            ? addChip(next, credits, rules, balanceCents)
            : removeChip(next, credits, rules, balanceCents);
      }
      return next;
    });
  }

  function wheelChip(credits: number, event: WheelEvent<HTMLButtonElement>) {
    const { steps, carry } = wheelSteps(
      wheelCarry.current,
      event.deltaY,
      event.deltaMode,
    );
    wheelCarry.current = carry;
    if (steps !== 0) {
      stepChip(credits, steps);
    }
  }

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
              title="Scroll to add or take off, right-click to take one off"
              className="size-11 rounded-full text-base
                aria-disabled:cursor-default aria-disabled:opacity-50"
              style={{
                backgroundColor: CHIP_FACES[credits].fill,
                color: CHIP_FACES[credits].text,
              }}
              // Not disabled at the limit, which would block the wheel and
              // right-click that take chips off.
              aria-disabled={next === amountCents}
              onClick={() => onAmountCents(next)}
              onWheel={(event) => wheelChip(credits, event)}
              onContextMenu={(event) => {
                event.preventDefault();
                stepChip(credits, -1);
              }}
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
        placeholder="0"
        value={
          draft ??
          (amountCents === 0 ? "" : String(amountCents / CENTS_PER_CREDIT))
        }
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape") {
            event.currentTarget.blur();
          }
        }}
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
        className="ml-auto h-11 min-w-24 text-base"
        aria-keyshortcuts={BET_KEY}
        disabled={bet === null}
        onClick={() =>
          bet !== null && sendIntent({ type: "bet", amountCents: bet })
        }
      >
        {amountCents === 0 ? "Bet" : `Bet ${formatAmount(amountCents)}`}
        <KeyHint
          letter={BET_KEY}
          className="game-night:bg-accent-text game-night:text-accent"
        />
      </Button>
    </div>
  );
}
