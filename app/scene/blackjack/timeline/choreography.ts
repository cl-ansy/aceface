import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { SeatNumber, ClientEvent } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import {
  CHIP_THICKNESS,
  chipDenomination,
  chipLayerIndex,
  chipStack,
  RACK_PLACES,
} from "@/scene/blackjack/chips";
import type { ChipKey, PieceKey, PieceTarget } from "@/scene/blackjack/layout";
import {
  chipIndex,
  chipSeat,
  handCardKey,
  isChipKey,
  isPurseKey,
  payoutPose,
  pursePose,
  stackPose,
} from "@/scene/blackjack/layout";
import type { Pose } from "@/scene/blackjack/pose";
import { trayPose } from "@/scene/blackjack/rack";
import {
  HOLE_CARD,
  UPCARD,
  enterMove,
  slideMove,
  flipMove,
  peekMove,
  cardLeaveMoves,
} from "@/scene/blackjack/timeline/cardMoves";
import { isSameTarget } from "@/scene/blackjack/timeline/moves";
import type { Move } from "@/scene/blackjack/timeline/moves";
import {
  slidePath,
  intoRackPath,
  outOfRackSegments,
  stayPut,
} from "@/scene/blackjack/timeline/paths";
import type { Path } from "@/scene/blackjack/timeline/paths";
import {
  isSwappedChip,
  boxChipChanges,
} from "@/scene/blackjack/timeline/purseSteps";
import {
  easeInOutCubic,
  trackDuration,
} from "@/scene/blackjack/timeline/tracks";
import {
  CHIP_MS,
  DEAL_MS,
  DEAL_SETTLE_MS,
  PAYOUT_HOLD_MS,
  REVEAL_PULL_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";

type Choreography = {
  readonly moves: ReadonlyArray<Move>;
};

/** Keys an event hands from one card to another, applied before the diff. */
export function renamedKeys(
  event: ClientEvent,
): ReadonlyArray<readonly [PieceKey, PieceKey]> {
  return event.type === "handSplit"
    ? [[handCardKey(event.hand, 1), handCardKey(event.newHand, 0)]]
    : [];
}

/** A box chip leaving the felt along `path`. */
function chipLeaveMove(
  key: ChipKey,
  target: PieceTarget,
  delayMs: number,
  path: Path,
): Move {
  return {
    key,
    kind: "leave",
    piece: "chip",
    delayMs,
    path,
    layer: target.layer,
    layerChange: null,
  };
}

/**
 * The `index`th chip of a payout: out of the rack to beside the bet at
 * `spot`, where it waits, then to its spot in the seat's purse, or back into
 * the rack for change when the purse can't stand it.
 */
function payoutMove(
  event: ClientEvent,
  index: number,
  denomination: ChipDenomination,
  from: RackSpot,
  spot: Pose,
  home: Pose | RackSpot,
): Move & { readonly kind: "pass" } {
  const rest = stackPose(spot, index);
  return {
    kind: "pass",
    piece: "chip",
    seed: `payout:${event.seq}:${index}`,
    from: from.pose,
    delayMs: from.waitMs,
    path: () => [
      ...outOfRackSegments(from.pose, rest),
      { to: rest, durationMs: PAYOUT_HOLD_MS, easing: easeInOutCubic },
      ...("waitMs" in home
        ? intoRackPath(home.pose, home.waitMs)(rest)
        : [{ to: home, durationMs: CHIP_MS, easing: easeInOutCubic }]),
    ],
    layer: chipLayerIndex(denomination),
    layerChange: null,
  };
}

function purseId(seat: SeatNumber, denomination: ChipDenomination): string {
  return `${seat}:${denomination}`;
}

/**
 * Purse chips in one layout and not the other, by seat and value: bottom
 * first, the order chips arrive in, or top first, the order they leave in.
 */
function purseChipsMissing(
  from: ReadonlyMap<PieceKey, PieceTarget>,
  other: ReadonlyMap<PieceKey, PieceTarget>,
  order: "bottomFirst" | "topFirst",
): Map<string, Array<readonly [ChipKey, PieceTarget]>> {
  const missing = new Map<string, Array<readonly [ChipKey, PieceTarget]>>();
  for (const [key, target] of from) {
    if (isChipKey(key) && isPurseKey(key) && !other.has(key)) {
      const id = purseId(chipSeat(key), chipDenomination(target.layer));
      missing.set(id, [...(missing.get(id) ?? []), [key, target]]);
    }
  }
  for (const chips of missing.values()) {
    chips.sort(([a], [b]) =>
      order === "bottomFirst"
        ? chipIndex(a) - chipIndex(b)
        : chipIndex(b) - chipIndex(a),
    );
  }
  return missing;
}

/** A purse chip new to a layout, where a chip coming home lands. */
type Landing = { readonly key: ChipKey; readonly pose: Pose };

/**
 * Hands out the spots where chips coming home land in a layout's purses:
 * the purse's new chips of their value, bottom first per seat, so a chip
 * that lands later lands higher. A chip with
 * none left gets none, since the purse paid it straight out again or broke
 * it for change. It notes when each spot is landed on.
 */
function purseLandings(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
) {
  const arriving = purseChipsMissing(next, current, "bottomFirst");
  const taken = new Map<string, number>();
  const landedMs = new Map<ChipKey, number>();
  return {
    take: (seat: SeatNumber, layer: number): Landing | undefined => {
      const id = purseId(seat, chipDenomination(layer));
      const count = taken.get(id) ?? 0;
      const chip = arriving.get(id)?.[count];
      if (chip === undefined) {
        return undefined;
      }
      taken.set(id, count + 1);
      return { key: chip[0], pose: chip[1].pose };
    },
    land: (key: ChipKey, atMs: number) => {
      landedMs.set(key, atMs);
    },
    landedMs,
  };
}

/** A place in the rack's troughs, and how long a chip waits for it. */
type RackSpot = { readonly pose: Pose; readonly waitMs: number };

/** Hands out a place in the rack's troughs to a chip of `denomination` due there at `atMs`. */
type RackPlaces = (denomination: ChipDenomination, atMs: number) => RackSpot;

/**
 * Hands out places in the rack's troughs for the chips an event takes in or
 * gives out: the first of a value's RACK_PLACES with no other chip due
 * within a chip's move of `atMs`, or, when every one has, the one free
 * soonest, and how long the chip waits for it.
 */
function rackSpots(): RackPlaces {
  const visits = new Map<string, Array<number>>();
  return (denomination, atMs) => {
    let place = 0;
    let soonest = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < RACK_PLACES; candidate++) {
      let at = atMs;
      for (const visit of (
        visits.get(`${denomination}:${candidate}`) ?? []
      ).toSorted((a, b) => a - b)) {
        if (Math.abs(at - visit) < CHIP_MS) {
          at = visit + CHIP_MS;
        }
      }
      if (at < soonest) {
        place = candidate;
        soonest = at;
      }
      if (at === atMs) {
        break;
      }
    }
    const id = `${denomination}:${place}`;
    visits.set(id, [...(visits.get(id) ?? []), soonest]);
    return { pose: trayPose(denomination, place), waitMs: soonest - atMs };
  };
}

