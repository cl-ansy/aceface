import { SEAT_NUMBERS } from "@aceface/engine/blackjack";
import type { SeatNumber, ClientEvent } from "@aceface/engine/blackjack";

import type { ChipDenomination } from "@/lib/chips";
import { chipStack } from "@/scene/blackjack/pieces/chipStack";
import type { ChipKey, PieceKey } from "@/scene/blackjack/pieces/layout";
import type { PieceTarget, SoundCue } from "@/scene/common/timeline/moves";
import {
  chipIndex,
  chipSeat,
  handCardKey,
  isChipKey,
  isPurseKey,
  payoutPose,
  pursePose,
  stackPose,
} from "@/scene/blackjack/pieces/layout";
import type { Pose } from "@/scene/common/meshes/pose";
import { RACK_PLACES, trayPose } from "@/scene/blackjack/pieces/rack";
import {
  HOLE_CARD,
  UPCARD,
  enterMove,
  slideMove,
  flipMove,
  peekMove,
  cardLeaveMoves,
} from "@/scene/blackjack/timeline/cardMoves";
import { isSameTarget } from "@/scene/common/timeline/moves";
import type { Move } from "@/scene/blackjack/timeline/moves";
import {
  slidePath,
  intoRackPath,
  outOfRackSegments,
  stayPut,
} from "@/scene/blackjack/timeline/paths";
import type { Path } from "@/scene/common/timeline/moves";
import {
  isSwappedChip,
  boxChipChanges,
} from "@/scene/blackjack/timeline/purseSteps";
import type { BoxChipChanges } from "@/scene/blackjack/timeline/purseSteps";
import { easeInOutCubic, trackDuration } from "@/scene/common/timeline/tracks";
import {
  CHIP_MS,
  DEAL_MS,
  DEAL_SETTLE_MS,
  PAYOUT_HOLD_MS,
  REVEAL_PULL_MS,
  SLIDE_MS,
} from "@/scene/blackjack/timeline/timing";
import {
  CHIP_THICKNESS,
  chipDenomination,
  chipLayerIndex,
} from "@/scene/common/meshes/chipModel";

type Choreography = {
  readonly moves: ReadonlyArray<Move>;
};

type Layout = ReadonlyMap<PieceKey, PieceTarget>;
type RestingChip = readonly [ChipKey, PieceTarget];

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

type ChipSound = "chip-land" | "chips-to-rack" | "chips-from-rack";

function chipCue(sound: ChipSound, seat: SeatNumber, atMs: number): SoundCue {
  return {
    sound,
    atMs,
    seat,
    isHeardWithoutMotion: sound !== "chips-from-rack",
  };
}

type PassMove = Move & { readonly kind: "pass" };

/**
 * The `index`th chip of a payout: out of the rack to beside the bet at
 * `spot`, where it waits, then to its spot in the seat's purse, or back into
 * the rack for change when the purse can't stand it.
 */
