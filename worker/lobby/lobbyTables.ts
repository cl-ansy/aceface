import type { LobbyTableView } from "../../apiContract.ts";
import type { LobbyGames } from "./lobbies.ts";
import { LOBBY_GAMES } from "./lobbyConfig.ts";
import { freeSeats, tablesOf, tableViews } from "./lobbyView.ts";
import type { Tellings } from "./lobbyView.ts";
import { findTable } from "../table/tables.ts";

/** The names of a lobby's tables, which for a public one are as the config has them now. */
export function listedTables(
  lobby: string,
  games: LobbyGames,
): ReadonlyArray<string> {
  return tablesOf(lobby, games ?? LOBBY_GAMES);
}

export function freeSeatsIn(
  lobby: string,
  games: LobbyGames,
  tellings: Tellings,
): number {
  return freeSeats(listedTables(lobby, games), tellings, factsAt);
}

export function tableViewsIn(
  lobby: string,
  games: LobbyGames,
  tellings: Tellings,
  names: ReadonlyMap<string, string>,
): ReadonlyArray<LobbyTableView> {
  return tableViews(listedTables(lobby, games), tellings, names, factsAt);
}

function factsAt(table: string) {
  const config = findTable(table);
  if (config === null) {
    throw new Error(`No table is named ${table}`);
  }
  return config;
}
