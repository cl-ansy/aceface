import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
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
import { BankruptcyDialog } from "@/scene/blackjack/BankruptcyDialog";
import { BAR_ID, focusBar } from "@/scene/blackjack/barFocus";
import { betToPlace, fitChips, keptChips } from "@/scene/blackjack/betChips";
import type { BetChips } from "@/scene/blackjack/betChips";
import { BetControls, OutsideChips } from "@/scene/blackjack/BetControls";
import { heldChipWindow } from "@/scene/blackjack/chipWindow";
import type { HeldWindow } from "@/scene/blackjack/chipWindow";
import { CountdownLine } from "@/scene/blackjack/CountdownLine";
import { LeaveDialog } from "@/scene/blackjack/LeaveDialog";
import { LostSeatNotice } from "@/scene/blackjack/LostSeatNotice";
import { MarkerOffer } from "@/scene/blackjack/MarkerOffer";
import { rejectionText } from "@/scene/blackjack/rejectionText";
import { roundTitle } from "@/scene/blackjack/roundTitle";
import { LEAVE_KEY, WITHDRAW_KEY } from "@/scene/blackjack/shortcuts";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/blackjack/StoppedNotice";
import { useTableShortcuts } from "@/scene/blackjack/useTableShortcuts";
import {
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  canSendAtom,
  displayedViewAtom,
  handInPlayAtom,
  isBrokeAtom,
  isWalletKnownAtom,
  latestBalanceCentsAtom,
  leaveAtom,
  leftSeatAtom,
  offeredActionsAtom,
  OPEN_FOR_BETS,
  placingBetAtom,
  rejectionAtom,
  roundOpenAtom,
  sendIntentAtom,
  sentMessageAtom,
  stoppedStatusAtom,
  takeMarkerAtom,
  walletAtom,
  youAtom,
} from "@/state/blackjackAtoms";

const BROKE_TITLE = "Out of chips";
const UNSEATED_TITLE = "Take a seat";
const WATCHING_TITLE = "Watching";

// A touch target is 44 px, 20 more than the title's row. It overhangs the row,
// mostly upward, so it neither pushes the text down nor sits under the controls.
const ROW_BUTTON =
  "pointer-coarse:-mt-4 pointer-coarse:-mb-2.5 pointer-coarse:pt-1.5";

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

/** How to get a seat, or why you can't have one yet. */
function UnseatedText({
  hasEmptySeat,
  isLastHandOut,
  isWalletKnown,
}: {
  hasEmptySeat: boolean;
  isWalletKnown: boolean;
  isLastHandOut: boolean;
}) {
  const isSitting = useAtomValue(sentMessageAtom)?.kind === "sit";
  function text(): string {
    if (isSitting) {
      return "Taking your seat…";
    }
    if (isLastHandOut) {
      return "You can sit again once your last hand is over.";
    }
    if (!hasEmptySeat) {
      return "Every seat is taken. You can watch until one opens up.";
    }
    return isWalletKnown
      ? "Sit in any empty box to play. Drag the table to see them all."
      : "Getting your credits…";
  }
  return <p className="text-text-muted text-sm">{text()}</p>;
}

