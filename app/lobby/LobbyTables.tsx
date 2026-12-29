import { Fragment } from "react";
import { useAtomValue, useSetAtom } from "jotai";

import { Button } from "@/components/ui/Button";
import { isLobbyRefusal } from "@/connection/TableConnection";
import type { StoppedStatus } from "@/connection/TableConnection";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { formatAmount } from "@/lib/currency";
import { useArrivalFocus } from "@/lib/useArrivalFocus";
import { cn } from "@/lib/utils";
import { FreeSeats } from "@/lobby/FreeSeats";
import {
  BACK_ONCE_IN_LOBBY,
  CLOSING,
  isFull,
  LOBBY_OPENED_ELSEWHERE,
  NO_TABLE,
  phaseText,
  STILL_HERE,
  tableAction,
  tableActionLabel,
  tableTitle,
} from "@/lobby/lobbyText";
import { usePointing } from "@/lobby/usePointing";
import { tableStanding } from "@/navigation/tableStanding";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import {
  LOBBY_REFUSAL_TEXT,
  moneyElsewhereText,
  peopleText,
  TABLE_DIALOG_LABELS,
} from "@/scene/common/panels/tableText";
import { playAsGuestAtom } from "@/state/accountAtoms";
import type { LobbyNotice } from "@/state/lobby";
import {
  lobbyNoticeAtom,
  lobbyStatusAtom,
  lobbyStoppedAtom,
  lobbyViewAtom,
  seatTableAtom,
} from "@/state/lobby";
import { isListOpenAtom, toggleListAtom } from "@/state/lobbyScene";
import { switchTableAtom } from "@/state/switching";
import { tableDialogAtom } from "@/state/tableAtoms";

import { parseLobbyTable } from "../../apiContract.ts";
import type { LobbyTableView, LobbyView } from "../../apiContract.ts";

const GO_BACK = "Go back";
const LIST_ID = "lobby-tables";

