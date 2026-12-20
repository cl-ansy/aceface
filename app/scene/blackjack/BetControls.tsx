import { useRef } from "react";
import { LuX } from "react-icons/lu";
import type { Dispatch, SetStateAction, WheelEvent } from "react";
import { useSetAtom } from "jotai";

import type { TableRules } from "@game/blackjack/rules";

import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import {
  canAddChip,
  chipCount,
  chipsCents,
  stepChips,
} from "@/scene/blackjack/betChips";
import type { BetChips } from "@/scene/blackjack/betChips";
import { CHIP_FACES, chipLabel } from "@/scene/blackjack/chipFace";
import { CHIP_DENOMINATIONS } from "@/scene/blackjack/chips";
import type { ChipDenomination } from "@/scene/blackjack/chips";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";

const CHIPS_SMALLEST_FIRST = CHIP_DENOMINATIONS.toReversed();

const CHIP_BUTTON =
  "relative size-12 shrink-0 rounded-full text-base sm:size-14";

/** Chips that build the bet, each counting how many of it are in, a chip that clears them, and the bet. */
export function BetControls({
  rules,
  chips,
  bet,
  balanceCents,
  onChips,
}: {
  rules: TableRules;
  /** Already fitted to the balance. */
  chips: BetChips;
  /** What Bet sends, null while there's nothing it can place yet. */
  bet: number | null;
  /** The latest the table holds, which it checks the bet against. */
  balanceCents: number;
  onChips: Dispatch<SetStateAction<BetChips>>;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const amount = chipsCents(chips);
  const wheelCarry = useRef(0);

  // Updates from the latest chips, since wheel events can come faster
  // than renders.
  function stepChip(credits: ChipDenomination, steps: number) {
    onChips((latest) => stepChips(latest, credits, steps, rules, balanceCents));
  }

  function wheelChip(
    credits: ChipDenomination,
    event: WheelEvent<HTMLButtonElement>,
  ) {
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
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="flex items-center justify-between gap-2">
        {/* Ten chips and Bet need about 850 px, so two rows of five until lg. */}
        <div className="grid grid-cols-5 gap-2 lg:flex">
          {CHIPS_SMALLEST_FIRST.map((credits) => {
            const count = chipCount(chips, credits);
            return (
              <Button
                key={credits}
                variant="neutral"
                size="icon"
                aria-label={
                  count === 0
                    ? `Add ${credits}`
                    : `Add ${credits}, ${count} in the bet`
                }
                title="Scroll or right-click to take one off"
                className={`${CHIP_BUTTON} aria-disabled:cursor-default
                aria-disabled:opacity-50`}
                style={{
                  backgroundColor: CHIP_FACES[credits].fill,
                  color: CHIP_FACES[credits].text,
                }}
                // Not disabled at the limit, which would block the wheel and
                // right-click that take chips off.
                aria-disabled={!canAddChip(chips, credits, rules, balanceCents)}
                onClick={() => stepChip(credits, 1)}
                onWheel={(event) => wheelChip(credits, event)}
                onPointerLeave={() => {
                  wheelCarry.current = 0;
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  stepChip(credits, -1);
                }}
              >
                {chipLabel(credits)}
                {count > 0 && (
                  <span
                    aria-hidden
                    className="bg-text text-surface absolute -top-1.5 -right-1.5
                      flex size-6 items-center justify-center rounded-full
                      text-xs"
                  >
                    {count}
                  </span>
                )}
              </Button>
            );
          })}
        </div>
        <Button
          variant="neutral"
          size="icon"
          aria-label="Clear"
          className={CHIP_BUTTON}
          disabled={chips.length === 0}
          onClick={() => onChips([])}
        >
          <LuX className="size-5" />
        </Button>
      </div>
      <Button
        className="h-12 w-full px-6 text-base sm:h-14 sm:w-auto sm:min-w-36"
        aria-keyshortcuts={BET_KEY}
        disabled={bet === null}
        onClick={() =>
          bet !== null && sendIntent({ type: "bet", amountCents: bet })
        }
      >
        {amount === 0 ? "Bet" : `Bet ${formatAmount(amount)}`}
        <KeyHint
          letter={BET_KEY}
          className="game-night:bg-accent-text game-night:text-accent"
        />
      </Button>
    </div>
  );
}
