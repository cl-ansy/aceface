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
} from "@aceface/engine/roulette";

import type { TableMessage } from "@/connection/roulette";
import { createSpinSounds } from "@/scene/roulette/timeline/spinSounds";

const BALANCE_CENTS = 100_000;

export const SILENT_SPIN = createSpinSounds({
  play: () => undefined,
  stop: () => undefined,
});

/**
 * A roulette table that turns intents into the messages a connection sends,
 * viewed from the first seat, or from none. For tests.
 */
export function messageTable(
  seats: ReadonlyArray<SeatNumber>,
  balanceCents = BALANCE_CENTS,
  { isWatching = false } = {},
) {
  let pocket: Pocket = "0";
  const randomInt = () => POCKETS.indexOf(pocket);
  let state = roulette.openTable(createTableRules(), 0, randomInt);
  let viewer = isWatching ? [] : seats.slice(0, 1);

  /** Your seat is gone from it once you've left. */
  const viewForYou = () =>
    viewFor(
      state,
      viewer.filter((seat) => state.seats[seat] !== undefined),
    );

  function run(
    intent: Parameters<typeof roulette.applyIntent>[1],
  ): TableMessage {
    const result = roulette.applyIntent(state, intent, 0, randomInt);
    if (result.kind === "rejected") {
      throw new Error(`${intent.type} refused: ${result.reason}`);
    }
    state = result.state;
    return {
      kind: "update",
      view: viewForYou(),
      events: result.events.map(redactEvent),
    };
  }

  for (const seat of seats) {
    run({ type: "join", seat, balanceCents });
  }

  return {
    snapshot: (): TableMessage => ({
      kind: "snapshot",
      view: viewForYou(),
    }),
    /** You sit down at a seat. */
    seatYou(seat: SeatNumber): TableMessage {
      viewer = [seat];
      return run({ type: "join", seat, balanceCents });
    },
    /** Someone else does. */
    seatOther: (seat: SeatNumber) => run({ type: "join", seat, balanceCents }),
    act: (seat: SeatNumber, action: PlayerAction) => run({ ...action, seat }),
    /** Has everyone say they're ready, the last of which spins to `to`. */
    spin(to: Pocket): ReadonlyArray<TableMessage> {
      pocket = to;
      return seats.map((seat) => run({ type: "ready", seat }));
    },
    /** Runs out the open window, or the wait for a first bet. */
    expire(): TableMessage {
      const deadlineId = state.nextDeadline?.id;
      if (deadlineId === undefined) {
        throw new Error("No timer is open");
      }
      return run({ type: "timerExpired", deadlineId });
    },
  };
}
