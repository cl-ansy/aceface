import {
  blackjack,
  createTableRules as createBlackjackRules,
  SEAT_COUNT as BLACKJACK_SEAT_COUNT,
} from "@aceface/engine/blackjack";
import {
  createTableRules as createRouletteRules,
  roulette,
  SEAT_COUNT as ROULETTE_SEAT_COUNT,
} from "@aceface/engine/roulette";

import {
  gameAt,
  lobbyTableName,
  parseLobbyTable,
  PERMANENT_TABLES,
} from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import { parseLobbyCode } from "../lobby/lobbyCodes.ts";
import { openHostedTable } from "./hostedTable.ts";
import type { HostedTable, TableHost } from "./hostedTable.ts";
import { parseCode } from "./tableCodes.ts";
import { blackjackSummary, rouletteSummary } from "./tableSummaries.ts";

/** What a game's new tables are like. `open` keeps the game's own types inside, so the two fit in one record. */
type GameTables = {
  readonly seatCount: number;
  readonly minBetCents: number;
  readonly open: (host: TableHost, isPermanent: boolean) => HostedTable;
};

const BLACKJACK_RULES = createBlackjackRules();
const ROULETTE_RULES = createRouletteRules();

/** The one place that says what each game's tables play. */
const TABLES_BY_GAME: Readonly<Record<GameName, GameTables>> = {
  blackjack: {
    seatCount: BLACKJACK_SEAT_COUNT,
    minBetCents: BLACKJACK_RULES.minBetCents,
    open: (host, isPermanent) =>
      openHostedTable(host, {
        game: blackjack,
        gameName: "blackjack",
        rules: BLACKJACK_RULES,
        summaryOf: blackjackSummary,
        isPermanent,
      }),
  },
  roulette: {
    seatCount: ROULETTE_SEAT_COUNT,
    minBetCents: ROULETTE_RULES.minBetCents,
    open: (host, isPermanent) =>
      openHostedTable(host, {
        game: roulette,
        gameName: "roulette",
        rules: ROULETTE_RULES,
        summaryOf: rouletteSummary,
        isPermanent,
      }),
  },
};

type TableConfig = {
  readonly gameName: GameName;
  readonly seatCount: number;
  readonly minBetCents: number;
  readonly open: (host: TableHost) => HostedTable;
};

/** The table's one name, since a code can come in either case, or null for a name no table can have. */
export function tableName(text: string): string | null {
  const lobbyTable = parseLobbyTable(text);
  if (lobbyTable !== null) {
    return parseLobbyCode(lobbyTable.lobby) === null
      ? null
      : lobbyTableName(lobbyTable);
  }
  return PERMANENT_TABLES.includes(text) ? text : parseCode(text);
}

/** What the table of this name plays. Whether a code's table or lobby exists is for Postgres to say. */
export function findTable(name: string): TableConfig | null {
  if (tableName(name) !== name) {
    return null;
  }
  const gameName = gameAt(name);
  const { seatCount, minBetCents, open } = TABLES_BY_GAME[gameName];
  return {
    gameName,
    seatCount,
    minBetCents,
    open: (host) => open(host, PERMANENT_TABLES.includes(name)),
  };
}
