import { TABLE_PLACES } from "@/lib/lobby";
import type { Placement } from "@/lib/table";

import { MAX_LOBBY_TABLES } from "../../../apiContract.ts";
import type { GameName } from "../../../apiContract.ts";

export type MixTable = {
  readonly name: string;
  readonly game: GameName;
  readonly place: Placement;
};

export type LobbyMix = {
  /** Such as "2 blackjack and 1 roulette". */
  readonly mix: string;
  readonly tables: ReadonlyArray<MixTable>;
  readonly places: ReadonlyArray<Placement>;
};

function tablesOf(game: GameName, count: number): ReadonlyArray<MixTable> {
  return Array.from({ length: count }, (_, index) => {
    const name = `${game}-${index + 1}`;
    const place = TABLE_PLACES[name];
    if (place === undefined) {
      throw new Error(`${name} has no place`);
    }
    return { name, game, place };
  });
}

const COUNTS = Array.from({ length: MAX_LOBBY_TABLES + 1 }, (_, n) => n);

/** Every mix of tables a lobby can have. */
export const LOBBY_MIXES: ReadonlyArray<LobbyMix> = COUNTS.flatMap(
  (blackjack) =>
    COUNTS.filter(
      (roulette) =>
        blackjack + roulette > 0 && blackjack + roulette <= MAX_LOBBY_TABLES,
    ).map((roulette) => {
      const tables = [
        ...tablesOf("blackjack", blackjack),
        ...tablesOf("roulette", roulette),
      ];
      return {
        mix: `${blackjack} blackjack and ${roulette} roulette`,
        tables,
        places: tables.map(({ place }) => place),
      };
    }),
);
