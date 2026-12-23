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
import type { BarAction, Offer } from "@/scene/blackjack/actions/actionSlots";
import { sendIntentAtom } from "@/state/blackjackAtoms";
import { hintAtom } from "@/state/strategyAtoms";

// Game night marks each action with an underline and a key in its color. Soft
// brutal fills the button with it, all but Split, legal less often, which takes an edge.
const ACTION_STYLES: Readonly<Record<BarAction, string>> = {
  hit: "game-night:border-t-action-hit soft-brutal:bg-action-hit soft-brutal:text-action-hit-text",
  stand:
    "game-night:border-t-action-stand soft-brutal:bg-action-stand soft-brutal:text-action-stand-text",
  double:
    "game-night:border-t-action-double soft-brutal:bg-action-double soft-brutal:text-action-double-text",
  split:
    "game-night:border-t-action-split soft-brutal:inset-shadow-[0_4px_0] soft-brutal:inset-shadow-action-split",
};

const KEY_STYLES: Readonly<Record<BarAction, string>> = {
  hit: "game-night:bg-action-hit game-night:text-action-hit-text",
  stand: "game-night:bg-action-stand game-night:text-action-stand-text",
  double: "game-night:bg-action-double game-night:text-action-double-text",
  split: "game-night:bg-action-split game-night:text-action-split-text",
};

/** Your placed bet and Withdraw: half the bar each on a phone, and the first two action places above that. */
export const PAIR_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-4";

/**
 * A button that fills its share of the bar to the panel's edges, the safe area
 * under it included, so the bar is as tall as it is with padding round other
 * controls. Its focus and hint rings go inside, since the panel clips it.
 */
const FLUSH_BUTTON =
  "relative h-[calc(3.5rem+var(--bar-foot))] rounded-none border-0! px-1 pt-0 pb-[calc(var(--bar-foot)-0.5rem)] text-base not-first:border-l-(length:--theme-panel-border)! focus-visible:-outline-offset-6! sm:h-[calc(4.25rem+var(--bar-foot))] sm:px-2 sm:pb-[calc(var(--bar-foot)-0.625rem)]";
const FLUSH_HINT =
  "after:border-hint after:outline-surface after:pointer-events-none after:absolute after:inset-1.5 after:rounded-md after:border-3 after:outline-2";

/** A key hint with the table behind it, in either theme. */
export const TABLE_KEY_HINT =
  "soft-brutal:bg-white soft-brutal:text-black bg-white text-black text-shadow-none";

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
      className={cn("gap-1.5", FLUSH_BUTTON, isBest && FLUSH_HINT, className)}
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
  action: BarAction;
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
      className={cn("game-night:border-t-3!", ACTION_STYLES[action])}
      keyClassName={KEY_STYLES[action]}
      onClick={() => sendIntent({ type: action })}
    />
  );
}

/** The bar's actions, each in its own place, disabled while it isn't legal. */
export function ActionButtons({
  actions,
}: {
  actions: ReadonlyArray<LegalAction>;
}) {
  return (
    <div className="grid grid-cols-4">
      {actionSlots(actions).map(({ action, enabled }) => (
        <PlayButton key={action} action={action} disabled={!enabled} />
      ))}
    </div>
  );
}

/** Surrender above the bar, only while it's offered. */
export function SurrenderLink({ disabled }: { disabled: boolean }) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const isBest = useAtomValue(hintAtom)?.type === "surrender";
  return (
    <Button
      variant="link"
      size="inline"
      className={cn(
        `text-on-table decoration-action-surrender shrink-0 text-base
        decoration-3`,
        isBest && "ring-hint px-2 ring-3",
      )}
      aria-keyshortcuts={PLAY_ACTION_KEYS.surrender}
      disabled={disabled}
      onClick={() => sendIntent({ type: "surrender" })}
    >
      {PLAY_ACTION_LABELS.surrender}
      {isBest && <span className="sr-only">(best play)</span>}
      <KeyHint letter={PLAY_ACTION_KEYS.surrender} className={TABLE_KEY_HINT} />
    </Button>
  );
}

/** Take or decline insurance or even money, half the bar each. */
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
    <div className="grid grid-cols-2">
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
