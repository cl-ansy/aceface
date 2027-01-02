import { use, useState } from "react";
import type { ReactNode } from "react";

import { PlayerSearch } from "@/admin/PlayerSearch";
import { LoadFailed } from "@/components/LoadFailed";
import { Button } from "@/components/ui/Button";
import { formatCredits, formatNet } from "@/lib/currency";
import { FAILED_TEXT } from "@/lib/failureText";
import { FreeSeats } from "@/lobby/FreeSeats";
import { CLOSING, phaseText, tableTitle } from "@/lobby/lobbyText";
import {
  NEW_LOBBY_FAILURE_TEXT,
  peopleText,
} from "@/scene/common/panels/tableText";
import { refusalIn, request, withPlainApostrophes } from "@/session/request";

import { ADMIN_PATH, ADMIN_PLAYER_PARAM } from "../../apiContract.ts";
import type {
  AdminAnswer,
  AdminChange,
  AdminChangeRequest,
  AdminLobby,
  AdminTable,
  AdminTotals,
} from "../../apiContract.ts";

const MINUTE_MS = 60_000;

// As it was asked for, since a change can fail after its row is written.
const ACTION_TEXT: ReadonlyMap<string, string> = new Map<
  AdminChangeRequest["action"],
  string
>([
  ["pauseTable", "Pause the table"],
  ["resumeTable", "Resume the table"],
  ["closeTable", "Close the table"],
  ["closeLobby", "Close the lobby"],
  ["renameLobby", "Rename the lobby"],
  ["adjustCredits", "Change the player’s credits"],
  ["removePlayer", "Remove the player from their seat"],
  ["signOutPlayer", "Sign the player out everywhere"],
  ["banPlayer", "Ban the player"],
  ["unbanPlayer", "Unban the player"],
]);

/** The ones whose target is a player's id. */
const PLAYER_ACTIONS: ReadonlySet<string> = new Set<
  AdminChangeRequest["action"]
>([
  "adjustCredits",
  "removePlayer",
  "signOutPlayer",
  "banPlayer",
  "unbanPlayer",
]);

/** Asks for a reason, which is the confirm too, and then makes the change. */
type Change = (
  question: string,
  changeFor: (reason: string) => AdminChangeRequest,
) => void;

type Overview = AdminAnswer & { readonly readAt: number };

// Once for the page, since refreshing it is a reload.
const overviewRead = readOverview();

async function readOverview(): Promise<Overview | null> {
  const response = await request(`${ADMIN_PATH}/api`, {});
  if (response?.ok !== true) {
    return null;
  }
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the Worker's own answer
    const answer = (await response.json()) as AdminAnswer;
    return { ...answer, readAt: Date.now() };
  } catch {
    return null;
  }
}

