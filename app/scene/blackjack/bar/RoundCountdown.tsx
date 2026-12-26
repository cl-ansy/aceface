import { useAtomValue } from "jotai";

import { CountdownLine } from "@/scene/common/hud/CountdownLine";
import {
  countdownAtom,
  secondsLeftAtom,
  timeWarningAtom,
} from "@/state/blackjackAtoms";
import { timeWarningText } from "@/state/countdown";

/** The round's countdown, apart from the bar so that only this renders each second. */
export function RoundCountdown({ isYourMove }: { isYourMove: boolean }) {
  const countdown = useAtomValue(countdownAtom);
  const seconds = useAtomValue(secondsLeftAtom);
  const warning = useAtomValue(timeWarningAtom);
  return (
    <CountdownLine
      countdown={countdown}
      seconds={seconds}
      warning={warning && timeWarningText(warning.timer, warning.seconds)}
      isYourMove={isYourMove}
    />
  );
}
