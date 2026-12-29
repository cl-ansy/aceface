import { TABLE_PLACES } from "@/lib/lobby";
import type { Placement } from "@/lib/table";

import { GAME_NAMES } from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

export type LobbyTable = {
  readonly name: string;
  readonly game: GameName;
  readonly place: Placement;
};

/** Down the row and across the aisle, for four tables of each game, the most a lobby can have. */
const EXTRA_PLACES: Readonly<Record<string, Placement>> = {
  "blackjack-2": { x: -26, z: 21, rotationY: Math.PI },
  "roulette-2": { x: 26, z: 21, rotationY: 0 },
  "roulette-3": { x: 78, z: -21, rotationY: Math.PI },
  "blackjack-3": { x: 78, z: 21, rotationY: Math.PI },
  "blackjack-4": { x: 130, z: -21, rotationY: 0 },
  "roulette-4": { x: 130, z: 21, rotationY: 0 },
};

function tablesAt(
  places: Readonly<Record<string, Placement>>,
): ReadonlyArray<LobbyTable> {
  return Object.entries(places).flatMap(([name, place]) => {
    const game = GAME_NAMES.find((each) => name.startsWith(`${each}-`));
    return game === undefined ? [] : [{ name, game, place }];
  });
}

export const LOBBY_TABLES = tablesAt(TABLE_PLACES);
export const MORE_LOBBY_TABLES = [...LOBBY_TABLES, ...tablesAt(EXTRA_PLACES)];