/** Such as `1 round` or `340 rounds`. */
function countText(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

function minutesText(since: string, readAt: number): string {
  // The server's clock can be ahead of this one.
  const minutes = Math.max(
    0,
    Math.floor((readAt - Date.parse(since)) / MINUTE_MS),
  );
  return `${minutes.toLocaleString("en-US")} min`;
}

function Facts({ children }: { children: ReactNode }) {
  return <p className="text-text-muted flex flex-wrap gap-x-4">{children}</p>;
}

function Totals({ totals }: { totals: AdminTotals }) {
  const { players, rounds, newGuests, markers, markerCents } = totals;
  return (
    <Facts>
      <span>{countText(players, "player")}</span>
      <span>{countText(rounds, "round")}</span>
      <span>{countText(newGuests, "new guest")}</span>
      <span>
        {countText(markers, "marker")}, {formatCredits(markerCents)}
      </span>
    </Facts>
  );
}

function Report({ report }: { report: NonNullable<AdminTable["report"]> }) {
  const { standing, phase, seats, seatsTaken, viewers, owed, attempts } =
    report;
  return (
    <>
      {standing !== "open" && (
        <span className="text-text first-letter:uppercase">{standing}</span>
      )}
      <span>
        {seatsTaken} of {seats} seats
      </span>
      <span>{countText(viewers, "viewer")}</span>
      <span>{phaseText(phase) ?? phase}</span>
      <span>
        {owed === 0
          ? "Owes nothing"
          : `Owes ${owed}, tried ${countText(attempts, "time")}`}
      </span>
    </>
  );
}

function ChangeKey({
  label,
  target,
  onClick,
}: {
  label: string;
  target: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="side"
      size="side"
      aria-label={`${label} ${target}`}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

function TableKeys({
  table,
  isLobbyClosing,
  change,
}: {
  table: AdminTable;
  isLobbyClosing: boolean;
  change: Change;
}) {
  const { name, report } = table;
  const standing = report?.standing;
  return (
    <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
      {!isLobbyClosing && (standing === undefined || standing === "open") && (
        <ChangeKey
          label="Pause"
          target={name}
          onClick={() =>
            change(
              `Pause ${name}? The round in play finishes, then it takes no bets or new players until it’s resumed. Why?`,
              (reason) => ({ action: "pauseTable", target: name, reason }),
            )
          }
        />
      )}
      {!isLobbyClosing && standing !== "open" && (
        <ChangeKey
          label="Resume"
          target={name}
          onClick={() =>
            change(
              `Resume ${name}? It takes bets and new players again. Why?`,
              (reason) => ({ action: "resumeTable", target: name, reason }),
            )
          }
        />
      )}
      {standing !== "closing" && standing !== "closed" && (
        <ChangeKey
          label="Close"
          target={name}
          onClick={() =>
            change(
              `Close ${name}? Everyone is paid out once the round ends. Why?`,
              (reason) => ({ action: "closeTable", target: name, reason }),
            )
          }
        />
      )}
    </div>
  );
}

function TableRow({
  table,
  isLobbyClosing,
  readAt,
  change,
}: {
  table: AdminTable;
  isLobbyClosing: boolean;
  readAt: number;
  change: Change;
}) {
  const { lastRoundAt, report } = table;
  return (
    <li className="border-line border-t-2 py-3">
      <h3 className="caps text-heading">{tableTitle(table)}</h3>
      <Facts>
        {report === null ? (
          <span className="text-error">Didn’t answer</span>
        ) : (
          <Report report={report} />
        )}
        <span>
          {lastRoundAt === null
            ? "No rounds yet"
            : `Last round ${minutesText(lastRoundAt, readAt)} ago`}
        </span>
      </Facts>
      <TableKeys
        table={table}
        isLobbyClosing={isLobbyClosing}
        change={change}
      />
    </li>
  );
}

function kindText({ isHosted, name }: AdminLobby): string {
  if (!isHosted) {
    return "Public";
  }
  return name === null ? "Hosted" : `Hosted, “${name}”`;
}

function LobbyKeys({ lobby, change }: { lobby: AdminLobby; change: Change }) {
  const { code, isHosted, isClosing } = lobby;

  function rename() {
    const typed = window.prompt(
      `What should lobby ${code} be called? Leave it empty to take its name away.`,
      lobby.name ?? "",
    );
    if (typed === null) {
      return;
    }
    const name = withPlainApostrophes(typed.trim());
    change(
      name === ""
        ? `Take the name away from lobby ${code}? Why?`
        : `Rename lobby ${code} to “${name}”? Why?`,
      (reason) => ({ action: "renameLobby", target: code, name, reason }),
    );
  }

  return (
    <div className="flex flex-wrap gap-2 pb-3 pl-6 empty:hidden">
      {isClosing !== true && (
        <ChangeKey
          label="Close lobby"
          target={code}
          onClick={() =>
            change(
              `Close lobby ${code}? Nobody new gets in, and everyone at its tables is paid out once their round ends. It can’t be opened again. Why?`,
              (reason) => ({ action: "closeLobby", target: code, reason }),
            )
          }
        />
      )}
      {isHosted && <ChangeKey label="Rename" target={code} onClick={rename} />}
    </div>
  );
}

function Lobby({
  lobby,
  readAt,
  change,
}: {
  lobby: AdminLobby;
  readAt: number;
  change: Change;
}) {
  const { code, people, freeSeats, openedAt, isClosing, tables } = lobby;
  return (
    <details open={people > 0} className="border-line border-t-2">
      <summary className="focus-visible:focus-ring min-h-11 cursor-pointer py-3">
        <h2 className="caps text-state ml-1 inline">{code}</h2>
        <Facts>
          <span>{kindText(lobby)}</span>
          {isClosing === true && <span className="text-text">{CLOSING}</span>}
          {isClosing === null && (
            <span className="text-error">Didn’t answer</span>
          )}
          <span>{peopleText(people)}</span>
          <FreeSeats free={freeSeats} />
          <span>Open {minutesText(openedAt, readAt)}</span>
        </Facts>
      </summary>
      <LobbyKeys lobby={lobby} change={change} />
      {tables.length === 0 ? (
        <p className="pb-3 pl-6">Nobody has been to its tables.</p>
      ) : (
        <ul className="pl-6">
          {tables.map((table) => (
            <TableRow
              key={table.name}
              table={table}
              isLobbyClosing={isClosing === true}
              readAt={readAt}
              change={change}
            />
          ))}
        </ul>
      )}
    </details>
  );
}

function Changes({ changes }: { changes: ReadonlyArray<AdminChange> }) {
  return (
    <section>
      <h2 className="caps text-heading text-accent">Changes asked for</h2>
      {changes.length === 0 ? (
        <p className="text-text-muted">None yet.</p>
      ) : (
        <ul>
          {changes.map(
            ({ id, at, admin, action, target, reason, detail, cents }) => (
              <li key={id} className="border-line border-t-2 py-3">
                <Facts>
                  <span>{new Date(at).toLocaleString()}</span>
                  <span>{admin}</span>
                  <span>{ACTION_TEXT.get(action) ?? action}</span>
                  {cents !== null && <span>{formatNet(cents)}</span>}
                  {PLAYER_ACTIONS.has(action) ? (
                    <a
                      href={`${ADMIN_PATH}?${ADMIN_PLAYER_PARAM}=${target}`}
                      className="text-text focus-visible:focus-ring underline
                        underline-offset-4"
                    >
                      {target}
                    </a>
                  ) : (
                    <span>{target}</span>
                  )}
                  {detail !== null && <span>{detail}</span>}
                </Facts>
                <p className="wrap-anywhere">{reason}</p>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

/** What's going on in every lobby and at its tables, and what admins have changed. */
export default function AdminPage() {
  const [failure, setFailure] = useState<string | null>(null);
  const overview = use(overviewRead);
  if (overview === null) {
    return <LoadFailed />;
  }
  const { totals, lobbies, changes, readAt } = overview;

  async function change(...[question, changeFor]: Parameters<Change>) {
    const reason = window.prompt(question)?.trim() ?? "";
    if (reason === "") {
      return;
    }
    setFailure(null);
    const response = await request(`${ADMIN_PATH}/api/changes`, {
      method: "POST",
      body: JSON.stringify(changeFor(reason)),
    });
    if (response?.ok === true) {
      location.reload();
    } else {
      const refusal = response === null ? null : await refusalIn(response);
      setFailure(
        refusal === "nameNotAllowed"
          ? NEW_LOBBY_FAILURE_TEXT.nameNotAllowed
          : FAILED_TEXT,
      );
    }
  }

  const publicCount = lobbies.filter(({ isHosted }) => !isHosted).length;
  return (
    <div className="bg-surface px-safe-4 h-full overflow-y-auto py-4">
      <div className="bar:mx-auto bar:max-w-keys flex flex-col gap-4">
        <h1 className="caps text-title-phone bar:text-title">Admin</h1>
        {failure !== null && (
          <p role="alert" className="bg-surface text-error sticky top-0">
            {failure}
          </p>
        )}
        <PlayerSearch />
        <section>
          <h2 className="caps text-heading text-accent">Today (UTC)</h2>
          <Totals totals={totals} />
        </section>
        <section>
          <h2 className="caps text-heading text-accent">Placement</h2>
          <p className="text-text-muted">
            {publicCount === 1
              ? "1 public lobby open"
              : `${publicCount} public lobbies open`}
          </p>
        </section>
        <div>
          {lobbies.map((lobby) => (
            <Lobby
              key={lobby.code}
              lobby={lobby}
              readAt={readAt}
              change={(...asked) => void change(...asked)}
            />
          ))}
        </div>
        <Changes changes={changes} />
      </div>
    </div>
  );
}