function payoutMove(
  event: ClientEvent,
  seat: SeatNumber,
  index: number,
  denomination: ChipDenomination,
  from: RackSpot,
  spot: Pose,
  home: Pose | RackSpot,
): PassMove {
  const rest = stackPose(spot, index);
  const isForChange = "waitMs" in home;
  const segments = [
    ...outOfRackSegments(from.pose, rest),
    { to: rest, durationMs: PAYOUT_HOLD_MS, easing: easeInOutCubic },
    ...(isForChange
      ? intoRackPath(home.pose, home.waitMs)(rest)
      : [{ to: home, durationMs: CHIP_MS, easing: easeInOutCubic }]),
  ];
  return {
    kind: "pass",
    piece: "chip",
    seed: `payout:${event.seq}:${index}`,
    from: from.pose,
    delayMs: from.waitMs,
    path: () => segments,
    layer: chipLayerIndex(denomination),
    layerChange: null,
    cues: [
      chipCue("chips-from-rack", seat, 0),
      chipCue("chip-land", seat, CHIP_MS),
      chipCue(
        isForChange ? "chips-to-rack" : "chip-land",
        seat,
        trackDuration({ segments }),
      ),
    ],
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

type PurseLandings = {
  readonly take: (seat: SeatNumber, layer: number) => Landing | undefined;
  readonly land: (key: ChipKey, atMs: number) => void;
  readonly landedMs: ReadonlyMap<ChipKey, number>;
};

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
): PurseLandings {
  const arriving = purseChipsMissing(next, current, "bottomFirst");
  const taken = new Map<string, number>();
  const landedMs = new Map<ChipKey, number>();
  return {
    take: (seat, layer) => {
      const id = purseId(seat, chipDenomination(layer));
      const count = taken.get(id) ?? 0;
      const chip = arriving.get(id)?.[count];
      if (chip === undefined) {
        return undefined;
      }
      taken.set(id, count + 1);
      return { key: chip[0], pose: chip[1].pose };
    },
    land: (key, atMs) => {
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
    cues: [chipCue("chip-land", chipSeat(key), CHIP_MS)],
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
        const segments = outOfRackSegments(from, target.pose);
        moves.push({
          ...base,
          delayMs: outMs + waitMs,
          from,
          path: () => segments,
          cues: [
            chipCue("chips-from-rack", seat, 0),
            chipCue("chip-land", seat, trackDuration({ segments })),
          ],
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

/** What the steps of an event's chip moves change as they go. */
type ChipState = {
  /** Its places depend on the order chips ask for them. */
  readonly rack: RackPlaces;
  /** When each chip going into the rack is in, so none comes out over it. */
  readonly rackInEnds: Array<number>;
  /**
   * Seats whose chips go into the rack for others: at a colour up, a
   * credit's fresh break, or for change when the purse can't stand the
   * chips it gets or pays.
   */
  readonly trading: Set<SeatNumber>;
  readonly landings: PurseLandings;
};

function chipState(
  event: ClientEvent,
  current: Layout,
  next: Layout,
): ChipState {
  const coloursUp = event.type === "roundEnded";
  const trading = new Set<SeatNumber>(coloursUp ? SEAT_NUMBERS : []);
  if (event.type === "seatCredited") {
    trading.add(event.seat);
  }
  return {
    rack: rackSpots(),
    rackInEnds: [],
    trading,
    landings: purseLandings(current, next),
  };
}

function intoTheRack(
  { rack, rackInEnds }: ChipState,
  [key, target]: RestingChip,
  delayMs: number,
): Move {
  const { pose: into, waitMs } = rack(
    chipDenomination(target.layer),
    delayMs + CHIP_MS,
  );
  const path = intoRackPath(into, waitMs);
  const durationMs = trackDuration({ segments: path(target.pose) });
  rackInEnds.push(delayMs + durationMs);
  return {
    ...chipLeaveMove(key, target, delayMs, path),
    cues: [chipCue("chips-to-rack", chipSeat(key), durationMs)],
  };
}

/** A chip that goes at once, as another shows in its place. */
function vanishMove([key, target]: RestingChip): Move {
  return chipLeaveMove(key, target, 0, stayPut);
}

/** A chip on its way to a purse, and its move once it's known where it lands. */
type HomingChip = {
  readonly seat: SeatNumber;
  readonly layer: number;
  readonly landsMs: number;
} & (
  | {
      readonly kind: "payout";
      readonly denomination: ChipDenomination;
      readonly moveTo: (home: Pose | RackSpot) => PassMove;
    }
  | {
      readonly kind: "bet";
      readonly resting: RestingChip;
      readonly moveTo: (home: Pose) => Move;
    }
);

function payoutChips(
  { rack }: ChipState,
  event: ClientEvent,
  { paidBeside, paidCents, leaving }: BoxChipChanges,
): ReadonlyArray<HomingChip> {
  if (paidBeside === undefined) {
    return [];
  }
  const [betKey, { pose: betBase }] = paidBeside;
  const seat = chipSeat(betKey);
  const spot = payoutPose(
    betBase,
    leaving.map(([, { pose }]) => pose),
  );
  return chipStack(paidCents).map((denomination, index) => {
    const from = rack(denomination, 0);
    const moveTo = (home: Pose | RackSpot) =>
      payoutMove(event, seat, index, denomination, from, spot, home);
    const lands = moveTo(stackPose(spot, index));
    return {
      kind: "payout",
      seat,
      layer: lands.layer,
      landsMs: moveEndMs(lands, lands.from),
      denomination,
      moveTo,
    };
  });
}

function betChip(resting: RestingChip, delayMs: number): HomingChip {
  const [key, target] = resting;
  const seat = chipSeat(key);
  const moveTo = (home: Pose) => ({
    ...chipLeaveMove(key, target, delayMs, slidePath(home, CHIP_MS)),
    cues: [chipCue("chip-land", seat, CHIP_MS)],
  });
  return {
    kind: "bet",
    seat,
    layer: target.layer,
    landsMs: moveEndMs(moveTo(pursePose(seat, 0)), target.pose),
    resting,
    moveTo,
  };
}

type Homecoming = {
  readonly payouts: ReadonlyArray<Move>;
  /** The boxes' chips, home to the purse or lost to the rack. */
  readonly leaving: ReadonlyArray<Move>;
  /** The boxes' chips their purse has no place for. */
  readonly unplaced: ReadonlyArray<RestingChip>;
};

/**
 * Sends lost chips to the rack and the rest home. Each chip coming home
 * takes the lowest new spot left in its purse in the order they land, so
 * none lands over a gap.
 */
function settleHomecoming(
  state: ChipState,
  event: ClientEvent,
  changes: BoxChipChanges,
  next: Layout,
  delayMs: number,
): Homecoming {
  const { rack, rackInEnds, trading, landings } = state;
  const homing = [...payoutChips(state, event, changes)];
  const payouts: Array<Move> = [];
  const leaving: Array<Move> = [];
  const unplaced: Array<RestingChip> = [];
  for (const chip of changes.leaving) {
    if (changes.lost.has(chip[0])) {
      leaving.push(intoTheRack(state, chip, delayMs));
    } else {
      homing.push(betChip(chip, delayMs));
    }
  }
  for (const chip of homing.toSorted((a, b) => a.landsMs - b.landsMs)) {
    const { seat } = chip;
    const landing = landings.take(seat, chip.layer);
    if (chip.kind === "payout") {
      if (landing === undefined) {
        trading.add(seat);
        const back = chip.moveTo(rack(chip.denomination, chip.landsMs));
        payouts.push(back);
        rackInEnds.push(moveEndMs(back, back.from));
      } else {
        const move = chip.moveTo(landing.pose);
        payouts.push(move);
        landings.land(landing.key, moveEndMs(move, move.from));
      }
      continue;
    }
    // A player who left, with no purse and no bet coming in, takes their
    // chips with them.
    const departed =
      !hasPurse(next, seat) &&
      !changes.entering.some(([key]) => chipSeat(key) === seat);
    if (landing === undefined && !departed) {
      unplaced.push(chip.resting);
      continue;
    }
    const move = chip.moveTo(landing?.pose ?? pursePose(seat, 0));
    leaving.push(move);
    if (landing !== undefined) {
      const [, { pose }] = chip.resting;
      landings.land(landing.key, moveEndMs(move, pose));
    }
  }
  return { payouts, leaving, unplaced };
}

type Sources = {
  /** Where each chip new to a box starts. */
  readonly from: ReadonlyMap<ChipKey, Pose>;
  /** The chips they start as, which go as they appear. */
  readonly used: ReadonlyArray<RestingChip>;
  /** What's left of the chips coming home with no place. */
  readonly unplaced: ReadonlyArray<RestingChip>;
  /** What's left of the chips the purses pay. */
  readonly leavingPurse: ReadonlyArray<RestingChip>;
  /** What each purse pays, the chips used included. */
  readonly paidCredits: ReadonlyMap<SeatNumber, number>;
};

/**
 * A bet's chips come straight off the purse, or stay in the box from the
 * chips going back, which change in place.
 */
function sourceEntering(
  entering: BoxChipChanges["entering"],
  comingHome: ReadonlyArray<RestingChip>,
  current: Layout,
  next: Layout,
): Sources {
  const unplaced = [...comingHome];
  const leavingPurse = [
    ...purseChipsMissing(current, next, "topFirst").values(),
  ].flat();
  const paidCredits = creditsBySeat([...leavingPurse, ...unplaced]);
  const from = new Map<ChipKey, Pose>();
  const used: Array<RestingChip> = [];
  const offTheTop = new Map<SeatNumber, number>();
  for (const [key, target] of entering) {
    const seat = chipSeat(key);
    const sameSeat = (chip: ChipKey) => chipSeat(chip) === seat;
    const sameChip = (chip: ChipKey, { layer }: PieceTarget) =>
      sameSeat(chip) && layer === target.layer;
    const source =
      takeChip(unplaced, sameChip) ??
      takeChip(leavingPurse, sameChip) ??
      takeChip(unplaced, sameSeat) ??
      takeChip(leavingPurse, sameSeat);
    if (source !== undefined) {
      used.push(source);
      from.set(key, source[1].pose);
      continue;
    }
    // A chip with none of the purse's or the box's to come from, change for
    // a chip broken, comes off the top of the purse's tallest column.
    const above = (offTheTop.get(seat) ?? 0) + 1;
    offTheTop.set(seat, above);
    const top = purseTop(current, seat);
    from.set(key, { ...top, y: top.y + above * CHIP_THICKNESS });
  }
  return { from, used, unplaced, leavingPurse, paidCredits };
}

type RackTrades = {
  /** The boxes' chips a new bet's chips are change for. */
  readonly inPlace: ReadonlyArray<Move>;
  readonly fromPurse: ReadonlyArray<Move>;
  readonly fromBox: ReadonlyArray<Move>;
};

/** Which of the chips no box drew go into the rack, and which change in place. */
function decideRackTrades(
  state: ChipState,
  { unplaced, leavingPurse, paidCredits }: Sources,
  entering: BoxChipChanges["entering"],
  betting: ReadonlySet<SeatNumber>,
  current: Layout,
  next: Layout,
  delayMs: number,
): RackTrades {
  const { trading, landings } = state;
  // What a purse pays, with the chips coming home it pays straight back out,
  // that its boxes and its change don't draw goes into the rack.
  const drawnCredits = creditsBySeat([
    ...entering,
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
  const inPlace: Array<Move> = [];
  const fromBox: Array<Move> = [];
  for (const chip of unplaced) {
    const seat = chipSeat(chip[0]);
    if (betting.has(seat) && !trading.has(seat)) {
      inPlace.push(vanishMove(chip));
      continue;
    }
    trading.add(seat);
    fromBox.push(intoTheRack(state, chip, delayMs));
  }
  const fromPurse = leavingPurse.map((chip) =>
    trading.has(chipSeat(chip[0]))
      ? intoTheRack(state, chip, 0)
      : vanishMove(chip),
  );
  return { inPlace, fromPurse, fromBox };
}

type ChipMoves = {
  readonly leaving: ReadonlyArray<Move>;
  /** Where each chip new to a box starts. */
  readonly from: ReadonlyMap<ChipKey, Pose>;
  readonly purse: ReadonlyArray<Move>;
};

const NO_CHIP_MOVES: ChipMoves = { leaving: [], from: new Map(), purse: [] };

function chipMoves(
  event: ClientEvent,
  current: Layout,
  next: Layout,
  changes: BoxChipChanges,
): ChipMoves {
  const { entering, paidBeside } = changes;
  const state = chipState(event, current, next);
  // A paid bet waits for the chips paid beside it, then goes.
  const delayMs = paidBeside !== undefined ? CHIP_MS + PAYOUT_HOLD_MS : 0;
  const betting = new Set(entering.map(([key]) => chipSeat(key)));
  const home = settleHomecoming(state, event, changes, next, delayMs);
  const sources = sourceEntering(entering, home.unplaced, current, next);
  const trades = decideRackTrades(
    state,
    sources,
    entering,
    betting,
    current,
    next,
    delayMs,
  );
  return {
    leaving: [
      ...sources.used.map(vanishMove),
      ...trades.inPlace,
      ...trades.fromPurse,
      ...home.payouts,
      ...home.leaving,
      ...trades.fromBox,
    ],
    from: sources.from,
    purse: purseMoves(
      current,
      next,
      state.landings.landedMs,
      betting,
      state.trading,
      state.rack,
      Math.max(0, ...state.rackInEnds),
    ),
  };
}

/** The cards and the boxes' chips that `next` has, new or in a new place. */
function pieceMoves(
  event: ClientEvent,
  current: Layout,
  next: Layout,
  chipsFrom: ReadonlyMap<ChipKey, Pose>,
): ReadonlyArray<Move> {
  const moves: Array<Move> = [];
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
              chipsFrom.get(key) ?? purseTop(current, chipSeat(key)),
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
  return moves;
}

/**
 * How the table gets from where its pieces rest to the next layout: new cards
 * come from the shoe, and new chips in a box slide from their seat's purse,
 * off a chip of their value where it holds one, while the purse's chips
 * change in place. A colour up trades its chips at the rack. Cards that
 * leave go onto the `discards` in the holder and chips back to the purse or into the rack, the
 * hole card flips when it's revealed, a won hand is paid before its chips go
 * back, and the rest slide. A chip coming home lands on a chip new to the
 * purse; one the purse pays straight back out stays in the box as the new
 * chip, and one it breaks for change goes in place.
 * The event decides how things move, never where they end up. `changes` is
 * null for an event that moves no chips.
 */
export function choreograph(
  event: ClientEvent,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
  changes: BoxChipChanges | null = boxChipChanges(event, current, next),
  discards = 0,
): Choreography {
  const chips =
    changes === null ? NO_CHIP_MOVES : chipMoves(event, current, next, changes);
  return {
    moves: [
      // A chip goes before one of another value takes its key.
      ...chips.leaving,
      ...pieceMoves(event, current, next, chips.from),
      ...cardLeaveMoves(current, next, discards),
      ...chips.purse,
    ],
  };
}
