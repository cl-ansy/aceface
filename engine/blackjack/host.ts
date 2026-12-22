import type { TableEvent } from "./events.ts";
import type { TableIntent } from "./intents.ts";
import { reduce } from "./reducer.ts";
import type { ReduceResult } from "./reducer.ts";
import type { Hand, TableState } from "./state.ts";

export type Shuffle = (cards: Hand) => Hand;

type Settled = {
  readonly state: TableState;
  readonly events: ReadonlyArray<TableEvent>;
};

/** Answers every shuffle the table is waiting on, as a new table is before anyone can join. */
export function answerShuffles(
  start: TableState,
  now: number,
  shuffle: Shuffle,
): Settled {
  let state = start;
  const events: Array<TableEvent> = [];
  while (state.pendingShuffle !== null) {
    const result = reduce(
      state,
      { type: "shuffle", order: shuffle(state.pendingShuffle) },
      now,
    );
    if (result.kind === "rejected") {
      throw new Error(`The host's shuffle was refused: ${result.reason}`);
    }
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

/**
 * Runs an intent and answers the shuffles it leads to, so the state it returns is never waiting on the host.
 * A stale timer returns the same state object: compare that, not the events, since an insurance answer can emit none.
 */
export function applyIntent(
  state: TableState,
  intent: TableIntent,
  now: number,
  shuffle: Shuffle,
): ReduceResult {
  const result = reduce(state, intent, now);
  if (result.kind === "rejected") {
    return result;
  }
  const settled = answerShuffles(result.state, now, shuffle);
  return {
    kind: "applied",
    state: settled.state,
    events: [...result.events, ...settled.events],
  };
}