/** A chip new to a box, sliding there from the purse. */
function boxChipEnterMove(key: ChipKey, target: PieceTarget, from: Pose): Move {
  return {
    key,
    kind: "enter",
    piece: "chip",
    delayMs: 0,
    from,
    path: slidePath(target.pose, CHIP_MS),
    layer: target.layer,
    layerChange: null,
    jitterIn: null,
  };
}

/** The top of a seat's tallest purse column, or where its purse stands if it has none. */
function purseTop(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
): Pose {
  let top: Pose | undefined;
  for (const [key, { pose }] of layout) {
    if (
      isChipKey(key) &&
      isPurseKey(key) &&
      chipSeat(key) === seat &&
      (top === undefined || pose.y > top.y)
    ) {
      top = pose;
    }
  }
  return top ?? pursePose(seat, 0);
}

function moveEndMs(move: Move, from: Pose): number {
  return move.delayMs + trackDuration({ segments: move.path(from) });
}

/**
 * A purse's chips that move to new places slide there first, clearing the
 * spots its new chips take. A new chip a chip coming home lands on shows
 * as it lands. For a seat trading at the rack the rest come out of it once
 * every chip going in has, at `rackClearMs`, and otherwise show in place
 * once the chips coming home have landed and the chips it paid have slid
 * off.
 */
