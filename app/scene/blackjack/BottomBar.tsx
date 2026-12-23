import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import type { ChipDenomination } from "@/lib/chips";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  PAIR_GRID,
  ActionButtons,
  KeyHint,
  OfferButtons,
  SurrenderLink,
} from "@/scene/blackjack/actions/ActionButtons";
import {
  OFFER_QUESTIONS,
  offerFor,
} from "@/scene/blackjack/actions/actionSlots";
import { BankruptcyDialog } from "@/scene/blackjack/BankruptcyDialog";
import { BAR_ID } from "@/scene/blackjack/barFocus";
import { betToPlace, fitChips, keptChips } from "@/scene/blackjack/betChips";
import type { BetChips } from "@/scene/blackjack/betChips";
import { BetControls } from "@/scene/blackjack/BetControls";
import { heldChipWindow } from "@/scene/blackjack/chipWindow";
import type { HeldWindow } from "@/scene/blackjack/chipWindow";
import { LostSeatNotice } from "@/scene/blackjack/LostSeatNotice";
import { MarkerOffer } from "@/scene/blackjack/MarkerOffer";
import { roundTitle } from "@/scene/blackjack/roundTitle";
import { SeatStrip } from "@/scene/blackjack/SeatStrip";
import { WITHDRAW_KEY } from "@/scene/blackjack/shortcuts";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/blackjack/StoppedNotice";
import { useTableShortcuts } from "@/scene/blackjack/useTableShortcuts";
import {
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  canSendAtom,
  connectionStatusAtom,
  displayedViewAtom,
  isBrokeAtom,
  isWalletKnownAtom,
  latestBalanceCentsAtom,
  leftSeatAtom,
  offeredActionsAtom,
  OPEN_FOR_BETS,
  placingBetAtom,
  roundOpenAtom,
  sendIntentAtom,
  sentMessageAtom,
  stoppedStatusAtom,
  takeMarkerAtom,
  walletAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";

const BROKE_TITLE = "Out of chips";
const UNSEATED_TITLE = "Take a seat";
const WATCHING_TITLE = "Watching";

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
    <div className={PAIR_GRID}>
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
  const isPhone = useAtomValue(phoneViewportAtom);
  const isOnline = useAtomValue(connectionStatusAtom) === "online";
  const stopped = useAtomValue(stoppedStatusAtom);
  const offered = useAtomValue(offeredActionsAtom) ?? [];
  const canSend = useAtomValue(canSendAtom);
  const actions = canSend ? offered : [];
  const isRoundOpen = useAtomValue(roundOpenAtom);
  const isBroke = useAtomValue(isBrokeAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const bankruptcy = useAtomValue(bankruptcyOfferAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  const hasWallet = useAtomValue(walletAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const hasLeftHand = useAtomValue(leftSeatAtom) !== null;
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
  const buildsBet =
    placesBet && chipRow !== null && !isBroke && stopped === null;
  const isSittingOut = you !== null && view?.seats[you.seat]?.satOut === true;
  const isYourMove =
    isOnline &&
    ((buildsBet && placingBet && !isSittingOut) ||
      offer !== null ||
      offered.includes("stand"));
  // Bet and the action buttons reach the panel's edges, with no padding round
  // them.
  const isFlush =
    stopped === null &&
    you !== null &&
    !isBroke &&
    !(isBetting && betCents !== null);
  const slide = (top: ChipDenomination) =>
    seat !== null &&
    setWindow(
      isPhone ? { seat, top, swipedAtCents: balanceCents } : { seat, top },
    );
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
          onBankruptcy={() => setBankruptcyQuestion(true)}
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
    if (buildsBet) {
      return (
        <BetControls
          rules={view.rules}
          chips={chips}
          bet={bet}
          balanceCents={balanceCents}
          chipRow={chipRow}
          onChips={setChips}
          onSlide={slide}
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
    return <ActionButtons offered={offered} canSend={canSend} />;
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
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Your seat"
      // Over the HUD's padding, to the screen's edges.
      className="group -mb-[max(0.75rem,env(safe-area-inset-bottom))] flex
        flex-col self-center outline-none max-sm:-mx-3 max-sm:self-stretch
        sm:gap-1"
    >
      <SeatStrip
        title={title()}
        // A phone's strip has no room for it, and the bar's Bet says as much.
        isTitleShown={!isPhone || !buildsBet || isSittingOut}
        isYourMove={isYourMove}
        canSitOut={stopped === null && offered.includes("sitOut")}
        canLeave={stopped === null && offered.includes("leave")}
        onClear={
          isPhone && buildsBet && chips.length > 0 ? () => setChips([]) : null
        }
      >
        {stopped === null && offered.includes("surrender") && (
          <SurrenderLink disabled={!canSend} />
        )}
      </SeatStrip>
      <div
        className={cn(
          `group-focus-visible:focus-ring border-panel bg-surface shadow-panel
          pointer-events-auto flex flex-col gap-2 border-b-0!
          [--bar-foot:max(0.5rem,env(safe-area-inset-bottom))] max-sm:mt-2
          max-sm:border-x-0!
          sm:[--bar-foot:max(0.625rem,env(safe-area-inset-bottom))]`,
          !isFlush && "p-2 pb-(--bar-foot) sm:p-3 sm:pb-(--bar-foot)",
        )}
      >
        <LostSeatNotice />
        {/* One width for the bet and the actions, so placing a bet moves nothing. */}
        <div className={isFlush ? "sm:w-146 lg:w-186" : "sm:w-140 lg:w-180"}>
          {controls()}
        </div>
      </div>
      <BankruptcyDialog />
    </section>
  );
}
