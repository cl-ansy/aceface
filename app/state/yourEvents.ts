import type {
  ClientEvent,
  PlayerAction,
  SeatNumber,
  ServerMessage,
} from "@aceface/engine/blackjack";

/** The seat an event is about, or null for one about the whole table. */
function seatOf(event: ClientEvent): SeatNumber | null {
  if (event.type === "cardDealt") {
    return event.to === "dealer" ? null : event.to.seat;
  }
  return "seat" in event ? event.seat : null;
}

/**
 * The seq of the last event your controls wait to see land: one about a seat
 * of yours, or about the whole table, such as bets locking or the dealer's
 * cards. Another seat's own events never hold them up, and with no seat of
 * yours at the table nothing does. Events land in order, so once this one has,
 * all you wait for has.
 */
export function lastAwaitedSeq(
  events: ReadonlyArray<ClientEvent>,
  yourSeats: ReadonlyArray<SeatNumber>,
): number | null {
  if (yourSeats.length === 0) {
    return null;
  }
  const last = events.findLast((event) => {
    const seat = seatOf(event);
    return seat === null || yourSeats.includes(seat);
  });
  return last?.seq ?? null;
}

/** What each action does first, by the event that shows the table took it. */
const ANSWERS: Readonly<
  Record<
    Exclude<PlayerAction["type"], "insurance" | "evenMoney">,
    ClientEvent["type"]
  >
> = {
  bet: "betPlaced",
  withdrawBet: "betWithdrawn",
  sitOut: "satOut",
  leave: "seatLeft",
  hit: "cardDealt",
  stand: "handStood",
  double: "handDoubled",
  split: "handSplit",
  surrender: "handSurrendered",
};

/** What you've sent the table and are waiting to hear about. */
export type SentMessage =
  | { readonly kind: "sit" }
  | {
      readonly kind: "act";
      readonly seat: SeatNumber;
      readonly action: PlayerAction;
    };

/**
 * Whether a message settles what you sent. A refusal does, as you only ever
 * have one thing out, and so does a snapshot, since what you sent over a link
 * that dropped shows in it or never arrived. An update does when the first
 * thing it does at your seat is what you asked: another player's action can
 * start your turn, and a timer can stand your hand and deal to your next one.
 */
export function isAnswered(sent: SentMessage, message: ServerMessage): boolean {
  if (message.kind !== "update") {
    return true;
  }
  const { view, events } = message;
  if (sent.kind === "sit") {
    return view.you !== null;
  }
  const { seat, action } = sent;
  if (action.type === "insurance" || action.type === "evenMoney") {
    // An answer emits no event of its own.
    const you = view.you?.seats.find((each) => each.seat === seat);
    return !you?.actions.includes(action.type);
  }
  const first = events.find((event) => seatOf(event) === seat);
  return first?.type === ANSWERS[action.type];
}
