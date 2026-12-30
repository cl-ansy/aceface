import { Vector3 } from "three";
import type { Camera } from "three";

import { TABLE } from "@/lib/table";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/badges/anchors";
import type { Anchor } from "@/scene/blackjack/badges/anchors";
import {
  cameraPosition,
  railAzimuth,
  START_DISTANCE,
  START_POLAR,
} from "@/scene/common/cameras/orbit";

/** Where a badge's centre lands on the canvas, in CSS pixels, and how large it draws. */
export type BadgePlacement = {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
};

/**
 * How far the dealer's badge is from the farthest seat's start view, at the
 * farther start distance. Every badge as near as the dealer's, your own
 * included, draws at full size, so the totals you play by stay readable.
 * Pulling back further shrinks badges so they don't pile up, and coming
 * closer doesn't grow them past full size.
 */
export const FULL_SIZE_DISTANCE = Math.max(
  ...TABLE.bettingBoxes.map((box) =>
    cameraPosition(
      Math.max(...Object.values(START_DISTANCE)),
      START_POLAR,
      railAzimuth(box),
    ).distanceTo(
      new Vector3(
        DEALER_BADGE_ANCHOR.x,
        DEALER_BADGE_ANCHOR.y,
        DEALER_BADGE_ANCHOR.z,
      ),
    ),
  ),
);
const MAX_SCALE = 1;
// project() puts a point behind the camera past the far plane.
const FAR_PLANE_NDC = 1;

type Size = { readonly width: number; readonly height: number };
type Span = { readonly start: number; readonly end: number };
type Block = { readonly across: Span; readonly down: Span };

/** What a name can't be moved onto, the same for every name. */
export type NameObstacles = {
  /** The corners of each stretch of cards. */
  readonly cardAreas: ReadonlyArray<ReadonlyArray<Anchor>>;
  /** The middle of each bet tag. */
  readonly tags: ReadonlyArray<Anchor>;
};

/** The camera and canvas for one pass over the badges. Make a new one for each pass, since the camera may have moved. */
export type CameraView = {
  readonly camera: Camera;
  readonly position: Vector3;
  readonly canvas: Size;
  /** Where the obstacles on the canvas land, worked out the first time a name needs them. */
  readonly blocksOf: (obstacles: NameObstacles) => ReadonlyArray<Block>;
};

export function cameraView(camera: Camera, canvas: Size): CameraView {
  const known = new Map<NameObstacles, ReadonlyArray<Block>>();
  const view: CameraView = {
    camera,
    // This also refreshes the camera's matrixWorldInverse, which project() reads as it stands.
    position: camera.getWorldPosition(new Vector3()),
    canvas,
    blocksOf(obstacles) {
      const blocks = known.get(obstacles) ?? blocksOnCanvas(obstacles, view);
      known.set(obstacles, blocks);
      return blocks;
    },
  };
  return view;
}

const point = new Vector3();

/** The badge for `anchor` in `view`, or null when it's behind the camera. */
export function badgePlacement(
  anchor: Anchor,
  { camera, position, canvas }: CameraView,
): BadgePlacement | null {
  point.set(anchor.x, anchor.y, anchor.z);
  const distance = point.distanceTo(position);
  point.project(camera);
  if (point.z > FAR_PLANE_NDC) {
    return null;
  }
  return {
    x: ((point.x + 1) / 2) * canvas.width,
    y: ((1 - point.y) / 2) * canvas.height,
    scale: Math.min(MAX_SCALE, FULL_SIZE_DISTANCE / distance),
  };
}

/** The closest a held name comes to the canvas's edge: `sm`, in CSS pixels. */
const NAME_EDGE_GAP = 8;
/** The farthest a held name goes up or down to clear what it only clips, in CSS pixels. */
const NAME_SLIDE = 8;
/** What a name that slid leaves between it and what it cleared, in CSS pixels. */
const SLIDE_GAP = 1;
/** Room for the amount in most bet tags, in CSS pixels. A longer one draws over the name. */
const TAG_SIZE = { width: 60, height: 26 };

/** What decides where a name goes besides its anchor. */
export type NameHold = {
  readonly isYours: boolean;
  /** The middle of the seat's betting box. */
  readonly box: Anchor;
  readonly obstacles: NameObstacles;
};

