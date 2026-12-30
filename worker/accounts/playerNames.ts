import { createRandomInt } from "@aceface/engine";

import type { GameName } from "../../apiContract.ts";
import type { Queryable } from "../postgres.ts";
import { isTableNameAllowed, tidyTableName } from "../table/tableNames.ts";

const GUEST_NUMBERS = 10_000;
const GUEST_NUMBER_DIGITS = 4;

const NOT_LETTER_OR_DIGIT = /[^a-z0-9]/g;
/** What a guest is called now, or was before guests had numbers, wherever it is in a name. */
const GUEST_WORD = /guest|anonymous/;
/** The game's own name, wherever it is in a player's or a lobby's. */
const GAME_NAME = /gambaly/;
/** Words that pass for staff, but not inside another word, such as "badminton". */
const STAFF_WORD = /\b(?:admin|dealer|support|moderator)\d*\b/;

/** In SQL, what others see a row of "user" as. */
const SHOWN_NAME = `coalesce("username", "name")`;

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

export function randomGuestName(): string {
  const number = String(randomInt(GUEST_NUMBERS));
  return `Guest ${number.padStart(GUEST_NUMBER_DIGITS, "0")}`;
}

/** The username as it's stored, so one name can't be taken twice in two cases. */
export function normalizeUsername(text: string): string {
  return tidyTableName(text).toLowerCase();
}

/** Whether strangers can be shown a normalized username, it names someone, and it can't pass for a guest's name or for staff. */
export function isUsernameAllowed(username: string): boolean {
  const stripped = username.replaceAll(NOT_LETTER_OR_DIGIT, "");
  return (
    isTableNameAllowed(username) &&
    stripped !== "" &&
    !GUEST_WORD.test(stripped) &&
    !GAME_NAME.test(stripped) &&
    // Stripped too, for "a-d-m-i-n".
    ![username, stripped].some((name) => STAFF_WORD.test(name))
  );
}

/** Whether strangers can be shown a lobby's tidied name, and it can't pass for one of ours. */
export function isLobbyNameAllowed(name: string): boolean {
  const stripped = name.toLowerCase().replaceAll(NOT_LETTER_OR_DIGIT, "");
  return isTableNameAllowed(name) && !GAME_NAME.test(stripped);
}

/** What others see each player as, by user id. */
export async function readNames(
  client: Queryable,
  userIds: ReadonlyArray<string>,
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await client.query<{ id: string; name: string }>(
    `SELECT "id", ${SHOWN_NAME} AS name FROM "user"
     WHERE "id" = ANY ($1::uuid[])`,
    [userIds],
  );
  return new Map(rows.map(({ id, name }) => [id, name]));
}

export type SeatedPlayer = {
  readonly name: string;
  /** Absent for a guest, and before a player's first round of the game. */
  readonly rounds?: number;
};

/** The same names, with how many rounds of a game each player with a saved account has played. */
export async function readSeatedPlayers(
  client: Queryable,
  userIds: ReadonlyArray<string>,
  game: GameName,
): Promise<ReadonlyMap<string, SeatedPlayer>> {
  const { rows } = await client.query<{
    id: string;
    name: string;
    rounds: number | null;
  }>(
    `SELECT "id", ${SHOWN_NAME} AS name, game_stats.rounds
     FROM "user"
     LEFT JOIN game_stats
       ON game_stats.user_id = "id" AND game_stats.game = $2
       AND "isAnonymous" IS NOT TRUE
     WHERE "id" = ANY ($1::uuid[])`,
    [userIds, game],
  );
  return new Map(
    rows.map(({ id, name, rounds }) => [
      id,
      rounds === null ? { name } : { name, rounds },
    ]),
  );
}