/** Your seat's controls, at the foot of the screen, or how to get a seat. */
export function BottomBar() {
  const view = useAtomValue(displayedViewAtom);
  const you = useAtomValue(youAtom);
  const stopped = useAtomValue(stoppedStatusAtom);
  const offered = useAtomValue(offeredActionsAtom) ?? [];
  const canSend = useAtomValue(canSendAtom);
  const actions = canSend ? offered : [];
  const sendIntent = useSetAtom(sendIntentAtom);
  const leave = useSetAtom(leaveAtom);
  const isHandInPlay = useAtomValue(handInPlayAtom);
  const isRoundOpen = useAtomValue(roundOpenAtom);
  const isBroke = useAtomValue(isBrokeAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const bankruptcy = useAtomValue(bankruptcyOfferAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  const hasWallet = useAtomValue(walletAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const hasLeftHand = useAtomValue(leftSeatAtom) !== null;
  const rejection = useAtomValue(rejectionAtom);
  const balanceCents = useAtomValue(latestBalanceCentsAtom) ?? 0;
  // Held here rather than in BetControls, which unmounts during a round,
  // so the next round starts from the last bet's chips.
  const [heldChips, setChips] = useState<BetChips>([]);
  // The chips on show are set from the balance when you sit down and then
  // stay where you slide them, held here for the same reason.
  const [heldWindow, setWindow] = useState<HeldWindow | null>(null);
  const seat = you?.seat ?? null;
  const betCents = (you && view?.seats[you.seat]?.betCents) ?? null;
  const isBetting = view !== null && OPEN_FOR_BETS.has(view.phase);
  const placesBet =
    view !== null && you !== null && isBetting && betCents === null;
  const placingBet = useAtomValue(placingBetAtom);
  const kept = view
    ? keptChips(heldChips, view.rules, balanceCents, placingBet)
    : heldChips;
  if (kept !== heldChips) {
    setChips(kept);
  }
  const chips = view ? fitChips(kept, view.rules, balanceCents) : [];
  const chipPanel = view
    ? heldChipWindow(heldWindow, seat, view.rules, balanceCents, placingBet)
    : { row: null, held: heldWindow };
  if (chipPanel.held !== heldWindow) {
    setWindow(chipPanel.held);
  }
  const chipRow = chipPanel.row;
  const bet =
    view && placingBet ? betToPlace(chips, view.rules, balanceCents) : null;
  useTableShortcuts(bet);
  if (!view && stopped === null) {
    return null;
  }
  const offer = offerFor(offered);
  // After a reload nothing says a hand someone left is yours, but the table
  // reports no wallet until it has paid you for one.
  const isLastHandOut =
    hasLeftHand || (!hasWallet && (view?.round?.departedSeats.length ?? 0) > 0);
  const hasEmptySeat = SEAT_NUMBERS.some(
    (each) => view?.seats[each] === undefined,
  );

  function controls() {
    if (stopped !== null) {
      return <StoppedNotice stopped={stopped} />;
    }
    if (!view) {
      return null;
    }
    if (isBroke) {
      return (
        <MarkerOffer
          disabled={!canSend}
          bankruptcy={bankruptcy}
          onTake={takeMarker}
          onBankruptcy={() => setBankruptcyQuestion({ hasFailed: false })}
        />
      );
    }
    if (you === null) {
      return (
        <UnseatedText
          hasEmptySeat={hasEmptySeat}
          isLastHandOut={isLastHandOut}
          isWalletKnown={isWalletKnown}
        />
      );
    }
    if (placesBet && chipRow !== null && seat !== null) {
      return (
        <BetControls
          rules={view.rules}
          chips={chips}
          bet={bet}
          balanceCents={balanceCents}
          chipRow={chipRow}
          onChips={setChips}
          onSlide={(top) => setWindow({ seat, top })}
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
      return <OfferButtons offer={offer} disabled={!canSend} />;
    }
    return <ActionButtons actions={actions} />;
  }

  function title(): string {
    if (stopped !== null) {
      return STOPPED_TEXT[stopped].title;
    }
    if (!view) {
      return "";
    }
    if (offer !== null) {
      return OFFER_QUESTIONS[offer];
    }
    if (isBroke) {
      return BROKE_TITLE;
    }
    if (you === null) {
      return hasEmptySeat && !isLastHandOut ? UNSEATED_TITLE : WATCHING_TITLE;
    }
    return roundTitle(view, you.seat, isRoundOpen);
  }

  return (
    <div className="flex justify-center">
      <section
        id={BAR_ID}
        tabIndex={-1}
        aria-label="Your seat"
        className="focus-visible:focus-ring rounded-panel border-panel
          bg-surface shadow-panel pointer-events-auto relative flex w-full
          flex-col gap-2 p-3 sm:w-auto"
      >
        {/* Above the controls, so a longer title, Sit out or the chips
            outside the five never move them. Zero wide until laid out, so
            only the controls size the panel. */}
        <div className="flex h-6 w-0 min-w-full items-baseline gap-3">
          <div className="shrink-0 text-base font-bold">{title()}</div>
          {stopped === null && offered.includes("sitOut") && (
            <Button
              variant="link"
              size="inline"
              className={ROW_BUTTON}
              disabled={!canSend}
              onClick={() => sendIntent({ type: "sitOut" })}
            >
              Sit out
            </Button>
          )}
          <div className="ml-auto flex min-w-0 items-baseline gap-3">
            {rejection === null &&
              stopped === null &&
              placesBet &&
              chipRow !== null && (
                <OutsideChips chips={chips} shown={chipRow.values} />
              )}
            {/* Always here, since a screen reader only reads changes to a live
                region it already knows. */}
            <div
              role="status"
              className="min-w-0 truncate text-sm empty:sr-only"
            >
              {rejection && (
                <span key={rejection.id}>{rejectionText(rejection)}</span>
              )}
            </div>
            {/* At the end, where a longer title doesn't move it. */}
            {stopped === null && you !== null && (
              <Button
                variant="link"
                size="inline"
                className={cn("shrink-0", ROW_BUTTON)}
                aria-keyshortcuts={LEAVE_KEY}
                disabled={!actions.includes("leave")}
                onClick={() => {
                  leave();
                  if (!isHandInPlay) {
                    focusBar();
                  }
                }}
              >
                Leave
                <KeyHint letter={LEAVE_KEY} />
              </Button>
            )}
          </div>
        </div>
        <LostSeatNotice />
        {/* One width for the bet and the actions, so placing a bet moves nothing. */}
        <div
          className={cn(
            "sm:w-140 lg:w-180",
            you !== null && "min-h-26 sm:min-h-0",
          )}
        >
          {controls()}
        </div>
        <CountdownLine />
      </section>
      <LeaveDialog offer={offer} />
      <BankruptcyDialog />
    </div>
  );
}
