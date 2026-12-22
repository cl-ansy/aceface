import { blackjack, createTableRules } from "@aceface/engine/blackjack";

const TABLES = new Map([
  ["main", { game: blackjack, rules: createTableRules() }],
]);

/** The one place that says which tables exist and what each one plays. */
export function findTable(name: string) {
  return TABLES.get(name) ?? null;
}
