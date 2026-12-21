import { describe, expect, test } from "vitest";

import { RELATIVE_ENGINE_IMPORT } from "./oxlint.config.ts";

const relativeEngineImport = new RegExp(RELATIVE_ENGINE_IMPORT.regex);

describe("RELATIVE_ENGINE_IMPORT", () => {
  test.each([
    "../engine/cards.ts",
    "../../engine/blackjack/state.ts",
    "../engine",
  ])("refuses %s", (source) => {
    expect(relativeEngineImport.test(source)).toBe(true);
  });

  test.each([
    "@aceface/engine",
    "@aceface/engine/blackjack",
    "./engine",
    "./engine.ts",
    "../audio/engine",
    "../engineRoom",
  ])("allows %s", (source) => {
    expect(relativeEngineImport.test(source)).toBe(false);
  });
});
