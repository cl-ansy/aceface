import { useAtomValue } from "jotai";

import { CountdownLine } from "@/scene/common/hud/CountdownLine";
import { timeWarningText } from "@/state/countdown";
import {
  isYourMoveAtom,
  rouletteCountdownAtom,
  rouletteSecondsLeftAtom,
  rouletteTimeWarningAtom,
} from "@/state/rouletteCountdown";

/** The betting window's countdown, apart from the bar so that only this renders each second. */
export function RouletteCountdown() {
  const countdown = useAtomValue(rouletteCountdownAtom);
  const seconds = useAtomValue(rouletteSecondsLeftAtom);
  const warning = useAtomValue(rouletteTimeWarningAtom);
  const isYourMove = useAtomValue(isYourMoveAtom);
  return (
    <CountdownLine
      countdown={countdown}
      seconds={seconds}
      warning={warning && timeWarningText(warning.timer, warning.seconds)}
      isYourMove={isYourMove}
      // Up over the table, where the bar has nothing for it to cover.
      secondsClassName="wide:text-state wide:-top-5.25 wide:h-7"
    />
  );
}
