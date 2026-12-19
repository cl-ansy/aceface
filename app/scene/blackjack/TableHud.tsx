import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { isTwoCardTwentyOne } from "@game/blackjack/hand";
import { CENTS_PER_CREDIT } from "@game/blackjack/rules";
import type { Phase } from "@game/blackjack/state";
import { HIDDEN_CARD } from "@game/blackjack/view";
import type { PublicView } from "@game/blackjack/project";
import type { ClientCard } from "@game/blackjack/view";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatCredits } from "@/lib/currency";
import { ActionButtons } from "@/scene/blackjack/actions/ActionButtons";
import { clampBetCents } from "@/scene/blackjack/betAmount";
import { cardLabel, totalLabel } from "@/scene/blackjack/cardText";
import { yourRows } from "@/scene/blackjack/yourRows";
import { ui } from "@/scene/ui";
import {
  announcementAtom,
  dealerCardsAtom,
  displayedViewAtom,
  latestBalanceCentsAtom,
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

function BetControl({
  view,
  creditsText,
  onCreditsText,
}: {
  view: PublicView;
  creditsText: string;
  onCreditsText: (text: string) => void;
}) {
  const sendIntent = useSetAtom(sendIntentAtom);
  // The table refuses a bet over the balance it holds, which can be ahead
  // of the one shown while a result is still landing.
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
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

/** Read out by screen readers as each event lands. */
function Announcement() {
  const message = useAtomValue(announcementAtom);
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {/* A new node for each line, so a repeated line still changes the region. */}
      {message && <span key={message.id}>{message.text}</span>}
    </div>
  );
}

/** The local player's view of the table as the scene shows it, drawn over the scene. */
export function TableHud() {
  return (
    <ui.In>
      <Announcement />
      <HudPanel />
    </ui.In>
  );
}

function HudPanel() {
  const view = useAtomValue(displayedViewAtom);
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
  );
}
