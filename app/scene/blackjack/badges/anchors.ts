import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { PublicView, SeatNumber } from "@aceface/engine/blackjack";

import { TABLE } from "@/lib/table";
import {
  CARD_FAN_X,
  BET_LOCAL_Z,
  purseFrame,
  inFrame,
  seatHands,
  dealerCards,
  firstCardX,
  seatFrame,
  handSpotX,
} from "@/scene/blackjack/pieces/layout";
import { DEFAULT_AZIMUTH, railAzimuth } from "@/scene/common/cameras/orbit";
import { CARD_LENGTH, CARD_WIDTH } from "@/scene/common/meshes/cards";
import { CHIP_DIAMETER } from "@/scene/common/meshes/chipModel";

/** A hand's badge or its amount tag, by the hand's id, an empty seat's Sit button, a taken seat's name, or the dealer's badge. */
type AnchorKey =
  | `hand:${number}`
  | `amount:${number}`
  | `sit:${number}`
  | `name:${number}`
  | "dealer";

export type Anchor = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

// A badge clears its cards' far end, toward the dealer, the dealer's too: on
// the new table the dealer's cards sit far enough toward the players that a
// badge past their near end leaves a phone's screen from the outer seats.
const BADGE_CLEARANCE = 0.4;
const BADGE_LOCAL_Z = -(CARD_LENGTH / 2 + BADGE_CLEARANCE);
const DEALER_BADGE_Z = TABLE.dealerRow.z + BADGE_LOCAL_Z;
const BADGE_Y = TABLE.feltY + 0.05;
/** Where the dealer's badge floats, past the far end of the dealer's cards. */
export const DEALER_BADGE_ANCHOR: Anchor = {
  x: TABLE.dealerRow.x,
  y: BADGE_Y,
  z: DEALER_BADGE_Z,
};
// An amount tag sits past the hand's bet on the player's side, so a hand
// reads from the dealer down: its badge, its cards, its chips, its amount.
const AMOUNT_CLEARANCE = 0.12;
const AMOUNT_LOCAL_Z = BET_LOCAL_Z + CHIP_DIAMETER / 2 + AMOUNT_CLEARANCE;

/** A name lies on the player's edge of the seat's purse. */
const NAME_LOCAL_Z = CHIP_DIAMETER / 2;

/**
 * The azimuth the camera opens on for `seat`: facing its box, or the centre
 * seat's view for a spectator. The box, not the cup holder, since the boxes
 * fan out less than the seats and an outer seat's hand would sit off to the
 * side.
 */
export function seatHomeAzimuth(seat: SeatNumber | null): number {
  return seat === null ? DEFAULT_AZIMUTH : railAzimuth(seatFrame(seat));
}

export function handAnchorKey(hand: number): AnchorKey {
  return `hand:${hand}`;
}

export function amountAnchorKey(hand: number): AnchorKey {
  return `amount:${hand}`;
}

export function sitAnchorKey(seat: SeatNumber): AnchorKey {
  return `sit:${seat}`;
}

export function nameAnchorKey(seat: SeatNumber): AnchorKey {
  return `name:${seat}`;
}

/** The middle of a seat's betting box. */
export function boxAnchor(seat: SeatNumber): Anchor {
  const { x, z } = seatFrame(seat);
  return { x, y: BADGE_Y, z };
}

/** The corners of the rectangle each seat's cards lie in, all its hands in one. */
export function cardAreas(
  view: PublicView,
): ReadonlyArray<ReadonlyArray<Anchor>> {
  const bySeat = Map.groupBy(seatHands(view), (hand) => hand.seat);
  return [...bySeat].map(([seat, hands]) => {
    const frame = seatFrame(seat);
    const starts = hands.map((_, handPlace) =>
      firstCardX(handSpotX(handPlace, hands.length), CARD_FAN_X),
    );
    const ends = hands.map(
      ({ cards }, handPlace) =>
        (starts[handPlace] ?? 0) + (cards.length - 1) * CARD_FAN_X,
    );
    const left = Math.min(...starts) - CARD_WIDTH / 2;
    const right = Math.max(...starts, ...ends) + CARD_WIDTH / 2;
    return [left, right].flatMap((localX) =>
      [-CARD_LENGTH / 2, CARD_LENGTH / 2].map((localZ) => {
        const { x, z } = inFrame(frame, localX, localZ);
        return { x, y: TABLE.feltY, z };
      }),
    );
  });
}

/**
 * Where each hand's badge floats, and the dealer's: on the hand's spot, past
 * its cards, with the hand's amount tag past its bet, so a split hand's badge
 * and tag move with it. Keys are hand ids, which stay the same from the round
 * to its summary. An empty seat's anchor is the middle of its box, or, while
 * a hand still lies there, that hand's amount tag, the nearest the players
 * if it was split. A taken seat's name goes on the near edge of its purse.
 */
export function handAnchors(view: PublicView): ReadonlyMap<AnchorKey, Anchor> {
  const anchors = new Map<AnchorKey, Anchor>();
  if (dealerCards(view).length > 0) {
    anchors.set("dealer", DEALER_BADGE_ANCHOR);
  }
  const bySeat = Map.groupBy(seatHands(view), (hand) => hand.seat);
  for (const [seat, hands] of bySeat) {
    const frame = seatFrame(seat);
    hands.forEach((hand, handPlace) => {
      const spotX = handSpotX(handPlace, hands.length);
      const badge = inFrame(frame, spotX, BADGE_LOCAL_Z);
      anchors.set(handAnchorKey(hand.id), {
        x: badge.x,
        y: BADGE_Y,
        z: badge.z,
      });
      const amount = inFrame(frame, spotX, AMOUNT_LOCAL_Z);
      anchors.set(amountAnchorKey(hand.id), {
        x: amount.x,
        y: BADGE_Y,
        z: amount.z,
      });
    });
  }
  for (const seat of SEAT_NUMBERS) {
    if (view.seats[seat] !== undefined) {
      const { x, z } = inFrame(purseFrame(seat), 0, NAME_LOCAL_Z);
      anchors.set(nameAnchorKey(seat), { x, y: BADGE_Y, z });
    } else {
      const [nearestTag] = (bySeat.get(seat) ?? [])
        .flatMap(({ id }) => anchors.get(amountAnchorKey(id)) ?? [])
        .toSorted((a, b) => b.z - a.z);
      anchors.set(sitAnchorKey(seat), nearestTag ?? boxAnchor(seat));
    }
  }
  return anchors;
}