function purseMoves(
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
  landedMs: ReadonlyMap<ChipKey, number>,
  paying: ReadonlySet<SeatNumber>,
  trading: ReadonlySet<SeatNumber>,
  fromRack: RackPlaces,
  rackClearMs: number,
): ReadonlyArray<Move> {
  const moves: Array<Move> = [];
  const clearing = new Set<SeatNumber>(paying);
  for (const [key, target] of next) {
    const resting = current.get(key);
    if (
      isChipKey(key) &&
      isPurseKey(key) &&
      resting !== undefined &&
      !isSameTarget(resting, target)
    ) {
      clearing.add(chipSeat(key));
      moves.push({
        key,
        kind: "move",
        piece: "chip",
        delayMs: 0,
        path: slidePath(target.pose, CHIP_MS),
        layer: target.layer,
        layerChange: null,
      });
    }
  }
  const lastLandingMs = new Map<SeatNumber, number>();
  for (const [key, atMs] of landedMs) {
    const seat = chipSeat(key);
    lastLandingMs.set(seat, Math.max(lastLandingMs.get(seat) ?? 0, atMs));
  }
  const clearMs = (seat: SeatNumber) => (clearing.has(seat) ? CHIP_MS : 0);
  for (const chips of purseChipsMissing(
    next,
    current,
    "bottomFirst",
  ).values()) {
    for (const [key, target] of chips) {
      const seat = chipSeat(key);
      const base = {
        key,
        kind: "enter",
        piece: "chip",
        layer: target.layer,
        layerChange: null,
        jitterIn: null,
      } as const;
      const landed = landedMs.get(key);
      if (landed !== undefined || !trading.has(seat)) {
        moves.push({
          ...base,
          delayMs:
            landed ?? Math.max(clearMs(seat), lastLandingMs.get(seat) ?? 0),
          from: target.pose,
          path: stayPut,
        });
      } else {
        // Out of the rack once the rack is clear, landing no sooner than the
        // chips coming home below it.
        const outMs = Math.max(
          rackClearMs,
          CHIP_MS,
          (lastLandingMs.get(seat) ?? 0) - CHIP_MS,
        );
        const { pose: from, waitMs } = fromRack(
          chipDenomination(target.layer),
          outMs,
        );
        moves.push({
          ...base,
          delayMs: outMs + waitMs,
          from,
          path: () => outOfRackSegments(from, target.pose),
        });
      }
    }
  }
  return moves;
}

function creditsBySeat(
  chips: ReadonlyArray<readonly [ChipKey, PieceTarget]>,
): ReadonlyMap<SeatNumber, number> {
  const credits = new Map<SeatNumber, number>();
  for (const [key, { layer }] of chips) {
    const seat = chipSeat(key);
    credits.set(seat, (credits.get(seat) ?? 0) + chipDenomination(layer));
  }
  return credits;
}

function hasPurse(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
): boolean {
  return [...layout.keys()].some(
    (key) => isChipKey(key) && isPurseKey(key) && chipSeat(key) === seat,
  );
}

/** Takes the first chip of `chips` that `matches`, if any. */
function takeChip(
  chips: Array<readonly [ChipKey, PieceTarget]>,
  matches: (key: ChipKey, target: PieceTarget) => boolean,
): readonly [ChipKey, PieceTarget] | undefined {
  const index = chips.findIndex(([key, target]) => matches(key, target));
  return index === -1 ? undefined : chips.splice(index, 1)[0];
}

