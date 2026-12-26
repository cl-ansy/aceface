import { useAtomValue } from "jotai";

import {
  SWITCH_FAILED,
  SWITCH_OBSTACLE_TEXT,
} from "@/scene/common/panels/tableText";
import { switchObstacleAtom, tableSwitchAtom } from "@/state/switching";

/** Why you can't go to another table, or couldn't, or null. */
export function useSwitchProblem(): string | null {
  const obstacle = useAtomValue(switchObstacleAtom);
  const hasFailed = useAtomValue(tableSwitchAtom)?.status === "failed";
  if (obstacle !== null) {
    return SWITCH_OBSTACLE_TEXT[obstacle];
  }
  return hasFailed ? SWITCH_FAILED : null;
}
