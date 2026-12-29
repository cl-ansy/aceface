import { useSetAtom } from "jotai";

import { focusedTableAtom, hoveredTableAtom } from "@/state/lobbyScene";

/** For what stands for a table in the HUD, its label or its row: says that it's pointed at or has the focus. */
export function usePointing(table: string) {
  const setHovered = useSetAtom(hoveredTableAtom);
  const setFocused = useSetAtom(focusedTableAtom);
  return {
    onPointerEnter: () => setHovered(table),
    onPointerLeave: () => setHovered(null),
    onFocus: () => setFocused(table),
    onBlur: () => setFocused(null),
  };
}
