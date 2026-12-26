import { deepFreeze } from "../../testing/values.ts";
import type { TableEvent } from "../events.ts";
import type { TableIntent } from "../intents.ts";
import { reduce } from "../reducer.ts";
import { createTableRules } from "../rules.ts";
import type { SeatNumber, TableRules } from "../rules.ts";
import { createTable } from "../state.ts";
import type { Hand, TableState } from "../state.ts";
import { openTime, orderFromTop } from "./scenarioRunner.ts";

export const START_BALANCE_CENTS = 100_000;

export type Step = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

/**
 * Applies the intent and fails the test if the reducer refuses it. By
 * default it comes once the deal has landed.
 */
export function applied(
  state: TableState,
  intent: TableIntent,
  now = openTime(state),
): Step {
  const result = reduce(deepFreeze(state), intent, now);
  if (result.kind === "rejected") {
    throw new Error(`${intent.type} refused: ${result.reason}`);
  }
  return result;
}

/** A shuffled table with the given seats joined, `shoeTop` dealt first. */
export function seatedTable(
  seats: ReadonlyArray<SeatNumber>,
  {
    rules = {},
    shoeTop = [],
    balanceCents = START_BALANCE_CENTS,
  }: {
    rules?: Partial<TableRules>;
    shoeTop?: Hand;
    /** What each player joins with. */
    balanceCents?: number;
  } = {},
): TableState {
  let state = createTable(createTableRules(rules));
  if (state.pendingShuffle === null) {
    throw new Error("A new table asks for a shuffle");
  }
  state = applied(state, {
    type: "shuffle",
    order: orderFromTop(shoeTop, state.pendingShuffle),
  }).state;
  for (const seat of seats) {
    state = applied(state, {
      type: "join",
      seat,
      balanceCents,
    }).state;
  }
  return state;
}

export function eventTypes(events: ReadonlyArray<TableEvent>): Array<string> {
  return events.map((event) => event.type);
}
