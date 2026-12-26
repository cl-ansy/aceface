import type { RandomInt } from "../../shoe.ts";
import { deepFreeze } from "../../testing/values.ts";
import type { TableEvent } from "../events.ts";
import type { TableIntent } from "../intents.ts";
import { reduce } from "../reducer.ts";
import { createTableRules } from "../rules.ts";
import type { SeatNumber, TableRules } from "../rules.ts";
import { createTable } from "../state.ts";
import type { TableState } from "../state.ts";
import { POCKETS } from "../wheel.ts";
import type { Pocket } from "../wheel.ts";

export const START_BALANCE_CENTS = 100_000;

export type Step = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

type StepOptions = {
  readonly now?: number;
  readonly randomInt?: RandomInt;
};

/** A random source that has the ball land in this pocket. */
export function landingOn(pocket: Pocket): RandomInt {
  return () => POCKETS.indexOf(pocket);
}

function noDraw(): never {
  throw new Error("The table drew a number the test didn't expect");
}

/** Applies the intent and fails the test if the reducer refuses it, or if it spins with no `randomInt` given. */
export function applied(
  state: TableState,
  intent: TableIntent,
  { now = 0, randomInt = noDraw }: StepOptions = {},
): Step {
  const result = reduce(deepFreeze(state), intent, now, randomInt);
  if (result.kind === "rejected") {
    throw new Error(`${intent.type} refused: ${result.reason}`);
  }
  return result;
}

/** The state after each of these intents, none of which may spin. */
export function after(
  start: TableState,
  intents: ReadonlyArray<TableIntent>,
): TableState {
  return intents.reduce((state, intent) => applied(state, intent).state, start);
}

/** Lets the table's timer run out. */
export function timedOut(state: TableState, options: StepOptions = {}): Step {
  const { nextDeadline } = state;
  if (nextDeadline === null) {
    throw new Error("The table has no timer running");
  }
  return applied(
    state,
    { type: "timerExpired", deadlineId: nextDeadline.id },
    { now: nextDeadline.at, ...options },
  );
}

/** A table with the given seats joined. */
export function seatedTable(
  seats: ReadonlyArray<SeatNumber>,
  {
    rules = {},
    balanceCents = START_BALANCE_CENTS,
  }: {
    readonly rules?: Partial<TableRules>;
    /** What each player joins with. */
    readonly balanceCents?: number;
  } = {},
): TableState {
  return after(
    createTable(createTableRules(rules)),
    seats.map((seat) => ({ type: "join", seat, balanceCents })),
  );
}