/**
 * How the table gets from where its pieces rest to the next layout: new cards
 * come from the shoe, and new chips in a box slide from their seat's purse,
 * off a chip of their value where it holds one, while the purse's chips
 * change in place. A colour up trades its chips at the rack. Cards that
 * leave go to the discard and chips back to the purse or into the rack, the
 * hole card flips when it's revealed, a won hand is paid before its chips go
 * back, and the rest slide. A chip coming home lands on a chip new to the
 * purse; one the purse pays straight back out stays in the box as the new
 * chip, and one it breaks for change goes in place.
 * The event decides how things move, never where they end up.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): Choreography {
  const moves: Array<Move> = [];
  const changes = boxChipChanges(event, current, next);
  const fromRack = rackSpots();
  const landings = purseLandings(current, next);
  const vanish = ([key, target]: readonly [ChipKey, PieceTarget]) => {
    moves.push(chipLeaveMove(key, target, 0, stayPut));
  };
  // When each chip going into the rack is in, so none comes out over it.
  const rackInEnds: Array<number> = [];
  const intoTheRack = (
    [key, target]: readonly [ChipKey, PieceTarget],
    delayMs: number,
  ): Move => {
    const { pose: into, waitMs } = fromRack(
      chipDenomination(target.layer),
      delayMs + CHIP_MS,
    );
    const move = chipLeaveMove(
      key,
      target,
      delayMs,
      intoRackPath(into, waitMs),
    );
    rackInEnds.push(moveEndMs(move, target.pose));
    return move;
  };

  // Seats whose chips go into the rack for others: at a colour up, a
  // credit's fresh break, or for change when the purse can't stand the
  // chips it gets or pays.
  const coloursUp = event.type === "roundEnded";
  const trading = new Set<SeatNumber>(coloursUp ? SEAT_NUMBERS : []);
  if (event.type === "seatCredited") {
    trading.add(event.seat);
  }

  // A paid bet waits for the chips paid beside it, then goes. Each chip
  // coming home takes the lowest new spot left in its purse in the order
  // they land, so none lands over a gap.
  const { paidBeside, paidCents } = changes;
  const chipDelayMs = paidBeside !== undefined ? CHIP_MS + PAYOUT_HOLD_MS : 0;
  const payouts: Array<Move> = [];
  const goingHome: Array<Move> = [];
  const keptInBox: Array<readonly [ChipKey, PieceTarget]> = [];
  const homecoming: Array<{
    readonly seat: SeatNumber;
    readonly layer: number;
    readonly landsMs: number;
    readonly settle: (landing: Landing | undefined) => void;
  }> = [];
  if (paidBeside !== undefined) {
    const [betKey, { pose: betBase }] = paidBeside;
    const seat = chipSeat(betKey);
    const spot = payoutPose(
      betBase,
      changes.leaving.map(([, { pose }]) => pose),
    );
    chipStack(paidCents).forEach((denomination, index) => {
      const from = fromRack(denomination, 0);
      const payout = (home: Pose | RackSpot) =>
        payoutMove(event, index, denomination, from, spot, home);
      const lands = payout(stackPose(spot, index));
      homecoming.push({
        seat,
        layer: lands.layer,
        landsMs: moveEndMs(lands, lands.from),
        settle: (landing) => {
          if (landing === undefined) {
            trading.add(seat);
            const back = payout(
              fromRack(denomination, moveEndMs(lands, lands.from)),
            );
            payouts.push(back);
            rackInEnds.push(moveEndMs(back, back.from));
            return;
          }
          const move = payout(landing.pose);
          payouts.push(move);
          landings.land(landing.key, moveEndMs(move, move.from));
        },
      });
    });
  }
  for (const [key, target] of changes.leaving) {
    if (changes.lost.has(key)) {
      goingHome.push(intoTheRack([key, target], chipDelayMs));
      continue;
    }
    const seat = chipSeat(key);
    // A player who left, with no purse and no bet coming in, takes their
    // chips with them.
    const departed =
      !hasPurse(next, seat) &&
      !changes.entering.some(([chip]) => chipSeat(chip) === seat);
    const slide = (to: Pose) =>
      chipLeaveMove(key, target, chipDelayMs, slidePath(to, CHIP_MS));
    const lands = slide(pursePose(seat, 0));
    homecoming.push({
      seat,
      layer: target.layer,
      landsMs: moveEndMs(lands, target.pose),
      settle: (landing) => {
        if (landing === undefined && !departed) {
          keptInBox.push([key, target]);
          return;
        }
        const move = slide(landing?.pose ?? pursePose(seat, 0));
        goingHome.push(move);
        if (landing !== undefined) {
          landings.land(landing.key, moveEndMs(move, target.pose));
        }
      },
    });
  }
  for (const chip of homecoming.toSorted((a, b) => a.landsMs - b.landsMs)) {
    chip.settle(landings.take(chip.seat, chip.layer));
  }

  // A bet's chips come straight off the purse, or stay in the box from the
  // chips going back, which change in place.
  const leavingPurse = [
    ...purseChipsMissing(current, next, "topFirst").values(),
  ].flat();
  const paidCredits = creditsBySeat([...leavingPurse, ...keptInBox]);
  // A chip with none of the purse's or the box's to come from, change for
  // a chip broken, comes off the top of the purse's tallest column.
  const fromPurse = new Map<ChipKey, Pose>();
  const offTheTop = new Map<SeatNumber, number>();
  for (const [key, target] of changes.entering) {
    const seat = chipSeat(key);
    const sameSeat = (chip: ChipKey) => chipSeat(chip) === seat;
    const sameChip = (chip: ChipKey, { layer }: PieceTarget) =>
      sameSeat(chip) && layer === target.layer;
    const source =
      takeChip(keptInBox, sameChip) ??
      takeChip(leavingPurse, sameChip) ??
      takeChip(keptInBox, sameSeat) ??
      takeChip(leavingPurse, sameSeat);
    if (source !== undefined) {
      vanish(source);
      fromPurse.set(key, source[1].pose);
      continue;
    }
    const above = (offTheTop.get(seat) ?? 0) + 1;
    offTheTop.set(seat, above);
    const top = purseTop(current, seat);
    fromPurse.set(key, { ...top, y: top.y + above * CHIP_THICKNESS });
  }
  // What a purse pays, with the chips coming home it pays straight back out,
  // that its boxes and its change don't draw goes into the rack.
  const drawnCredits = creditsBySeat([
    ...changes.entering,
    ...[...purseChipsMissing(next, current, "bottomFirst").values()]
      .flat()
      .filter(([key]) => !landings.landedMs.has(key)),
  ]);
  for (const seat of SEAT_NUMBERS) {
    if ((paidCredits.get(seat) ?? 0) > (drawnCredits.get(seat) ?? 0)) {
      trading.add(seat);
    }
  }
  // A chip coming home the purse can't stand goes into the rack for change,
  // unless a new bet is going out that draws it all, which it's change for.
  const betting = new Set(changes.entering.map(([key]) => chipSeat(key)));
  for (const chip of keptInBox) {
    const [key] = chip;
    const seat = chipSeat(key);
    if (betting.has(seat) && !trading.has(seat)) {
      vanish(chip);
      continue;
    }
    trading.add(seat);
    goingHome.push(intoTheRack(chip, chipDelayMs));
  }
  for (const chip of leavingPurse) {
    if (trading.has(chipSeat(chip[0]))) {
      moves.push(intoTheRack(chip, 0));
    } else {
      vanish(chip);
    }
  }

  // A chip goes before one of another value takes its key.
  moves.push(...payouts, ...goingHome);
  for (const [key, target] of next) {
    if (isPurseKey(key)) {
      continue;
    }
    const resting = current.get(key);
    if (resting === undefined || isSwappedChip(key, resting, target)) {
      moves.push(
        isChipKey(key)
          ? boxChipEnterMove(
              key,
              target,
              fromPurse.get(key) ?? purseTop(current, chipSeat(key)),
            )
          : enterMove(key, target),
      );
    } else if (event.type === "holeCardRevealed" && key === HOLE_CARD) {
      moves.push(flipMove(key, target));
    } else if (
      event.type === "dealerPeeked" &&
      (key === HOLE_CARD || key === UPCARD)
    ) {
      moves.push(peekMove(key, target));
    } else if (
      event.type === "cardDealt" &&
      key === UPCARD &&
      !isSameTarget(resting, target)
    ) {
      // It lifts for the hole card as that reaches it.
      moves.push({
        ...slideMove(key, resting, target),
        delayMs: DEAL_MS - DEAL_SETTLE_MS - SLIDE_MS,
      });
    } else if (event.type === "holeCardRevealed" && key === UPCARD) {
      moves.push({
        ...slideMove(key, resting, target),
        delayMs: REVEAL_PULL_MS,
      });
    } else if (!isSameTarget(resting, target)) {
      moves.push(slideMove(key, resting, target));
    }
  }

  moves.push(...cardLeaveMoves(current, next));

  const rackClearMs = Math.max(0, ...rackInEnds);
  moves.push(
    ...purseMoves(
      current,
      next,
      landings.landedMs,
      betting,
      trading,
      fromRack,
      rackClearMs,
    ),
  );

  return { moves };
}
