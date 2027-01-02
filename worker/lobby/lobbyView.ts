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
  /** Left out while the table isn't being closed by hand, and in what was stored before one could be. */
  readonly closing?: "closing" | "closed";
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
  return listed.reduce((sum, table) => {
    const telling = tellings.get(table);
    return telling?.closing === undefined
      ? sum + factsAt(table).seatCount - (telling?.taken.length ?? 0)
      : sum;
  }, 0);
}

/** The listed tables that aren't closed, then any the config no longer has with someone still seated. A seat is left out until its player's name is known. */
export function tableViews(
  listed: ReadonlyArray<string>,
  tellings: Tellings,
  names: ReadonlyMap<string, string>,
  factsAt: FactsAt,
): ReadonlyArray<LobbyTableView> {
  const open = listed.filter(
    (table) => tellings.get(table)?.closing !== "closed",
  );
  const closing = [...tellings].flatMap(([table, { taken }]) =>
    listed.includes(table) || taken.length === 0 ? [] : [table],
  );
  return [...open, ...closing].map((table) => {
    const telling = tellings.get(table);
    const { minBetCents, seatCount } = factsAt(table);
    return {
      name: table,
      game: gameAt(table),
      minBetCents,
      seats: seatCount,
      phase: telling?.phase ?? null,
      isClosing: closing.includes(table) || telling?.closing === "closing",
      taken: (telling?.taken ?? []).flatMap(({ seat, userId, betCents }) => {
        const name = names.get(userId);
        return name === undefined ? [] : [{ seat, name, betCents }];
      }),
    };
  });
}
