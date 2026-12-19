import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { isTwoCardTwentyOne } from "@game/blackjack/hand";
import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { SeatNumber } from "@game/blackjack/rules";
import type { HandResult, Phase } from "@game/blackjack/state";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { ClientCard, TableView } from "@game/blackjack/view";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatCredits } from "@/lib/currency";
import { ui } from "@/scene/blackjack/Blackjack";
import { ActionButtons } from "@/scene/blackjack/actions/ActionButtons";
import { clampBetCents } from "@/scene/blackjack/betAmount";
import { cardLabel, totalLabel } from "@/scene/blackjack/cardText";
import {
  balanceCentsAtom,
  dealerCardsAtom,
  sendIntentAtom,
  tableViewAtom,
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

const NATURAL_RESULTS: ReadonlySet<HandResult> = new Set([
  "blackjack",
  "evenMoney",
]);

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

type HandRow = {
  readonly key: number;
  readonly cards: ReadonlyArray<ClientCard>;
  readonly isNatural: boolean;
  readonly betCents: number | null;
  readonly result: HandResult | null;
  readonly netCents: number | null;
};

/** Your hands this round, or the last round's results until the next deal. */
function yourRows(view: TableView, seat: SeatNumber): ReadonlyArray<HandRow> {
  if (view.round) {
    return view.round.hands
      .filter((hand) => hand.seat === seat)
      .map((hand) => ({
        key: hand.id,
        cards: hand.cards,
        isNatural: hand.status === "natural" || hand.status === "evenMoney",
        betCents: hand.betCents,
        result: hand.settlement?.result ?? null,
        netCents: hand.settlement?.netCents ?? null,
      }));
  }
  return (view.lastRound?.hands ?? [])
    .filter((hand) => hand.seat === seat)
    .map((hand) => ({
      key: hand.hand,
      cards: hand.cards,
      isNatural: NATURAL_RESULTS.has(hand.result),
      betCents: null,
      result: hand.result,
      netCents: hand.netCents,
    }));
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

function BetControl({
  view,
  creditsText,
  onCreditsText,
}: {
  view: TableView;
  creditsText: string;
  onCreditsText: (text: string) => void;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  const balanceCents = useAtomValue(balanceCentsAtom) ?? 0;
  const amountCents = clampBetCents(
    Number(creditsText) * CENTS_PER_CREDIT,
    view.rules,
    balanceCents,
  );

  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label="Bet in credits"
        className="w-24"
        inputMode="numeric"
        value={creditsText}
        onChange={(event) => onCreditsText(event.target.value)}
        onBlur={() => onCreditsText(String(amountCents / CENTS_PER_CREDIT))}
      />
      <Button
        size="sm"
        disabled={balanceCents < view.rules.minBetCents}
        onClick={() => sendIntent({ type: "bet", amountCents })}
      >
        Bet {formatCredits(amountCents)}
      </Button>
    </div>
  );
}

/** The local player's view of the table, drawn over the scene. */
export function TableHud() {
  const view = useAtomValue(tableViewAtom);
  const you = useAtomValue(youAtom);
  const dealerCards = useAtomValue(dealerCardsAtom);
  // Held here rather than in BetControl, which unmounts during a round,
  // so the next round starts from the last amount.
  const [creditsText, setCreditsText] = useState<string | null>(null);
  if (!view || !you) {
    return null;
  }
  const seat = view.seats[you.seat];
  const canBet = OPEN_FOR_BETS.has(view.phase) && seat?.betCents === null;
  const rows = yourRows(view, you.seat);
  const dealerIsNatural =
    dealerCards !== null &&
    !dealerCards.includes(HIDDEN_CARD) &&
    isTwoCardTwentyOne(dealerCards.filter((card) => card !== HIDDEN_CARD));

  return (
    <ui.In>
      <div
        className="rounded-base bg-main shadow-base pointer-events-auto fixed
          bottom-6 left-1/2 z-10 flex min-w-80 -translate-x-1/2 flex-col gap-3
          border-2 border-black p-4 text-black"
      >
        <div className="text-lg font-bold">
          {view.round || !view.lastRound
            ? PHASE_LABELS[view.phase]
            : "Round over"}
        </div>
        {dealerCards && dealerCards.length > 0 && (
          <Row label="Dealer">
            <Cards cards={dealerCards} isNatural={dealerIsNatural} />
          </Row>
        )}
        {rows.map((row) => (
          <Row key={row.key} label="You">
            <Cards cards={row.cards} isNatural={row.isNatural} />
            {row.betCents !== null && (
              <span>bet {formatCredits(row.betCents)}</span>
            )}
            {row.result !== null && row.netCents !== null && (
              <span className="font-bold">
                {row.result} {formatCredits(row.netCents)}
              </span>
            )}
          </Row>
        ))}
        {canBet && (
          <BetControl
            view={view}
            creditsText={
              creditsText ?? String(view.rules.minBetCents / CENTS_PER_CREDIT)
            }
            onCreditsText={setCreditsText}
          />
        )}
        <ActionButtons />
      </div>
    </ui.In>
  );
}
