import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { DialogError } from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import { FreeSeats } from "@/lobby/FreeSeats";
import { JoinLobby } from "@/scene/common/panels/JoinLobby";
import {
  gamesText,
  LOBBY_FAILURE_TEXT,
  lobbyStatusText,
  peopleText,
  REFRESHING,
} from "@/scene/common/panels/tableText";
import { useSwitchProblem } from "@/scene/common/panels/useSwitchProblem";
import { lobbyHereAtom, seatTableAtom } from "@/state/lobby";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/switching";
import {
  goToLobbyAtom,
  hasRoomFor,
  lobbiesAtom,
  loadLobbiesAtom,
} from "@/state/tableAtoms";

import type { OpenLobby } from "../../../../apiContract.ts";

/** An open lobby, with a key that goes there unless you're in it. */
function LobbyRow({ lobby }: { lobby: OpenLobby }) {
  const isHere = useAtomValue(lobbyHereAtom) === lobby.code;
  const seatTable = useAtomValue(seatTableAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const goToLobby = useSetAtom(goToLobbyAtom);
  const name = lobby.name ?? lobby.code;
  // Shown too, since two lobbies can have one name.
  const code = lobby.name === null ? null : lobby.code;
  const fullName = code === null ? name : `${name} ${code}`;
  const canEnter = isHere || hasRoomFor(lobby, seatTable);
  const isLeaving =
    tableSwitch?.status === "leaving" && tableSwitch.lobby === lobby.code;
  return (
    <li
      className="border-line relative flex items-center justify-between gap-4
        border-b-2 py-3 last:border-b-0"
    >
      <div className="min-w-0">
        <div className="text-balance wrap-break-word">
          <span
            className={cn(
              "caps text-state mr-2",
              !canEnter && "text-text-muted",
            )}
          >
            {name}
          </span>{" "}
          {code !== null && (
            // A column of its own from `bar`: the key's width and a gap from the end.
            <span
              className="text-text-muted bar:absolute
                bar:right-[calc(var(--spacing-side-key-short)+--spacing(6))]
                bar:top-1/2 bar:-translate-y-1/2"
            >
              {code}
            </span>
          )}
        </div>
        <div className="text-text-muted bar:gap-x-6 mt-1 flex flex-wrap gap-x-4">
          <span>{gamesText(lobby.games)}</span>
          <span>{peopleText(lobby.people)}</span>
          {canEnter ? <FreeSeats free={lobby.freeSeats} /> : <span>Full</span>}
        </div>
      </div>
      {isHere ? (
        <span className="shrink-0">You’re here</span>
      ) : (
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short"
          aria-label={isLeaving ? undefined : `Join ${fullName}`}
          disabled={!canSwitch || !canEnter}
          onClick={() => goToLobby(lobby)}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      )}
    </li>
  );
}

/** The open lobbies, and a field for the code of any other. */
export function LobbyList() {
  const list = useAtomValue(lobbiesAtom);
  const loadLobbies = useSetAtom(loadLobbiesAtom);
  const problem = useSwitchProblem();
  const status = list?.status ?? "loading";
  const lobbies = list?.lobbies ?? null;
  const hasRows = lobbies !== null && lobbies.length > 0;
  return (
    <>
      {/* One element throughout, since a screen reader only reads changes to
          a live region it already knows. */}
      <p role="status" className={hasRows ? "sr-only" : "text-text-muted"}>
        {lobbyStatusText(status, lobbies)}
      </p>
      {hasRows && (
        // Into the sheet's margin, so the scroll bar isn't drawn over the keys.
        <ul className="-mr-4 min-h-32 overflow-y-auto pr-4">
          {lobbies.map((lobby) => (
            <LobbyRow key={lobby.code} lobby={lobby} />
          ))}
        </ul>
      )}
      {status !== "loading" && status !== "loaded" && (
        <DialogError>{LOBBY_FAILURE_TEXT[status]}</DialogError>
      )}
      {problem !== null && <DialogError>{problem}</DialogError>}
      {/* Never off while it loads, which would drop its focus. */}
      <Button
        variant="side"
        size="side"
        className="min-w-side-key mt-5 self-end"
        onClick={() => void loadLobbies()}
      >
        {status === "loading" && lobbies !== null ? REFRESHING : "Refresh"}
      </Button>
      <JoinLobby listed={lobbies ?? []} />
    </>
  );
}
