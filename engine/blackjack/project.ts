import type { Draft } from "./draft.ts";
import { isAce, isTenValue, isTwoCardTwentyOne } from "./hand.ts";
import { INSURANCE_SHARE_OF_BET, SEAT_NUMBERS } from "./rules.ts";
import type { SeatNumber, TableRules } from "./rules.ts";
import { HOLE_CARD_INDEX } from "./state.ts";
import type { InsuranceOffer, RoundSummary } from "./state.ts";
import type { ClientEvent, DeadlineView, TableView } from "./view.ts";

/** What every viewer of the table sees: a view without the viewer's own actions. */
export type PublicView = Omit<TableView, "you">;

export function publicView(view: TableView): PublicView {
  const { you: _you, ...rest } = view;
  return rest;
}

/** The rules, the last round and the deadline are only ever replaced, never written to. */
type DraftView = Omit<Draft<PublicView>, "rules" | "lastRound" | "deadline"> & {
  readonly rules: TableRules;
  lastRound: RoundSummary | null;
  deadline: DeadlineView | null;
};

type DraftRoundView = NonNullable<DraftView["round"]>;
type DraftHandView = DraftRoundView["hands"][number];

function draftOf(view: PublicView): DraftView {
  const { seats, round, shoe } = view;
  return {
    ...view,
    seats: Object.fromEntries(
      Object.entries(seats).map(([seat, seatView]) => [seat, { ...seatView }]),
    ),
    round: round && {
      ...round,
      dealer: [...round.dealer],
      hands: round.hands.map((hand) => ({
        ...hand,
        cards: [...hand.cards],
        settlement: hand.settlement && { ...hand.settlement },
      })),
      insurance: round.insurance.map((offer) => ({ ...offer })),
      departedSeats: [...round.departedSeats],
    },
    shoe: { ...shoe },
  };
}

function roundOf(view: DraftView): DraftRoundView {
  if (view.round === null) {
    throw new Error("An event for a round arrived with no round open");
  }
  return view.round;
}

function handOf(view: DraftView, id: number): DraftHandView {
  const hand = roundOf(view).hands.find((candidate) => candidate.id === id);
  if (hand === undefined) {
    throw new Error(`No hand ${id} in the round`);
  }
  return hand;
}

/** A balance of null means the seat's player has left, so the seat isn't theirs. */
function setBalance(
  view: DraftView,
  seat: SeatNumber,
  balanceCents: number | null,
): void {
  const seatView = view.seats[seat];
  if (balanceCents !== null && seatView) {
    seatView.balanceCents = balanceCents;
  }
}

function isActing(hand: DraftHandView): boolean {
  return hand.status === "acting";
}

/**
 * The reducer moves straight on to the next hand in play order once one
 * finishes, and to the dealer once none is left.
 */
function startNextHand(view: DraftView): void {
  const round = roundOf(view);
  if (view.phase !== "playing" || round.hands.some(isActing)) {
    return;
  }
  const next = round.hands.find((hand) => hand.status === "waiting");
  if (next === undefined) {
    view.phase = "dealerPlay";
  } else {
    next.status = "acting";
  }
}

/** The deal ends with the hole card: naturals stand, then the upcard picks what's next. */
function finishDeal(view: DraftView): void {
  const round = roundOf(view);
  for (const hand of round.hands) {
    if (isTwoCardTwentyOne(hand.cards)) {
      hand.status = "natural";
    }
  }
  const upcard = round.dealer[0];
  if (upcard === undefined || upcard === "hidden") {
    throw new Error("The dealer has no upcard");
  }
  // An ace offers insurance and a ten peeks, each with its own event to follow.
  if (!isAce(upcard) && !isTenValue(upcard)) {
    view.phase = "playing";
    startNextHand(view);
  }
}

