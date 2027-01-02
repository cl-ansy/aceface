import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import { ADMIN_PATH, ADMIN_PLAYER_PARAM, gameAt } from "../apiContract.ts";
import type {
  AdminAnswer,
  AdminLobby,
  AdminTable,
  AdminTotals,
} from "../apiContract.ts";
import { createAuth } from "./accounts/auth.ts";
import { makeChange, readChanges } from "./adminChanges.ts";
import {
  findPlayer,
  readCredits,
  readPlayer,
  readRound,
  readRounds,
} from "./adminPlayers.ts";
import { deploymentId } from "./lobby/deployment.ts";
import { requestPool } from "./postgres.ts";
import type { Queryable } from "./postgres.ts";
import { FORBIDDEN, INTERNAL_SERVER_ERROR, NOT_FOUND } from "./status.ts";
import { findTable } from "./table/tables.ts";

const ADMIN_ROLE = "admin";
/** How long a table or a lobby has to say how it is before the answer goes without it. */
export const ANSWER_MS = 3000;

type LobbyRow = Omit<AdminLobby, "openedAt" | "isClosing" | "tables"> & {
  readonly openedAt: Date;
  /** Null, with no last round, for a lobby whose tables nobody has been to. */
  readonly tableName: string | null;
  readonly lastRoundAt: Date | null;
};

/** The admin page and its API. To anyone who isn't an admin there's nothing here. */
export async function handleAdmin(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const pool = requestPool();
  try {
    return await routeAdmin(request, env, pool);
  } catch (error) {
    console.error(error);
    return new Response(null, { status: INTERNAL_SERVER_ERROR });
  } finally {
    ctx.waitUntil(pool.end());
  }
}

async function routeAdmin(
  request: Request,
  env: Env,
  pool: Pool,
): Promise<Response> {
  const { origin, pathname, searchParams } = new URL(request.url);
  // The cached cookie would keep the role for a while after it's taken away.
  const session = await createAuth(env, origin, pool).api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true, disableRefresh: true },
  });
  if (session?.user.role === ADMIN_ROLE) {
    // The session cookie is SameSite=Lax; this holds if a browser sends it anyway.
    if (request.method !== "GET" && request.headers.get("origin") !== origin) {
      return new Response(null, { status: FORBIDDEN });
    }
    const playerId = searchParams.get(ADMIN_PLAYER_PARAM) ?? "";
    switch (`${request.method} ${pathname}`) {
      case `GET ${ADMIN_PATH}`:
      case `GET ${ADMIN_PATH}/`:
        return env.ASSETS.fetch(`${origin}/`);
      case `GET ${ADMIN_PATH}/api`:
        return Response.json(await readOverview(pool));
      case `POST ${ADMIN_PATH}/api/changes`:
        return await makeChange(pool, session.user.id, request);
      case `POST ${ADMIN_PATH}/api/find`:
        return Response.json(await findPlayer(pool, await request.text()));
      case `GET ${ADMIN_PATH}/api/player`:
        return Response.json(await readPlayer(pool, playerId));
      case `GET ${ADMIN_PATH}/api/credits`:
        return Response.json(
          await readCredits(pool, playerId, searchParams.get("after") ?? "0"),
        );
      case `GET ${ADMIN_PATH}/api/rounds`:
        return Response.json(
          await readRounds(pool, playerId, {
            endedAt: searchParams.get("before") ?? "infinity",
            roundId: searchParams.get("round") ?? "0",
            seat: searchParams.get("seat") ?? "0",
          }),
        );
      case `GET ${ADMIN_PATH}/api/round`:
        return Response.json(
          await readRound(pool, searchParams.get("id") ?? ""),
        );
    }
  }
  return new Response(null, { status: NOT_FOUND });
}

