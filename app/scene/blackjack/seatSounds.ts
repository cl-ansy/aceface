import type { HandResult, SeatNumber } from "@aceface/engine/blackjack";

import type { SoundName } from "@/audio/sounds";
import type { LandedEvent } from "@/scene/blackjack/timeline/timeline";

const DEALT_CARDS = 2;

const RESULT_SOUNDS: Readonly<Record<HandResult, SoundName>> = {
  blackjack: "result-blackjack",
  win: "result-win",
  evenMoney: "result-win",
  push: "result-push",
  lose: "result-lose",
  bust: "result-lose",
  surrender: "result-lose",
};

type SeatAt = (seq: number) => SeatNumber | null;

/** The sounds of your hands' results that landed together, each once. `seatAt` gives your seat as of an event. */
export function resultSounds(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: SeatAt,
): ReadonlySet<SoundName> {
  return new Set(
    landed.flatMap(({ event }) =>
      event.type === "handSettled" && event.seat === seatAt(event.seq)
        ? [RESULT_SOUNDS[event.result]]
        : [],
    ),
  );
}

/** Your hand whose turn has landed for the first time this round, or null. A turn starts again after each hit and for each split hand. */
export function firstTurnHand(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: SeatAt,
): number | null {
  for (const { event, view } of landed) {
    if (event.type !== "turnStarted" || event.seat !== seatAt(event.seq)) {
      continue;
    }
    const hand = view.round?.hands.find(({ id }) => id === event.hand);
    if (hand?.cards.length === DEALT_CARDS && !hand.fromSplit) {
      return hand.id;
    }
  }
  return null;
}
