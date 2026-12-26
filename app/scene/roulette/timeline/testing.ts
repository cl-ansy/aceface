import {
  createTableRules,
  POCKETS,
  redactEvent,
  roulette,
  viewFor,
} from "@aceface/engine/roulette";
import type {
  PlayerAction,
  Pocket,
  SeatNumber,
  TableView,
  ClientEvent,
} from "@aceface/engine/roulette";

const BALANCE_CENTS = 100_000;

export type RouletteMessage =
  | { readonly kind: "snapshot"; readonly view: TableView }
  | {
      readonly kind: "update";
      readonly view: TableView;
      readonly events: ReadonlyArray<ClientEvent>;
    };

/**
 * A roulette table that turns intents into the messages a connection sends,
 * viewed from the first seat. For tests.
 */
export function messageTable(seats: ReadonlyArray<SeatNumber>) {
  let pocket: Pocket = "0";
  const randomInt = () => POCKETS.indexOf(pocket);
  let state = roulette.openTable(createTableRules(), 0, randomInt);
  const viewer = seats.slice(0, 1);

  function run(
    intent: Parameters<typeof roulette.applyIntent>[1],
  ): RouletteMessage {
    const result = roulette.applyIntent(state, intent, 0, randomInt);
    if (result.kind === "rejected") {
      throw new Error(`${intent.type} refused: ${result.reason}`);
    }
    state = result.state;
    return {
      kind: "update",
      view: viewFor(state, viewer),
      events: result.events.map(redactEvent),
    };
  }

  for (const seat of seats) {
    run({ type: "join", seat, balanceCents: BALANCE_CENTS });
  }

  return {
    snapshot: (): RouletteMessage => ({
      kind: "snapshot",
      view: viewFor(state, viewer),
    }),
    act: (seat: SeatNumber, action: PlayerAction) => run({ ...action, seat }),
    /** Has everyone say they're ready, the last of which spins to `to`. */
    spin(to: Pocket): ReadonlyArray<RouletteMessage> {
      pocket = to;
      return seats.map((seat) => run({ type: "ready", seat }));
    },
    /** Runs out the open window, or the wait for a first bet. */
    expire(): RouletteMessage {
      const deadlineId = state.nextDeadline?.id;
      if (deadlineId === undefined) {
        throw new Error("No timer is open");
      }
      return run({ type: "timerExpired", deadlineId });
    },
  };
}
