import type {
  ClientEvent,
  PlayerAction,
  PlayMove,
  SeatNumber,
  TableView,
} from "@aceface/engine/blackjack";

/** The play an event shows the seat made, or null when it shows none. */
function playShown(event: ClientEvent, seat: SeatNumber): PlayMove | null {
  switch (event.type) {
    case "cardDealt":
      return event.to !== "dealer" && event.to.seat === seat ? "hit" : null;
    case "handStood":
      return event.seat === seat ? "stand" : null;
    case "handDoubled":
      return event.seat === seat ? "double" : null;
    case "handSplit":
      return event.seat === seat ? "split" : null;
    case "handSurrendered":
      return event.seat === seat ? "surrender" : null;
    default:
      return null;
  }
}

/** Whether the seat took its insurance or even money. A dealer blackjack ends the round in the same update. */
function tookOffer({ round, lastRound }: TableView, seat: SeatNumber): boolean {
  const offer = round?.insurance.find((each) => each.seat === seat);
  if (offer !== undefined) {
    return offer.answer === "taken";
  }
  return (
    lastRound !== null &&
    (lastRound.insurance.some((each) => each.seat === seat) ||
      lastRound.hands.some(
        (hand) => hand.seat === seat && hand.result === "evenMoney",
      ))
  );
}

/**
 * Whether an update shows the table took the seat's action, or null while the
 * seat still has that decision to make. A double and a split deal cards too,
 * so the seat's first event is the one that tells.
 */
export function wasAccepted(
  action: PlayerAction,
  seat: SeatNumber,
  view: TableView,
  events: ReadonlyArray<ClientEvent>,
): boolean | null {
  if (action.type === "insurance" || action.type === "evenMoney") {
    const you = view.you?.seats.find((each) => each.seat === seat);
    return you?.actions.includes(action.type)
      ? null
      : tookOffer(view, seat) === action.take;
  }
  for (const event of events) {
    const play = playShown(event, seat);
    if (play !== null) {
      return play === action.type;
    }
  }
  return null;
}
