import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { BAR_ID } from "@/lib/barFocus";
import { formatNet } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { barText, problemText } from "@/scene/roulette/hud/barText";
import { ChipPicker } from "@/scene/roulette/hud/ChipPicker";
import { ROULETTE_KEYS } from "@/scene/roulette/hud/shortcuts";
import { useRouletteShortcuts } from "@/scene/roulette/hud/useRouletteShortcuts";
import {
  displayedRouletteViewAtom,
  isWatchingWheelAtom,
  lastSpinAtom,
  yourSeatAtom,
} from "@/state/rouletteAtoms";
import {
  aimedSpotAtom,
  aimRefusalAtom,
  areBetsLockedAtom,
  canClearAtom,
  canRepeatAtom,
  canSpinAtom,
  canUndoAtom,
  clearBetsAtom,
  isDraftLateAtom,
  layoutBetsAtom,
  repeatBetsAtom,
  spinAtom,
  undoBetAtom,
} from "@/state/rouletteBets";
import { rejectionAtom } from "@/state/sending";

const SIDE_KEY = `max-wide:pointer-events-auto bar:min-w-side-key wide:h-15
  pointer-fine:bar:pr-7 pointer-fine:bar:pl-2`;

/** In two lines from `wide`, so the bar keeps its height as you aim. */
const REFUSAL = "text-error wide:text-side-phone";

function netTone(netCents: number): string {
  if (netCents === 0) {
    return "";
  }
  return netCents > 0
    ? "bg-accent text-accent-text px-2"
    : "bg-loss text-loss-text px-2";
}

/** What the bar says: why your chips weren't taken, or else what the round is waiting for or came to. */
function StatePlate() {
  const seat = useAtomValue(yourSeatAtom);
  const view = useAtomValue(displayedRouletteViewAtom);
  const areBetsLocked = useAtomValue(areBetsLockedAtom);
  const isDraftLate = useAtomValue(isDraftLateAtom);
  const rejection = useAtomValue(rejectionAtom);
  const { title, netCents, isRefusal } = barText({
    areBetsLocked,
    isWatchingWheel: useAtomValue(isWatchingWheelAtom),
    aimedSpot: useAtomValue(aimedSpotAtom),
    aimRefusal: useAtomValue(aimRefusalAtom),
    bets: useAtomValue(layoutBetsAtom),
    isReady: seat !== null && view?.seats[seat]?.isReady === true,
    lastSpin: useAtomValue(lastSpinAtom),
  });
  const problem = problemText(rejection, areBetsLocked && isDraftLate);
  return (
    // The text changes as you aim, so under `wide` it goes after Undo and
    // Clear, which would move with it, and over them on an upright phone.
    <div
      className="max-wide:order-2 max-bar:portrait:order-first
        max-bar:portrait:w-full wide:col-start-1 wide:row-start-1 wide:mr-28
        wide:h-15 flex min-w-0"
    >
      <div
        className="caps text-side-phone wide:text-state bg-surface max-wide:h-9
          max-narrow:h-8 max-wide:px-3 max-wide:whitespace-nowrap wide:pb-lip
          flex min-w-0 items-center"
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
              {formatNet(netCents)}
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

/** Undo and Clear, which take chips back, and Repeat, away from both. */
function LayoutKeys() {
  const canUndo = useAtomValue(canUndoAtom);
  const canClear = useAtomValue(canClearAtom);
  const canRepeat = useAtomValue(canRepeatAtom);
  const undo = useSetAtom(undoBetAtom);
  const clear = useSetAtom(clearBetsAtom);
  const repeat = useSetAtom(repeatBetsAtom);
  return (
    <>
      <div
        className="max-wide:order-1 wide:col-start-3 wide:row-start-1 flex
          gap-2"
      >
        <Button
          variant="side"
          size="side"
          className={SIDE_KEY}
          shortcut={ROULETTE_KEYS.undo}
          disabled={!canUndo}
          onClick={undo}
        >
          Undo
        </Button>
        <Button
          variant="side"
          size="side"
          className={SIDE_KEY}
          shortcut={ROULETTE_KEYS.clear}
          disabled={!canClear}
          onClick={clear}
        >
          Clear
        </Button>
      </div>
      <Button
        variant="side"
        size="side"
        className={cn(
          SIDE_KEY,
          `max-wide:order-3 max-wide:ml-auto wide:min-w-side-key-short
          wide:col-start-1 wide:row-start-1 wide:justify-self-end`,
        )}
        shortcut={ROULETTE_KEYS.repeat}
        disabled={!canRepeat}
        onClick={repeat}
      >
        Repeat
      </Button>
    </>
  );
}

function SpinKey() {
  const canSpin = useAtomValue(canSpinAtom);
  const spin = useSetAtom(spinAtom);
  return (
    <Button
      className="bar:min-w-29 bar:flex-1 w-29"
      shortcut={ROULETTE_KEYS.spin}
      disabled={!canSpin}
      onClick={spin}
    >
      Spin
    </Button>
  );
}

/** What the round is waiting for, the chips you bet with, and the keys that change your bets and spin. */
export function RouletteBar() {
  const rules = useAtomValue(displayedRouletteViewAtom)?.rules;
  const seat = useAtomValue(yourSeatAtom);
  useRouletteShortcuts();
  if (rules === undefined) {
    return null;
  }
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
        wide:focus-visible:focus-ring wide:-outline-offset-3! shrink-0
        outline-none"
    >
      <div
        className="bar:max-wide:px-safe-4 max-wide:px-safe-2 wide:contents flex
          flex-wrap items-center gap-x-2 gap-y-1 pb-2"
      >
        <StatePlate />
        <LayoutKeys />
      </div>
      <div
        className="max-wide:group-focus-visible:focus-ring
          max-wide:-outline-offset-3! max-wide:pointer-events-auto
          max-wide:bg-surface max-wide:px-safe-2 max-wide:pt-3
          max-wide:pb-[max(0.5rem,env(safe-area-inset-bottom))] wide:col-start-2
          wide:row-start-1"
      >
        <div className="bar:mx-auto bar:max-w-keys flex gap-2">
          {seat !== null && <ChipPicker rules={rules} seat={seat} />}
          <SpinKey />
        </div>
      </div>
    </section>
  );
}
