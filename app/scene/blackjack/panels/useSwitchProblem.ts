import { useAtomValue } from "jotai";

import {
  HAND_IN_THE_WAY,
  SWITCH_FAILED,
} from "@/scene/common/panels/tableText";
import { isHandInTheWayAtom, tableSwitchAtom } from "@/state/blackjackAtoms";

/** Why you can't go to another table, or couldn't, or null. */
export function useSwitchProblem(): string | null {
  const isHandInTheWay = useAtomValue(isHandInTheWayAtom);
  const hasFailed = useAtomValue(tableSwitchAtom)?.status === "failed";
  if (isHandInTheWay) {
    return HAND_IN_THE_WAY;
  }
  return hasFailed ? SWITCH_FAILED : null;
}
