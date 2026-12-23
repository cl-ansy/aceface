import { Vector3 } from "three";

import type {
  PlayerAction,
  SeatNumber,
  TableRules,
  Hand,
  TableState,
  ClientEvent,
  PublicView,
} from "@aceface/engine/blackjack";
import {
  SEAT_NUMBERS,
  applyIntent,
  redactEvent,
  viewFor,
  applyClientEvent,
} from "@aceface/engine/blackjack";
import { applied, seatedTable } from "@aceface/engine/blackjack/testing";

import type { TableMessage } from "@/connection/TableConnection";
import { TABLE } from "@/lib/table";
import { cardBow } from "@/scene/blackjack/cardBow";
import {
  CHIP_DIAMETER,
  CHIP_THICKNESS,
  MAX_PURSE_COLUMN,
} from "@/scene/blackjack/chips";
import {
  bowOffset,
  isPurseKey,
  pieceOf,
  pursePose,
  tableLayout,
} from "@/scene/blackjack/layout";
import type { PieceKey, PieceTarget } from "@/scene/blackjack/layout";
import {
  FACE_UP_ROLL,
  JITTER_OFFSET,
  JITTER_YAW,
  LEVEL_PITCH,
  NO_JITTER,
} from "@/scene/blackjack/pose";
import type { Jitter, Pose } from "@/scene/blackjack/pose";
import { poseMatrix } from "@/scene/blackjack/poseMatrix";
import { startingPurses } from "@/scene/blackjack/purse";
import { layoutAfter } from "@/scene/blackjack/timeline/choreography";
import type { Move } from "@/scene/blackjack/timeline/choreography";
import { CHIP_MS } from "@/scene/blackjack/timeline/timing";
import { samplePose, trackEnd } from "@/scene/blackjack/timeline/tracks";
import type { Track } from "@/scene/blackjack/timeline/tracks";
import {
  CARD_LENGTH,
  CARD_THICKNESS,
  CARD_WIDTH,
} from "@/scene/common/meshes/cards";
import {
  PEEKER_DEPTH,
  PEEKER_HEIGHT,
  PEEKER_WIDTH,
} from "@/scene/common/meshes/peeker";

/**
 * A reducer table that turns seated actions into the messages a connection
 * sends, viewed from the first seat. It leaves the cards of a shuffle in the
 * order it gets them. For tests.
 */
export function messageTable(
  seats: ReadonlyArray<SeatNumber>,
  shoeTop: Hand,
  table: { rules?: Partial<TableRules>; balanceCents?: number } = {},
) {
  let state: TableState = seatedTable(seats, { ...table, shoeTop });
  const viewer = seats.slice(0, 1);
  return {
    snapshot(): TableMessage {
      return { kind: "snapshot", view: viewFor(state, viewer) };
    },
    act(action: PlayerAction, seat: SeatNumber = seats[0] ?? 1): TableMessage {
      const step = applyIntent(
        state,
        { ...action, seat },
        state.round?.opensAt ?? 0,
        (cards) => cards,
      );
      if (step.kind === "rejected") {
        throw new Error(`${action.type} refused: ${step.reason}`);
      }
      state = step.state;
      return {
        kind: "update",
        view: viewFor(state, viewer),
        events: step.events.map(redactEvent),
      };
    },
    /** The host's credit to a seat, as a marker or a buy-in. */
    credit(
      amountCents: number,
      seat: SeatNumber = seats[0] ?? 1,
    ): TableMessage {
      const step = applied(state, { type: "credit", seat, amountCents });
      state = step.state;
      return {
        kind: "update",
        view: viewFor(state, viewer),
        events: step.events.map(redactEvent),
      };
    },
    bet(seat: SeatNumber = seats[0] ?? 1): TableMessage {
      return this.act(
        { type: "bet", amountCents: state.rules.minBetCents },
        seat,
      );
    },
  };
}

/**
 * Each event with the layouts on either side of it, as the timeline steps
 * them: purses start from `view`'s balances and follow the events after.
 * For tests.
 */
export function layoutSteps(
  view: PublicView,
  events: ReadonlyArray<ClientEvent>,
): ReadonlyArray<{
  readonly event: ClientEvent;
  readonly view: PublicView;
  readonly current: ReadonlyMap<PieceKey, PieceTarget>;
  readonly next: ReadonlyMap<PieceKey, PieceTarget>;
}> {
  let before = view;
  let purses = startingPurses(view);
  let current = tableLayout(view, purses);
  return events.map((event) => {
    const after = applyClientEvent(before, event);
    const step = layoutAfter(event, current, after, purses);
    const result = { event, view: after, current, next: step.layout };
    before = after;
    purses = step.purses;
    current = step.layout;
    return result;
  });
}

