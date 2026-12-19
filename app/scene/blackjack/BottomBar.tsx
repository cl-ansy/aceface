import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import type { Phase } from "@game/blackjack/state";

import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import {
  ACTION_GRID,
  ActionButtons,
  KeyHint,
  OfferButtons,
} from "@/scene/blackjack/actions/ActionButtons";
import {
  OFFER_QUESTIONS,
  offerFor,
} from "@/scene/blackjack/actions/actionSlots";
import { betToPlace } from "@/scene/blackjack/betAmount";
import { BetControls } from "@/scene/blackjack/BetControls";
import { WITHDRAW_KEY } from "@/scene/blackjack/shortcuts";
import { useTableShortcuts } from "@/scene/blackjack/useTableShortcuts";
import {
  displayedViewAtom,
  latestBalanceCentsAtom,
  legalActionsAtom,
  sendIntentAtom,
  youAtom,
} from "@/state/blackjackAtoms";

const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  waiting: "Place a bet",
  betting: "Betting",
  dealing: "Dealing",
  insurance: "Insurance",
  playing: "Your move",
  dealerPlay: "Dealer's turn",
};

const OPEN_FOR_BETS: ReadonlySet<Phase> = new Set(["waiting", "betting"]);

/** Your bet while betting is open: Withdraw takes it back. */
function PlacedBet({
  betCents,
  canWithdraw,
}: {
  betCents: number;
  canWithdraw: boolean;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  return (
    <div className={ACTION_GRID}>
      <div className="flex h-12 items-center text-base font-semibold sm:h-14">
        Bet {formatAmount(betCents)}
      </div>
      <Button
        variant="neutral"
        className="h-12 text-base sm:h-14"
        aria-keyshortcuts={WITHDRAW_KEY}
        disabled={!canWithdraw}
        onClick={() => sendIntent({ type: "withdrawBet" })}
      >
        Withdraw
        <KeyHint letter={WITHDRAW_KEY} />
      </Button>
    </div>
  );
}

/** Your seat's controls and hands, at the foot of the screen. */
export function BottomBar() {
  const view = useAtomValue(displayedViewAtom);
  const you = useAtomValue(youAtom);
  const actions = useAtomValue(legalActionsAtom) ?? [];
  const sendIntent = useSetAtom(sendIntentAtom);
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
  // Held here rather than in BetControls, which unmounts during a round,
  // so the next round starts from the last amount.
  const [amountCents, setAmountCents] = useState<number | null>(null);
  const betCents = (you && view?.seats[you.seat]?.betCents) ?? null;
  const isBetting = view !== null && OPEN_FOR_BETS.has(view.phase);
  const placesBet =
    view !== null && you !== null && isBetting && betCents === null;
  useTableShortcuts(
    placesBet
      ? betToPlace(
          amountCents ?? view.rules.minBetCents,
          view.rules,
          balanceCents,
        )
      : null,
  );
  if (!view || !you) {
    return null;
  }
  const offer = offerFor(actions);

  function controls() {
    if (!view) {
      return null;
    }
    if (placesBet) {
      return (
        <BetControls
          rules={view.rules}
          amountCents={amountCents ?? view.rules.minBetCents}
          onAmountCents={setAmountCents}
        />
      );
    }
    if (isBetting && betCents !== null) {
      return (
        <PlacedBet
          betCents={betCents}
          canWithdraw={actions.includes("withdrawBet")}
        />
      );
    }
    if (offer !== null) {
      return <OfferButtons offer={offer} />;
    }
    return <ActionButtons actions={actions} />;
  }

  function title(): string {
    if (!view) {
      return "";
    }
    if (offer !== null) {
      return OFFER_QUESTIONS[offer];
    }
    const showsLastRound =
      view.round === null && view.lastRound !== null && betCents === null;
    return showsLastRound ? "Round over" : PHASE_LABELS[view.phase];
  }

  return (
    <div className="absolute inset-x-0 bottom-0 flex justify-center">
      <section
        aria-label="Your seat"
        className="rounded-panel border-panel bg-surface shadow-panel
          pointer-events-auto flex w-full flex-col gap-3 p-4 sm:w-auto
          sm:flex-row sm:items-center sm:gap-6"
      >
        {/* One line, so the controls beside it never move when Sit out comes or goes. */}
        <div className="flex items-baseline gap-3 sm:w-40 sm:shrink-0">
          <div className="text-lg font-bold">{title()}</div>
          {actions.includes("sitOut") && (
            <Button
              variant="link"
              size="inline"
              onClick={() => sendIntent({ type: "sitOut" })}
            >
              Sit out
            </Button>
          )}
        </div>
        <div className="min-h-26 sm:min-h-0 sm:w-140 sm:shrink-0 lg:w-180">
          {controls()}
        </div>
      </section>
    </div>
  );
}
