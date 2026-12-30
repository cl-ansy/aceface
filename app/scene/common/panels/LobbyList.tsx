import { useRef, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { LuChevronRight } from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { DialogError } from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import { FreeSeats } from "@/lobby/FreeSeats";
import { RowButton } from "@/lobby/RowButton";
import { JoinLobby } from "@/scene/common/panels/JoinLobby";
import {
  gamesText,
  LOBBY_FAILURE_TEXT,
  lobbyStatusText,
  peopleText,
  REFRESHING,
  ROW_FAILURE_TEXT,
} from "@/scene/common/panels/tableText";
import { useSwitchProblem } from "@/scene/common/panels/useSwitchProblem";
import { lobbyHereAtom, seatTableAtom } from "@/state/lobby";
import { canSwitchTableAtom, tableSwitchAtom } from "@/state/switching";
import {
  hasRoomFor,
  joinLobbyAtom,
  lobbiesAtom,
  loadLobbiesAtom,
  tableDialogAtom,
} from "@/state/tableAtoms";
import type { JoinFailure } from "@/state/tableAtoms";

import type { OpenLobby } from "../../../../apiContract.ts";

/** An open lobby, with a key that goes there unless you're in it. */
function LobbyRow({
  lobby,
  onFailure,
}: {
  lobby: OpenLobby;
  /** Hears why the key didn't go there, and null as it's pressed. */
  onFailure: (failure: JoinFailure | null) => void;
}) {
  const isHere = useAtomValue(lobbyHereAtom) === lobby.code;
  const seatTable = useAtomValue(seatTableAtom);
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const joinLobby = useSetAtom(joinLobbyAtom);
  const name = lobby.name ?? lobby.code;
  // Shown too, since two lobbies can have one name.
  const code = lobby.name === null ? null : lobby.code;
  const fullName = code === null ? name : `${name} ${code}`;
  const canEnter = isHere || hasRoomFor(lobby, seatTable);
  const isLeaving =
    tableSwitch?.status === "leaving" && tableSwitch.lobby === lobby.code;

  async function join(): Promise<void> {
    onFailure(null);
    const failure = await joinLobby(lobby.code);
    if (failure !== null) {
      onFailure(failure);
    }
  }

  return (
    <li
      className="border-line relative flex w-[100cqw] items-center
        justify-between gap-4 border-b-2 py-3 last:border-b-0"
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
          {canEnter ? <FreeSeats free={lobby.freeSeats} /> : <span>Full</span>}
          <span>{peopleText(lobby.people)}</span>
          <span>{gamesText(lobby.games)}</span>
        </div>
      </div>
      {isHere ? (
        <span className="shrink-0">You’re here</span>
      ) : (
        // Never off while the lobby's looked up, which would drop its focus. Only the last press counts.
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short"
          aria-label={isLeaving ? undefined : `Join ${fullName}`}
          disabled={!canSwitch || !canEnter}
          onClick={() => void join()}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      )}
    </li>
  );
}

/** The open lobbies, a field for the code of any other, and the way to host one. */
export function LobbyList() {
  const list = useAtomValue(lobbiesAtom);
  const loadLobbies = useSetAtom(loadLobbiesAtom);
  const setTableDialog = useSetAtom(tableDialogAtom);
  const problem = useSwitchProblem();
  const [rowFailure, setRowFailure] = useState<JoinFailure | null>(null);
  const refreshRef = useRef<HTMLButtonElement>(null);
  const status = list?.status ?? "loading";
  const lobbies = list?.lobbies ?? null;
  const hasRows = lobbies !== null && lobbies.length > 0;

  function hearRowFailure(failure: JoinFailure | null): void {
    setRowFailure(failure);
    if (failure === "full" || failure === "missing") {
      // The list is out of date, and the new one turns off the row's key or takes it away with its focus.
      refreshRef.current?.focus();
      void loadLobbies();
    }
  }

  return (
    <>
      {/* One element throughout, since a screen reader only reads changes to
          a live region it already knows. */}
      <p role="status" className={hasRows ? "sr-only" : "text-text-muted"}>
        {lobbyStatusText(status, lobbies)}
      </p>
      {hasRows && (
        // The rows are as wide as this, and the list is wider by the sheet's margin, which has the scroll bar.
        <div className="@container flex min-h-20 flex-col">
          <ul className="bar:-mr-6 -mr-4 min-h-0 overflow-y-auto">
            {lobbies.map((lobby) => (
              <LobbyRow
                key={lobby.code}
                lobby={lobby}
                onFailure={hearRowFailure}
              />
            ))}
          </ul>
        </div>
      )}
      {status !== "loading" && status !== "loaded" && (
        <DialogError>{LOBBY_FAILURE_TEXT[status]}</DialogError>
      )}
      {rowFailure !== null && (
        <DialogError>{ROW_FAILURE_TEXT[rowFailure]}</DialogError>
      )}
      {problem !== null && <DialogError>{problem}</DialogError>}
      {/* Never off while it loads, which would drop its focus. */}
      <Button
        ref={refreshRef}
        variant="side"
        size="side"
        className="min-w-side-key mt-5 self-end"
        onClick={() => {
          setRowFailure(null);
          void loadLobbies();
        }}
      >
        {status === "loading" && lobbies !== null ? REFRESHING : "Refresh"}
      </Button>
      <JoinLobby listed={lobbies ?? []} />
      <div className="border-line mt-4 border-t-2">
        <RowButton label="Host your own" onClick={() => setTableDialog("new")}>
          <LuChevronRight aria-hidden className="size-6" />
        </RowButton>
      </div>
    </>
  );
}
