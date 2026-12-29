import { Color, MathUtils } from "three";

import { ROOM } from "@/lib/room";
import { TABLE } from "@/lib/table";

type Point = readonly [number, number, number];

/** One of the tubes round the inside of the lamp's housing, facing down. */
export type LampSide = {
  readonly name: string;
  readonly centre: Point;
  readonly along: "x" | "z";
  readonly length: number;
  /** Blender's, for an area light. */
  readonly watts: number;
};

const { halfWidth, halfDepth, height, watts: LAMP_WATTS } = ROOM.lamp;
const WIDTH = 2 * halfWidth;
const DEPTH = 2 * halfDepth;

/** A side's share, since the tubes are as bright all the way round. */
function wattsOf(length: number): number {
  return (LAMP_WATTS * length) / (2 * (WIDTH + DEPTH));
}

/** The lamp over a table, at a seat's brightness, in the table's axes. */
export const LAMP_SIDES: ReadonlyArray<LampSide> = [
  {
    name: "far",
    centre: [0, height, -halfDepth],
    along: "x",
    length: WIDTH,
    watts: wattsOf(WIDTH),
  },
  {
    name: "left",
    centre: [-halfWidth, height, 0],
    along: "z",
    length: DEPTH,
    watts: wattsOf(DEPTH),
  },
  {
    name: "near",
    centre: [0, height, halfDepth],
    along: "x",
    length: WIDTH,
    watts: wattsOf(WIDTH),
  },
  {
    name: "right",
    centre: [halfWidth, height, 0],
    along: "z",
    length: DEPTH,
    watts: wattsOf(DEPTH),
  },
];

export const LAMP_COLOR = new Color(ROOM.lamp.color);

/** Blender's area light sends out this much straight ahead for each watt. */
const CANDELA_PER_WATT = 1 / Math.PI;
/**
 * The share of the lamp's light that comes from the environment map, which has
 * its shape. The rest comes from the spotlights, which have its shadows.
 * Between them they give what the lamp does and no more.
 */
const REFLECTED_SHARE = 0.1;
/** As wide as the housing's opening. A tube's own width would fall between the map's pixels. */
export const REFLECTED_WIDTH = 1.55;

/** How bright a side is in the environment map, in the renderer's own units. */
export function reflectedBrightness({ watts, length }: LampSide): number {
  return (
    (REFLECTED_SHARE * watts * CANDELA_PER_WATT) / (length * REFLECTED_WIDTH)
  );
}

export type LampSpot = {
  readonly name: string;
  readonly position: Point;
  readonly candela: number;
};

/** The middle of the felt, which every spotlight points at. */
export const LAMP_TARGET: Point = [0, TABLE.feltY, 0];

/** What a candela at a point puts on level felt at the table's middle. */
function feltLight([x, y, z]: Point): number {
  const [toX, toY, toZ] = LAMP_TARGET;
  const distance = Math.hypot(x - toX, y - toY, z - toZ);
  return (y - toY) / distance ** 3;
}

const TUBE_STEPS = 64;

/** What a whole side puts on the middle of the felt. It faces down, so it gives less the further off straight down a point is. */
export function sideFeltLight({
  centre,
  along,
  length,
  watts,
}: LampSide): number {
  const [x, y, z] = centre;
  const candela = (watts * CANDELA_PER_WATT) / TUBE_STEPS;
  return Array.from({ length: TUBE_STEPS }, (_, step) => {
    const offset = ((step + 0.5) / TUBE_STEPS - 0.5) * length;
    const from: Point = along === "x" ? [x + offset, y, z] : [x, y, z + offset];
    const drop = y - TABLE.feltY;
    const downward = drop / Math.hypot(from[0], drop, from[2]);
    return candela * downward * feltLight(from);
  }).reduce((total, light) => total + light, 0);
}

/** A spotlight that puts the spotlights' share of `light` on the middle of the felt. */
function spotAt(name: string, position: Point, light: number): LampSpot {
  return {
    name,
    position,
    candela: ((1 - REFLECTED_SHARE) * light) / feltLight(position),
  };
}

/** One for each side, which between them cast the lamp's soft shadows. */
export const LAMP_SPOTS: ReadonlyArray<LampSpot> = LAMP_SIDES.map((side) =>
  spotAt(side.name, side.centre, sideFeltLight(side)),
);

/** How every spotlight is set. */
export const SPOT_SETTINGS = {
  /** Half the cone's width, in radians, and the share of it that fades. */
  angle: MathUtils.degToRad(54),
  penumbra: 0.3,
  /** The share of the cone the shadow map covers: the table and its stools. */
  shadowFocus: 0.48,
  shadowMapSize: 2048,
  /** In the shadow map's pixels. */
  shadowRadius: 2,
} as const;