async function readOverview(pool: Pool): Promise<AdminAnswer> {
  const [totals, rows, changes] = await Promise.all([
    readTotals(pool),
    readRows(pool),
    readChanges(pool),
  ]);
  const lobbies = new Map(rows.map((row) => [row.code, row]));
  return {
    totals,
    lobbies: await Promise.all(
      [...lobbies.values()].map(async (lobby) => {
        const [tables, isClosing] = await Promise.all([
          Promise.all(
            rows.flatMap(({ code, tableName, lastRoundAt }) =>
              code === lobby.code && tableName !== null
                ? [readTable(tableName, lastRoundAt)]
                : [],
            ),
          ),
          isLobbyClosing(lobby.code),
        ]);
        return {
          code: lobby.code,
          name: lobby.name,
          isHosted: lobby.isHosted,
          people: lobby.people,
          freeSeats: lobby.freeSeats,
          openedAt: lobby.openedAt.toISOString(),
          isClosing,
          tables,
        };
      }),
    ),
    changes,
  };
}

/** What's happened since midnight UTC. */
async function readTotals(client: Queryable): Promise<AdminTotals> {
  const { rows } = await client.query<AdminTotals>(
    `SELECT
       (SELECT count(DISTINCT user_id) FROM round_players
         WHERE ended_at >= midnight) AS players,
       (SELECT count(*) FROM rounds WHERE ended_at >= midnight) AS rounds,
       (SELECT count(*) FROM "user" WHERE "createdAt" >= midnight)
         AS "newGuests",
       markers.taken AS markers, markers.cents AS "markerCents"
     FROM date_trunc('day', now(), 'UTC') AS midnight
     CROSS JOIN LATERAL (
       SELECT count(*) AS taken,
         coalesce(sum(debt_change_cents), 0)::bigint AS cents
       FROM ledger WHERE kind = 'marker' AND created_at >= midnight
     ) AS markers`,
  );
  const [totals] = rows;
  if (totals === undefined) {
    throw new Error("The totals gave no answer");
  }
  return totals;
}

/** A row for each table someone has been to, with its lobby, and one for a lobby with none. */
async function readRows(client: Queryable): Promise<ReadonlyArray<LobbyRow>> {
  const { rows } = await client.query<LobbyRow>(
    `SELECT lobbies.code, lobbies.name, host_id IS NOT NULL AS "isHosted",
       people, free_seats AS "freeSeats", opened_at AS "openedAt",
       visited.table_name AS "tableName", last_round.ended_at AS "lastRoundAt"
     FROM lobbies
     LEFT JOIN (
       SELECT DISTINCT lobby_code, object_name AS table_name
       FROM lobby_visits WHERE object_name <> lobby_code
     ) AS visited ON visited.lobby_code = lobbies.code
     LEFT JOIN LATERAL (
       SELECT max(rounds.ended_at) AS ended_at
       FROM tables JOIN rounds ON rounds.table_id = tables.id
       WHERE tables.code = visited.table_name
     ) AS last_round ON true
     WHERE deployment = $1
     ORDER BY people DESC, opened_at, lobbies.code, visited.table_name`,
    [deploymentId()],
  );
  return rows;
}

async function readTable(
  name: string,
  lastRoundAt: Date | null,
): Promise<AdminTable> {
  return {
    name,
    game: gameAt(name),
    lastRoundAt: lastRoundAt?.toISOString() ?? null,
    report: await reportOf(name),
  };
}

/** What the table says of itself. */
function reportOf(name: string): Promise<AdminTable["report"]> {
  return answerOf({ table: name }, async () => {
    const config = findTable(name);
    if (config === null) {
      throw new Error("No table has this name");
    }
    const report = await exports.TableObject.getByName(name).report();
    return { seats: config.seatCount, ...report };
  });
}

function isLobbyClosing(code: string): Promise<boolean | null> {
  return answerOf({ lobby: code }, () =>
    exports.LobbyObject.getByName(code).isClosing(),
  );
}

/** What a table or a lobby answers, or null when it fails or takes too long. */
async function answerOf<Answer>(
  asked: { readonly table: string } | { readonly lobby: string },
  ask: () => Promise<Answer>,
): Promise<Answer | null> {
  const timeout = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    timeout.reject(new Error("It took too long to answer"));
  }, ANSWER_MS);
  try {
    return await Promise.race([ask(), timeout.promise]);
  } catch (error) {
    console.error(
      JSON.stringify({
        log: "reportFailed",
        ...asked,
        error: error instanceof Error ? error.stack : String(error),
      }),
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}
