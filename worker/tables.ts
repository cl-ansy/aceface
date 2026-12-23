import { blackjack, createTableRules } from "@aceface/engine/blackjack";

const TABLES = new Map([
  ["main", { game: blackjack, rules: createTableRules() }],
]);

export const TABLE_NAMES: ReadonlyArray<string> = [...TABLES.keys()];

/** The one place that says which tables exist and what each one plays. */
export function findTable(name: string) {
  return TABLES.get(name) ?? null;
}
