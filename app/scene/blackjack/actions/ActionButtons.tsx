import { useAtomValue, useSetAtom } from "jotai";

import type { LegalAction } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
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

/** The bar's keys in halves, each as wide as two of your turn's four. */
export const HALVES = "grid grid-cols-2 gap-2";

/** A key's letter, at its right edge. */
export function KeyHint({ letter }: { letter: string }) {
  return (
    <span
      aria-hidden
      className="text-key-hint pointer-fine:bar:block absolute right-3 hidden
        opacity-75"
    >
      {letter}
    </span>
  );
}

function PlayButton({
  action,
  disabled,
  isStruck,
}: {
  action: BarAction;
  disabled: boolean;
  isStruck: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const isBest = useAtomValue(hintAtom)?.type === action;
  return (
    <Button
      variant={action}
      // Four across don't fit the narrowest phones at full size.
      className="max-[22.5rem]:text-side"
      aria-keyshortcuts={PLAY_ACTION_KEYS[action]}
      data-best={isBest || undefined}
      disabled={disabled}
      onClick={() => sendIntent({ type: action })}
    >
      <span className={cn(isStruck && "line-through decoration-3")}>
        {PLAY_ACTION_LABELS[action]}
      </span>
      {isBest && <span className="sr-only">(best play)</span>}
      <KeyHint letter={PLAY_ACTION_KEYS[action]} />
    </Button>
  );
}

/**
 * The bar's actions, each in its own place, disabled while it isn't legal. On
 * your turn those are struck through too. While you wait they're all only
 * dimmed, since none of them is ruled out.
 */
export function ActionButtons({
  offered,
  canSend,
}: {
  offered: ReadonlyArray<LegalAction>;
  canSend: boolean;
}) {
  const slots = actionSlots(offered);
  const isYourTurn = slots.some(({ enabled }) => enabled);
  return (
    <div className="grid grid-cols-4 gap-2">
      {slots.map(({ action, enabled }) => (
        <PlayButton
          key={action}
          action={action}
          disabled={!enabled || !canSend}
          isStruck={isYourTurn && !enabled}
        />
      ))}
    </div>
  );
}

/** Take or decline insurance or even money. */
export function OfferButtons({
  offer,
  insuranceCents,
  disabled,
}: {
  offer: Offer;
  /** What insurance costs, null for even money. */
  insuranceCents: number | null;
  disabled: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  const hintsTake = hint?.type === offer && "take" in hint ? hint.take : null;
  return (
    <div className={HALVES}>
      <Button
        aria-keyshortcuts={OFFER_KEYS.take}
        data-best={hintsTake === true || undefined}
        disabled={disabled}
        onClick={() => sendIntent({ type: offer, take: true })}
      >
        {insuranceCents === null
          ? "Take"
          : `Take ${formatAmount(insuranceCents)}`}
        {hintsTake === true && <span className="sr-only">(best play)</span>}
        <KeyHint letter={OFFER_KEYS.take} />
      </Button>
      <Button
        variant="side"
        aria-keyshortcuts={OFFER_KEYS.decline}
        data-best={hintsTake === false || undefined}
        disabled={disabled}
        onClick={() => sendIntent({ type: offer, take: false })}
      >
        Decline
        {hintsTake === false && <span className="sr-only">(best play)</span>}
        <KeyHint letter={OFFER_KEYS.decline} />
      </Button>
    </div>
  );
}
