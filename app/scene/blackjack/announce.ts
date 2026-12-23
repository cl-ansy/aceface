import { isTwoCardTwentyOne, HIDDEN_CARD } from "@aceface/engine/blackjack";
import type {
  PublicView,
  SeatNumber,
  HandResult,
  ClientCard,
  ClientEvent,
} from "@aceface/engine/blackjack";
import type { CardName, Rank, Suit } from "@aceface/engine";

import { formatCredits } from "@/lib/currency";
import { totalLabel } from "@/scene/blackjack/cardText";
import type { LandedEvent } from "@/scene/blackjack/timeline/timeline";

const RANK_WORDS: Readonly<Record<Rank, string>> = {
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  T: "ten",
  J: "jack",
  Q: "queen",
  K: "king",
  A: "ace",
};

const SUIT_WORDS: Readonly<Record<Suit, string>> = {
  H: "hearts",
  S: "spades",
  C: "clubs",
  D: "diamonds",
};

function isRank(text: string): text is Rank {
  return text in RANK_WORDS;
}

function isSuit(text: string): text is Suit {
  return text in SUIT_WORDS;
}

/** "ten of spades" for ST. */
export function spokenCard(card: CardName): string {
  const suit = card.slice(0, 1);
  const rank = card.slice(1);
  if (!isSuit(suit) || !isRank(rank)) {
    throw new Error(`${card} isn't a card name`);
  }
  return `${RANK_WORDS[rank]} of ${SUIT_WORDS[suit]}`;
}

/** "15.", "Soft 17.", "Bust." or "Blackjack." */
function spokenTotal(
  cards: ReadonlyArray<ClientCard>,
  isNatural: boolean,
): string {
  const label = totalLabel(cards, isNatural);
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}.`;
}

function dealerTotal(view: PublicView): string {
  const dealer = view.round?.dealer ?? [];
  const faceUp = dealer.filter(
    (card): card is CardName => card !== HIDDEN_CARD,
  );
  return spokenTotal(dealer, isTwoCardTwentyOne(faceUp));
}

function settledLine(result: HandResult, netCents: number): string {
  const won = formatCredits(netCents);
  const lost = formatCredits(-netCents);
  switch (result) {
    case "blackjack":
      return `Blackjack. You win ${won}.`;
    case "evenMoney":
      return `Even money. You win ${won}.`;
    case "win":
      return `You win ${won}.`;
    case "push":
      return "Push. Your bet comes back.";
    case "surrender":
      return `You surrender. You lose ${lost}.`;
    case "lose":
    case "bust":
      return `You lose ${lost}.`;
  }
}

function dealtLine(
  event: Extract<ClientEvent, { type: "cardDealt" }>,
  view: PublicView,
  seat: SeatNumber,
): string | null {
  if (event.card === HIDDEN_CARD) {
    return null;
  }
  const card = spokenCard(event.card);
  if (event.to === "dealer") {
    return view.round?.holeCardRevealed
      ? `The dealer draws the ${card}. ${dealerTotal(view)}`
      : `The dealer shows the ${card}.`;
  }
  const { hand: handId } = event.to;
  const hand = view.round?.hands.find(({ id }) => id === handId);
  if (event.to.seat !== seat || hand === undefined) {
    return null;
  }
  const isNatural = !hand.fromSplit && isTwoCardTwentyOne(hand.cards);
  return `You're dealt the ${card}. ${spokenTotal(hand.cards, isNatural)}`;
}

function turnLine(view: PublicView, seat: SeatNumber, handId: number): string {
  const yours = (view.round?.hands ?? []).filter((hand) => hand.seat === seat);
  if (yours.length < 2) {
    return "Your turn.";
  }
  const place = yours.findIndex(({ id }) => id === handId) + 1;
  return `Your turn on hand ${place}.`;
}

/** What a screen reader says when an event lands, for the player at `seat`. Other seats' events say nothing. */
export function announce(
  event: ClientEvent,
  viewAfter: PublicView,
  seat: SeatNumber,
): string | null {
  switch (event.type) {
    case "cardDealt":
      return dealtLine(event, viewAfter, seat);
    case "dealerPeeked":
      return event.blackjack ? null : "The dealer doesn't have blackjack.";
    case "holeCardRevealed":
      return `The dealer turns over the ${spokenCard(event.card)}. ${dealerTotal(viewAfter)}`;
    case "shoeShuffled":
      return "New shoe.";
    case "turnStarted":
      return event.seat === seat ? turnLine(viewAfter, seat, event.hand) : null;
    case "insuranceOffered": {
      const offer = event.offers.find((each) => each.seat === seat);
      if (offer === undefined) {
        return null;
      }
      return offer.kind === "evenMoney"
        ? "Even money is offered."
        : "Insurance is offered.";
    }
    case "handSettled":
      return event.seat === seat
        ? settledLine(event.result, event.netCents)
        : null;
    case "seatCredited":
      return event.seat === seat
        ? `You're credited ${formatCredits(event.amountCents)}.`
        : null;
    case "insuranceSettled":
      if (event.seat !== seat) {
        return null;
      }
      return event.netCents > 0
        ? `Insurance pays ${formatCredits(event.netCents)}.`
        : `Insurance loses ${formatCredits(-event.netCents)}.`;
    default:
      return null;
  }
}

/** Everything that landed together, as one message, or null if none of it speaks. `seatAt` gives your seat as of an event. */
export function announcement(
  landed: ReadonlyArray<LandedEvent>,
  seatAt: (seq: number) => SeatNumber | null,
): string | null {
  const lines = landed.flatMap(({ event, view }) => {
    const seat = seatAt(event.seq);
    const line = seat === null ? null : announce(event, view, seat);
    return line === null ? [] : [line];
  });
  return lines.length === 0 ? null : lines.join(" ");
}
