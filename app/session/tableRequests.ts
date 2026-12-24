import { z } from "zod";

import { request } from "@/session/request";

const TABLES_PATH = "/api/tables";
const LOBBY_PATH = "/api/lobby";
const BAD_REQUEST = 400;
const NOT_FOUND = 404;
const TOO_MANY_REQUESTS = 429;

/** Why a request that changes nothing got no answer it could use. */
export type ReadFailure = "noAnswer" | "failed";

export type TableRequestFailure =
  "nameNotAllowed" | "tooManyTables" | ReadFailure;

export type NewTableAnswer =
  | { readonly kind: "made"; readonly code: string }
  | { readonly kind: "failed"; readonly reason: TableRequestFailure };

export type TableLookup =
  | { readonly kind: "found"; readonly code: string }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly reason: ReadFailure };

const tableSchema = z.object({ code: z.string() });
const refusalSchema = z.object({ error: z.string() });
const lobbyTableSchema = z.object({
  code: z.string(),
  name: z.string().nullable(),
  game: z.string(),
  minBetCents: z.number(),
  seats: z.number(),
  seatsTaken: z.number(),
});
const lobbySchema = z.object({ tables: z.array(lobbyTableSchema) });

/** A table in the lobby. Its name is null when it has none, as the main table's is. */
export type LobbyTable = Readonly<z.infer<typeof lobbyTableSchema>>;

export type LobbyAnswer =
  | { readonly kind: "listed"; readonly tables: ReadonlyArray<LobbyTable> }
  | { readonly kind: "failed"; readonly reason: ReadFailure };

/** Makes a table, which strangers find in the lobby. It's never sent again by itself: each one that arrives makes another. */
export async function requestNewTable(name: string): Promise<NewTableAnswer> {
  const response = await request(TABLES_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: sentName(name) }),
  });
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (
    response.status === TOO_MANY_REQUESTS &&
    (await refusalIn(response)) === "tooManyTables"
  ) {
    return { kind: "failed", reason: "tooManyTables" };
  }
  if (
    response.status === BAD_REQUEST &&
    (await refusalIn(response)) === "nameNotAllowed"
  ) {
    return { kind: "failed", reason: "nameNotAllowed" };
  }
  const code = await codeIn(response);
  return code === null
    ? { kind: "failed", reason: "failed" }
    : { kind: "made", code };
}

/** Whether a code has a table. Only a 404 means it hasn't. */
export async function findTable(code: string): Promise<TableLookup> {
  const response = await request(
    `${TABLES_PATH}?code=${encodeURIComponent(code)}`,
    { cache: "no-store" },
  );
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (response.status === NOT_FOUND) {
    return { kind: "missing" };
  }
  const found = await codeIn(response);
  return found === null
    ? { kind: "failed", reason: "failed" }
    : { kind: "found", code: found };
}

/** The tables a player can join, in the order to show them. */
export async function requestLobby(): Promise<LobbyAnswer> {
  const response = await request(LOBBY_PATH, { cache: "no-store" });
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (!response.ok) {
    return { kind: "failed", reason: "failed" };
  }
  try {
    const { tables } = lobbySchema.parse(await response.json());
    return { kind: "listed", tables };
  } catch {
    return { kind: "failed", reason: "failed" };
  }
}

/** A phone types curly apostrophes, which the server refuses. */
function sentName(name: string): string | null {
  const plain = name.trim().replaceAll(/[‘’]/g, "'");
  return plain === "" ? null : plain;
}

async function refusalIn(response: Response): Promise<string | null> {
  try {
    return refusalSchema.parse(await response.json()).error;
  } catch {
    return null;
  }
}

async function codeIn(response: Response): Promise<string | null> {
  if (!response.ok) {
    return null;
  }
  try {
    return tableSchema.parse(await response.json()).code;
  } catch {
    return null;
  }
}
