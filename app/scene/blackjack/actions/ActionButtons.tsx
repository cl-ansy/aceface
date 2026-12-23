import { useAtomValue, useSetAtom } from "jotai";
import type { ReactNode } from "react";

import type { LegalAction } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import {
  actionSlots,
  OFFER_KEYS,
  PLAY_ACTION_KEYS,
  PLAY_ACTION_LABELS,
} from "@/scene/blackjack/actions/actionSlots";
import type { Offer, PlayAction } from "@/scene/blackjack/actions/actionSlots";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { hintAtom } from "@/state/strategyAtoms";

// Game night marks each action with an underline and a key in its color;
// soft brutal fills the button with it.
const ACTION_STYLES: Readonly<Record<PlayAction, string>> = {
  hit: "game-night:border-b-action-hit soft-brutal:bg-action-hit soft-brutal:text-action-hit-text",
  stand:
    "game-night:border-b-action-stand soft-brutal:bg-action-stand soft-brutal:text-action-stand-text",
  double:
    "game-night:border-b-action-double soft-brutal:bg-action-double soft-brutal:text-action-double-text",
  split:
    "game-night:border-b-action-split soft-brutal:bg-action-split soft-brutal:text-action-split-text",
  surrender:
    "game-night:border-b-action-surrender soft-brutal:bg-action-surrender soft-brutal:text-action-surrender-text",
};

const KEY_STYLES: Readonly<Record<PlayAction, string>> = {
  hit: "game-night:bg-action-hit game-night:text-action-hit-text",
  stand: "game-night:bg-action-stand game-night:text-action-stand-text",
  double: "game-night:bg-action-double game-night:text-action-double-text",
  split: "game-night:bg-action-split game-night:text-action-split-text",
  surrender:
    "game-night:bg-action-surrender game-night:text-action-surrender-text",
};

/**
 * The bar's grid: the same cells hold the play actions and an offer's
 * answers. Key hints show from lg up, where the bar's controls are wide
 * enough for "Surrender" and its key in one cell.
 */
export const ACTION_GRID = "grid grid-cols-3 gap-2 sm:grid-cols-5";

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
        "h-12 gap-1.5 px-3 text-base sm:h-14",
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

/** Hit, Stand, Double, Split and Surrender, each in its own place, disabled while it isn't legal. */
export function ActionButtons({
  actions,
}: {
  actions: ReadonlyArray<LegalAction>;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  return (
    <div className={ACTION_GRID}>
      {actionSlots(actions).map(({ action, enabled }) => (
        <SlotButton
          key={action}
          label={PLAY_ACTION_LABELS[action]}
          letter={PLAY_ACTION_KEYS[action]}
          disabled={!enabled}
          isBest={hint?.type === action}
          className={cn("game-night:border-b-3", ACTION_STYLES[action])}
          keyClassName={KEY_STYLES[action]}
          onClick={() => sendIntent({ type: action })}
        />
      ))}
    </div>
  );
}

/** Take or decline insurance or even money, in the first two action places. */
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
    <div className={ACTION_GRID}>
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
