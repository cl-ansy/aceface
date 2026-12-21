import { useRef } from "react";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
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
import {
  CHIP_FACES,
  chipButtonName,
  chipLabel,
} from "@/scene/blackjack/chipFace";
import type { ChipDenomination } from "@/scene/blackjack/chips";
import { chipsOutside } from "@/scene/blackjack/chipWindow";
import type { ChipWindow } from "@/scene/blackjack/chipWindow";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";

// Below sm the chips share the row's width, up to 44 px each, so the row
// fits a 320 px screen.
const CHIP_BUTTON =
  "relative aspect-square h-auto max-w-11 min-w-0 flex-1 rounded-full text-sm pointer-coarse:min-h-0 sm:size-14 sm:max-w-none sm:flex-none sm:text-base";
// aria-disabled rather than disabled at the end, so an arrow keeps focus
// when a slide takes it there.
const SLIDE_BUTTON =
  "h-11 w-7 shrink-0 aria-disabled:cursor-default aria-disabled:opacity-50 sm:h-14 sm:w-8";
const CLEAR_BUTTON = "size-12 shrink-0 rounded-full sm:size-14";

/**
 * Five chips that build the bet, each counting how many of it are in, with
 * an arrow at each end that slides them a value smaller or larger; the bet's
 * chips the five don't show; a chip that clears them; and the bet.
 */
export function BetControls({
  rules,
  chips,
  bet,
  balanceCents,
  chipRow,
  onChips,
  onSlide,
}: {
  rules: TableRules;
  /** Already fitted to the balance. */
  chips: BetChips;
  /** What Bet sends, null while there's nothing it can place yet. */
  bet: number | null;
  /** The latest the table holds, which it checks the bet against. */
  balanceCents: number;
  /** The five chips on show, which hold their place across rounds. */
  chipRow: ChipWindow;
  onChips: Dispatch<SetStateAction<BetChips>>;
  /** Slides the five chips to a new top value. */
  onSlide: (top: ChipDenomination) => void;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const amount = chipsCents(chips);
  const wheelCarry = useRef(0);
  const outside = chipsOutside(chips, chipRow.values);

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
      <div className="flex items-center justify-center gap-1.5 sm:gap-2">
        <Button
          variant="neutral"
          size="icon"
          aria-label="Smaller chips"
          className={SLIDE_BUTTON}
          aria-disabled={chipRow.smaller === null}
          onClick={() => chipRow.smaller !== null && onSlide(chipRow.smaller)}
        >
          <LuChevronLeft className="size-5" />
        </Button>
        {chipRow.values.map((credits) => {
          const count = chipCount(chips, credits);
          return (
            <Button
              key={credits}
              variant="neutral"
              size="icon"
              aria-label={chipButtonName(credits, count)}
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
        <Button
          variant="neutral"
          size="icon"
          aria-label="Larger chips"
          className={SLIDE_BUTTON}
          aria-disabled={chipRow.larger === null}
          onClick={() => chipRow.larger !== null && onSlide(chipRow.larger)}
        >
          <LuChevronRight className="size-5" />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        {outside.length > 0 && (
          <ul aria-label="Also in the bet" className="flex flex-wrap gap-1">
            {outside.map(({ credits, count }) => (
              <li
                key={credits}
                className="flex h-8 min-w-8 items-center justify-center
                  rounded-full px-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: CHIP_FACES[credits].fill,
                  color: CHIP_FACES[credits].text,
                }}
              >
                <span className="sr-only">{`${count} of ${credits}`}</span>
                <span aria-hidden>
                  {count > 1
                    ? `${count}×${chipLabel(credits)}`
                    : chipLabel(credits)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="neutral"
          size="icon"
          aria-label="Clear"
          className={CLEAR_BUTTON}
          disabled={chips.length === 0}
          onClick={() => onChips([])}
        >
          <LuX className="size-5" />
        </Button>
        <Button
          className="h-12 flex-1 px-6 text-base sm:h-14 sm:min-w-36
            sm:flex-none"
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
    </div>
  );
}
