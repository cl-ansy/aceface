import { exports } from "cloudflare:workers";

import { PERMANENT_TABLES } from "../../apiContract.ts";
import type { LobbyTable } from "../../apiContract.ts";
import type { Queryable } from "../postgres.ts";
import { listedTables } from "./tableCodes.ts";
import type { ListedTable } from "./tableCodes.ts";
import { findTable } from "./tables.ts";

export const MAX_LISTED_TABLES = 50;
/** How long the rest of the lobby waits for a permanent table. */
export const PERMANENT_TIMEOUT_MS = 1500;

/** The permanent tables that answer, then the ones players made that have someone seated, with the full ones last. Only the permanent tables' objects are asked, so the rest can sleep. */
export async function readLobby(
  db: Queryable,
): Promise<ReadonlyArray<LobbyTable>> {
  const [permanent, listed] = await Promise.all([
    Promise.all(PERMANENT_TABLES.map(readPermanent)),
    listedTables(db, MAX_LISTED_TABLES),
  ]);
  const made = listed.map(lobbyTable);
  return [
    ...permanent.flat().map(lobbyTable),
    ...made.filter((table) => !isFull(table)),
    ...made.filter(isFull),
  ];
}

/** None when its object fails or hangs, as it can in a deploy, since the rest can still be joined. */
async function readPermanent(
  name: string,
): Promise<ReadonlyArray<ListedTable>> {
  const timeout = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    timeout.reject(new Error(`The ${name} table took too long to answer`));
  }, PERMANENT_TIMEOUT_MS);
  try {
    const seatsTaken = await Promise.race([
      exports.TableObject.getByName(name).seatsTaken(),
      timeout.promise,
    ]);
    return [{ code: name, name: null, seatsTaken }];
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
    minBetCents: config.minBetCents,
    seats: config.seatCount,
    seatsTaken,
  };
}

function isFull({ seats, seatsTaken }: LobbyTable): boolean {
  return seatsTaken >= seats;
}
