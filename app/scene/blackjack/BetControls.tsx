import { useLayoutEffect, useRef } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import type { Dispatch, ReactNode, SetStateAction, WheelEvent } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { TableRules } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { HALVES, KeyHint } from "@/scene/blackjack/actions/ActionButtons";
import {
  canAddChip,
  chipCount,
  chipsCents,
  stepChips,
} from "@/scene/blackjack/betChips";
import type { BetChips } from "@/scene/blackjack/betChips";
import {
  CHIP_COLORS,
  chipButtonName,
  chipLabel,
} from "@/scene/blackjack/chipFace";
import {
  allowedValues,
  CHIP_WINDOW_SIZE,
  chipsBeyond,
} from "@/scene/blackjack/chipWindow";
import type { ChipWindow } from "@/scene/blackjack/chipWindow";
import { TABLE_KEYS } from "@/scene/blackjack/shortcuts";
import { wheelSteps } from "@/scene/blackjack/wheelSteps";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

/** From this bet up, a phone's Bet needs smaller text to wrap inside its key. */
const LONG_BET_CENTS = 1_000_000;

/** How many chips are in the bet, on the corner of the chip or arrow they're behind. */
function CountBadge({ count }: { count: number }) {
  return (
    count > 0 && (
      <span
        aria-hidden
        className="caps text-chart bg-accent text-accent-text absolute -top-1
          -right-0.5 flex h-5 min-w-5 items-center justify-center px-0.5"
      >
        {count}
      </span>
    )
  );
}

/** A chip from above: its body color round a badge with its value. */
function ChipFace({ credits }: { credits: ChipDenomination }) {
  const label = chipLabel(credits);
  return (
    <svg aria-hidden viewBox="-28 -28 56 56" className="size-full">
      <circle r="28" fill={CHIP_COLORS[credits]} />
      <circle
        r="24"
        fill="none"
        stroke="var(--color-chip-badge)"
        strokeWidth="8"
        strokeDasharray="9.55 15.58"
        transform="rotate(-11)"
      />
      <circle
        r="17.6"
        fill="none"
        stroke="var(--color-chip-badge)"
        strokeWidth="1.6"
        strokeDasharray="3.69 2.46"
      />
      <circle r="15.4" fill="var(--color-chip-badge)" />
      {/* The 100 is as dark as the bar. */}
      {credits === 100 && (
        <circle r="27.4" fill="none" stroke="var(--color-edge)" />
      )}
      <text
        className="caps"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={label.length > 2 ? 17 : 20}
        fill="var(--color-chip-ink)"
      >
        {label}
      </text>
    </svg>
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
      variant="icon"
      size="icon"
      aria-label={count === 0 ? name : `${name}, ${count} in the bet`}
      // aria-disabled rather than disabled at the end, so an arrow keeps
      // focus when a slide takes it there. Its tap area runs into the gaps.
      className="relative h-15 w-7.5 before:absolute before:-inset-x-1.75
        before:inset-y-0 aria-disabled:cursor-default"
      aria-disabled={top === null}
      onClick={() => top !== null && onSlide(top)}
    >
      <Icon className={cn("size-7", top === null && "opacity-30")} />
      <CountBadge count={count} />
    </Button>
  );
}

/** How much of the next larger chip shows past the last whole one, to say the row scrolls. */
const PEEK_PX = 26;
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
      // Padded so the chips' counts and focus rings aren't cut off, and level
      // with Bet's face.
      className="-mt-2 -ml-2 flex h-16 min-w-0 flex-1 [scrollbar-width:none]
        items-center gap-1.5 overflow-x-auto overscroll-x-contain pt-2 pb-1.5
        pl-2"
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
 * bet. There are five between the arrows that slide them, in the bar's left
 * half, or on a phone a row that swipes.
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
        variant="icon"
        size="icon"
        aria-label={chipButtonName(credits, count)}
        title="Scroll or right-click to take one off"
        className="bar:h-auto bar:w-15 bar:min-w-0 bar:shrink bar:aspect-square
          relative size-12.5 rounded-full aria-disabled:cursor-default
          aria-disabled:opacity-40"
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
        <ChipFace credits={credits} />
        <CountBadge count={count} />
      </Button>
    );
  }

  return (
    <div className={isPhone ? "flex gap-2" : HALVES}>
      {isPhone ? (
        <ChipScroller rules={rules} chipRow={chipRow} onSlide={onSlide}>
          {allowedValues(rules).toReversed().map(chipButton)}
        </ChipScroller>
      ) : (
        <div className="flex h-15 items-center justify-between gap-2 pb-1.5">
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
        </div>
      )}
      <Button
        className={cn(
          "max-bar:w-29 max-bar:whitespace-normal",
          amount >= LONG_BET_CENTS && "max-bar:text-side-phone",
        )}
        aria-keyshortcuts={TABLE_KEYS.bet}
        disabled={bet === null}
        onClick={() =>
          bet !== null && sendIntent({ type: "bet", amountCents: bet })
        }
      >
        {amount === 0 ? "Bet" : `Bet ${formatAmount(amount)}`}
        <KeyHint letter={TABLE_KEYS.bet} />
      </Button>
    </div>
  );
}
