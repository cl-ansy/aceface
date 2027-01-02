import { Fragment, useEffect, useState } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import {
  LuChevronDown,
  LuChevronRight,
  LuChevronUp,
  LuCopy,
} from "react-icons/lu";

import { Button } from "@/components/ui/Button";
import { isLobbyRefusal } from "@/connection/TableConnection";
import type { StoppedStatus } from "@/connection/TableConnection";
import { placePath } from "@/connection/tablePath";
import { BAR_ID, focusBar } from "@/lib/barFocus";
import { copyText } from "@/lib/clipboard";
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
import { RowButton } from "@/lobby/RowButton";
import { usePointing } from "@/lobby/usePointing";
import { tableStanding } from "@/navigation/tableStanding";
import { NoticeRow } from "@/scene/common/hud/NoticeRow";
import { STOPPED_TEXT, StoppedNotice } from "@/scene/common/hud/StoppedNotice";
import {
  LOBBY,
  LOBBY_REFUSAL_TEXT,
  moneyElsewhereText,
  peopleText,
  TABLE_DIALOG_LABELS,
} from "@/scene/common/panels/tableText";
import { accountAtom, playAsGuestAtom } from "@/state/accountAtoms";
import type { LobbyNotice, LobbyPlace } from "@/state/lobby";
import {
  inviteAtom,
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
const PANEL_ID = "lobby-panel";
const LINK_COPIED = "Link copied";
const LINK_COPIED_MS = 2000;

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
  const othersAction = {
    label: TABLE_DIALOG_LABELS.lobbies,
    disabled: false,
    onClick: () => setTableDialog("lobbies"),
  };
  const sideActions = [
    ...(stopped === "signedOut" ? [guestAction] : []),
    ...(isLobbyRefusal(stopped) ? [othersAction] : []),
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

/** Copies the lobby's link, or opens the sheet it can be selected in when the browser won't. */
function InviteFriends({ place }: { place: LobbyPlace }) {
  const setTableDialog = useSetAtom(tableDialogAtom);
  // A new object for each copy, so another press starts the wait again.
  const [copied, setCopied] = useState<object | null>(null);
  useEffect(() => {
    if (copied === null) {
      return;
    }
    const timer = setTimeout(() => setCopied(null), LINK_COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyLink(): Promise<void> {
    if (await copyText(`${location.origin}${placePath(place)}`)) {
      setCopied({});
      return;
    }
    setTableDialog("invite");
  }

  return (
    <div className="border-line border-t-2">
      <RowButton label="Invite friends" onClick={() => void copyLink()}>
        {copied === null ? (
          <span className="caps text-side">{place.lobby}</span>
        ) : (
          <span>{LINK_COPIED}</span>
        )}
        <LuCopy aria-hidden className="size-6" />
      </RowButton>
      {/* Beside the button, since a screen reader doesn't hear a live region inside one. */}
      <p role="status" className="sr-only">
        {copied !== null && LINK_COPIED}
      </p>
    </div>
  );
}

/** The way in for friends and the way to other lobbies, which only a player with an account can use. */
function LobbyRows() {
  const hasAccount = useAtomValue(accountAtom) !== null;
  const invite = useAtomValue(inviteAtom);
  const setTableDialog = useSetAtom(tableDialogAtom);
  return hasAccount ? (
    <div
      // A low window has no height to stack them.
      className="bar:grid-cols-2 bar:gap-x-6 grid shrink-0
        [@media(height<480px)]:grid-cols-2 [@media(height<480px)]:gap-x-6"
    >
      {invite !== null && <InviteFriends place={invite} />}
      <div className="border-line border-t-2">
        <RowButton
          label={TABLE_DIALOG_LABELS.lobbies}
          onClick={() => setTableDialog("lobbies")}
        >
          <LuChevronRight aria-hidden className="size-6" />
        </RowButton>
      </div>
    </div>
  ) : null;
}

/** One line that opens into everything about the lobby. */
function LobbyPanel({ lobby: { people, tables } }: { lobby: LobbyView }) {
  const isOpen = useAtomValue(isListOpenAtom);
  const toggleList = useSetAtom(toggleListAtom);
  const Chevron = isOpen ? LuChevronDown : LuChevronUp;
  return (
    <>
      <button
        type="button"
        className="focus-visible:focus-ring flex min-h-12 shrink-0 items-center
          gap-4 text-left"
        aria-expanded={isOpen}
        aria-controls={PANEL_ID}
        onClick={toggleList}
      >
        <span className="caps text-state">{LOBBY}</span>{" "}
        {/* A lobby that's waking up can name nobody for a moment. */}
        {people.length > 0 && (
          // Under `bar`, names that don't fit beside the count wrap whole to a line of their own.
          <span
            className="text-text-muted bar:line-clamp-2 flex min-w-0 flex-wrap
              gap-x-4"
          >
            <span className={cn(isOpen && "bar:mr-4")}>
              {peopleText(people.length)} here
            </span>
            {isOpen && (
              <>
                {" "}
                <span className="bar:inline line-clamp-2 min-w-0">
                  {people.join(", ")}
                </span>
              </>
            )}
          </span>
        )}
        <Chevron aria-hidden className="ml-auto size-7 shrink-0" />
      </button>
      {isOpen && (
        <div id={PANEL_ID} className="flex min-h-0 flex-col">
          {/* The rows are as wide as this, and what scrolls is wider by the panel's margin, which has the scroll bar. */}
          <div className="@container flex min-h-0 flex-col">
            <div className="-mr-4 min-h-0 overflow-y-auto">
              <ul className="bar:grid-cols-2 bar:gap-x-6 grid w-[100cqw]">
                {tables.map((table) => (
                  <TableRow key={table.name} table={table} />
                ))}
              </ul>
            </div>
          </div>
          <LobbyRows />
        </div>
      )}
    </>
  );
}

/** Everything about the lobby, in a panel at the foot of the screen, or why you're not in it. */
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
  const wayBackTable =
    stopped === "signedOut" || stopped === "banned" ? null : seatTable;
  return (
    <section
      id={BAR_ID}
      tabIndex={-1}
      aria-label="Lobby"
      className={cn(
        `focus-visible:focus-ring pointer-events-auto mt-auto flex min-h-0
        flex-col -outline-offset-3! outline-none`,
        (stopped !== null || lobby !== null || wayBackTable !== null) &&
          `bg-surface px-safe-4 pt-2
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
        {stopped === null && lobby !== null && <LobbyPanel lobby={lobby} />}
      </div>
    </section>
  );
}
