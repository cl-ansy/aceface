import { useLayoutEffect, useRef } from "react";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import type { Dispatch, ReactNode, SetStateAction, WheelEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { FLUSH_BUTTON, KeyHint } from "@/scene/blackjack/actions/ActionButtons";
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
import {
  allowedValues,
  CHIP_WINDOW_SIZE,
  chipsBeyond,
} from "@/scene/blackjack/chipWindow";
import type { ChipWindow } from "@/scene/blackjack/chipWindow";
import { BET_KEY } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

// Sized so the chips and Bet fit one row: on a 320 px screen, in the 560 px
// the bar has from sm, and in its 720 px from lg.
const CHIP_BUTTON =
  "relative size-10 shrink-0 rounded-full text-sm pointer-coarse:min-h-0 min-[23rem]:size-11 sm:size-12 sm:text-base lg:size-14";
// Keeps the chips off the safe area, level with the label of a flush Bet.
const CHIPS_FOOT =
  "pb-[calc(var(--bar-foot)-0.5rem)] sm:pb-[calc(var(--bar-foot)-0.625rem)]";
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
}: {
  way: "smaller" | "larger";
  chips: BetChips;
  chipRow: ChipWindow;
  onSlide: (top: ChipDenomination) => void;
}) {
  const top = chipRow[way];
  const count = chipsBeyond(chips, chipRow.values)[way];
  const name = way === "smaller" ? "Smaller chips" : "Larger chips";
  const Icon = way === "smaller" ? LuChevronLeft : LuChevronRight;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={count === 0 ? name : `${name}, ${count} in the bet`}
      // aria-disabled rather than disabled at the end, so an arrow keeps
      // focus when a slide takes it there.
      className="relative h-12 w-8 shrink-0 rounded-full
        aria-disabled:cursor-default aria-disabled:hover:bg-transparent lg:h-14"
      aria-disabled={top === null}
      onClick={() => top !== null && onSlide(top)}
    >
      <Icon className={cn("size-6", top === null && "opacity-30")} />
      <CountBadge count={count} />
    </Button>
  );
}

/** How much of the next larger chip shows past the last whole one, to say the row scrolls. */
const PEEK_PX = 22;
/** How far past the edge a chip can run and still count as on show. */
const EDGE_SLACK_PX = 4;

/**
 * A phone's chips: every value the table takes, in a row that swipes. It
 * keeps its place in the same window the arrows slide, so it's still there
 * next round.
 */
function ChipScroller({
  rules,
  chipRow,
  onSlide,
  children,
}: {
  rules: TableRules;
  chipRow: ChipWindow;
  onSlide: (top: ChipDenomination) => void;
  /** A button for each of the table's values, smallest first. */
  children: ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const { top } = chipRow;

  function shownTop(row: HTMLDivElement): ChipDenomination | null {
    const values = allowedValues(rules).toReversed();
    const edge = row.getBoundingClientRect().right + EDGE_SLACK_PX;
    const last = [...row.children].findLastIndex(
      (chip) => chip.getBoundingClientRect().right <= edge,
    );
    const lowest = Math.min(CHIP_WINDOW_SIZE, values.length) - 1;
    return values[Math.max(last, lowest)] ?? null;
  }

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || top === null || shownTop(row) === top) {
      return;
    }
    const chip = row.children[allowedValues(rules).toReversed().indexOf(top)];
    if (chip) {
      row.scrollLeft +=
        chip.getBoundingClientRect().right -
        row.getBoundingClientRect().right +
        PEEK_PX;
    }
  });

  return (
    <div
      ref={rowRef}
      // Padded so the chips' badges aren't cut off, and so the fade at each
      // end falls on nothing once the row is scrolled all the way.
      className={cn(
        `flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1.5
        overflow-x-auto overscroll-x-contain
        mask-[linear-gradient(to_right,transparent,#000_0.75rem,#000_calc(100%-0.75rem),transparent)]
        px-2`,
        CHIPS_FOOT,
      )}
      onScroll={(event) => {
        const shown = shownTop(event.currentTarget);
        if (shown !== null && shown !== top) {
          onSlide(shown);
        }
      }}
    >
      {children}
    </div>
  );
}

/**
 * The chips that build the bet, each counting how many of it are in, and the
 * bet, which fills the rest of the row. There are five, between the arrows
 * that slide them and beside the button that clears them, or on a phone a row
 * that swipes, with Clear above the bar.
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

  function chipButton(credits: ChipDenomination) {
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
  }

  return (
    <div className="flex">
      {isPhone ? (
        <ChipScroller rules={rules} chipRow={chipRow} onSlide={onSlide}>
          {allowedValues(rules).toReversed().map(chipButton)}
        </ChipScroller>
      ) : (
        <div
          className={cn(
            "flex shrink-0 items-center gap-1.5 px-3 lg:gap-2",
            CHIPS_FOOT,
          )}
        >
          <ChipArrow
            way="smaller"
            chips={chips}
            chipRow={chipRow}
            onSlide={onSlide}
          />
          {chipRow.values.map(chipButton)}
          <ChipArrow
            way="larger"
            chips={chips}
            chipRow={chipRow}
            onSlide={onSlide}
          />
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
        </div>
      )}
      <Button
        className={cn(
          FLUSH_BUTTON,
          `min-w-0 text-sm leading-5 whitespace-normal max-sm:w-[30%]
          max-sm:shrink-0 min-[23rem]:text-base max-sm:min-[23rem]:w-[36%]
          sm:flex-1`,
        )}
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