/** Everyone at a table, with what they've bet on this round. */
function SeatedPlayers({ taken }: Pick<LobbyTableView, "taken">) {
  return (
    <p className="text-text-muted wrap-break-word">
      {taken.map(({ seat, name, betCents }, index) => (
        <Fragment key={seat}>
          {index > 0 && " "}
          {/* Goes to the next line whole, and breaks only when it's longer than one. */}
          <span className="inline-block max-w-full">
            {name}
            {betCents > 0 && (
              <span className="text-text"> bets {formatAmount(betCents)}</span>
            )}
            {index < taken.length - 1 && ","}
          </span>
        </Fragment>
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
  const action = tableAction(table, isYours);
  const pointing = usePointing(name);
  return (
    <li
      {...pointing}
      className="border-line flex items-center justify-between gap-4 border-t-2
        py-3"
    >
      {/* At the top, so the names of tables side by side line up. */}
      <div className="min-w-0 self-start">
        <h2
          className={cn("caps text-state", isFull(table) && "text-text-muted")}
        >
          {title}
        </h2>
        <p className="text-text-muted mt-1 flex flex-wrap gap-x-4">
          <span>Min {formatAmount(minBetCents)}</span>
          <FreeSeats free={seats - taken.length} />
          {phase !== null && <span>{phase}</span>}
        </p>
        {taken.length > 0 && <SeatedPlayers taken={taken} />}
      </div>
      {action === null ? (
        <span className="shrink-0">{CLOSING}</span>
      ) : (
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short"
          aria-label={tableActionLabel(action, title)}
          onClick={() => switchTable(name)}
        >
          {action}
        </Button>
      )}
    </li>
  );
}

/** How many are in the lobby, and who. One that's waking up can name nobody for a moment, so none says nothing. */
function People({
  people,
  hasNames,
}: Pick<LobbyView, "people"> & { hasNames: boolean }) {
  return people.length === 0 ? null : (
    <p className="text-text-muted line-clamp-2 min-w-0">
      <span className="text-text font-bold">
        {peopleText(people.length)} here
      </span>
      {hasNames && ` ${people.join(", ")}`}
    </p>
  );
}

/** Why you're here and not where you asked to go. */
function Notice({ notice }: { notice: LobbyNotice }) {
  return isLobbyRefusal(notice) ? (
    <>
      <span className="text-error">{LOBBY_REFUSAL_TEXT[notice]}</span>{" "}
      {STILL_HERE}
    </>
  ) : (
    NO_TABLE
  );
}

/** Where your money is, and the way back there. A lobby's table opens only from its lobby, so until you're in one there's no key. */
function WayBack({ table }: { table: string }) {
  const lobby = useAtomValue(lobbyViewAtom);
  const stopped = useAtomValue(lobbyStoppedAtom);
  const isStopped = stopped !== null;
  const isRefused = isLobbyRefusal(stopped);
  const switchTable = useSetAtom(switchTableAtom);
  const standing = tableStanding(table, lobby, table);
  // One in another lobby has to be let into that one first, which a lobby that's turned you away doesn't hold up.
  if (
    !isRefused &&
    (standing === "waiting" || (standing === "missing" && isStopped))
  ) {
    return (
      <p className={cn("shrink-0", isStopped ? "pt-3" : "pb-3")}>
        {moneyElsewhereText(table, parseLobbyTable(table)?.lobby ?? null)}{" "}
        {BACK_ONCE_IN_LOBBY}
      </p>
    );
  }
  return (
    <div className={cn("shrink-0", isStopped ? "pt-3" : "pb-3")}>
      <NoticeRow
        sideActions={[]}
        isFlush
        text={<p>{moneyElsewhereText(table, lobby?.code ?? null)}</p>}
      >
        <Button
          // The way into the lobby is the main key while it's stopped, unless it won't have you.
          variant={isStopped && !isRefused ? "side" : "main"}
          className={cn(isRefused && "bar:text-action-phone")}
          onClick={() => switchTable(table)}
        >
          {GO_BACK}
        </Button>
      </NoticeRow>
    </div>
  );
}

function LobbyStopped({
  stopped,
  hasWayBack,
}: {
  stopped: StoppedStatus;
  hasWayBack: boolean;
}) {
  const isTrying = useAtomValue(lobbyStatusAtom) !== stopped;
  const playAsGuest = useSetAtom(playAsGuestAtom);
  const setTableDialog = useSetAtom(tableDialogAtom);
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
  const findAction = {
    label: TABLE_DIALOG_LABELS.lobbies,
    disabled: false,
    onClick: () => setTableDialog("lobbies"),
  };
  const sideActions = [
    ...(stopped === "signedOut" ? [guestAction] : []),
    ...(isLobbyRefusal(stopped) ? [findAction] : []),
  ];
  return (
    <>
      <h2 className="caps text-state pb-1.5">{title}</h2>
      <StoppedNotice
        stopped={stopped}
        reason={reason}
        sideActions={sideActions}
        isFlush
        variant={isLobbyRefusal(stopped) && hasWayBack ? "side" : "main"}
      />
    </>
  );
}

/** One line that opens into the list of tables above it, so its key stays put. */
function Tables({ lobby }: { lobby: LobbyView }) {
  const isOpen = useAtomValue(isListOpenAtom);
  const toggleList = useSetAtom(toggleListAtom);
  return (
    <>
      {isOpen && (
        <ul
          id={LIST_ID}
          className="bar:grid-cols-2 bar:gap-x-6 grid min-h-0 overflow-y-auto"
        >
          {lobby.tables.map((table) => (
            <TableRow key={table.name} table={table} />
          ))}
        </ul>
      )}
      <div
        className={cn(
          "flex shrink-0 items-center gap-4",
          isOpen && "border-line border-t-2 pt-2",
        )}
      >
        <People people={lobby.people} hasNames={isOpen} />
        <Button
          variant="side"
          size="side"
          className="min-w-side-key-short ml-auto"
          aria-label={isOpen ? "Close the tables" : undefined}
          aria-expanded={isOpen}
          aria-controls={LIST_ID}
          onClick={toggleList}
        >
          {isOpen ? "Close" : "Tables"}
        </Button>
      </div>
    </>
  );
}

/** The lobby's people and tables at the foot of the screen, or why you're not in it. */
export function LobbyTables() {
  const lobby = useAtomValue(lobbyViewAtom);
  const stopped = useAtomValue(lobbyStoppedAtom);
  const notice = useAtomValue(lobbyNoticeAtom);
  // One lobby's board stays for the next one, and for when that turns you away.
  useArrivalFocus(
    lobby !== null || stopped !== null,
    `${lobby?.code} ${notice}`,
  );
  const seatTable = useAtomValue(seatTableAtom);
  const wayBackTable = stopped === "signedOut" ? null : seatTable;
  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Lobby"
      className={cn(
        `focus-visible:focus-ring pointer-events-auto mt-auto flex min-h-0
        flex-col -outline-offset-3! outline-none`,
        (stopped !== null || lobby !== null || wayBackTable !== null) &&
          `bg-surface px-safe-2 pt-3
          pb-[max(0.5rem,env(safe-area-inset-bottom))]`,
      )}
    >
      <div className="bar:mx-auto bar:max-w-keys flex min-h-0 w-full flex-col">
        {/* Always here, since a screen reader only reads changes to a live
            region it already knows. */}
        <p role="status" className="shrink-0 pb-3 empty:sr-only">
          {lobby !== null && notice !== null && <Notice notice={notice} />}
        </p>
        {stopped !== null && (
          <LobbyStopped stopped={stopped} hasWayBack={wayBackTable !== null} />
        )}
        {wayBackTable !== null && <WayBack table={wayBackTable} />}
        {stopped === null && lobby !== null && <Tables lobby={lobby} />}
      </div>
    </section>
  );
}
