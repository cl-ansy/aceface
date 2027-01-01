import { useState } from "react";
import type { SetStateAction } from "react";
import { useAtomValue } from "jotai";

import { soundPlayer } from "@/audio/soundPlayer";
import type { ChipDenomination } from "@/lib/chips";
import {
  betToPlace,
  fitChips,
  keptChips,
} from "@/scene/blackjack/bar/betChips";
import type { BetChips } from "@/scene/blackjack/bar/betChips";
import { heldChipWindow } from "@/scene/blackjack/bar/chipWindow";
import type { HeldWindow } from "@/scene/blackjack/bar/chipWindow";
import {
  displayedViewAtom,
  latestBalanceCentsAtom,
  placingBetAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

/**
 * The chips in the bet you're building and the ones on show to add. Call it
 * where it stays mounted through a round, so the next one starts from the
 * last bet's chips, with the chips on show where you slid them.
 */
export function useBetBuilder() {
  const view = useAtomValue(displayedViewAtom);
  const seat = useAtomValue(youAtom)?.seat ?? null;
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
  const placingBet = useAtomValue(placingBetAtom);
  const isPhone = useAtomValue(phoneViewportAtom);
  const [heldChips, setHeldChips] = useState<BetChips>([]);
  const [heldWindow, setWindow] = useState<HeldWindow | null>(null);

  // Both are corrected as this renders, since an effect would show a frame
  // of chips the balance can't cover.
  const kept = view
    ? keptChips(heldChips, view.rules, balanceCents, placingBet)
    : heldChips;
  if (kept !== heldChips) {
    setHeldChips(kept);
  }
  const chips = view ? fitChips(kept, view.rules, balanceCents) : [];
  const { row: chipRow, held } = view
    ? heldChipWindow(heldWindow, seat, view.rules, balanceCents, placingBet)
    : { row: null, held: heldWindow };
  if (held !== heldWindow) {
    setWindow(held);
  }

  const bet =
    view && placingBet ? betToPlace(chips, view.rules, balanceCents) : null;
  const setChips = (change: SetStateAction<BetChips>) => {
    // Not in the updater, which Strict Mode runs twice.
    const changed = typeof change === "function" ? change(chips) : change;
    if (changed !== chips) {
      soundPlayer.play("ui-click");
    }
    setHeldChips(change);
  };
  const slide = (top: ChipDenomination) => {
    if (seat !== null) {
      setWindow(
        isPhone ? { seat, top, swipedAtCents: balanceCents } : { seat, top },
      );
    }
  };
  return { chips, chipRow, bet, balanceCents, setChips, slide };
}
