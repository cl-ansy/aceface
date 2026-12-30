import type { ReactElement } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { accountAtom, playAsGuestAtom } from "@/state/accountAtoms";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { useArrivalFocus } from "@/lib/useArrivalFocus";
import { cn } from "@/lib/utils";
import { BankruptcyDialog } from "@/scene/common/hud/BankruptcyDialog";
import { LostSeatNotice } from "@/scene/common/hud/LostSeatNotice";
import { MarkerOffer } from "@/scene/common/hud/MarkerOffer";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import type { SideAction } from "@/scene/common/hud/sideAction";
import { StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import {
  BACK_TO_LOBBY,
  LOBBY,
  moneyElsewhereText,
  TABLE_DIALOG_LABELS,
} from "@/scene/common/panels/tableText";
import { BarKey } from "@/scene/roulette/hud/BarKey";
import { barStateAtom, noticeTitle } from "@/scene/roulette/hud/barState";
import type { BarState } from "@/scene/roulette/hud/barState";
import { barText, netText, problemText } from "@/scene/roulette/hud/barText";
import { ChipPicker } from "@/scene/roulette/hud/ChipPicker";
import { RouletteCountdown } from "@/scene/roulette/hud/RouletteCountdown";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import { useRouletteShortcuts } from "@/scene/roulette/hud/useRouletteShortcuts";
import { bankruptcyQuestionAtom, takeMarkerAtom } from "@/state/debt";
import { lobbyCodeAtom } from "@/state/lobby";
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
import { tableDialogAtom } from "@/state/tableAtoms";

/** Four fit in a row down to 320px. */
const SIDE_KEY = `max-narrow:px-2 max-wide:pointer-events-auto wide:h-15
  pointer-fine:bar:pr-7 pointer-fine:bar:pl-2`;
/** Three of these and their gaps fill the bar's side from `wide`. */
const LAYOUT_KEY = "bar:min-w-side-key-short wide:min-w-0 wide:flex-1";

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
function StatePlate({ state }: { state: BarState }) {
  const isStopped = state.kind === "stopped";
  const seat = useAtomValue(yourSeatAtom);
  const view = useAtomValue(displayedRouletteViewAtom);
  const areBetsLocked = useAtomValue(areBetsLockedAtom);
  const isDraftLate = useAtomValue(isDraftLateAtom);
  const rejection = useAtomValue(rejectionAtom);
  const { title, netCents, isRefusal } = barText({
    areBetsLocked: areBetsLocked && !isStopped,
    isWatchingWheel: useAtomValue(isWatchingWheelAtom) && !isStopped,
    notice: noticeTitle(state),
    aimedSpot: useAtomValue(aimedSpotAtom),
    aimRefusal: useAtomValue(aimRefusalAtom),
    bets: useAtomValue(layoutBetsAtom),
    isReady: seat !== null && view?.seats[seat]?.isReady === true,
    lastSpin: useAtomValue(lastSpinAtom),
  });
  const problem = problemText(rejection, isDraftLate);
  return (
    // The text changes as you aim, so under `wide` it goes after Undo and
    // Clear, which would move with it, and over them on an upright phone.
    <div
      className="max-wide:order-2 max-bar:portrait:order-first
        max-bar:portrait:w-full wide:col-start-1 wide:row-start-1 wide:mr-28
        wide:h-15 flex min-w-0"
    >
      <div
        className={cn(
          `caps text-side-phone wide:text-state bg-surface max-wide:h-9
          max-bar:portrait:h-7 max-wide:px-3 max-wide:whitespace-nowrap
          wide:pb-lip flex min-w-0 items-center`,
          (isRefusal || problem !== null) && REFUSAL_PLATE,
        )}
      >
        <span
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
        className="max-wide:order-1 wide:col-start-3 wide:row-start-1 flex
          gap-2"
      >
        <BarKey
          variant="side"
          label="Undo"
          className={cn(SIDE_KEY, LAYOUT_KEY)}
          shortcut={ROULETTE_KEYS.undo}
          isOn={canUndo}
          onPress={undo}
        />
        <BarKey
          variant="side"
          label="Clear"
          className={cn(SIDE_KEY, LAYOUT_KEY)}
          shortcut={ROULETTE_KEYS.clear}
          isOn={canClear}
          onPress={clear}
        />
        <BarKey
          variant="side"
          label="Leave"
          className={cn(SIDE_KEY, LAYOUT_KEY)}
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
      className="w-full"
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

/** What else you can do without a seat or about a notice, if anything. */
function useSideActions(state: BarState): ReadonlyArray<SideAction> {
  const canSend = useAtomValue(canSendAtom);
  const status = useAtomValue(connectionStatusAtom);
  const hasAccount = useAtomValue(accountAtom) !== null;
  const canSwitchTable = useAtomValue(canSwitchTableAtom);
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const setBankruptcyQuestion = useSetAtom(bankruptcyQuestionAtom);
  const setTableDialog = useSetAtom(tableDialogAtom);
  const switchTable = useSetAtom(switchTableAtom);
  // First wherever it is, so it doesn't move from one state to the next.
  const backToLobby: ReadonlyArray<SideAction> = hasAccount
    ? [
        {
          label: BACK_TO_LOBBY,
          disabled: !canSwitchTable,
          onClick: () => switchTable(null),
        },
      ]
    : [];
  if (state.kind === "noSeat" || state.kind === "moneyElsewhere") {
    return backToLobby;
  }
  if (state.kind === "broke") {
    return [
      ...(state.isSeated ? [] : backToLobby),
      ...(state.bankruptcy === "open"
        ? [
            {
              label: "Bankruptcy",
              disabled: !canSend,
              onClick: () => setBankruptcyQuestion(true),
            },
          ]
        : []),
    ];
  }
  if (state.kind !== "stopped") {
    return [];
  }
  if (state.stopped === "signedOut") {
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
  return state.stopped === "tableFull" && hasAccount
    ? [
        {
          label: TABLE_DIALOG_LABELS.lobbies,
          disabled: false,
          onClick: () => setTableDialog("lobbies"),
        },
        {
          label: LOBBY,
          disabled: false,
          onClick: () => switchTable(null),
        },
      ]
    : [];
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
          className="max-wide:pointer-events-auto min-w-side-key wide:h-15
            wide:shrink"
          disabled={disabled}
          onClick={onClick}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

/** The bar's own keys: the chips and Spin, Join, Lobby at a full table, or what to do about a notice. */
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
  switch (state.kind) {
    case "stopped":
      return (
        <StoppedNotice stopped={state.stopped} sideActions={sideActions} />
      );
    case "broke":
      return (
        <MarkerOffer
          disabled={!canSend}
          bankruptcy={state.bankruptcy}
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
        <div className="max-narrow:*:text-side grid auto-cols-fr grid-flow-col gap-2">
          {sideActions.map(({ label, disabled, onClick }) => (
            <Button
              key={label}
              variant="side"
              disabled={disabled}
              onClick={onClick}
            >
              {label}
            </Button>
          ))}
          <JoinKey />
        </div>
      );
    case "seatsTaken":
      return (
        <Button
          className="w-full"
          disabled={!canSwitchTable}
          onClick={() => switchTable(null)}
        >
          {BACK_TO_LOBBY}
        </Button>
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
  useArrivalFocus();
  const isPhone = useAtomValue(phoneViewportAtom);
  const sideActions = useSideActions(state);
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
        <StatePlate state={state} />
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
        <div className="bar:mx-auto bar:max-w-keys">
          <LostSeatNotice />
          <MainKeys state={state} sideActions={isPhone ? sideActions : []} />
        </div>
      </div>
      <BankruptcyDialog />
    </section>
  );
}
