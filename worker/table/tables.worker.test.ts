import { BROKE_BELOW_CENTS } from "@aceface/engine";
import { runInDurableObject } from "cloudflare:test";
import { describe, expect, test } from "vitest";

import { gameAt } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";
import { findTable, tableName } from "./tables.ts";
import { tableNamed } from "../testing/seats.ts";

const BLACKJACK_CODE = "ABC234";
/** Starts with roulette's letter, at blackjack's length. */
const BLACKJACK_R_CODE = "R23456";
const ROULETTE_CODE = "R234567";
/** In a lobby whose code is also a blackjack table's. */
const LOBBY_BLACKJACK = `${BLACKJACK_CODE}-blackjack-1`;
const LOBBY_ROULETTE = `${BLACKJACK_CODE}-roulette-2`;

const GAMES_BY_NAME: ReadonlyArray<readonly [string, GameName]> = [
  ["main", "blackjack"],
  [BLACKJACK_CODE, "blackjack"],
  [BLACKJACK_R_CODE, "blackjack"],
  ["roulette", "roulette"],
  [ROULETTE_CODE, "roulette"],
  [LOBBY_BLACKJACK, "blackjack"],
  [LOBBY_ROULETTE, "roulette"],
];

/** The names of the rules an object started its table with. */
function storedRules(name: string): Promise<ReadonlyArray<string>> {
  return runInDurableObject(tableNamed(name), (_, { storage }) =>
    storage.sql
      .exec<{ key: string }>(
        "SELECT rule.key FROM table_record, json_each(state, '$.rules') AS rule",
      )
      .toArray()
      .map(({ key }) => key),
  );
}

test.each(GAMES_BY_NAME)("a page at %s shows %s", (name, game) => {
  expect(gameAt(name)).toBe(game);
});

test.each(GAMES_BY_NAME)("the table %s is found with %s", (name, game) => {
  expect(findTable(name)?.gameName).toBe(game);
});

test.each(GAMES_BY_NAME)("the object %s plays %s", async (name, game) => {
  const rules = await storedRules(name);

  expect(rules.includes("deckCount") ? "blackjack" : "roulette").toBe(game);
});

describe("no table", () => {
  test.each([
    ["seven characters that don't start with R", "A234567"],
    ["R and seven characters", "R2345678"],
    ["R and a character no code has", "R23456O"],
    ["a code in lower case, which has another name", "r234567"],
    ["the roulette table in upper case", "ROULETTE"],
    ["a lobby's table in lower case", LOBBY_ROULETTE.toLowerCase()],
    ["a lobby's table with no number", `${BLACKJACK_CODE}-roulette`],
    ["a lobby's tenth roulette", `${BLACKJACK_CODE}-roulette-10`],
    ["a lobby's table of no game", `${BLACKJACK_CODE}-poker-1`],
    ["a table in a lobby with a roulette code", `${ROULETTE_CODE}-roulette-1`],
    ["a table in a lobby with a letter no code has", "K7M2QO-roulette-1"],
  ])("is named %s", (_, name) => {
    expect(findTable(name)).toBeNull();
  });
});

test.each(["abc234-ROULETTE-2", "ABC234-roulette-2"])(
  "%s is one table's name",
  (text) => {
    expect(tableName(text)).toBe(LOBBY_ROULETTE);
  },
);

test.each(["main", "roulette"])(
  "the minimum bet at %s is what the wallet calls broke",
  (name) => {
    expect(findTable(name)?.minBetCents).toBe(BROKE_BELOW_CENTS);
  },
);
