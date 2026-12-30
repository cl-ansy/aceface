import type { ReactElement } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import {
  ActionButtons,
  OfferButtons,
} from "@/scene/blackjack/bar/ActionButtons";
import { OFFER_QUESTIONS } from "@/scene/blackjack/bar/actionSlots";
import { BankruptcyDialog } from "@/scene/common/hud/BankruptcyDialog";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { useArrivalFocus } from "@/lib/useArrivalFocus";
import {
  barState,
  isYourMove,
  titlePlace,
} from "@/scene/blackjack/bar/barState";
import { BetControls } from "@/scene/blackjack/bar/BetControls";
import { LostSeatNotice } from "@/scene/common/hud/LostSeatNotice";
import { MarkerOffer } from "@/scene/common/hud/MarkerOffer";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { PlacedBet } from "@/scene/blackjack/bar/PlacedBet";
import { RoundCountdown } from "@/scene/blackjack/bar/RoundCountdown";
import { roundTitle } from "@/scene/blackjack/bar/roundTitle";
import { SeatStrip } from "@/scene/blackjack/bar/SeatStrip";
import { sideActions } from "@/scene/blackjack/bar/sideActions";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import {
  BACK_TO_LOBBY,
  moneyElsewhereText,
} from "@/scene/common/panels/tableText";
import { SEATS_TAKEN, UnseatedText } from "@/scene/blackjack/bar/UnseatedText";
import { useBetBuilder } from "@/scene/blackjack/bar/useBetBuilder";
import { useTableShortcuts } from "@/scene/blackjack/bar/useTableShortcuts";
import {
  bankruptcyOfferAtom,
  bankruptcyQuestionAtom,
  canSendAtom,
  canSwitchTableAtom,
  connectionStatusAtom,
  displayedViewAtom,
  isBrokeAtom,
  isWalletKnownAtom,
  leftSeatAtom,
  lostSeatAtom,
  moneyElsewhereAtom,
  offeredActionsAtom,
  placingBetAtom,
  roundOpenAtom,
  sendIntentAtom,
  stoppedStatusAtom,
  switchTableAtom,
  takeMarkerAtom,
  walletAtom,
  youAtom,
} from "@/state/blackjackAtoms";
import { accountAtom, playAsGuestAtom } from "@/state/accountAtoms";
import { lobbyCodeAtom } from "@/state/lobby";
import { isTableShownAtom } from "@/state/lobbyScene";
import { phoneViewportAtom } from "@/state/phoneViewport";
import { hintAtom } from "@/state/strategyAtoms";
import { tableDialogAtom } from "@/state/tableAtoms";

const BROKE_TITLE = "Out of chips";
const UNSEATED_TITLE = "Take a seat";
const WATCHING_TITLE = "Watching";

