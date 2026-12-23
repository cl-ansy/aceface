import { useRef } from "react";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import type { Dispatch, SetStateAction, WheelEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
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
import { chipsBeyond } from "@/scene/blackjack/chipWindow";
import type { ChipWindow } from "@/scene/blackjack/chipWindow";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

// Sized so the chips and Bet fit one row: on a 320 px screen, in the 560 px
// the bar has from sm, and in its 720 px from lg.
const CHIP_BUTTON =
  "relative size-10 shrink-0 rounded-full text-sm pointer-coarse:min-h-0 min-[23rem]:size-11 sm:size-12 sm:text-base lg:size-14";
const CLEAR_BUTTON = "size-12 shrink-0 rounded-full lg:size-14";

/** How many chips are in the bet, on the corner of the button they're behind. */
function CountBadge({ count }: { count: number }) {
  return (
    count > 0 && (
      <span
        aria-hidden
        className="bg-text text-surface absolute -top-1.5 -right-1.5 flex size-6
          items-center justify-center rounded-full text-xs"
      >
        {count}
      </span>
    )
  );
}

/**
 * Slides the five chips a value smaller or larger, and counts the bet's chips
 * that way, which the five don't show.
 */
export function ChipArrow({
  way,
  chips,
  chipRow,
  onSlide,
  className,
}: {
  way: "smaller" | "larger";
  chips: BetChips;
  chipRow: ChipWindow;
  onSlide: (top: ChipDenomination) => void;
  className?: string;
}) {
  const isPhone = useAtomValue(phoneViewportAtom);
  const top = chipRow[way];
  const count = chipsBeyond(chips, chipRow.values)[way];
  const name = way === "smaller" ? "Smaller chips" : "Larger chips";
  const Icon = way === "smaller" ? LuChevronLeft : LuChevronRight;
  return (
    <Button
      variant={isPhone ? "neutral" : "ghost"}
      size="icon"
      aria-label={count === 0 ? name : `${name}, ${count} in the bet`}
      // aria-disabled rather than disabled at the end, so an arrow keeps
      // focus when a slide takes it there.
      className={cn(
        `relative h-11 w-9 shrink-0 aria-disabled:cursor-default
        min-[23rem]:w-11 sm:h-12 sm:w-8 sm:rounded-full
        sm:aria-disabled:hover:bg-transparent lg:h-14`,
        className,
      )}
      aria-disabled={top === null}
      onClick={() => top !== null && onSlide(top)}
    >
      <Icon className={cn("size-6", top === null && "opacity-30")} />
      <CountBadge count={count} />
    </Button>
  );
}

/**
 * Five chips that build the bet, each counting how many of it are in, and the
 * bet, which fills the rest of the row. The arrows that slide the chips and
 * the button that clears them stand in the row too, except on a phone, where
 * they're above the bar.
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
  const isPhone = useAtomValue(phoneViewportAtom);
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
    <div className="flex items-center gap-2">
      <div className="flex shrink-0 items-center gap-1.5 lg:gap-2">
        {!isPhone && (
          <ChipArrow
            way="smaller"
            chips={chips}
            chipRow={chipRow}
            onSlide={onSlide}
          />
        )}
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
              <CountBadge count={count} />
            </Button>
          );
        })}
        {!isPhone && (
          <ChipArrow
            way="larger"
            chips={chips}
            chipRow={chipRow}
            onSlide={onSlide}
          />
        )}
      </div>
      {!isPhone && (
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
      )}
      <Button
        className="h-12 min-w-0 flex-1 px-1 py-0 text-sm leading-5
          whitespace-normal min-[23rem]:text-base sm:h-14 sm:px-4"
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
  );
}
