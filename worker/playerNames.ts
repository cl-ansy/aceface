import { createRandomInt } from "@aceface/engine";

import { isTableNameAllowed, tidyTableName } from "./tableNames.ts";

export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 16;

const GUEST_NUMBERS = 10_000;
const GUEST_NUMBER_DIGITS = 4;

const NOT_LETTER_OR_DIGIT = /[^a-z0-9]/g;
/** What a guest is called now, or was before guests had numbers, wherever it is in a name. */
const GUEST_WORD = /guest|anonymous/;
/** The game's own name, wherever it is in a player's. */
const GAME_NAME = /gambaly/;
/** Words that pass for staff, but not inside another word, such as "badminton". */
const STAFF_WORD = /\b(?:admin|dealer|support|moderator)\d*\b/;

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

/** What others see each player as, by user id. */
export async function readNames(
  db: D1Database,
  userIds: ReadonlyArray<string>,
): Promise<ReadonlyMap<string, string>> {
  const { results } = await db
    .prepare(
      `SELECT "id", coalesce("username", "name") AS name FROM "user"
       WHERE "id" IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(userIds))
    .all<{ id: string; name: string }>();
  return new Map(results.map(({ id, name }) => [id, name]));
}
