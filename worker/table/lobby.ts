import type { LobbyTable } from "../../apiContract.ts";
import type { Queryable } from "../postgres.ts";
import { listedTables } from "./tableCodes.ts";
import type { ListedTable } from "./tableCodes.ts";
import { findTable } from "./tables.ts";

export const MAX_LISTED_TABLES = 50;

/** The tables players made that have someone seated, with the full ones last. It wakes none of their objects. */
export async function readLobby(
  db: Queryable,
): Promise<ReadonlyArray<LobbyTable>> {
  const tables = (await listedTables(db, MAX_LISTED_TABLES)).map(lobbyTable);
  return [
    ...tables.filter((table) => !isFull(table)),
    ...tables.filter(isFull),
  ];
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
    minBetCents: config.minBetCents,
    seats: config.seatCount,
    seatsTaken,
  };
}

function isFull({ seats, seatsTaken }: LobbyTable): boolean {
  return seatsTaken >= seats;
}
