import { Vector3, Vector4 } from "three";
import type { Camera } from "three";

import { spotPoint, ZEROS_TIP_X } from "@/lib/rouletteSpots";
import { ROULETTE_TABLE } from "@/lib/rouletteTable";
import { BAR_BREAKPOINT_REM } from "@/lib/viewport";
import type { Box, ScreenPoint } from "@/lobby/labelPlaces";
import {
  BAR_PX,
  BETS_PANEL_PX,
  betsTopPx,
  CORNER_PX,
  isBesideWheel,
  NUMBER_RING,
  RECENT_NUMBERS_PX,
} from "@/scene/roulette/camera/views";
import type { ScreenSize } from "@/scene/roulette/camera/views";

/** What a phone's notch and rounded corners take from each side. */
export type Insets = {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
};

export type SwitchPlace = {
  readonly left: number;
  readonly top: number;
  /** Which of its edges has the notch toward what it shows you. */
  readonly notchSide: "left" | "right" | "top" | "bottom";
  /** How far along that edge the notch is. */
  readonly notch: number;
};

type Shape = ReadonlyArray<ScreenPoint>;
type Edge = readonly [ScreenPoint, ScreenPoint];

const { felt, layout, wheel, ball } = ROULETTE_TABLE;

/** Between the button, its notch included, and the print, the numbers or the rest of the HUD. */
const GAP_PX = 8;
/** The same where that would send it further than `ROOMY_REACH_PX` away, as beside the wheel on a short phone. */
const TIGHT_GAP_PX = 1;
const ROOMY_REACH_PX = 40;
/** `bar`, from which the players are listed under the corner. */
const PLAYERS_WIDTH_PX = BAR_BREAKPOINT_REM * 16;
/** How far the notch sticks out. */
export const NOTCH_TIP_PX = 7.5;
/** Half the notch and a little more, which keeps it off a corner. */
const NOTCH_INSET_PX = 12;
/** From the bowl's rim, or from the zeros, to the middle of the button. */
const ANCHOR_GAP = 0.5;
const RING_POINTS = 32;
/** How many half screens off a point behind the camera counts as. */
const BEHIND_REACH = 100;
/** Closer than this to an outline is on it, and not inside. */
const ON_EDGE = 1e-6;

/** Out to where the ball runs in the bowl's groove. */
const BOWL_RADIUS = (ball.path[0]?.radius ?? 0) + ball.radius;
const WHEEL_ANCHOR = new Vector3(
  wheel.x + BOWL_RADIUS + ANCHOR_GAP,
  felt.y,
  wheel.z,
);
const LAYOUT_ANCHOR = new Vector3(
  ZEROS_TIP_X - ANCHOR_GAP,
  felt.y,
  layout.zeros.splitZ,
);
const WHEEL_MIDDLE = new Vector3(wheel.x, NUMBER_RING.y, wheel.z);
const LAYOUT_MIDDLE = new Vector3(spotPoint("17").x, felt.y, spotPoint("17").z);

function feltBox(minX: number, maxX: number, minZ: number, maxZ: number) {
  return [
    new Vector3(minX, felt.y, minZ),
    new Vector3(maxX, felt.y, minZ),
    new Vector3(maxX, felt.y, maxZ),
    new Vector3(minX, felt.y, maxZ),
  ];
}

const FIRST_STREET_X = layout.streetXs[0] ?? 0;
const LAST_STREET_X = layout.streetXs.at(-1) ?? 0;
/** What takes a chip, with the gap before the dozens, and the numbers round the wheel. */
const KEPT_CLEAR: ReadonlyArray<ReadonlyArray<Vector3>> = [
  feltBox(
    ZEROS_TIP_X,
    layout.columnBetsMaxX,
    layout.columnZs[0] ?? 0,
    layout.dozens.minZ,
  ),
  feltBox(
    FIRST_STREET_X,
    LAST_STREET_X,
    layout.dozens.minZ,
    layout.evenMoney.maxZ,
  ),
  Array.from({ length: RING_POINTS }, (_, index) => {
    const angle = (index * 2 * Math.PI) / RING_POINTS;
    return new Vector3(
      wheel.x + Math.sin(angle) * NUMBER_RING.radius,
      NUMBER_RING.y,
      wheel.z + Math.cos(angle) * NUMBER_RING.radius,
    );
  }),
];

