import type { Placement } from "@/lib/table";
import type { AssetPath } from "@/scene/common/loaders/loadingProgress";

import type { GameName } from "../../../../apiContract.ts";

export const ROOM_MODEL_PATH: AssetPath = "/assets/models/Room.glb";

/** The lamp over a table, in the table's axes. */
export const ROOM_LAMP_MESH = "RoomLamp";

/** Planes that are never drawn, whose maps are one lamp's light on the floor round a game's table. */
export const FLOOR_LIGHT_MESHES: Readonly<Record<GameName, string>> = {
  blackjack: "BlackjackFloorLight",
  roulette: "RouletteFloorLight",
};

/** The places a floor can have a table at. A floor's number is the sum of its places' bits. */
const FLOOR_PLACES = [
  { bit: 1, x: -26, z: -21 },
  { bit: 2, x: 26, z: -21 },
  { bit: 4, x: -26, z: 21 },
  { bit: 8, x: 26, z: 21 },
] as const;

const FLOOR_COUNT = FLOOR_PLACES.reduce((total, { bit }) => total + bit, 0);

function floorName(number: number): string {
  return `RoomFloor${number}`;
}

/** The whole floor, with a bay at each of these places, or null with none. */
export function floorNode(
  places: ReadonlyArray<Pick<Placement, "x" | "z">>,
): string | null {
  const number = FLOOR_PLACES.filter(({ x, z }) =>
    places.some((place) => place.x === x && place.z === z),
  ).reduce((total, { bit }) => total + bit, 0);
  return number === 0 ? null : floorName(number);
}

/** The nodes the room's file has. */
export const ROOM_NODES: ReadonlyArray<string> = [
  ...Array.from({ length: FLOOR_COUNT }, (_, index) => floorName(index + 1)),
  ...Object.values(FLOOR_LIGHT_MESHES),
  ROOM_LAMP_MESH,
];

/** What the floor is made of, a material each. */
const FLOOR_SURFACES = ["Bay", "Walkway", "Tiles", "Brass"] as const;
export type FloorSurface = (typeof FLOOR_SURFACES)[number];

export function floorSurface(material: string): FloorSurface {
  const surface = FLOOR_SURFACES.find((name) => name === material);
  if (surface === undefined) {
    throw new Error(`The room's floor has nothing made of ${material}`);
  }
  return surface;
}
