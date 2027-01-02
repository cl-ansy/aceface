import { useId } from "react";
import type { ReactElement } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuChevronRight, LuUndo2, LuX } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { playAsGuestAtom } from "@/state/accountAtoms";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { useArrivalFocus } from "@/lib/useArrivalFocus";
import { cn } from "@/lib/utils";
import { BarBody, hasLobbyKeyAtom } from "@/scene/common/hud/BarBody";
import { useBarShown } from "@/scene/common/hud/BarStandIn";
import { BarIcon } from "@/scene/common/hud/BarIcon";
import { BankruptcyDialog } from "@/scene/common/hud/BankruptcyDialog";
import { LostSeatNotice } from "@/scene/common/hud/LostSeatNotice";
import { MarkerOffer } from "@/scene/common/hud/MarkerOffer";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import { moneyElsewhereText } from "@/scene/common/panels/tableText";
import { BarKey } from "@/scene/roulette/hud/BarKey";
import { barStateAtom, noticeTitle } from "@/scene/roulette/hud/barState";
import type { BarState } from "@/scene/roulette/hud/barState";
import { barText, netText, problemText } from "@/scene/roulette/hud/barText";
import { ChipPicker } from "@/scene/roulette/hud/ChipPicker";
import { RouletteCountdown } from "@/scene/roulette/hud/RouletteCountdown";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import { useRouletteShortcuts } from "@/scene/roulette/hud/useRouletteShortcuts";
import { YourBetsButton } from "@/scene/roulette/panels/YourBets";
import { bankruptcyQuestionAtom, takeMarkerAtom } from "@/state/debt";
import { lobbyCodeAtom } from "@/state/lobby";
import { isLostSeatShownAtom } from "@/state/lostSeat";
import { phoneViewportAtom } from "@/state/phoneViewport";
import {
  areBetsLockedAtom,
  displayedRouletteViewAtom,
  isWatchingWheelAtom,
  lastSpinAtom,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import {
  aimedSpotAtom,
  aimRefusalAtom,
  canClearAtom,
  canLeaveAtom,
  canRepeatAtom,
  canSpinAtom,
  canUndoAtom,
  clearBetsAtom,
  isDraftLateAtom,
  layoutBetsAtom,
  leaveAtom,
  repeatBetsAtom,
  spinAtom,
  undoBetAtom,
} from "@/state/rouletteBets";
import { canJoinAtom, joinAtom } from "@/state/rouletteSeats";
import { canSendAtom, rejectionAtom } from "@/state/sending";
import { canSwitchTableAtom, switchTableAtom } from "@/state/switching";
import { connectionStatusAtom } from "@/state/table";

/** Four fit in a row down to 320px. */
const SIDE_KEY = `max-narrow:px-2 max-wide:pointer-events-auto wide:h-15
  pointer-fine:bar:pr-7 pointer-fine:bar:pl-2`;

/** Why a chip isn't down. In two lines from `wide`, so the bar keeps its height as you aim. */
const REFUSAL = "text-error wide:text-side-phone";
/** A sentence on a phone, in two lines on an upright one, which stops it short of the 2:1 boxes. One too short for a second line without covering 19 to 36 keeps it in one. */
const REFUSAL_PLATE = `max-bar:text-help max-bar:font-sans max-bar:font-medium
  max-bar:normal-case max-bar:portrait:h-auto max-bar:portrait:min-h-7
  max-bar:portrait:py-0.5 max-bar:portrait:[@media(height>=700px)]:max-w-48
  max-bar:portrait:[@media(height>=700px)]:whitespace-normal`;

function netTone(netCents: number): string {
  if (netCents === 0) {
    return "";
  }
  return netCents > 0
    ? "bg-accent text-accent-text px-2"
    : "bg-loss text-loss-text px-2";
}

/** What the bar says: why the table refused you, or else what the round is waiting for or came to. */
function StatePlate({
  state,
  notice,
}: {
  state: BarState;
  /** What it says in place of your bets, unless a phone's bar does. */
  notice: string | null;
}) {
  const hasLobbyKey = useAtomValue(hasLobbyKeyAtom);
  const isStopped = state.kind === "stopped";
  const seat = useAtomValue(yourSeatAtom);
  const view = useAtomValue(displayedRouletteViewAtom);
  const areBetsLocked = useAtomValue(areBetsLockedAtom);
  const isDraftLate = useAtomValue(isDraftLateAtom);
  const rejection = useAtomValue(rejectionAtom);
  const { title, netCents, isRefusal, isAboutBets } = barText({
    areBetsLocked: areBetsLocked && !isStopped,
    isWatchingWheel: useAtomValue(isWatchingWheelAtom) && !isStopped,
    notice,
    canBet: state.kind === "seated",
    aimedSpot: useAtomValue(aimedSpotAtom),
    aimRefusal: useAtomValue(aimRefusalAtom),
    bets: useAtomValue(layoutBetsAtom),
    isReady: seat !== null && view?.seats[seat]?.isReady === true,
    lastSpin: useAtomValue(lastSpinAtom),
  });
  const problem = problemText(rejection, isDraftLate);
  const isBlank = title === null && problem === null;
  const titleId = useId();
  const opensBets = isAboutBets && problem === null;
  return (
    // The text changes as you aim, so under `wide` it goes after Undo and
    // Clear, which would move with it, and over them on an upright phone.
    <div
      className={cn(
        `max-wide:order-2 max-bar:portrait:order-first max-bar:portrait:w-full
        wide:col-start-1 wide:row-start-1 wide:h-15 flex min-w-0`,
        // Clear of Lobby, or of Repeat.
        hasLobbyKey ? "wide:ml-26" : "wide:mr-28",
      )}
    >
      <div className="relative flex min-w-0">
        {opensBets && <YourBetsButton labelId={titleId} />}
        <div
          className={cn(
            isBlank && "sr-only",
            !isBlank &&
              `peer-focus-visible:focus-ring caps text-side-phone
              wide:text-state bg-surface max-wide:h-9 max-bar:portrait:h-7
              max-wide:px-3 max-wide:whitespace-nowrap wide:pb-lip flex min-w-0
              items-center`,
            (isRefusal || problem !== null) && REFUSAL_PLATE,
          )}
        >
          <span
            id={titleId}
            className={cn(
              "wide:flex-wrap flex items-center gap-x-2",
              isRefusal && REFUSAL,
              problem !== null && "sr-only",
            )}
          >
            {title}
            {netCents !== null && (
              <span className={cn("max-wide:py-0.5", netTone(netCents))}>
                {netText(netCents)}
              </span>
            )}
          </span>
          {/* Always here, since a screen reader only reads changes to a live
            region it already knows. */}
          <span role="status" className={cn(REFUSAL, "empty:sr-only")}>
            {problem !== null && <span key={rejection?.id}>{problem}</span>}
          </span>
          {opensBets && (
            <LuChevronRight
              aria-hidden
              className="beside-layout:hidden -mr-1 ml-1 size-5 shrink-0"
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Undo, Clear and Leave, which take chips back, and Repeat, away from them. */
function LayoutKeys() {
  const canUndo = useAtomValue(canUndoAtom);
  const canClear = useAtomValue(canClearAtom);
  const canRepeat = useAtomValue(canRepeatAtom);
  const canLeave = useAtomValue(canLeaveAtom);
  const undo = useSetAtom(undoBetAtom);
  const clear = useSetAtom(clearBetsAtom);
  const repeat = useSetAtom(repeatBetsAtom);
  const leave = useSetAtom(leaveAtom);
  return (
    <>
      <div
        className="max-wide:order-1 wide:col-start-3 wide:row-start-1
          wide:items-center wide:justify-end flex gap-2"
      >
        <div className="bg-surface flex gap-2">
          <BarIcon
            label="Undo"
            Icon={LuUndo2}
            shortcut={ROULETTE_KEYS.undo}
            aria-disabled={!canUndo}
            onClick={undo}
          />
          <BarIcon
            label="Clear"
            Icon={LuX}
            shortcut={ROULETTE_KEYS.clear}
            aria-disabled={!canClear}
            onClick={clear}
          />
        </div>
        <BarKey
          variant="side"
          label="Leave"
          className={cn(SIDE_KEY, "bar:min-w-side-key-short")}
          shortcut={ROULETTE_KEYS.leave}
          isOn={canLeave}
          onPress={() => {
            if (canLeave) {
              leave();
              focusBar();
            }
          }}
        />
      </div>
      <BarKey
        variant="side"
        label="Repeat"
        className={cn(
          SIDE_KEY,
          `max-wide:order-3 max-wide:ml-auto bar:min-w-side-key
          wide:min-w-side-key-short wide:col-start-1 wide:row-start-1
          wide:justify-self-end`,
        )}
        shortcut={ROULETTE_KEYS.repeat}
        isOn={canRepeat}
        onPress={repeat}
      />
    </>
  );
}

function SpinKey() {
  const canSpin = useAtomValue(canSpinAtom);
  const spin = useSetAtom(spinAtom);
  return (
    <BarKey
      variant="main"
      label="Spin"
      className="bar:min-w-29 bar:flex-1 w-29"
      shortcut={ROULETTE_KEYS.spin}
      isOn={canSpin}
      onPress={spin}
    />
  );
}

function JoinKey() {
  const canJoin = useAtomValue(canJoinAtom);
  const join = useSetAtom(joinAtom);
  return (
    <BarKey
      variant="main"
      label="Join"
      className="flex-1"
      shortcut={ROULETTE_KEYS.join}
      isOn={canJoin}
      onPress={() => {
        if (canJoin) {
          join();
          focusBar();
        }
      }}
    />
  );
}

/** What else you can do about a notice, if anything. */
function useSideActions(state: BarState): ReadonlyArray<SideAction> {
  const canSend = useAtomValue(canSendAtom);
  const status = useAtomValue(connectionStatusAtom);
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  if (state.kind === "broke" && state.bankruptcy === "open") {
    return [
      {
        label: "Bankruptcy",
        disabled: !canSend,
        onClick: () => setBankruptcyQuestion(true),
      },
    ];
  }
  if (state.kind === "stopped" && state.stopped === "signedOut") {
    return [
      {
        label: "Play as a guest",
        disabled: status !== state.stopped,
        onClick: () => {
          playAsGuest();
          focusBar();
        },
      },
    ];
  }
  return [];
}

/** Where Undo and Clear are while you bet. A phone has these in the bar. */
function SideActionKeys({ actions }: { actions: ReadonlyArray<SideAction> }) {
  return (
    <div
      className="max-wide:order-1 wide:col-start-3 wide:row-start-1 flex gap-2"
    >
      {actions.map(({ label, disabled, onClick }) => (
        <Button
          key={label}
          variant="side"
          size="side"
          className="max-wide:pointer-events-auto min-w-side-key wide:h-15"
          disabled={disabled}
          onClick={onClick}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

/** The bar's own keys: the chips and Spin, Join, or what to do about a notice. */
function MainKeys({
  state,
  sideActions,
}: {
  state: BarState;
  sideActions: ReadonlyArray<SideAction>;
}): ReactElement {
  const canSend = useAtomValue(canSendAtom);
  const takeMarker = useSetAtom(takeMarkerAtom);
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const lobby = useAtomValue(lobbyCodeAtom);
  const isPhone = useAtomValue(phoneViewportAtom);
  const isLostSeatShown = useAtomValue(isLostSeatShownAtom);
  switch (state.kind) {
    case "stopped":
      return (
        <StoppedNotice stopped={state.stopped} sideActions={sideActions} />
      );
    case "broke":
      return (
        <MarkerOffer
          disabled={!canSend}
          sideActions={sideActions}
          onTake={() => {
            takeMarker();
            focusBar();
          }}
        />
      );
    case "moneyElsewhere":
      return (
        <NoticeRow
          sideActions={sideActions}
          text={<p>{moneyElsewhereText(state.table, lobby)}</p>}
        >
          <Button
            disabled={!canSwitchTable}
            onClick={() => switchTable(state.table)}
          >
            Go there
          </Button>
        </NoticeRow>
      );
    case "noSeat":
      return (
        <div className="flex items-center gap-2">
          {/* Wider than a phone, why you lost your seat takes this half. */}
          {state.reason !== null && (isPhone || !isLostSeatShown) && (
            <p className="bar:pb-lip bar:text-center bar:text-body-large max-bar:text-text-muted flex-1 px-1">
              {state.reason}
            </p>
          )}
          <JoinKey />
        </div>
      );
    case "seated":
      return (
        <div className="flex gap-2">
          <ChipPicker rules={state.rules} seat={state.seat} />
          <SpinKey />
        </div>
      );
  }
}

/** What the round is waiting for and the keys: the chips, those that change your bets and Spin while you're seated, or how to get there. */
export function RouletteBar() {
  const state = useAtomValue(barStateAtom);
  useRouletteShortcuts();
  return state === null ? null : <Bar state={state} />;
}

function Bar({ state }: { state: BarState }) {
  useBarShown(true);
  useArrivalFocus();
  const isPhone = useAtomValue(phoneViewportAtom);
  const sideActions = useSideActions(state);
  const title = noticeTitle(state);
  const hasLobbyKey = useAtomValue(hasLobbyKeyAtom);
  // Beside Lobby, as at blackjack.
  const isTitleInBar = isPhone && hasLobbyKey;
  const isSeated =
    state.kind === "seated" || (state.kind === "broke" && state.isSeated);
  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Your seat"
      // Laid out as blackjack's: from `wide` this is the bar, and under that
      // only the chips' part is, with the rest on the table above it.
      className="group wide:pointer-events-auto wide:bg-surface wide:grid
        wide:grid-cols-[minmax(0,1fr)_var(--spacing-keys)_minmax(0,1fr)]
        wide:items-center wide:gap-4 wide:px-4 wide:pt-3
        wide:pb-[max(0.5rem,env(safe-area-inset-bottom))]
        wide:focus-visible:focus-ring wide:-outline-offset-3! relative shrink-0
        outline-none"
    >
      <div
        className="bar:max-wide:px-safe-4 max-wide:px-safe-2 wide:contents flex
          flex-wrap items-center gap-x-2 gap-y-1 pb-2"
      >
        <StatePlate state={state} notice={isTitleInBar ? null : title} />
        {isSeated && <LayoutKeys />}
        {!isPhone && sideActions.length > 0 && (
          <SideActionKeys actions={sideActions} />
        )}
      </div>
      <div
        className="max-wide:group-focus-visible:focus-ring
          max-wide:-outline-offset-3! max-wide:pointer-events-auto
          max-wide:bg-surface max-wide:relative max-wide:px-safe-2 max-wide:pt-3
          max-wide:pb-[max(0.5rem,env(safe-area-inset-bottom))] wide:col-start-2
          wide:row-start-1"
      >
        <RouletteCountdown />
        <BarBody title={isTitleInBar ? title : null}>
          <div
            className={cn(
              !isSeated &&
                `bar:grid bar:grid-flow-col bar:auto-cols-fr bar:items-center
                bar:gap-2`,
            )}
          >
            <LostSeatNotice />
            <MainKeys state={state} sideActions={isPhone ? sideActions : []} />
          </div>
        </BarBody>
      </div>
      <BankruptcyDialog />
    </section>
  );
}
