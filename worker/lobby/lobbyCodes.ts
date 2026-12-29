import { createRandomInt } from "@aceface/engine";

import { CODE_LENGTH } from "../../apiContract.ts";

/** Without 0, O, 1, I and L, which look alike. */
export const CODE_CHARACTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const LOBBY_CODE = new RegExp(`^[${CODE_CHARACTERS}]{${CODE_LENGTH}}$`);

const randomInt = createRandomInt((array) => crypto.getRandomValues(array));

export function randomCode(): string {
  return Array.from({ length: CODE_LENGTH }, () =>
    CODE_CHARACTERS.charAt(randomInt(CODE_CHARACTERS.length)),
  ).join("");
}

/** The lobby's code as it's stored, whatever case it was typed in, or null when it can't be one. */
export function parseLobbyCode(text: string): string | null {
  const code = text.toUpperCase();
  return LOBBY_CODE.test(code) ? code : null;
}