/** Your seat's controls, at the foot of the screen, or how to get a seat. */
export function BottomBar() {
  const view = useAtomValue(displayedViewAtom);
  const seat = useAtomValue(youAtom)?.seat ?? null;
  const isPhone = useAtomValue(phoneViewportAtom);
  const connectionStatus = useAtomValue(connectionStatusAtom);
  const isOnline = connectionStatus === "online";
  const stopped = useAtomValue(stoppedStatusAtom);
  const offered = useAtomValue(offeredActionsAtom) ?? [];
  const isTableShown = useAtomValue(isTableShownAtom);
  const canSend = useAtomValue(canSendAtom) && isTableShown;
  const isRoundOpen = useAtomValue(roundOpenAtom);
  const isBroke = useAtomValue(isBrokeAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const bankruptcy = useAtomValue(bankruptcyOfferAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const setTableDialog = useSetAtom(tableDialogAtom);
  const moneyElsewhere = useAtomValue(moneyElsewhereAtom);
  const lobby = useAtomValue(lobbyCodeAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const sendIntent = useSetAtom(sendIntentAtom);
  const hint = useAtomValue(hintAtom);
  const hasLostSeat = useAtomValue(lostSeatAtom) !== null;
  const hasWallet = useAtomValue(walletAtom) !== null;
  const isWalletKnown = useAtomValue(isWalletKnownAtom);
  const hasLeftHand = useAtomValue(leftSeatAtom) !== null;
  const placingBet = useAtomValue(placingBetAtom);
  const { chips, chipRow, bet, balanceCents, setChips, slide } =
    useBetBuilder();
  useTableShortcuts(bet);
  const state = barState({
    view,
    seat,
    stopped,
    offered,
    chipRow,
    isBroke,
    bankruptcy,
    moneyElsewhere,
    hasAccount,
    hasWallet,
    hasLeftHand,
  });
  useArrivalFocus(state !== null);
  if (state === null) {
    return null;
  }
  const place = titlePlace(state);
  // On a phone the bar grows for these, with the title and every key inside.
  const isNotice = place === "notice";
  const isTitleOnTable = place === "plate" || (isNotice && !isPhone);

  const besideLeave = sideActions(state, {
    canSend,
    canSwitchTable,
    hasAccount,
    isTrying: connectionStatus !== stopped,
    hasChips: chips.length > 0,
    isSurrenderBest: hint?.type === "surrender",
    handlers: {
      playAsGuest: () => {
        playAsGuest();
        focusBar();
      },
      declareBankruptcy: () => setBankruptcyQuestion(true),
      surrender: () => {
        sendIntent({ type: "surrender" });
        focusBar();
      },
      clearBet: () => {
        setChips([]);
        focusBar();
      },
      openLobby: () => switchTable(null),
      openLobbies: () => setTableDialog("lobbies"),
    },
  });
  const isSideInBar = isPhone && isNotice;
  const barSideActions = isSideInBar ? besideLeave : [];

  const controls = (): ReactElement | null => {
    switch (state.kind) {
      case "stopped":
        return (
          <StoppedNotice stopped={state.stopped} sideActions={barSideActions} />
        );
      case "broke":
        return (
          <MarkerOffer
            disabled={!canSend}
            bankruptcy={state.bankruptcy}
            sideActions={barSideActions}
            onTake={takeMarker}
          />
        );
      case "moneyElsewhere":
        return (
          <NoticeRow
            sideActions={barSideActions}
            text={<p>{moneyElsewhereText(state.tableId, lobby)}</p>}
          >
            <Button
              disabled={!canSwitchTable}
              onClick={() => switchTable(state.tableId)}
            >
              Go there
            </Button>
          </NoticeRow>
        );
      case "seatsTaken":
        return (
          <NoticeRow sideActions={barSideActions} text={<p>{SEATS_TAKEN}</p>}>
            <Button
              disabled={!canSwitchTable}
              onClick={() => switchTable(null)}
            >
              {BACK_TO_LOBBY}
            </Button>
          </NoticeRow>
        );
      case "noSeat": {
        const howToSit = (
          <UnseatedText
            hasEmptySeat={state.hasEmptySeat}
            isLastHandOut={state.isLastHandOut}
            isWalletKnown={isWalletKnown}
          />
        );
        if (isPhone) {
          return <NoticeRow sideActions={barSideActions} text={howToSit} />;
        }
        // Wider than a phone, why you lost your seat takes this line.
        return hasLostSeat ? null : howToSit;
      }
      case "buildingBet":
        return (
          <BetControls
            rules={state.view.rules}
            chips={chips}
            bet={isTableShown ? bet : null}
            balanceCents={balanceCents}
            chipRow={state.chipRow}
            onChips={setChips}
            onSlide={slide}
          />
        );
      case "betPlaced":
        return (
          <PlacedBet
            betCents={state.betCents}
            canWithdraw={canSend && offered.includes("withdrawBet")}
          />
        );
      case "offer":
        return (
          <OfferButtons
            offer={state.offer}
            insuranceCents={state.insuranceCents}
            disabled={!canSend}
          />
        );
      case "playing":
        return <ActionButtons offered={offered} canSend={canSend} />;
    }
  };

  const title = (): string => {
    switch (state.kind) {
      case "stopped":
        return STOPPED_TEXT[state.stopped].title;
      case "broke":
        return BROKE_TITLE;
      case "moneyElsewhere":
      case "seatsTaken":
        return WATCHING_TITLE;
      case "noSeat":
        return state.hasEmptySeat && !state.isLastHandOut
          ? UNSEATED_TITLE
          : WATCHING_TITLE;
      case "buildingBet":
      case "betPlaced":
      case "playing":
        return roundTitle(state.view, state.seat, isRoundOpen);
      case "offer":
        return OFFER_QUESTIONS[state.offer];
    }
  };

  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Your seat"
      // From `wide` this is the bar. Under that, only the keys' part is, and
      // the strip is on the table above it.
      className="group wide:pointer-events-auto wide:bg-surface wide:grid
        wide:grid-cols-[minmax(0,1fr)_var(--spacing-keys)_minmax(0,1fr)]
        wide:items-center wide:gap-4 wide:px-4 wide:pt-3
        wide:pb-[max(0.5rem,env(safe-area-inset-bottom))]
        wide:focus-visible:focus-ring wide:-outline-offset-3! relative shrink-0
        outline-none"
    >
      <SeatStrip
        title={title()}
        isTitleOnTable={isTitleOnTable}
        isBuildingBet={state.kind === "buildingBet"}
        canSitOut={state.kind !== "stopped" && offered.includes("sitOut")}
        canLeave={state.kind !== "stopped" && offered.includes("leave")}
        sideActions={isSideInBar ? [] : besideLeave}
      />
      <div
        className="max-wide:group-focus-visible:focus-ring
          max-wide:-outline-offset-3! max-wide:pointer-events-auto
          max-wide:bg-surface max-wide:relative max-wide:px-safe-2 max-wide:pt-3
          max-wide:pb-[max(0.5rem,env(safe-area-inset-bottom))] wide:order-2"
      >
        <RoundCountdown
          isYourMove={isOnline && isYourMove(state, placingBet)}
        />
        <div
          className="bar:mx-auto bar:flex bar:min-h-15 bar:max-w-keys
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
