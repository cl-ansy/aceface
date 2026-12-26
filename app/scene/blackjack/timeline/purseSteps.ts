import { CENTS_PER_CREDIT } from "@aceface/engine/blackjack";
import type {
  SeatNumber,
  PublicView,
  ClientEvent,
} from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { chipStack } from "@/scene/blackjack/pieces/chipStack";
import {
  boxChipLayout,
  cardLayout,
  chipIndex,
  chipSeat,
  isChipKey,
  isPurseKey,
  tableLayout,
} from "@/scene/blackjack/pieces/layout";
import type { ChipKey, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget } from "@/scene/common/timeline/moves";
import { nextPurses } from "@/scene/blackjack/pieces/purse";
import type { Purse, PurseFlow } from "@/scene/blackjack/pieces/purse";
import { chipDenomination } from "@/scene/common/meshes/chipModel";

/** What an event does with the chips it takes off the felt. */
type ChipSettlement = {
  /** The chips that go into the rack. The rest go back to the purse. */
  readonly lost: ReadonlySet<ChipKey>;
  /**
   * What the dealer puts beside the bet before it goes: a win's payout, or
   * change when a surrendered bet's chips don't split into the half it loses.
   */
  readonly paidCents: number;
};

const NOTHING_SETTLED: ChipSettlement = { lost: new Set(), paidCents: 0 };

/**
 * The chips of a surrendered bet worth the half it loses, largest first, or
 * null when they don't add up to it.
 */
function surrenderedChips(
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
  lostCents: number,
): ReadonlySet<ChipKey> | null {
  const lost = new Set<ChipKey>();
  let owedCents = lostCents;
  const largestFirst = chips.toSorted(
    ([keyA, a], [keyB, b]) =>
      chipDenomination(b.layer) - chipDenomination(a.layer) ||
      chipIndex(keyB) - chipIndex(keyA),
  );
  for (const [key, target] of largestFirst) {
    const cents = chipDenomination(target.layer) * CENTS_PER_CREDIT;
    if (cents <= owedCents) {
      lost.add(key);
      owedCents -= cents;
    }
  }
  return owedCents === 0 ? lost : null;
}

function chipSettlement(
  event: ClientEvent,
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
): ChipSettlement {
  const every = new Set(chips.map(([key]) => key));
  switch (event.type) {
    case "handSettled":
      switch (event.result) {
        case "lose":
        case "bust":
          return { lost: every, paidCents: 0 };
        case "surrender": {
          const lost = surrenderedChips(chips, -event.netCents);
          return lost === null
            ? { lost: every, paidCents: event.creditCents }
            : { lost, paidCents: 0 };
        }
        default:
          return { lost: new Set(), paidCents: Math.max(event.netCents, 0) };
      }
    case "insuranceSettled":
      return event.netCents < 0
        ? { lost: every, paidCents: 0 }
        : { lost: new Set(), paidCents: event.netCents };
    default:
      return NOTHING_SETTLED;
  }
}

/** What an event does to the chips in the boxes. */
export type BoxChipChanges = {
  readonly entering: ReadonlyArray<readonly [ChipKey, PieceTarget]>;
  readonly leaving: ReadonlyArray<readonly [ChipKey, PieceTarget]>;
  readonly lost: ReadonlySet<ChipKey>;
  /** The leaving bet's bottom chip, when the dealer pays chips beside it. */
  readonly paidBeside: readonly [ChipKey, PieceTarget] | undefined;
  readonly paidCents: number;
};

/** A box chip whose key passes to a chip of another value, as when a bet changes. */
export function isSwappedChip(
  key: PieceKey,
  resting: PieceTarget,
  target: PieceTarget,
): boolean {
  return isChipKey(key) && !isPurseKey(key) && resting.layer !== target.layer;
}

export function boxChipChanges(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): BoxChipChanges {
  const entering: Array<readonly [ChipKey, PieceTarget]> = [];
  for (const [key, target] of next) {
    const resting = current.get(key);
    if (
      isChipKey(key) &&
      !isPurseKey(key) &&
      (resting === undefined || isSwappedChip(key, resting, target))
    ) {
      entering.push([key, target]);
    }
  }
  const leaving: Array<readonly [ChipKey, PieceTarget]> = [];
  for (const [key, target] of current) {
    const after = next.get(key);
    if (
      isChipKey(key) &&
      !isPurseKey(key) &&
      (after === undefined || isSwappedChip(key, target, after))
    ) {
      leaving.push([key, target]);
    }
  }
  const { lost, paidCents } = chipSettlement(event, leaving);
  const bet = leaving.find(([key]) => chipIndex(key) === 0);
  return {
    entering,
    leaving,
    lost,
    paidBeside: paidCents > 0 ? bet : undefined,
    paidCents,
  };
}

/**
 * The chips each seat's purse pays into its boxes in an event, and the
 * chips it gets back: its bets' chips that aren't lost, and any payout.
 */
export function purseFlows({
  entering,
  leaving,
  lost,
  paidBeside,
  paidCents,
}: BoxChipChanges): ReadonlyMap<SeatNumber, PurseFlow> {
  const flows = new Map<
    SeatNumber,
    { out: Array<ChipDenomination>; back: Array<ChipDenomination> }
  >();
  const flowOf = (key: ChipKey) => {
    const seat = chipSeat(key);
    const flow = flows.get(seat) ?? { out: [], back: [] };
    flows.set(seat, flow);
    return flow;
  };
  for (const [key, target] of entering) {
    flowOf(key).out.push(chipDenomination(target.layer));
  }
  for (const [key, target] of leaving) {
    if (!lost.has(key)) {
      flowOf(key).back.push(chipDenomination(target.layer));
    }
  }
  if (paidBeside !== undefined) {
    flowOf(paidBeside[0]).back.push(...chipStack(paidCents));
  }
  return flows;
}

/**
 * Events that change no bet, purse or settlement. An event that isn't here is
 * only slower. Comparing the views instead would miss insurance chips: an
 * answer emits no event, so both views can have chips not laid out yet.
 */
const MOVES_NO_CHIPS: ReadonlySet<ClientEvent["type"]> = new Set([
  "cardDealt",
  "dealerPeeked",
  "holeCardRevealed",
]);

/**
 * The purses after an event, and where everything rests then: each purse
 * pays for the chips its boxes take, gets back the chips that come home,
 * and colours up once the round has ended. `boxChips` is null for an event
 * that moves no chips.
 */
export function layoutAfter(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  view: PublicView,
  purses: ReadonlyMap<SeatNumber, Purse>,
): {
  readonly layout: ReadonlyMap<PieceKey, PieceTarget>;
  readonly purses: ReadonlyMap<SeatNumber, Purse>;
  readonly boxChips: BoxChipChanges | null;
} {
  if (MOVES_NO_CHIPS.has(event.type)) {
    const chips = [...current].filter(([key]) => isChipKey(key));
    return {
      layout: new Map([...cardLayout(view), ...chips]),
      purses,
      boxChips: null,
    };
  }
  const boxChips = boxChipChanges(event, current, boxChipLayout(view));
  const after = nextPurses(purses, purseFlows(boxChips), view, event);
  return { layout: tableLayout(view, after), purses: after, boxChips };
}