/** A chip's part in one event: its track from the event's start, and when it shows. */
type ChipTrack = {
  readonly label: string;
  /** The seat whose chip it is, or null for a payout on its way. */
  readonly seat: number | null;
  readonly move: Move | null;
  readonly track: Track;
  readonly shownFrom: number;
  readonly shownUntil: number;
};

function chipTracks(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<ChipTrack> {
  const moved = new Set(
    moves.flatMap((move) => ("key" in move ? [move.key] : [])),
  );
  const standing = [...current].flatMap(([key, { pose }]): Array<ChipTrack> =>
    pieceOf(key) === "chip" && !moved.has(key)
      ? [
          {
            label: key,
            seat: seatOf(key),
            move: null,
            track: { start: 0, from: pose, segments: [], layerChange: null },
            shownFrom: Number.NEGATIVE_INFINITY,
            shownUntil: Number.POSITIVE_INFINITY,
          },
        ]
      : [],
  );
  const moving = moves.flatMap((move, index): Array<ChipTrack> => {
    if (move.piece !== "chip") {
      return [];
    }
    const from =
      move.kind === "enter" || move.kind === "pass"
        ? move.from
        : current.get(move.key)?.pose;
    if (from === undefined) {
      return [];
    }
    const track: Track = {
      start: move.delayMs,
      from,
      segments: move.path(from),
      layerChange: null,
    };
    const appears = move.kind === "enter" || move.kind === "pass";
    const goes = move.kind === "leave" || move.kind === "pass";
    return [
      {
        label: `${move.kind} ${"key" in move ? move.key : index}`,
        seat: "key" in move ? seatOf(move.key) : null,
        move,
        track,
        shownFrom: appears ? move.delayMs : Number.NEGATIVE_INFINITY,
        shownUntil: goes ? trackEnd(track) : Number.POSITIVE_INFINITY,
      },
    ];
  });
  return [...standing, ...moving];
}

function seatOf(key: PieceKey): number {
  return Number(key.split(":")[1]);
}

/** A chip lying face up, as on the felt, rather than on edge in the rack. */
function isLyingFlat(pose: Pose): boolean {
  return pose.roll === FACE_UP_ROLL && pose.pitch === LEVEL_PITCH;
}

function spotOf(pose: Pose): string {
  return `${pose.x.toFixed(6)},${pose.y.toFixed(6)},${pose.z.toFixed(6)}`;
}

function endOf(track: Track): Pose {
  return track.segments.at(-1)?.to ?? track.from;
}

/**
 * The chips coming home in one event that land anywhere but on a purse chip
 * new to `next` of their value: on a chip standing there already, or, for a
 * payout, on no new chip at all, unless it goes back into the rack for
 * change or its player has left and it goes where their purse stood. For
 * tests.
 */
export function strayLandings(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const fresh = new Map<string, number>();
  const standing = new Set<string>();
  for (const [key, { pose, layer }] of next) {
    if (isPurseKey(key)) {
      if (current.has(key)) {
        standing.add(spotOf(pose));
      } else {
        fresh.set(spotOf(pose), layer);
      }
    }
  }
  return chipTracks(moves, current).flatMap(({ label, move, track }) => {
    const comingHome =
      move !== null &&
      (move.kind === "pass" ||
        (move.kind === "leave" && !isPurseKey(move.key)));
    if (!comingHome) {
      return [];
    }
    const spot = spotOf(endOf(track));
    const layer = fresh.get(spot);
    if (standing.has(spot)) {
      return [`${label} on a standing chip`];
    }
    if (layer !== undefined && layer !== move.layer) {
      return [`${label} on a chip of another value`];
    }
    const departed = SEAT_NUMBERS.some(
      (seat) =>
        spotOf(pursePose(seat, 0)) === spot &&
        ![...next.keys()].some(
          (key) => isPurseKey(key) && seatOf(key) === seat,
        ),
    );
    const backIntoRack = !isLyingFlat(endOf(track));
    return layer === undefined &&
      move.kind === "pass" &&
      !departed &&
      !backIntoRack
      ? [`${label} on no new chip`]
      : [];
  });
}

/** A seat's chips whose moves end on edge in the rack, by label. For tests. */
export function chipsIntoTheRack(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  seat: SeatNumber,
): ReadonlyArray<string> {
  return chipTracks(moves, current).flatMap((chip) =>
    chip.seat === seat &&
    chip.move !== null &&
    chip.move.kind !== "enter" &&
    !isLyingFlat(endOf(chip.track))
      ? [chip.label]
      : [],
  );
}

/**
 * The chips that show up in one event inside another chip shown at that
 * moment: lying flat, within a chip's radius of one level with it, or on
 * edge in the rack, in its place. For tests.
 */
export function crowdedAppearances(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const tracks = chipTracks(moves, current);
  return tracks.flatMap((appearing) => {
    if (appearing.move?.kind !== "enter" && appearing.move?.kind !== "pass") {
      return [];
    }
    const atMs = appearing.shownFrom;
    const at = appearing.track.from;
    return tracks.flatMap((other) => {
      if (
        other === appearing ||
        atMs < other.shownFrom ||
        atMs >= other.shownUntil
      ) {
        return [];
      }
      const there = samplePose(other.track, atMs);
      const near =
        isLyingFlat(at) && isLyingFlat(there)
          ? Math.hypot(at.x - there.x, at.z - there.z) < CHIP_DIAMETER / 2 &&
            Math.abs(at.y - there.y) < CHIP_THICKNESS / 2
          : Math.hypot(at.x - there.x, at.y - there.y, at.z - there.z) <
            CHIP_THICKNESS / 2;
      return near ? [`${appearing.label} on ${other.label}`] : [];
    });
  });
}

/** Purse columns of different seats that stand within a chip of each other in a layout. For tests. */
export function seatOverlaps(
  layout: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const columns = new Map<string, { seat: number; x: number; z: number }>();
  for (const [key, { pose }] of layout) {
    if (isPurseKey(key)) {
      const seat = seatOf(key);
      columns.set(`${seat}:${pose.x.toFixed(6)},${pose.z.toFixed(6)}`, {
        seat,
        x: pose.x,
        z: pose.z,
      });
    }
  }
  const standing = [...columns.values()];
  return standing.flatMap((column, index) =>
    standing
      .slice(index + 1)
      .flatMap((other) =>
        other.seat !== column.seat &&
        Math.hypot(column.x - other.x, column.z - other.z) < CHIP_DIAMETER
          ? [`seat ${column.seat}'s column on seat ${other.seat}'s`]
          : [],
      ),
  );
}

/**
 * The purse chips new in one event that come to rest after a chip above
 * them in their column, so for a moment it floats over a gap. For tests.
 */
export function landingsOutOfOrder(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
  next: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const freshAt = new Map<string, PieceKey>();
  for (const [key, { pose }] of next) {
    if (isPurseKey(key) && !current.has(key)) {
      freshAt.set(spotOf(pose), key);
    }
  }
  const restsAt = new Map<PieceKey, number>();
  for (const { move, track } of chipTracks(moves, current)) {
    if (move === null) {
      continue;
    }
    const key =
      move.kind === "enter" && isPurseKey(move.key)
        ? move.key
        : move.kind === "pass" ||
            (move.kind === "leave" && !isPurseKey(move.key))
          ? freshAt.get(spotOf(endOf(track)))
          : undefined;
    if (key !== undefined) {
      restsAt.set(key, Math.max(restsAt.get(key) ?? 0, trackEnd(track)));
    }
  }
  return [...restsAt].flatMap(([key, atMs]) =>
    [...restsAt].flatMap(([above, aboveMs]) =>
      purseColumnOf(above) === purseColumnOf(key) &&
      chipIndexOf(above) > chipIndexOf(key) &&
      aboveMs < atMs
        ? [`${key} at ${atMs} under ${above} at ${aboveMs}`]
        : [],
    ),
  );
}

function purseColumnOf(key: PieceKey): string {
  const [, seat, value, index] = key.split(":");
  return `${seat}:${value}:${Math.floor(Number(index) / MAX_PURSE_COLUMN)}`;
}

function chipIndexOf(key: PieceKey): number {
  return Number(key.split(":").at(-1));
}

/**
 * Chips that go into the same place in the rack, or come out of it, less
 * than half a chip's move apart. For tests.
 */
export function rackCrowding(
  moves: ReadonlyArray<Move>,
  current: ReadonlyMap<PieceKey, PieceTarget>,
): ReadonlyArray<string> {
  const visits = chipTracks(moves, current).flatMap(
    ({ label, move, track }) => {
      if (move === null) {
        return [];
      }
      const end = endOf(track);
      const visit = [];
      if (!isLyingFlat(track.from)) {
        visit.push({ label, spot: spotOf(track.from), atMs: track.start });
      }
      if (
        !isLyingFlat(end) &&
        (move.kind === "leave" || move.kind === "pass")
      ) {
        visit.push({ label, spot: spotOf(end), atMs: trackEnd(track) });
      }
      return visit;
    },
  );
  return visits.flatMap((visit, index) =>
    visits
      .slice(index + 1)
      .flatMap((other) =>
        other.spot === visit.spot &&
        Math.abs(other.atMs - visit.atMs) < CHIP_MS / 2
          ? [`${visit.label} with ${other.label}`]
          : [],
      ),
  );
}

/** Across a card and along it, as shares of its half width and half length. */
const GRID = Array.from({ length: 9 }, (_, step) => step / 4 - 1);
const SIDES = [-1, 1] as const;

/** The furthest a piece's jitter takes it, each way along x and z and each way round. For tests. */
export const EXTREME_JITTERS: ReadonlyArray<Jitter> = SIDES.flatMap((x) =>
  SIDES.flatMap((z) =>
    SIDES.map((yaw) => ({
      x: x * JITTER_OFFSET,
      z: z * JITTER_OFFSET,
      yaw: yaw * JITTER_YAW,
    })),
  ),
);

export type DrawnCard = { readonly pose: Pose; readonly jitter: Jitter };

/**
 * How far a card's lowest point over another card's outline stands over
 * that card's upper surface, each as bowed as its pose bows it: below zero
 * where it passes into or under it, Infinity where it's nowhere over it. For
 * tests.
 */
export function clearanceOver(below: DrawnCard, above: DrawnCard): number {
  const intoBelow = poseMatrix(below.pose, below.jitter).invert();
  const aboveFrame = poseMatrix(above.pose, above.jitter);
  const belowBow = cardBow(below.pose);
  const aboveBow = cardBow(above.pose);
  // The side of the card under it that faces up, in its own frame.
  const up = Math.sign(Math.cos(below.pose.roll));
  const clearances = GRID.flatMap((across) =>
    GRID.flatMap((along) =>
      SIDES.map((side) => {
        const x = (across * CARD_WIDTH) / 2;
        const point = new Vector3(
          x,
          aboveBow * bowOffset("H2", x) + (side * CARD_THICKNESS) / 2,
          (along * CARD_LENGTH) / 2,
        )
          .applyMatrix4(aboveFrame)
          .applyMatrix4(intoBelow);
        const over =
          Math.abs(point.x) <= CARD_WIDTH / 2 &&
          Math.abs(point.z) <= CARD_LENGTH / 2;
        return over
          ? up * (point.y - belowBow * bowOffset("H2", point.x)) -
              CARD_THICKNESS / 2
          : Infinity;
      }),
    ),
  );
  return Math.min(...clearances);
}

/**
 * How far apart two cards are, whichever lies on the other: below zero where
 * they'd pass through each other. For tests.
 */
export function clearanceBetween(a: DrawnCard, b: DrawnCard): number {
  return Math.max(clearanceOver(a, b), clearanceOver(b, a));
}

/** Fine enough across a card that no corner of the peeker fits between two points. */
const FINE_GRID = Array.from({ length: 33 }, (_, step) => step / 16 - 1);

/** Points all over a card's top and underside, as bowed as its pose bows it. */
function cardPoints({ pose, jitter }: DrawnCard): ReadonlyArray<Vector3> {
  const matrix = poseMatrix(pose, jitter);
  const bow = cardBow(pose);
  return FINE_GRID.flatMap((across) =>
    FINE_GRID.flatMap((along) =>
      SIDES.map((side) => {
        const x = (across * CARD_WIDTH) / 2;
        return new Vector3(
          x,
          bow * bowOffset("H2", x) + (side * CARD_THICKNESS) / 2,
          (along * CARD_LENGTH) / 2,
        ).applyMatrix4(matrix);
      }),
    ),
  );
}

/**
 * How far a card's lowest point over the peeker stands over the
 * plate's top: below zero where it could pass into it, Infinity where it's
 * nowhere over it. For tests.
 */
export function clearanceOverPeeker(card: DrawnCard): number {
  const { x, z } = TABLE.peeker;
  return cardPoints(card).reduce(
    (lowest, point) =>
      Math.abs(point.x - x) <= PEEKER_WIDTH / 2 &&
      Math.abs(point.z - z) <= PEEKER_DEPTH / 2
        ? Math.min(lowest, point.y - TABLE.feltY - PEEKER_HEIGHT)
        : lowest,
    Infinity,
  );
}

/** How high the card's lowest point stands over the felt. Jitter only moves a card along the felt and turns it there, so it can't change this. For tests. */
export function clearanceOverFelt(pose: Pose): number {
  return cardPoints({ pose, jitter: NO_JITTER }).reduce(
    (lowest, { y }) => Math.min(lowest, y - TABLE.feltY),
    Infinity,
  );
}
