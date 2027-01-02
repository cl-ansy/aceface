import { use } from "react";
import type { ReactNode } from "react";

import { PlayerSearch } from "@/admin/PlayerSearch";
import { LoadFailed } from "@/components/LoadFailed";
import { formatCredits } from "@/lib/currency";
import { FreeSeats } from "@/lobby/FreeSeats";
import { phaseText, tableTitle } from "@/lobby/lobbyText";
import { peopleText } from "@/scene/common/panels/tableText";
import { request } from "@/session/request";

import { ADMIN_PATH } from "../../apiContract.ts";
import type {
  AdminAnswer,
  AdminLobby,
  AdminTable,
  AdminTotals,
} from "../../apiContract.ts";

const MINUTE_MS = 60_000;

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
  const { phase, seats, seatsTaken, viewers, owed, attempts } = report;
  return (
    <>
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

function TableRow({ table, readAt }: { table: AdminTable; readAt: number }) {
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
    </li>
  );
}

function kindText({ isHosted, name }: AdminLobby): string {
  if (!isHosted) {
    return "Public";
  }
  return name === null ? "Hosted" : `Hosted, “${name}”`;
}

function Lobby({ lobby, readAt }: { lobby: AdminLobby; readAt: number }) {
  const { code, people, freeSeats, openedAt, tables } = lobby;
  return (
    <details open={people > 0} className="border-line border-t-2">
      <summary className="focus-visible:focus-ring min-h-11 cursor-pointer py-3">
        <h2 className="caps text-state ml-1 inline">{code}</h2>
        <Facts>
          <span>{kindText(lobby)}</span>
          <span>{peopleText(people)}</span>
          <FreeSeats free={freeSeats} />
          <span>Open {minutesText(openedAt, readAt)}</span>
        </Facts>
      </summary>
      {tables.length === 0 ? (
        <p className="pb-3 pl-6">Nobody has been to its tables.</p>
      ) : (
        <ul className="pl-6">
          {tables.map((table) => (
            <TableRow key={table.name} table={table} readAt={readAt} />
          ))}
        </ul>
      )}
    </details>
  );
}

/** What's going on in every lobby and at its tables. It changes nothing. */
export default function AdminPage() {
  const overview = use(overviewRead);
  if (overview === null) {
    return <LoadFailed />;
  }
  const { totals, lobbies, readAt } = overview;
  const publicCount = lobbies.filter(({ isHosted }) => !isHosted).length;
  return (
    <div className="bg-surface px-safe-4 h-full overflow-y-auto py-4">
      <div className="bar:mx-auto bar:max-w-keys flex flex-col gap-4">
        <h1 className="caps text-title-phone bar:text-title">Admin</h1>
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
            <Lobby key={lobby.code} lobby={lobby} readAt={readAt} />
          ))}
        </div>
      </div>
    </div>
  );
}
