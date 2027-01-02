import { exports } from "cloudflare:workers";
import type { Pool } from "pg";

import {
  ADMIN_PAGE_ROWS,
  adminChangeSchema,
  parseLobbyTable,
} from "../apiContract.ts";
import type {
  AdminChange,
  AdminChangeRequest,
  TableStanding,
} from "../apiContract.ts";
import { isLobbyNameAllowed } from "./accounts/playerNames.ts";
import { changePlayer } from "./adminPlayers.ts";
import type { PlayerChange } from "./adminPlayers.ts";
import { readJson } from "./body.ts";
import { errorResponse } from "./errorResponse.ts";
import { deploymentId } from "./lobby/deployment.ts";
import type { Queryable } from "./postgres.ts";
import { BAD_REQUEST, NO_CONTENT, NOT_FOUND } from "./status.ts";
import { tidyTableName } from "./table/tableNames.ts";
import { findTable } from "./table/tables.ts";

const MAX_BODY_BYTES = 4 * 1024;

type Renaming = Extract<AdminChangeRequest, { action: "renameLobby" }>;
type ObjectChange = Exclude<AdminChangeRequest, Renaming | PlayerChange>;

const STANDINGS = {
  pauseTable: "paused",
  resumeTable: "open",
  closeTable: "closing",
} as const satisfies Partial<
  Record<AdminChangeRequest["action"], TableStanding>
>;

/** Records the change and makes it. One made by a table or a lobby is recorded first, since that can fail. */
export async function makeChange(
  pool: Pool,
  adminId: string,
  request: Request,
): Promise<Response> {
  const asked = await readJson(
    request,
    MAX_BODY_BYTES,
    adminChangeSchema,
    "invalidChange",
  );
  if (!asked.ok) {
    return asked.refusal;
  }
  const change = asked.body;
  switch (change.action) {
    case "renameLobby":
      return renameLobby(pool, adminId, change);
    case "adjustCredits":
    case "removePlayer":
    case "signOutPlayer":
    case "banPlayer":
    case "unbanPlayer":
      return changePlayer(pool, adminId, change);
    case "pauseTable":
    case "resumeTable":
    case "closeTable":
    case "closeLobby":
      break;
  }
  if (!(await recordChange(pool, adminId, change))) {
    return new Response(null, { status: NOT_FOUND });
  }
  const { action, target } = change;
  await (action === "closeLobby"
    ? exports.LobbyObject.getByName(target).close()
    : exports.TableObject.getByName(target).setStanding(STANDINGS[action]));
  return new Response(null, { status: NO_CONTENT });
}

/** False, with nothing written, when this deployment has no such lobby, or nobody has been to the table. An object would start for any name. */
async function recordChange(
  client: Queryable,
  adminId: string,
  { action, target, reason }: ObjectChange,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO admin_changes (admin_id, action, target, reason)
     SELECT $1::uuid, $2, $3, $4 FROM lobbies
     WHERE deployment = $5 AND code = $6
       AND ($3 = code OR EXISTS (
         SELECT FROM lobby_visits WHERE lobby_code = code AND object_name = $3))`,
    [
      adminId,
      action,
      target,
      reason,
      deploymentId(),
      action === "closeLobby" ? target : lobbyOfTable(target),
    ],
  );
  return rowCount === 1;
}

function lobbyOfTable(name: string): string | null {
  return findTable(name) === null
    ? null
    : (parseLobbyTable(name)?.lobby ?? null);
}

async function renameLobby(
  client: Queryable,
  adminId: string,
  { action, target, reason, name }: Renaming,
): Promise<Response> {
  const tidied = tidyTableName(name ?? "");
  if (!isLobbyNameAllowed(tidied)) {
    return errorResponse("nameNotAllowed", BAD_REQUEST);
  }
  const { rowCount } = await client.query(
    `WITH renamed AS (
       UPDATE lobbies SET name = $5
       WHERE deployment = $6 AND code = $3 AND host_id IS NOT NULL
       RETURNING code, old.name AS old_name, new.name AS new_name
     )
     INSERT INTO admin_changes (admin_id, action, target, reason, detail)
     SELECT $1::uuid, $2, code, $4,
       coalesce('"' || old_name || '"', 'no name') || ' to '
         || coalesce('"' || new_name || '"', 'no name')
     FROM renamed`,
    [
      adminId,
      action,
      target,
      reason,
      tidied === "" ? null : tidied,
      deploymentId(),
    ],
  );
  return new Response(null, {
    status: rowCount === 1 ? NO_CONTENT : NOT_FOUND,
  });
}

/** The newest changes, newest first. */
export async function readChanges(
  client: Queryable,
): Promise<ReadonlyArray<AdminChange>> {
  const { rows } = await client.query<
    Omit<AdminChange, "at"> & { readonly at: Date }
  >(
    `SELECT admin_changes.id, at, coalesce("username", "name") AS admin,
       action, target, reason, detail, cents
     FROM admin_changes JOIN "user" ON "user"."id" = admin_id
     ORDER BY admin_changes.id DESC
     LIMIT $1`,
    [ADMIN_PAGE_ROWS],
  );
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}
