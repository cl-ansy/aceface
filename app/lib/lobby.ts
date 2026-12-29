import type { Placement, TablePoint } from "@/lib/table";

import { parseLobbyTable } from "../../apiContract.ts";

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Where the camera stands to see the lobby, and what it looks at. */
export type ArrivalView = { readonly position: Point; readonly target: Point };

export type LobbyMeasures = {
  readonly height: number;
  /** From the lobby's centre line to a bay's outer wall. */
  readonly bayDepth: number;
  /** Each bay's middle on the centre line. Unturned, its outer wall is toward -z. */
  readonly bays: ReadonlyArray<Placement>;
  readonly barEnd: Placement;
  readonly entryEnd: Placement;
  /** The plane of the sign, which faces -x. */
  readonly signX: number;
  /** The lowest point of a table's lamp. */
  readonly lampFootY: number;
  readonly arrival: {
    readonly desktop: ArrivalView;
    readonly phone: ArrivalView;
  };
};

/** Lobby.glb's measures, from aceface-assets' lobby-measures.json (1e85d2c). */
export const LOBBY: LobbyMeasures = {
  height: 30,
  bayDepth: 40,
  bays: [
    { x: -26, z: 0, rotationY: 0 },
    { x: 26, z: 0, rotationY: 0 },
    { x: -26, z: 0, rotationY: Math.PI },
    { x: 26, z: 0, rotationY: Math.PI },
  ],
  barEnd: { x: 52, z: 0, rotationY: 0 },
  entryEnd: { x: -52, z: 0, rotationY: 0 },
  signX: 58,
  lampFootY: 22.8,
  arrival: {
    desktop: {
      position: { x: -66, y: 22, z: 2 },
      target: { x: -8, y: 12.6, z: -8 },
    },
    phone: {
      position: { x: -68, y: 26.5, z: -23 },
      target: { x: -8.8, y: 19.2, z: -16.8 },
    },
  },
};

/**
 * Where each of a lobby's tables stands, by the end of its name. Everything
 * that belongs to a table reads its place from here, so a table moves or is
 * added by changing this alone.
 */
export const TABLE_PLACES: Readonly<Record<string, Placement>> = {
  "roulette-1": { x: -26, z: -21, rotationY: Math.PI },
  "blackjack-1": { x: 26, z: -21, rotationY: 0 },
};

/** Where a lobby's table stands, by its whole name, or undefined for one the lobby has no place for. */
export function tablePlace(name: string): Placement | undefined {
  const table = parseLobbyTable(name);
  return table === null
    ? undefined
    : TABLE_PLACES[`${table.game}-${table.number}`];
}

/** Whether a point is on the far side of a bay's outer wall. */
export function isBehindWall(
  { x, z, rotationY }: Placement,
  point: TablePoint,
): boolean {
  const towardAisle =
    (point.x - x) * Math.sin(rotationY) + (point.z - z) * Math.cos(rotationY);
  return towardAisle < -LOBBY.bayDepth;
}
