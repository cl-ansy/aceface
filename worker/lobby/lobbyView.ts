import { gameAt, lobbyTableName } from "../../apiContract.ts";
import type { GameName, LobbyTableView } from "../../apiContract.ts";

/** What a table last told its lobby. Its user ids stay in the Worker. */
export type TableTelling = {
  readonly phase: string;
  readonly taken: ReadonlyArray<{
    readonly seat: number;
    readonly userId: string;
    readonly betCents: number;
  }>;
};

/** What each table has told, by its name. */
export type Tellings = ReadonlyMap<string, TableTelling>;

type TableFacts = { readonly minBetCents: number; readonly seatCount: number };
type FactsAt = (table: string) => TableFacts;

/** The names of a lobby's tables, for the games it has. */
export function tablesOf(
  lobby: string,
  games: ReadonlyArray<GameName>,
): ReadonlyArray<string> {
  return games.map((game, index) =>
    lobbyTableName({
      lobby,
      game,
      number: games.slice(0, index + 1).filter((other) => other === game)
        .length,
    }),
  );
}

export function freeSeats(
  listed: ReadonlyArray<string>,
  tellings: Tellings,
  factsAt: FactsAt,
): number {
  return listed.reduce(
    (sum, table) =>
      sum + factsAt(table).seatCount - (tellings.get(table)?.taken.length ?? 0),
    0,
  );
}

/** The listed tables, then any the config no longer has with someone still seated. A seat is left out until its player's name is known. */
export function tableViews(
  listed: ReadonlyArray<string>,
  tellings: Tellings,
  names: ReadonlyMap<string, string>,
  factsAt: FactsAt,
): ReadonlyArray<LobbyTableView> {
  const closing = [...tellings].flatMap(([table, { taken }]) =>
    listed.includes(table) || taken.length === 0 ? [] : [table],
  );
  return [...listed, ...closing].map((table) => {
    const telling = tellings.get(table);
    const { minBetCents, seatCount } = factsAt(table);
    return {
      name: table,
      game: gameAt(table),
      minBetCents,
      seats: seatCount,
      phase: telling?.phase ?? null,
      isClosing: closing.includes(table),
      taken: (telling?.taken ?? []).flatMap(({ seat, userId, betCents }) => {
        const name = names.get(userId);
        return name === undefined ? [] : [{ seat, name, betCents }];
      }),
    };
  });
}
