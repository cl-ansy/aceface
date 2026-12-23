import { useAtomValue, useSetAtom } from "jotai";
import type { ReactNode } from "react";

import type { LegalAction } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  actionSlots,
  LESSER_ACTIONS,
  OFFER_KEYS,
  PLAY_ACTION_KEYS,
  PLAY_ACTION_LABELS,
} from "@/scene/blackjack/actions/actionSlots";
import type { Offer, PlayAction } from "@/scene/blackjack/actions/actionSlots";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";
import { hintAtom } from "@/state/strategyAtoms";

// Game night marks each action with an underline and a key in its color. Soft
// brutal fills the button with it, all but the lesser ones, which take an edge.
const ACTION_STYLES: Readonly<Record<PlayAction, string>> = {
  hit: "game-night:border-b-action-hit soft-brutal:bg-action-hit soft-brutal:text-action-hit-text",
  stand:
    "game-night:border-b-action-stand soft-brutal:bg-action-stand soft-brutal:text-action-stand-text",
  double:
    "game-night:border-b-action-double soft-brutal:bg-action-double soft-brutal:text-action-double-text",
  split:
    "game-night:border-b-action-split soft-brutal:inset-shadow-action-split",
  surrender:
    "game-night:border-b-action-surrender soft-brutal:inset-shadow-action-surrender",
};

const LESSER_STYLE =
  "text-sm game-night:text-text-muted soft-brutal:inset-shadow-[0_-4px_0]";

const KEY_STYLES: Readonly<Record<PlayAction, string>> = {
  hit: "game-night:bg-action-hit game-night:text-action-hit-text",
  stand: "game-night:bg-action-stand game-night:text-action-stand-text",
  double: "game-night:bg-action-double game-night:text-action-double-text",
  split: "game-night:bg-action-split game-night:text-action-split-text",
  surrender:
    "game-night:bg-action-surrender game-night:text-action-surrender-text",
};

/**
 * The bar's grid from `sm` up: the same cells hold the play actions, your
 * placed bet and an offer's answers. The last two are the lesser actions'.
 */
const WIDE_GRID =
  "sm:grid-cols-[repeat(3,minmax(0,1fr))_6.5rem_6.5rem] lg:grid-cols-[repeat(3,minmax(0,1fr))_7.75rem_7.75rem]";

/** Your placed bet or an offer's answers: half the bar each on a phone, and the first two action places above that. */
export const PAIR_GRID = `grid grid-cols-2 gap-2 ${WIDE_GRID}`;

export function KeyHint({
  letter,
  className,
}: {
  letter: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        `bg-line text-text soft-brutal:bg-text soft-brutal:text-surface hidden
        size-5.5 shrink-0 items-center justify-center rounded-md text-xs
        font-bold pointer-fine:lg:flex`,
        className,
      )}
    >
      {letter}
    </span>
  );
}

function SlotButton({
  label,
  letter,
  disabled,
  isBest,
  className,
  keyClassName,
  onClick,
}: {
  label: ReactNode;
  letter: string;
  disabled?: boolean;
  /** Basic strategy's pick, while hints are on. */
  isBest: boolean;
  className?: string;
  keyClassName?: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="neutral"
      className={cn(
        "h-12 gap-1.5 px-2 text-base sm:h-14",
        isBest && "ring-hint ring-offset-surface ring-3 ring-offset-2",
        className,
      )}
      aria-keyshortcuts={letter}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
      {isBest && <span className="sr-only">(best play)</span>}
      <KeyHint letter={letter} className={keyClassName} />
    </Button>
  );
}

function PlayButton({
  action,
  disabled,
}: {
  action: PlayAction;
  disabled: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  return (
    <SlotButton
      label={PLAY_ACTION_LABELS[action]}
      letter={PLAY_ACTION_KEYS[action]}
      disabled={disabled}
      isBest={hint?.type === action}
      className={cn(
        "game-night:border-b-3",
        LESSER_ACTIONS.has(action) && LESSER_STYLE,
        ACTION_STYLES[action],
      )}
      keyClassName={KEY_STYLES[action]}
      onClick={() => sendIntent({ type: action })}
    />
  );
}

/**
 * The play actions, each in its own place, disabled while it isn't legal. On
 * a phone the lesser ones stand above the bar instead, as LesserActions.
 */
export function ActionButtons({
  actions,
}: {
  actions: ReadonlyArray<LegalAction>;
}) {
  const isPhone = useAtomValue(phoneViewportAtom);
  return (
    <div className={`grid grid-cols-3 gap-2 ${WIDE_GRID}`}>
      {actionSlots(actions)
        .filter(({ action }) => !isPhone || !LESSER_ACTIONS.has(action))
        .map(({ action, enabled }) => (
          <PlayButton key={action} action={action} disabled={!enabled} />
        ))}
    </div>
  );
}

const LINK_UNDERLINES: Readonly<Partial<Record<PlayAction, string>>> = {
  split: "decoration-action-split",
  surrender: "decoration-action-surrender",
};

/** Split and Surrender above a phone's bar, only while they're offered. */
export function LesserActions({
  offered,
  disabled,
}: {
  offered: ReadonlyArray<LegalAction>;
  disabled: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  return actionSlots(offered)
    .filter(({ action, enabled }) => enabled && LESSER_ACTIONS.has(action))
    .map(({ action }) => {
      const isBest = hint?.type === action;
      return (
        <Button
          key={action}
          variant="link"
          size="inline"
          className={cn(
            "text-on-table shrink-0 text-base decoration-3",
            LINK_UNDERLINES[action],
            isBest && "ring-hint px-2 ring-3",
          )}
          aria-keyshortcuts={PLAY_ACTION_KEYS[action]}
          disabled={disabled}
          onClick={() => sendIntent({ type: action })}
        >
          {PLAY_ACTION_LABELS[action]}
          {isBest && <span className="sr-only">(best play)</span>}
        </Button>
      );
    });
}

/** Take or decline insurance or even money, in PAIR_GRID's places. */
export function OfferButtons({
  offer,
  disabled,
}: {
  offer: Offer;
  disabled: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  const hintsTake = hint?.type === offer && "take" in hint ? hint.take : null;
  return (
    <div className={PAIR_GRID}>
      <SlotButton
        label="Take"
        letter={OFFER_KEYS.take}
        disabled={disabled}
        isBest={hintsTake === true}
        className="bg-accent text-accent-text"
        keyClassName="game-night:bg-accent-text game-night:text-accent"
        onClick={() => sendIntent({ type: offer, take: true })}
      />
      <SlotButton
        label="Decline"
        letter={OFFER_KEYS.decline}
        disabled={disabled}
        isBest={hintsTake === false}
        onClick={() => sendIntent({ type: offer, take: false })}
      />
    </div>
  );
}
