import { useRef } from "react";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import type { Dispatch, SetStateAction, WheelEvent } from "react";
import { useSetAtom } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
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
import { chipsOutside } from "@/scene/blackjack/chipWindow";
import type { ChipWindow } from "@/scene/blackjack/chipWindow";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";

// Below sm the chips share the row's width, up to 44 px each, so the row
// fits a 320 px screen. From sm to lg they're 48 px, so the row and Bet
// fit the actions' 560 px, and from lg 56 px.
const CHIP_BUTTON =
  "relative aspect-square h-auto max-w-11 min-w-0 flex-1 rounded-full text-sm pointer-coarse:min-h-0 sm:size-12 sm:max-w-none sm:flex-none sm:text-base lg:size-14";
// aria-disabled rather than disabled at the end, so an arrow keeps focus
// when a slide takes it there.
const SLIDE_BUTTON =
  "h-11 w-7 shrink-0 rounded-full aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent sm:h-12 sm:w-8 lg:h-14";
const CLEAR_BUTTON = "size-12 shrink-0 rounded-full lg:size-14";

/**
 * The bet's chips the five on show don't hold, largest first, in one row
 * that clips rather than wraps, so it can't grow the panel. It reaches into
 * the panel's padding and fades out there, so a clipped pill shows there's
 * more.
 */
export function OutsideChips({
  chips,
  shown,
}: {
  chips: BetChips;
  shown: ReadonlyArray<ChipDenomination>;
}) {
  const outside = chipsOutside(chips, shown);
  if (outside.length === 0) {
    return null;
  }
  return (
    <ul
      aria-label="Also in the bet"
      className="-mr-3 ml-auto flex min-w-0 gap-1 self-center overflow-hidden
        mask-[linear-gradient(to_left,transparent,black_0.75rem)] pr-3"
    >
      {outside.map(({ credits, count }) => (
        <li
          key={credits}
          className="flex h-6 min-w-6 shrink-0 items-center justify-center
            rounded-full px-2 text-xs font-semibold whitespace-nowrap"
          style={{
            backgroundColor: CHIP_FACES[credits].fill,
            color: CHIP_FACES[credits].text,
          }}
        >
          <span className="sr-only">{`${count} of ${credits}`}</span>
          <span aria-hidden>
            {count > 1 ? `${count}×${chipLabel(credits)}` : chipLabel(credits)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Five chips that build the bet, each counting how many of it are in, with
 * an arrow at each end that slides them a value smaller or larger; a chip
 * that clears them; and the bet, which fills the rest of the row.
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
      <div className="flex items-center justify-center gap-1.5 lg:gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Smaller chips"
          className={SLIDE_BUTTON}
          aria-disabled={chipRow.smaller === null}
          onClick={() => chipRow.smaller !== null && onSlide(chipRow.smaller)}
        >
          <LuChevronLeft className="size-6" />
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
          variant="ghost"
          size="icon"
          aria-label="Larger chips"
          className={SLIDE_BUTTON}
          aria-disabled={chipRow.larger === null}
          onClick={() => chipRow.larger !== null && onSlide(chipRow.larger)}
        >
          <LuChevronRight className="size-6" />
        </Button>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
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
          className="h-12 min-w-0 flex-1 px-4 py-0 text-base leading-5
            whitespace-normal sm:h-14"
          aria-keyshortcuts={BET_KEY}
          disabled={bet === null}
          onClick={() =>
            bet !== null && sendIntent({ type: "bet", amountCents: bet })
          }
        >
          {/* Wraps the amount under "Bet" rather than cutting it off. */}
          <span className="min-w-0 text-center">
            {amount === 0 ? "Bet" : `Bet ${formatAmount(amount)}`}
          </span>
          <KeyHint
            letter={BET_KEY}
            className="game-night:bg-accent-text game-night:text-accent"
          />
        </Button>
      </div>
    </div>
  );
}
