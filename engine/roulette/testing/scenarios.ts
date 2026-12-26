import { readdirSync, readFileSync } from "node:fs";

import { parseScenario } from "./scenarioRunner.ts";
import type { Scenario } from "./scenarioRunner.ts";

const SCENARIO_DIR = new URL(
  "../../../docs/scenarios/roulette/",
  import.meta.url,
);

export function loadScenarios(): ReadonlyArray<Scenario> {
  return readdirSync(SCENARIO_DIR)
    .filter((file) => file.endsWith(".json"))
    .toSorted()
    .map((file) => {
      const json: unknown = JSON.parse(
        readFileSync(new URL(file, SCENARIO_DIR), "utf8"),
      );
      return parseScenario(json, file.replace(/\.json$/, ""));
    });
}
