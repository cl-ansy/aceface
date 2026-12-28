import { parseScenario } from "@aceface/engine/blackjack/testing";

const SCENARIO_PATH = /^\/docs\/scenarios\/(.+)\.json$/;

/** Every scenario in docs/scenarios/, by the name of its file. */
export const SCENARIOS = Object.entries(
  import.meta.glob<string>("/docs/scenarios/*.json", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
).map(([path, json]) =>
  parseScenario(JSON.parse(json), SCENARIO_PATH.exec(path)?.[1] ?? path),
);
