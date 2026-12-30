import { SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber } from "./rules.ts";
import { hasBets, withPastPocket } from "./state.ts";
import type { ClientEvent, SeatView, TableView } from "./view.ts";

/** What every viewer of the table sees: a view without the viewer's own part. */
export type PublicView = Omit<TableView, "you">;

type Seats = PublicView["seats"];

export function publicView(view: TableView): PublicView {
  const { you: _you, ...rest } = view;
  return rest;
}

function withoutSeat(seats: Seats, seat: SeatNumber): Seats {
  const { [seat]: _left, ...rest } = seats;
  return rest;
}

function withSeat(
  seats: Seats,
  seat: SeatNumber,
  changes: Partial<SeatView>,
): Seats {
  const seatView = seats[seat];
  if (seatView === undefined) {
    throw new Error(`An event for seat ${seat} arrived with nobody in it`);
  }
  return { ...seats, [seat]: { ...seatView, ...changes } };
}

function withNobodyReady(seats: Seats): Seats {
  return SEAT_NUMBERS.filter((seat) => seats[seat] !== undefined).reduce(
    (cleared, seat) => withSeat(cleared, seat, { isReady: false }),
    seats,
  );
}

function leaveSeat(view: PublicView, seat: SeatNumber): PublicView {
  const seats = withoutSeat(view.seats, seat);
  return Object.keys(seats).length === 0
    ? { ...view, seats, phase: "waiting", deadline: null }
    : { ...view, seats };
}

/** With no bets on the table there's no spin to follow, so the last one stays up. */
function lockBets(view: PublicView): PublicView {
  const locked: PublicView = {
    ...view,
    seats: withNobodyReady(view.seats),
    phase: "waiting",
    deadline: null,
  };
  const isSpinning = Object.values(view.seats).some(({ bets }) =>
    hasBets(bets),
  );
  return isSpinning
    ? { ...locked, round: { pocket: null }, lastRound: null }
    : locked;
}

function apply(view: PublicView, event: ClientEvent): PublicView {
  const { seats } = view;
  switch (event.type) {
    case "seatJoined": {
      const { balanceCents } = event;
      return {
        ...view,
        seats: {
          ...seats,
          [event.seat]: { balanceCents, bets: {}, isReady: false },
        },
      };
    }
    case "seatLeft":
      return leaveSeat(view, event.seat);
    case "seatReleased":
      return { ...view, seats: withoutSeat(seats, event.seat) };
    case "seatCredited": {
      const { seat, balanceCents } = event;
      return { ...view, seats: withSeat(seats, seat, { balanceCents }) };
    }
    case "betsSet": {
      const { seat, bets, balanceCents, deadlineAt } = event;
      const next = {
        ...view,
        seats: withSeat(seats, seat, { bets, balanceCents, isReady: false }),
      };
      return deadlineAt === null
        ? next
        : {
            ...next,
            phase: "betting",
            deadline: { timer: "betting", at: deadlineAt },
          };
    }
    case "seatReady":
      return { ...view, seats: withSeat(seats, event.seat, { isReady: true }) };
    case "betsLocked":
      return lockBets(view);
    case "numberDrawn":
      return { ...view, round: { pocket: event.pocket } };
    case "betsSettled": {
      const { seat, balanceCents } = event;
      return {
        ...view,
        seats: withSeat(seats, seat, { bets: {}, balanceCents }),
      };
    }
    case "roundEnded":
      return {
        ...view,
        round: null,
        lastRound: event.summary,
        ballLandsAt: event.ballLandsAt,
        pastPockets: withPastPocket(view.pastPockets, event.summary.pocket),
      };
  }
}

/** The public view one event leads to, as every client rebuilds it from the events it's sent. */
export function applyClientEvent(
  view: PublicView,
  event: ClientEvent,
): PublicView {
  return { ...apply(view, event), seq: event.seq };
}
