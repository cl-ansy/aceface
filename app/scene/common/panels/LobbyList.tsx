import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { DialogError } from "@/components/ui/Dialog";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  LOBBY_FAILURE_TEXT,
  lobbyName,
  lobbyStatusText,
  REFRESHING,
} from "@/scene/common/panels/tableText";
import { useSwitchProblem } from "@/scene/common/panels/useSwitchProblem";
import type { LobbyTable } from "@/session/tableRequests";
import {
  canSwitchTableAtom,
  switchTableAtom,
  tableSwitchAtom,
} from "@/state/switching";
import { currentTableAtom } from "@/state/table";
import { loadLobbyAtom, lobbyAtom } from "@/state/tableAtoms";

/** A table in the lobby, with a key that goes there unless you're at it. */
function LobbyRow({ table }: { table: LobbyTable }) {
  const isHere = useAtomValue(currentTableAtom) === table.code;
  const canSwitch = useAtomValue(canSwitchTableAtom);
  const tableSwitch = useAtomValue(tableSwitchAtom);
  const switchTable = useSetAtom(switchTableAtom);
  const name = lobbyName(table);
  // Shown too, since two tables can have one name, "Blackjack table" included.
  const code = table.name === null ? null : table.code;
  const fullName = code === null ? name : `${name} ${code}`;
  const isFull = table.seatsTaken >= table.seats;
  const isLeaving =
    tableSwitch?.status === "leaving" && tableSwitch.table === table.code;
  return (
    <li
      className="border-line relative flex items-center justify-between gap-4
        border-b-2 py-3 last:border-b-0"
    >
      <div className="min-w-0">
        <div className="text-balance wrap-break-word">
          <span
            className={cn("caps text-state mr-2", isFull && "text-text-muted")}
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
          <span className="capitalize">{table.game}</span>
          <span>Min {formatAmount(table.minBetCents)}</span>
          <span>
            <span aria-hidden>
              <span
                className={cn(
                  table.seatsTaken > 0 && !isFull && "text-text font-bold",
                )}
              >
                {table.seatsTaken}
              </span>
              /{table.seats} seated
            </span>
            <span className="sr-only">
              {table.seatsTaken} of {table.seats} seats taken
            </span>
          </span>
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
          disabled={!canSwitch || isFull}
          onClick={() => switchTable(table.code)}
        >
          {isLeaving ? "Leaving…" : "Join"}
        </Button>
      )}
    </li>
  );
}

export function LobbyList() {
  const lobby = useAtomValue(lobbyAtom);
  const loadLobby = useSetAtom(loadLobbyAtom);
  const problem = useSwitchProblem();
  const status = lobby?.status ?? "loading";
  const tables = lobby?.tables ?? null;
  const hasRows = tables !== null && tables.length > 0;
  return (
    <>
      {/* One element throughout, since a screen reader only reads changes to
          a live region it already knows. */}
      <p role="status" className={hasRows ? "sr-only" : "text-text-muted"}>
        {lobbyStatusText(status, tables)}
      </p>
      {hasRows && (
        // Into the sheet's margin, so the scroll bar isn't drawn over the keys.
        <ul className="-mr-4 overflow-y-auto pr-4">
          {tables.map((table) => (
            <LobbyRow key={table.code} table={table} />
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
        onClick={() => void loadLobby()}
      >
        {status === "loading" && tables !== null ? REFRESHING : "Refresh"}
      </Button>
    </>
  );
}
