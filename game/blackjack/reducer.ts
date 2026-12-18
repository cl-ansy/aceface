import type { TableEvent } from "./events.ts";
import type { RejectReason, TableIntent } from "./intents.ts";
import type { TableState } from "./state.ts";

export type ReduceResult =
  | {
      readonly kind: "applied";
      readonly state: TableState;
      readonly events: ReadonlyArray<TableEvent>;
    }
  | { readonly kind: "rejected"; readonly reason: RejectReason };

export function reduce(
  _state: TableState,
  _intent: TableIntent,
  _now: number,
): ReduceResult {
  return { kind: "rejected", reason: "wrongPhase" };
}