function spanOf(values: ReadonlyArray<number>): Span {
  return { start: Math.min(...values), end: Math.max(...values) };
}

function spanAround(centre: number, length: number): Span {
  return { start: centre - length / 2, end: centre + length / 2 };
}

function overlaps(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

function isWithin({ start, end }: Span, canvasLength: number): boolean {
  return start >= 0 && end <= canvasLength;
}

/** Where the cards and bet tags land, without what's off the canvas, which a held name passes over unseen. */
function blocksOnCanvas(
  { cardAreas, tags }: NameObstacles,
  view: CameraView,
): ReadonlyArray<Block> {
  const cards = cardAreas.map((corners): Block => {
    const points = corners.flatMap(
      (corner) => badgePlacement(corner, view) ?? [],
    );
    return {
      across: spanOf(points.map(({ x }) => x)),
      down: spanOf(points.map(({ y }) => y)),
    };
  });
  const tagBlocks = tags.flatMap((tag): ReadonlyArray<Block> => {
    const at = badgePlacement(tag, view);
    return at === null
      ? []
      : [
          {
            across: spanAround(at.x, TAG_SIZE.width * at.scale),
            down: spanAround(at.y, TAG_SIZE.height * at.scale),
          },
        ];
  });
  return [...cards, ...tagBlocks].filter(
    ({ across, down }) =>
      overlaps(across, { start: 0, end: view.canvas.width }) &&
      overlaps(down, { start: 0, end: view.canvas.height }),
  );
}

/** `centre` moved off the canvas's edges, and only as far as the first of `blocks` in the way. */
function heldCentre(
  centre: number,
  length: number,
  canvasLength: number,
  blocks: ReadonlyArray<Span>,
): number {
  const lowest = Math.min(
    NAME_EDGE_GAP + length / 2,
    ...blocks.map(({ start }) => start - length / 2),
  );
  const highest = Math.max(
    canvasLength - NAME_EDGE_GAP - length / 2,
    ...blocks.map(({ end }) => end + length / 2),
  );
  return Math.min(Math.max(centre, lowest), highest);
}

/**
 * The placement for a name `plate` in size. While the middle of the seat's
 * box is on the canvas, so is its name, unless cards or a bet tag are in the
 * way, which leave it cut off unless a short slide up or down
 * keeps all of it on the canvas.
 * Yours is always held at the sides.
 */
export function namePlacement(
  anchor: Anchor,
  { isYours, box, obstacles }: NameHold,
  plate: Size,
  view: CameraView,
): BadgePlacement | null {
  const spot = badgePlacement(anchor, view);
  if (spot === null) {
    return null;
  }
  const { canvas } = view;
  const width = plate.width * spot.scale;
  const height = plate.height * spot.scale;
  if (isYours) {
    return { ...spot, x: heldCentre(spot.x, width, canvas.width, []) };
  }
  const middle = badgePlacement(box, view);
  if (
    middle === null ||
    middle.x < 0 ||
    middle.x > canvas.width ||
    middle.y < 0 ||
    middle.y > canvas.height
  ) {
    return spot;
  }
  const blocks = view.blocksOf(obstacles);
  const placedFrom = (fromY: number): BadgePlacement => {
    const x = heldCentre(
      spot.x,
      width,
      canvas.width,
      blocks.flatMap(({ across, down }) =>
        overlaps(down, spanAround(fromY, height)) ? [across] : [],
      ),
    );
    const y = heldCentre(
      fromY,
      height,
      canvas.height,
      blocks.flatMap(({ across, down }) =>
        overlaps(across, spanAround(x, width)) ? [down] : [],
      ),
    );
    return { ...spot, x, y };
  };
  const isWhole = ({ x, y }: BadgePlacement) =>
    isWithin(spanAround(x, width), canvas.width) &&
    isWithin(spanAround(y, height), canvas.height);

  const unslid = placedFrom(spot.y);
  if (isWhole(unslid)) {
    return unslid;
  }
  const reach = height / 2 + SLIDE_GAP;
  const slid = blocks
    .flatMap(({ down }) => [down.start - reach, down.end + reach])
    .filter((y) => Math.abs(y - spot.y) <= NAME_SLIDE)
    .toSorted((a, b) => Math.abs(a - spot.y) - Math.abs(b - spot.y))
    .map(placedFrom)
    .find(isWhole);
  return slid ?? unslid;
}
