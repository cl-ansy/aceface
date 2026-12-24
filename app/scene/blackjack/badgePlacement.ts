import { Vector3 } from "three";
import type { Camera } from "three";

import { TABLE } from "@/lib/table";
import { DEALER_BADGE_ANCHOR } from "@/scene/blackjack/layout";
import type { Anchor } from "@/scene/blackjack/layout";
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

/** The badge for `anchor` as `camera` sees it, or null when it's behind the camera. */
export function badgePlacement(
  anchor: Anchor,
  camera: Camera,
  size: { readonly width: number; readonly height: number },
): BadgePlacement | null {
  const world = new Vector3(anchor.x, anchor.y, anchor.z);
  const distance = world.distanceTo(camera.getWorldPosition(new Vector3()));
  const ndc = world.clone().project(camera);
  if (ndc.z > FAR_PLANE_NDC) {
    return null;
  }
  return {
    x: ((ndc.x + 1) / 2) * size.width,
    y: ((1 - ndc.y) / 2) * size.height,
    scale: Math.min(MAX_SCALE, FULL_SIZE_DISTANCE / distance),
  };
}

/** The closest a held name comes to the canvas's edge: `sm`, in CSS pixels. */
const NAME_EDGE_GAP = 8;
/** Room for the amount in most bet tags, in CSS pixels. A longer one draws over the name. */
const TAG_SIZE = { width: 60, height: 26 };

type Size = { readonly width: number; readonly height: number };
type Span = { readonly start: number; readonly end: number };
type Block = { readonly across: Span; readonly down: Span };

/** What decides where a name goes besides its anchor. */
export type NameHold = {
  readonly isYours: boolean;
  /** The middle of the seat's betting box. */
  readonly box: Anchor;
  /** The corners of each stretch of cards that the name can't be moved onto. */
  readonly cardAreas: ReadonlyArray<ReadonlyArray<Anchor>>;
  /** The middle of each bet tag, which the name can't be moved under. */
  readonly tags: ReadonlyArray<Anchor>;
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
 * way, which leave it cut off. Yours is always held at the sides.
 */
export function namePlacement(
  anchor: Anchor,
  { isYours, box, cardAreas, tags }: NameHold,
  plate: Size,
  camera: Camera,
  canvas: Size,
): BadgePlacement | null {
  const spot = badgePlacement(anchor, camera, canvas);
  if (spot === null) {
    return null;
  }
  const width = plate.width * spot.scale;
  const height = plate.height * spot.scale;
  if (isYours) {
    return { ...spot, x: heldCentre(spot.x, width, canvas.width, []) };
  }
  const middle = badgePlacement(box, camera, canvas);
  if (
    middle === null ||
    middle.x < 0 ||
    middle.x > canvas.width ||
    middle.y < 0 ||
    middle.y > canvas.height
  ) {
    return spot;
  }
  const cards = cardAreas.map((corners): Block => {
    const points = corners.flatMap(
      (corner) => badgePlacement(corner, camera, canvas) ?? [],
    );
    return {
      across: spanOf(points.map(({ x }) => x)),
      down: spanOf(points.map(({ y }) => y)),
    };
  });
  const tagBlocks = tags.flatMap((tag): ReadonlyArray<Block> => {
    const at = badgePlacement(tag, camera, canvas);
    return at === null
      ? []
      : [
          {
            across: spanAround(at.x, TAG_SIZE.width * at.scale),
            down: spanAround(at.y, TAG_SIZE.height * at.scale),
          },
        ];
  });
  // A held name passes over what's off the canvas unseen.
  const blocks = [...cards, ...tagBlocks].filter(
    ({ across, down }) =>
      overlaps(across, { start: 0, end: canvas.width }) &&
      overlaps(down, { start: 0, end: canvas.height }),
  );
  const x = heldCentre(
    spot.x,
    width,
    canvas.width,
    blocks.flatMap(({ across, down }) =>
      overlaps(down, spanAround(spot.y, height)) ? [across] : [],
    ),
  );
  const y = heldCentre(
    spot.y,
    height,
    canvas.height,
    blocks.flatMap(({ across, down }) =>
      overlaps(across, spanAround(x, width)) ? [down] : [],
    ),
  );
  return { ...spot, x, y };
}
