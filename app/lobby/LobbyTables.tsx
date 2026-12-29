import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import type { StoppedStatus } from "@/connection/TableConnection";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { formatAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";
import {
  LOBBY_NOTICE_TEXT,
  LOBBY_OPENED_ELSEWHERE,
  peopleText,
  phaseText,
  tableTitle,
} from "@/lobby/lobbyText";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import { moneyElsewhereText } from "@/scene/common/panels/tableText";
import { playAsGuestAtom } from "@/state/accountAtoms";
import {
  lobbyNoticeAtom,
  lobbyStatusAtom,
  lobbyStoppedAtom,
  lobbyViewAtom,
  seatTableAtom,
} from "@/state/lobby";
import { switchTableAtom } from "@/state/switching";

import type { LobbyTableView, LobbyView } from "../../apiContract.ts";

const GO_BACK = "Go back";

function isFull({ seats, taken }: LobbyTableView): boolean {
  return taken.length >= seats;
}

/** What a row's key does, or null when the table takes nobody new. */
function rowAction(table: LobbyTableView, isYours: boolean): string | null {
  if (isYours) {
    return GO_BACK;
  }
  if (table.isClosing) {
    return null;
  }
  return isFull(table) ? "Watch" : "Join";
}

/** Everyone at a table, with what they've bet on this round. */
function SeatedPlayers({ taken }: Pick<LobbyTableView, "taken">) {
  return (
    <p className="text-text-muted wrap-break-word">
      {taken.map(({ seat, name, betCents }, index) => (
        <span key={seat}>
          {index > 0 && ", "}
          {name}
          {betCents > 0 && (
            <span className="text-text"> bets {formatAmount(betCents)}</span>
          )}
        </span>
      ))}
    </p>
  );
}

function TableRow({ table }: { table: LobbyTableView }) {
  const isYours = useAtomValue(seatTableAtom) === table.name;
  const switchTable = useSetAtom(switchTableAtom);
  const { name, minBetCents, seats, taken } = table;
  const title = tableTitle(table);
  const phase = phaseText(table.phase);
  const action = rowAction(table, isYours);
  return (
    <li
      className="border-line flex items-center justify-between gap-4 border-t-2
        py-3"
    >
      <div className="min-w-0">
        <h2
          className={cn("caps text-state", isFull(table) && "text-text-muted")}
        >
          {title}
        </h2>
        <p className="text-text-muted mt-1 flex flex-wrap gap-x-4">
          {phase !== null && <span>{phase}</span>}
          <span>
            <span aria-hidden>
              {taken.length}/{seats} seated
            </span>
            <span className="sr-only">
              {taken.length} of {seats} seats taken
            </span>
          </span>
          <span>Min {formatAmount(minBetCents)}</span>
        </p>
        {taken.length > 0 && <SeatedPlayers taken={taken} />}
      </div>
      {action === null ? (
        <span className="shrink-0">Closing</span>
      ) : (
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short"
          aria-label={
            action === GO_BACK ? `${action} to ${title}` : `${action} ${title}`
          }
          onClick={() => switchTable(name)}
        >
          {action}
        </Button>
      )}
    </li>
  );
}

/** Everyone in the lobby. One that's waking up can name nobody for a moment, so none says nothing. */
function People({ people }: Pick<LobbyView, "people">) {
  return people.length === 0 ? null : (
    <p className="text-text-muted mb-3 line-clamp-2 shrink-0">
      <span className="text-text font-bold">{peopleText(people.length)}</span>{" "}
      {people.join(", ")}
    </p>
  );
}

/** Where your money is, and the way back there. */
function WayBack({ table, lobby }: { table: string; lobby: string }) {
  const switchTable = useSetAtom(switchTableAtom);
  return (
    <div className="shrink-0 pb-3">
      <NoticeRow
        sideActions={[]}
        text={<p>{moneyElsewhereText(table, lobby)}</p>}
      >
        <Button onClick={() => switchTable(table)}>{GO_BACK}</Button>
      </NoticeRow>
    </div>
  );
}

function LobbyStopped({ stopped }: { stopped: StoppedStatus }) {
  const isTrying = useAtomValue(lobbyStatusAtom) !== stopped;
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const { title, reason } =
    stopped === "openedElsewhere"
      ? LOBBY_OPENED_ELSEWHERE
      : STOPPED_TEXT[stopped];
  const guestAction = {
    label: "Play as a guest",
    disabled: isTrying,
    onClick: () => {
      playAsGuest();
      focusBar();
    },
  };
  return (
    <>
      <h2 className="caps text-state pb-1.5">{title}</h2>
      <StoppedNotice
        stopped={stopped}
        reason={reason}
        sideActions={stopped === "signedOut" ? [guestAction] : []}
      />
    </>
  );
}

function Tables({ lobby }: { lobby: LobbyView }) {
  const seatTable = useAtomValue(seatTableAtom);
  return (
    <>
      {seatTable !== null && <WayBack table={seatTable} lobby={lobby.code} />}
      <People people={lobby.people} />
      <ul className="bar:grid-cols-2 bar:gap-x-6 grid min-h-0 overflow-y-auto">
        {lobby.tables.map((table) => (
          <TableRow key={table.name} table={table} />
        ))}
      </ul>
    </>
  );
}

/** The lobby's people and tables at the foot of the screen, or why you're not in it. */
export function LobbyTables() {
  const lobby = useAtomValue(lobbyViewAtom);
  const stopped = useAtomValue(lobbyStoppedAtom);
  const notice = useAtomValue(lobbyNoticeAtom);
  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Lobby"
      className={cn(
        `focus-visible:focus-ring pointer-events-auto mt-auto flex min-h-0
        flex-col -outline-offset-3! outline-none`,
        (stopped !== null || lobby !== null) &&
          `bg-surface px-safe-2 pt-3
          pb-[max(0.5rem,env(safe-area-inset-bottom))]`,
      )}
    >
      <div className="bar:mx-auto bar:max-w-keys flex min-h-0 w-full flex-col">
        {/* Always here, since a screen reader only reads changes to a live
            region it already knows. */}
        <p role="status" className="shrink-0 pb-3 empty:sr-only">
          {lobby !== null && notice !== null && LOBBY_NOTICE_TEXT[notice]}
        </p>
        {stopped !== null && <LobbyStopped stopped={stopped} />}
        {stopped === null && lobby !== null && <Tables lobby={lobby} />}
      </div>
    </section>
  );
}
