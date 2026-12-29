import { refusalIn, request, withPlainApostrophes } from "@/session/request";

import {
  API_PATHS,
  IDEMPOTENCY_KEY_HEADER,
  lobbyListSchema,
  PERMANENT_TABLES,
  tableSchema,
} from "../../apiContract.ts";
import type {
  GameName,
  NewTableRequest,
  OpenLobby,
} from "../../apiContract.ts";

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;
const TOO_MANY_REQUESTS = 429;

/** Why a request that changes nothing got no answer it could use. */
export type ReadFailure = "noAnswer" | "sessionEnded" | "failed";

export type TableRequestFailure =
  "nameNotAllowed" | "tooManyTables" | ReadFailure;

export type NewTableAnswer =
  | { readonly kind: "made"; readonly code: string }
  | { readonly kind: "failed"; readonly reason: TableRequestFailure };

export type TableLookup =
  | { readonly kind: "found"; readonly code: string }
  | { readonly kind: "missing" }
  | { readonly kind: "failed"; readonly reason: ReadFailure };

export type LobbiesAnswer =
  | { readonly kind: "listed"; readonly lobbies: ReadonlyArray<OpenLobby> }
  | { readonly kind: "failed"; readonly reason: ReadFailure };

/** Makes a table. `key` is a UUID, and asking again with the same one gives the same table. */
export async function requestNewTable(
  name: string,
  game: GameName,
  key: string,
): Promise<NewTableAnswer> {
  const body: NewTableRequest = {
    name: sentName(name),
    // Left out for blackjack, or a server from before the choice would refuse it.
    ...(game !== "blackjack" && { game }),
  };
  const response = await request(API_PATHS.tables, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [IDEMPOTENCY_KEY_HEADER]: key,
    },
    body: JSON.stringify(body),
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
    ? { kind: "failed", reason: failureFor(response.status) }
    : { kind: "made", code };
}

/** Whether a code has a table. Only a 404 means it hasn't. */
export async function findTable(code: string): Promise<TableLookup> {
  const response = await request(
    `${API_PATHS.tables}?code=${encodeURIComponent(code)}`,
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
    ? { kind: "failed", reason: failureFor(response.status) }
    : { kind: "found", code: found };
}

/** Whether a table outside a lobby exists, by its name. The permanent ones always do, so only one a player made is asked about. */
export async function lookUpTable(table: string): Promise<TableLookup> {
  return PERMANENT_TABLES.includes(table)
    ? { kind: "found", code: table }
    : findTable(table);
}

/** The open lobbies, in the order to show them. With a code, only the one that has it, or none. */
export async function requestLobbies(
  code: string | null,
): Promise<LobbiesAnswer> {
  const query = code === null ? "" : `?code=${encodeURIComponent(code)}`;
  const response = await request(`${API_PATHS.lobbies}${query}`, {
    cache: "no-store",
  });
  if (response === null) {
    return { kind: "failed", reason: "noAnswer" };
  }
  if (!response.ok) {
    return { kind: "failed", reason: failureFor(response.status) };
  }
  try {
    const { lobbies } = lobbyListSchema.parse(await response.json());
    return { kind: "listed", lobbies };
  } catch {
    return { kind: "failed", reason: "failed" };
  }
}

/** The name as the server gets it, null for none. */
export function sentName(name: string): string | null {
  const plain = withPlainApostrophes(name.trim());
  return plain === "" ? null : plain;
}

function failureFor(status: number): ReadFailure {
  return status === UNAUTHORIZED ? "sessionEnded" : "failed";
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