/** What the HUD leaves of the screen, with the lists in it or not, so nothing moves as they come and go. */
export function freeArea(screen: ScreenSize, insets: Insets): Box {
  const hasSideList = isBesideWheel(screen) || screen.width >= PLAYERS_WIDTH_PX;
  const footPx = isBesideWheel(screen) ? BAR_PX : betsTopPx(screen);
  return {
    left: insets.left + RECENT_NUMBERS_PX,
    top: CORNER_PX,
    right: screen.width - insets.right - (hasSideList ? BETS_PANEL_PX : 0),
    bottom: screen.height - footPx - insets.bottom,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function toPixels(
  x: number,
  y: number,
  { width, height }: ScreenSize,
): ScreenPoint {
  return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
}

function clipPoint(point: Vector3, camera: Camera): Vector4 {
  return new Vector4(point.x, point.y, point.z, 1)
    .applyMatrix4(camera.matrixWorldInverse)
    .applyMatrix4(camera.projectionMatrix);
}

/** Where a point is on the screen. One that's off it, or behind the camera, is on the edge that way. */
function towards(
  point: Vector3,
  camera: Camera,
  screen: ScreenSize,
): ScreenPoint {
  const { x, y, w } = clipPoint(point, camera);
  const reach = Math.max(w, Math.abs(x), Math.abs(y));
  return toPixels(x / reach, y / reach, screen);
}

/** Where a point is, on the screen or off it. One behind the camera is a long way off. */
function farPoint(
  point: Vector3,
  camera: Camera,
  screen: ScreenSize,
): ScreenPoint {
  const { x, y, w } = clipPoint(point, camera);
  const depth = w > 0 ? w : Math.hypot(x, y) / BEHIND_REACH;
  return toPixels(x / depth, y / depth, screen);
}

function outlineOf(
  points: ReadonlyArray<Vector3>,
  camera: Camera,
  screen: ScreenSize,
): Shape {
  return points.flatMap((point) => {
    const { x, y, w } = clipPoint(point, camera);
    return w > 0 ? [toPixels(x / w, y / w, screen)] : [];
  });
}

/** Which side of the line from `a` to `b` a point is on, by its sign. */
function sideOf(a: ScreenPoint, b: ScreenPoint, point: ScreenPoint): number {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
}

function halfHull(sorted: Shape): Shape {
  const hull: Array<ScreenPoint> = [];
  for (const point of sorted) {
    for (
      let last = hull.at(-1), before = hull.at(-2);
      last !== undefined &&
      before !== undefined &&
      sideOf(before, last, point) <= 0;
      last = hull.at(-1), before = hull.at(-2)
    ) {
      hull.pop();
    }
    hull.push(point);
  }
  return hull.slice(0, -1);
}

/** The line round all of these, with every inside on its positive side. */
function hullOf(points: Shape): Shape {
  const sorted = points.toSorted((a, b) => a.x - b.x || a.y - b.y);
  return [...halfHull(sorted), ...halfHull(sorted.toReversed())];
}

function edgesOf(shape: Shape): ReadonlyArray<Edge> {
  return shape.map((point, index) => [
    point,
    shape[(index + 1) % shape.length] ?? point,
  ]);
}

function nearestOn([a, b]: Edge, point: ScreenPoint): ScreenPoint {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const length = x * x + y * y;
  const along =
    length === 0
      ? 0
      : clamp(((point.x - a.x) * x + (point.y - a.y) * y) / length, 0, 1);
  return { x: a.x + x * along, y: a.y + y * along };
}

function crossing([a, b]: Edge, [c, d]: Edge): ReadonlyArray<ScreenPoint> {
  const ofC = sideOf(a, b, c);
  const ofD = sideOf(a, b, d);
  if (ofC * ofD > 0 || sideOf(c, d, a) * sideOf(c, d, b) > 0 || ofC === ofD) {
    return [];
  }
  const along = ofC / (ofC - ofD);
  return [{ x: c.x + (d.x - c.x) * along, y: c.y + (d.y - c.y) * along }];
}

/** The nearest point to this one in `area` and in none of the shapes, or null. It's the point itself, or on their edges. */
function nearestClear(
  point: ScreenPoint,
  area: Box,
  shapes: ReadonlyArray<Shape>,
): ScreenPoint | null {
  const isClear = ({ x, y }: ScreenPoint) =>
    x >= area.left - ON_EDGE &&
    x <= area.right + ON_EDGE &&
    y >= area.top - ON_EDGE &&
    y <= area.bottom + ON_EDGE &&
    !shapes.some((shape) =>
      edgesOf(shape).every(([a, b]) => sideOf(a, b, { x, y }) > ON_EDGE),
    );
  if (isClear(point)) {
    return point;
  }
  const edges = [
    ...shapes,
    [
      { x: area.left, y: area.top },
      { x: area.right, y: area.top },
      { x: area.right, y: area.bottom },
      { x: area.left, y: area.bottom },
    ],
  ].flatMap(edgesOf);
  const off = ({ x, y }: ScreenPoint) => Math.hypot(x - point.x, y - point.y);
  return [
    ...edges.map((edge) => nearestOn(edge, point)),
    ...edges.flatMap((edge, index) =>
      edges.slice(index + 1).flatMap((other) => crossing(edge, other)),
    ),
  ]
    .filter(isClear)
    .reduce<ScreenPoint | null>(
      (nearest, each) =>
        nearest === null || off(each) < off(nearest) ? each : nearest,
      null,
    );
}

type Side = SwitchPlace["notchSide"];

function sideToward(
  target: ScreenPoint,
  from: ScreenPoint,
  { width, height }: ScreenSize,
): Side {
  const x = target.x - from.x;
  const y = target.y - from.y;
  if (Math.abs(x) * height > Math.abs(y) * width) {
    return x < 0 ? "left" : "right";
  }
  return y < 0 ? "top" : "bottom";
}

/** How far along its edge the notch is, for a target this far from the button's middle. */
function notchAlong(toTarget: number, edge: number): number {
  return clamp(toTarget + edge / 2, NOTCH_INSET_PX, edge - NOTCH_INSET_PX);
}

/** What the button takes up each way from its middle, with its notch and this much round both. */
function reachOf(button: ScreenSize, notchSide: Side, gap: number): Box {
  const reach = (side: Side, half: number) =>
    half + gap + (side === notchSide ? NOTCH_TIP_PX : 0);
  return {
    left: reach("left", button.width / 2),
    top: reach("top", button.height / 2),
    right: reach("right", button.width / 2),
    bottom: reach("bottom", button.height / 2),
  };
}

/** Where the button's middle can be with all of it in the free area. */
function areaFor(free: Box, reach: Box): Box {
  return {
    left: free.left + reach.left,
    top: free.top + reach.top,
    right: free.right - reach.right,
    bottom: free.bottom - reach.bottom,
  };
}

function heldIn({ left, top, right, bottom }: Box, { x, y }: ScreenPoint) {
  return { x: clamp(x, left, right), y: clamp(y, top, bottom) };
}

/** Where the middle of the button goes to be clear of these outlines, or null when it's in the way everywhere. */
function clearMiddle(
  anchor: ScreenPoint,
  outlines: ReadonlyArray<Shape>,
  free: Box,
  reach: Box,
): ScreenPoint | null {
  const area = areaFor(free, reach);
  // Grown by what the button takes up, so only its middle has to be clear.
  const grown = outlines.map((outline) =>
    hullOf(
      outline.flatMap(({ x, y }) => [
        { x: x - reach.right, y: y - reach.bottom },
        { x: x + reach.left, y: y - reach.bottom },
        { x: x + reach.left, y: y + reach.top },
        { x: x - reach.right, y: y + reach.top },
      ]),
    ),
  );
  return nearestClear(heldIn(area, anchor), area, grown);
}

/**
 * Where the button goes: on the felt beside what it shows you, or at the edge
 * of the free area that way, moved over as little as clears the bets and the
 * wheel's numbers. When nowhere does, as with the camera close to the layout,
 * it stays at that edge.
 */
export function viewSwitchPlace(
  isWheelInView: boolean,
  button: ScreenSize,
  free: Box,
  camera: Camera,
  screen: ScreenSize,
): SwitchPlace {
  const anchor = towards(
    isWheelInView ? LAYOUT_ANCHOR : WHEEL_ANCHOR,
    camera,
    screen,
  );
  const target = farPoint(
    isWheelInView ? LAYOUT_MIDDLE : WHEEL_MIDDLE,
    camera,
    screen,
  );
  const outlines = KEPT_CLEAR.flatMap((points) => {
    const outline = outlineOf(points, camera, screen);
    return outline.length === 0 ? [] : [outline];
  });
  const notchSide = sideToward(target, heldIn(free, anchor), button);
  const tightReach = reachOf(button, notchSide, TIGHT_GAP_PX);
  const tight = clearMiddle(anchor, outlines, free, tightReach);
  const roomy = clearMiddle(
    anchor,
    outlines,
    free,
    reachOf(button, notchSide, GAP_PX),
  );
  const isRoomyNear =
    roomy !== null &&
    tight !== null &&
    Math.hypot(roomy.x - tight.x, roomy.y - tight.y) <= ROOMY_REACH_PX;
  const middle =
    (isRoomyNear ? roomy : tight) ?? heldIn(areaFor(free, tightReach), anchor);
  return {
    left: middle.x - button.width / 2,
    top: middle.y - button.height / 2,
    notchSide,
    notch:
      notchSide === "left" || notchSide === "right"
        ? notchAlong(target.y - middle.y, button.height)
        : notchAlong(target.x - middle.x, button.width),
  };
}