function lockBets(view: DraftView): void {
  view.deadline = null;
  view.lastRound = null;
  view.lastRoundEndedAt = null;
  const hands: Array<DraftHandView> = [];
  for (const seat of SEAT_NUMBERS) {
    const seatView = view.seats[seat];
    if (!seatView) {
      continue;
    }
    if (seatView.betCents !== null) {
      hands.push({
        id: hands.length,
        seat,
        cards: [],
        betCents: seatView.betCents,
        fromSplit: false,
        doubled: false,
        status: "waiting",
        settlement: null,
      });
    }
    seatView.betCents = null;
    seatView.satOut = false;
  }
  if (hands.length === 0) {
    view.phase = "waiting";
    return;
  }
  view.round = {
    dealer: [],
    holeCardRevealed: false,
    hands,
    insurance: [],
    departedSeats: [],
    opensAt: null,
  };
  view.phase = "dealing";
}

function offerInsurance(
  view: DraftView,
  offers: Extract<ClientEvent, { type: "insuranceOffered" }>["offers"],
): void {
  const round = roundOf(view);
  round.insurance = offers.map(({ seat, kind }): InsuranceOffer => {
    if (kind === "evenMoney") {
      return { seat, kind, answer: "pending" };
    }
    const hand = round.hands.find((candidate) => candidate.seat === seat);
    if (hand === undefined) {
      throw new Error(`Seat ${seat} was offered insurance with no hand`);
    }
    return {
      seat,
      kind,
      amountCents: hand.betCents * INSURANCE_SHARE_OF_BET,
      answer: "pending",
      settled: false,
    };
  });
  view.phase = "insurance";
}

/** Answers emit nothing, so they show when the window closes. */
function closeInsurance(
  view: DraftView,
  taken: Extract<ClientEvent, { type: "insuranceClosed" }>["taken"],
): void {
  view.deadline = null;
  const round = roundOf(view);
  round.insurance = round.insurance.map((offer) => {
    const isTaken =
      offer.kind === "insurance"
        ? taken.some(({ seat }) => seat === offer.seat)
        : round.hands.some(
            (hand) => hand.seat === offer.seat && hand.status === "evenMoney",
          );
    return { ...offer, answer: isTaken ? "taken" : "declined" };
  });
  for (const { seat, balanceCents } of taken) {
    setBalance(view, seat, balanceCents);
  }
}

function leaveSeat(view: DraftView, seat: SeatNumber): void {
  delete view.seats[seat];
  const { round } = view;
  if (round !== null) {
    if (round.hands.some((hand) => hand.seat === seat)) {
      round.departedSeats.push(seat);
    }
    return;
  }
  if (view.phase === "betting" && Object.keys(view.seats).length === 0) {
    view.deadline = null;
    view.phase = "waiting";
  }
}

function split(
  view: DraftView,
  event: Extract<ClientEvent, { type: "handSplit" }>,
): void {
  view.deadline = null;
  const round = roundOf(view);
  const hand = handOf(view, event.hand);
  const [first, second] = hand.cards;
  if (first === undefined || second === undefined) {
    throw new Error(`Hand ${hand.id} split without two cards`);
  }
  hand.cards = [first];
  hand.fromSplit = true;
  const newHand: DraftHandView = {
    id: event.newHand,
    seat: event.seat,
    cards: [second],
    betCents: event.betCents,
    fromSplit: true,
    doubled: false,
    status: "waiting",
    settlement: null,
  };
  round.hands.splice(round.hands.indexOf(hand) + 1, 0, newHand);
  setBalance(view, event.seat, event.balanceCents);
}

function dealCard(
  view: DraftView,
  event: Extract<ClientEvent, { type: "cardDealt" }>,
): void {
  view.deadline = null;
  view.shoe.remaining -= 1;
  const round = roundOf(view);
  if (event.to === "dealer") {
    round.dealer.push(event.card);
    if (view.phase === "dealing" && round.dealer.length > HOLE_CARD_INDEX) {
      finishDeal(view);
    }
    return;
  }
  const hand = handOf(view, event.to.hand);
  if (event.card === "hidden") {
    throw new Error("A player's card arrived hidden");
  }
  hand.cards.push(event.card);
  if (view.phase === "playing" && hand.status === "waiting") {
    hand.status = "acting";
  }
}

function finishHand(
  view: DraftView,
  id: number,
  status: "stood" | "busted" | "surrendered",
): void {
  view.deadline = null;
  handOf(view, id).status = status;
  startNextHand(view);
}

