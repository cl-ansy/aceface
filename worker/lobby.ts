import { exports } from "cloudflare:workers";

import { listedTables } from "./tableCodes.ts";
import type { ListedTable } from "./tableCodes.ts";
import { findTable, MAIN_TABLE } from "./tables.ts";

export const MAX_LISTED_TABLES = 50;
/** How long the rest of the lobby waits for the main table. */
export const MAIN_TIMEOUT_MS = 1500;

/** A table a player can join from the lobby. */
export type LobbyTable = {
  readonly code: string;
  /** Null when its creator gave it none, and for the main table. */
  readonly name: string | null;
  readonly game: string;
  readonly minBetCents: number;
  readonly seats: number;
  readonly seatsTaken: number;
};

/** The main table, if it answers, then the ones players made that have someone seated, with the full ones last. Only the main table's object is asked, so the rest can sleep. */
export async function readLobby(
  db: D1Database,
): Promise<ReadonlyArray<LobbyTable>> {
  const [main, listed] = await Promise.all([
    readMain(),
    listedTables(db, MAX_LISTED_TABLES),
  ]);
  const made = listed.map(lobbyTable);
  return [
    ...main.map(lobbyTable),
    ...made.filter((table) => !isFull(table)),
    ...made.filter(isFull),
  ];
}

/** None when its object fails or hangs, as it can in a deploy, since the rest can still be joined. */
async function readMain(): Promise<ReadonlyArray<ListedTable>> {
  const timeout = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    timeout.reject(new Error("The main table took too long to answer"));
  }, MAIN_TIMEOUT_MS);
  try {
    const seatsTaken = await Promise.race([
      exports.TableObject.getByName(MAIN_TABLE).seatsTaken(),
      timeout.promise,
    ]);
    return [{ code: MAIN_TABLE, name: null, seatsTaken }];
  } catch (error) {
    console.error(error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function lobbyTable({ code, name, seatsTaken }: ListedTable): LobbyTable {
  const config = findTable(code);
  if (config === null) {
    throw new Error(`No table is named ${code}`);
  }
  return {
    code,
    name,
    game: config.gameName,
    minBetCents: config.rules.minBetCents,
    seats: config.seatCount,
    seatsTaken,
  };
}

function isFull({ seats, seatsTaken }: LobbyTable): boolean {
  return seatsTaken >= seats;
}
