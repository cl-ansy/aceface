import { TABLE_PLACES } from "@/lib/lobby";
import type { Placement } from "@/lib/table";

import { GAME_NAMES } from "../../../../apiContract.ts";
import type { GameName } from "../../../../apiContract.ts";

export type LobbyTable = {
  readonly name: string;
  readonly game: GameName;
  readonly place: Placement;
};

const TABLES: ReadonlyArray<LobbyTable> = Object.entries(TABLE_PLACES).flatMap(
  ([name, place]) => {
    const game = GAME_NAMES.find((each) => name.startsWith(`${each}-`));
    return game === undefined ? [] : [{ name, game, place }];
  },
);

/** A public lobby's, one of each game. */
export const LOBBY_TABLES = TABLES.filter(({ name }) => name.endsWith("-1"));
/** Two of each, as many as a lobby can have. */
export const MORE_LOBBY_TABLES = TABLES.filter(({ name }) =>
  /-[12]$/.test(name),
);