function revealHoleCard(
  view: DraftView,
  card: Extract<ClientEvent, { type: "holeCardRevealed" }>["card"],
): void {
  const round = roundOf(view);
  round.dealer[HOLE_CARD_INDEX] = card;
  round.holeCardRevealed = true;
  view.phase = "dealerPlay";
}

function apply(view: DraftView, event: ClientEvent): void {
  switch (event.type) {
    case "seatJoined":
      view.seats[event.seat] = {
        balanceCents: event.balanceCents,
        betCents: null,
        satOut: false,
      };
      return;
    case "seatLeft":
      leaveSeat(view, event.seat);
      return;
    case "seatReleased":
      delete view.seats[event.seat];
      return;
    case "seatCredited":
      setBalance(view, event.seat, event.balanceCents);
      return;
    case "betPlaced": {
      const seatView = view.seats[event.seat];
      if (seatView) {
        seatView.balanceCents = event.balanceCents;
        seatView.betCents = event.amountCents;
        seatView.satOut = false;
      }
      if (event.deadlineAt !== null) {
        view.phase = "betting";
        view.deadline = { timer: "betting", at: event.deadlineAt };
      }
      return;
    }
    case "betWithdrawn":
    case "satOut": {
      const seatView = view.seats[event.seat];
      if (seatView) {
        seatView.balanceCents = event.balanceCents;
        seatView.betCents = null;
        seatView.satOut = event.type === "satOut";
      }
      return;
    }
    case "betsLocked":
      lockBets(view);
      return;
    case "cardDealt":
      dealCard(view, event);
      return;
    case "holeCardRevealed":
      revealHoleCard(view, event.card);
      return;
    case "insuranceOffered":
      offerInsurance(view, event.offers);
      roundOf(view).opensAt = event.opensAt;
      view.deadline =
        event.deadlineAt === null
          ? null
          : { timer: "insurance", at: event.deadlineAt };
      return;
    case "insuranceClosed":
      closeInsurance(view, event.taken);
      return;
    case "dealerPeeked":
      if (!event.blackjack) {
        view.phase = "playing";
        startNextHand(view);
      }
      return;
    case "turnStarted":
      handOf(view, event.hand).status = "acting";
      roundOf(view).opensAt = event.opensAt;
      view.deadline = { timer: "turn", at: event.deadlineAt };
      return;
    case "handSplit":
      split(view, event);
      return;
    case "handDoubled": {
      view.deadline = null;
      const hand = handOf(view, event.hand);
      hand.betCents = event.betCents;
      hand.doubled = true;
      setBalance(view, event.seat, event.balanceCents);
      return;
    }
    case "handSurrendered":
      finishHand(view, event.hand, "surrendered");
      return;
    case "handStood":
      finishHand(view, event.hand, "stood");
      return;
    case "handBusted":
      finishHand(view, event.hand, "busted");
      return;
    case "handSettled": {
      const hand = handOf(view, event.hand);
      hand.settlement = { result: event.result, netCents: event.netCents };
      if (event.result === "evenMoney") {
        hand.status = "evenMoney";
      }
      setBalance(view, event.seat, event.balanceCents);
      return;
    }
    case "insuranceSettled":
      for (const offer of roundOf(view).insurance) {
        if (offer.kind === "insurance" && offer.seat === event.seat) {
          offer.settled = true;
        }
      }
      setBalance(view, event.seat, event.balanceCents);
      return;
    case "roundEnded":
      view.lastRound = event.summary;
      view.lastRoundEndedAt = event.endedAt;
      view.round = null;
      view.phase = "waiting";
      return;
    case "cutCardReached":
      view.shoe.cutCardReached = true;
      return;
    case "shuffleNeeded":
      // A hit from an empty shoe has no event of its own.
      view.deadline = null;
      return;
    case "shoeShuffled":
      view.shoe.remaining = event.cardCount;
      if (view.round === null) {
        view.shoe.cutCardReached = false;
      }
      return;
    default:
      event satisfies never;
  }
}

/** The public view one event leads to, as every client rebuilds it from the events it's sent. */
export function applyClientEvent(
  view: PublicView,
  event: ClientEvent,
): PublicView {
  const next = draftOf(view);
  apply(next, event);
  next.seq = event.seq;
  return next;
}
