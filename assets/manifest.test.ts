import { expect, it } from "vitest";

import manifest from "../assets.json" with { type: "json" };

const NAME_HASH_LENGTH = 12;

it.each(Object.values(manifest))(
  "$file is named by its hash",
  ({ file, sha256 }) => {
    expect(file.split(".").at(-2)).toBe(sha256.slice(0, NAME_HASH_LENGTH));
  },
);
