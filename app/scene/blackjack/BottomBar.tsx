import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { isTwoCardTwentyOne } from "@game/blackjack/hand";
import type { Phase } from "@game/blackjack/state";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { ClientCard } from "@game/blackjack/view";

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
import { BetControls } from "@/scene/blackjack/BetControls";
import { cardLabel, totalLabel } from "@/scene/blackjack/cardText";
import { yourRows } from "@/scene/blackjack/yourRows";
import {
  dealerCardsAtom,
  displayedViewAtom,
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
const WITHDRAW_KEY = "W";

function Cards({
  cards,
  isNatural,
}: {
  cards: ReadonlyArray<ClientCard>;
  isNatural: boolean;
}) {
  return (
    <>
      <span>{cards.map(cardLabel).join(" ")}</span>
      <span className="font-bold">{totalLabel(cards, isNatural)}</span>
    </>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[4rem_1fr] items-baseline gap-3">
      <span className="font-bold">{label}</span>
      <span className="flex flex-wrap items-baseline gap-3 text-lg">
        {children}
      </span>
    </div>
  );
}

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
  const dealerCards = useAtomValue(dealerCardsAtom);
  const actions = useAtomValue(legalActionsAtom) ?? [];
  const sendIntent = useSetAtom(sendIntentAtom);
  // Held here rather than in BetControls, which unmounts during a round,
  // so the next round starts from the last amount.
  const [amountCents, setAmountCents] = useState<number | null>(null);
  if (!view || !you) {
    return null;
  }
  const seat = view.seats[you.seat];
  const betCents = seat?.betCents ?? null;
  const isBetting = OPEN_FOR_BETS.has(view.phase);
  const offer = offerFor(actions);
  const rows = yourRows(view, you.seat);
  const dealerIsNatural =
    dealerCards !== null &&
    !dealerCards.includes(HIDDEN_CARD) &&
    isTwoCardTwentyOne(dealerCards.filter((card) => card !== HIDDEN_CARD));

  function controls() {
    if (!view) {
      return null;
    }
    if (isBetting && betCents === null) {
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
          sm:flex-row sm:items-end sm:gap-6"
      >
        <div className="flex flex-col gap-2 sm:w-52 sm:shrink-0">
          <div className="text-lg font-bold">{title()}</div>
          {dealerCards && dealerCards.length > 0 && (
            <Row label="Dealer">
              <Cards cards={dealerCards} isNatural={dealerIsNatural} />
            </Row>
          )}
          {rows.map((row) => (
            <Row key={row.key} label="You">
              <Cards cards={row.cards} isNatural={row.isNatural} />
              {row.betCents !== null && (
                <span>bet {formatAmount(row.betCents)}</span>
              )}
              {row.result !== null && row.netCents !== null && (
                <span className="font-bold">
                  {row.result} {formatAmount(row.netCents)}
                </span>
              )}
            </Row>
          ))}
          {actions.includes("sitOut") && (
            <Button
              variant="link"
              size="inline"
              className="self-start"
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
