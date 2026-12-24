import { useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { SEAT_NUMBERS } from "@aceface/engine/blackjack";

import { Button } from "@/components/ui/Button";
import type { ChipDenomination } from "@/lib/chips";
import { formatAmount } from "@/lib/currency";
import {
  ActionButtons,
  HALVES,
  KeyHint,
  OfferButtons,
} from "@/scene/blackjack/actions/ActionButtons";
import {
  OFFER_QUESTIONS,
  offerFor,
  PLAY_ACTION_KEYS,
  PLAY_ACTION_LABELS,
} from "@/scene/blackjack/actions/actionSlots";
import { BankruptcyDialog } from "@/scene/blackjack/BankruptcyDialog";
import { BAR_ID, focusBar } from "@/scene/blackjack/barFocus";
import { betToPlace, fitChips, keptChips } from "@/scene/blackjack/betChips";
import type { BetChips } from "@/scene/blackjack/betChips";
import { BetControls } from "@/scene/blackjack/BetControls";
import { heldChipWindow } from "@/scene/blackjack/chipWindow";
import type { HeldWindow } from "@/scene/blackjack/chipWindow";
import { CountdownLine } from "@/scene/blackjack/CountdownLine";
import { LostSeatNotice } from "@/scene/blackjack/LostSeatNotice";
import { MarkerOffer } from "@/scene/blackjack/MarkerOffer";
import { NoticeRow } from "@/scene/blackjack/NoticeRow";
import { roundTitle } from "@/scene/blackjack/roundTitle";
import { SeatStrip } from "@/scene/blackjack/SeatStrip";
import type { SideAction } from "@/scene/blackjack/SeatStrip";
import { WITHDRAW_KEY } from "@/scene/blackjack/shortcuts";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/blackjack/StoppedNotice";
import {
  LOBBY,
  moneyElsewhereText,
  NEW_TABLE,
} from "@/scene/blackjack/tableText";
import { useTableShortcuts } from "@/scene/blackjack/useTableShortcuts";
import {
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  canSendAtom,
  canSwitchTableAtom,
  connectionStatusAtom,
  displayedViewAtom,
  isBrokeAtom,
  isWalletKnownAtom,
  latestBalanceCentsAtom,
  leftSeatAtom,
  lostSeatAtom,
  moneyElsewhereAtom,
  offeredActionsAtom,
  OPEN_FOR_BETS,
  placingBetAtom,
  roundOpenAtom,
  sendIntentAtom,
  sentMessageAtom,
  stoppedStatusAtom,
  switchTableAtom,
  takeMarkerAtom,
  walletAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { accountAtom, playAsGuestAtom } from "@/state/accountAtoms";
import { phoneViewportAtom } from "@/state/phoneViewport";
import { hintAtom } from "@/state/strategyAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

const BROKE_TITLE = "Out of chips";
const UNSEATED_TITLE = "Take a seat";
const WATCHING_TITLE = "Watching";
const SEATS_TAKEN = "Every seat is taken. Watch until one opens.";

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
    <div className={HALVES}>
      {/* Never where Bet was, or a double tap on Bet would take it back. */}
      <Button
        variant="side"
        aria-keyshortcuts={WITHDRAW_KEY}
        disabled={!canWithdraw}
        onClick={() => sendIntent({ type: "withdrawBet" })}
      >
        Withdraw
        <KeyHint letter={WITHDRAW_KEY} />
      </Button>
      <div
        className="caps text-action-phone bar:text-action flex items-center
          justify-center gap-2 pb-1.5"
      >
        <span className="text-text-muted text-side-phone bar:text-state">
          Your bet
        </span>
        {formatAmount(betCents)}
      </div>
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
      return SEATS_TAKEN;
    }
    return isWalletKnown
      ? "Sit in any empty box. Drag to see more."
      : "Getting your credits…";
  }
  return (
    <p
      className="max-bar:px-1 max-bar:pb-1 bar:pb-1.5 bar:text-center
        bar:text-body-large max-bar:text-text-muted"
    >
      {text()}
    </p>
  );
}

