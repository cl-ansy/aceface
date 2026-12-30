import { useAtomValue, useSetAtom } from "jotai";
import { LuRefreshCw } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import {
  lobbiesAtom,
  loadLobbiesAtom,
  lobbyRowFailureAtom,
} from "@/state/tableAtoms";

const REFRESH_ID = "refresh-lobbies";

/** For a row that goes or turns off with the focus on its key, once the list has a new one. */
export function focusRefresh(): void {
  document.getElementById(REFRESH_ID)?.focus();
}

/** Loads the other lobbies again, from beside their sheet's title. */
export function RefreshLobbies() {
  const isLoading = useAtomValue(lobbiesAtom)?.status === "loading";
  const loadLobbies = useSetAtom(loadLobbiesAtom);
  const setRowFailure = useSetAtom(lobbyRowFailureAtom);
  return (
    <Button
      id={REFRESH_ID}
      variant="icon"
      size="icon"
      aria-label="Refresh"
      // Not disabled, which would drop its focus.
      aria-disabled={isLoading}
      className="aria-disabled:cursor-default aria-disabled:*:opacity-40"
      onClick={() => {
        if (!isLoading) {
          setRowFailure(null);
          void loadLobbies();
        }
      }}
    >
      <LuRefreshCw aria-hidden className="size-6" />
    </Button>
  );
}
