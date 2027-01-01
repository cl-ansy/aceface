import { expect, it } from "vitest";

import { ASSETS } from "./manifest.ts";

const NAME_HASH_LENGTH = 12;

it.each(ASSETS)("$file is named by its hash", ({ file, sha256 }) => {
  expect(file.split(".").at(-2)).toBe(sha256.slice(0, NAME_HASH_LENGTH));
});