/** Your seat's controls, at the foot of the screen, or how to get a seat. */
export function BottomBar() {
  const view = useAtomValue(displayedViewAtom);
  const you = useAtomValue(youAtom);
  const isPhone = useAtomValue(phoneViewportAtom);
  const connectionStatus = useAtomValue(connectionStatusAtom);
  const isOnline = connectionStatus === "online";
  const stopped = useAtomValue(stoppedStatusAtom);
  const offered = useAtomValue(offeredActionsAtom) ?? [];
  const canSend = useAtomValue(canSendAtom);
  const actions = canSend ? offered : [];
  const isRoundOpen = useAtomValue(roundOpenAtom);
  const isBroke = useAtomValue(isBrokeAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const bankruptcy = useAtomValue(bankruptcyOfferAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const setTableDialog = useSetAtom(tableDialogAtom);
  const moneyElsewhere = useAtomValue(moneyElsewhereAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  const hasLostSeat = useAtomValue(lostSeatAtom) !== null;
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
  const isYourTurn = offered.includes("stand");
  const isYourMove =
    isOnline &&
    ((buildsBet && placingBet && !isSittingOut) ||
      offer !== null ||
      isYourTurn);
  // On a phone the bar grows for these, with the title and every key inside.
  const isNotice = stopped !== null || isBroke || you === null;
  // The keys say it's your move, so the table is left clear.
  const isTitleOnTable =
    !(isPhone && isNotice) && !(buildsBet && !isSittingOut) && !isYourTurn;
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

  const isFull =
    stopped === "tableFull" ||
    (stopped === null &&
      you === null &&
      !isBroke &&
      !hasEmptySeat &&
      !isLastHandOut &&
      moneyElsewhere === null);
  const offersTables = isFull && hasAccount;

  const insuranceCents =
    view?.round?.insurance
      .filter((each) => each.kind === "insurance")
      .find((each) => each.seat === seat)?.amountCents ?? null;

  /** What's beside Leave, which has the second place to itself while it's there. */
  function besideLeave(): ReadonlyArray<SideAction> {
    if (!offersTables) {
      return [firstAction()].filter((action) => action !== null);
    }
    const lobby: SideAction = {
      label: LOBBY,
      disabled: false,
      onClick: () => setTableDialog("lobby"),
    };
    const start: SideAction = {
      label: NEW_TABLE,
      disabled: false,
      onClick: () => setTableDialog("new"),
    };
    // With only the seats taken, Lobby is the main key.
    return stopped === null ? [start] : [start, lobby];
  }

  /** The side action in the first place. */
  function firstAction(): SideAction | null {
    if (stopped !== null) {
      return stopped === "signedOut"
        ? {
            label: "Play as a guest",
            disabled: connectionStatus !== stopped,
            onClick: () => {
              playAsGuest();
              focusBar();
            },
          }
        : null;
    }
    if (isBroke) {
      return bankruptcy === "open"
        ? {
            label: "Bankruptcy",
            disabled: !canSend,
            onClick: () => setBankruptcyQuestion(true),
          }
        : null;
    }
    if (offered.includes("surrender")) {
      return {
        label: PLAY_ACTION_LABELS.surrender,
        letter: PLAY_ACTION_KEYS.surrender,
        disabled: !canSend,
        isBest: hint?.type === "surrender",
        onClick: () => {
          sendIntent({ type: "surrender" });
          focusBar();
        },
      };
    }
    return buildsBet && chips.length > 0
      ? {
          label: "Clear",
          disabled: false,
          onClick: () => {
            setChips([]);
            focusBar();
          },
        }
      : null;
  }
  const sideActions = besideLeave();
  const isSideInBar = isPhone && isNotice;
  const barSideActions = isSideInBar ? sideActions : [];

  function controls() {
    if (stopped !== null) {
      return <StoppedNotice stopped={stopped} sideActions={barSideActions} />;
    }
    if (!view) {
      return null;
    }
    if (isBroke) {
      return (
        <MarkerOffer
          disabled={!canSend}
          bankruptcy={bankruptcy}
          sideActions={barSideActions}
          onTake={takeMarker}
        />
      );
    }
    if (moneyElsewhere !== null) {
      return (
        <NoticeRow
          sideActions={barSideActions}
          text={<p>{moneyElsewhereText(moneyElsewhere)}</p>}
        >
          <Button
            disabled={!canSwitchTable}
            onClick={() => switchTable(moneyElsewhere)}
          >
            Go there
          </Button>
        </NoticeRow>
      );
    }
    if (offersTables) {
      return (
        <NoticeRow sideActions={barSideActions} text={<p>{SEATS_TAKEN}</p>}>
          <Button onClick={() => setTableDialog("lobby")}>{LOBBY}</Button>
        </NoticeRow>
      );
    }
    if (you === null) {
      // Wider than a phone, why you lost your seat takes this line.
      return (
        (isPhone || !hasLostSeat) && (
          <UnseatedText
            hasEmptySeat={hasEmptySeat}
            isLastHandOut={isLastHandOut}
            isWalletKnown={isWalletKnown}
          />
        )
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
      return (
        <OfferButtons
          offer={offer}
          insuranceCents={insuranceCents}
          disabled={!canSend}
        />
      );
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
      return hasEmptySeat && !isLastHandOut && moneyElsewhere === null
        ? UNSEATED_TITLE
        : WATCHING_TITLE;
    }
    return roundTitle(view, you.seat, isRoundOpen);
  }

  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Your seat"
      // From `wide` this is the bar. Under that, only the keys' part is, and
      // the strip is on the table above it.
      className="group wide:pointer-events-auto wide:bg-surface wide:grid
        wide:grid-cols-[minmax(0,1fr)_--spacing(206)_minmax(0,1fr)]
        wide:items-center wide:gap-4 wide:px-4 wide:pt-3
        wide:pb-[max(0.5rem,env(safe-area-inset-bottom))]
        wide:focus-visible:focus-ring wide:-outline-offset-3! relative shrink-0
        outline-none"
    >
      <SeatStrip
        title={title()}
        isTitleOnTable={isTitleOnTable}
        isBuildingBet={buildsBet}
        canSitOut={stopped === null && offered.includes("sitOut")}
        canLeave={stopped === null && offered.includes("leave")}
        sideActions={isSideInBar ? [] : sideActions}
      />
      <div
        className="max-wide:group-focus-visible:focus-ring
          max-wide:-outline-offset-3! max-wide:pointer-events-auto
          max-wide:bg-surface max-wide:relative max-wide:px-safe-2 max-wide:pt-3
          max-wide:pb-[max(0.5rem,env(safe-area-inset-bottom))] wide:order-2"
      >
        <CountdownLine isYourMove={isYourMove} />
        <div
          className="bar:mx-auto bar:flex bar:min-h-15 bar:max-w-206
            bar:flex-col bar:justify-center"
        >
          {isPhone && isNotice && (
            <div aria-hidden className="caps text-state px-1 pb-1.5">
              {title()}
            </div>
          )}
          <LostSeatNotice />
          {controls()}
        </div>
      </div>
      <BankruptcyDialog />
    </section>
  );
}
