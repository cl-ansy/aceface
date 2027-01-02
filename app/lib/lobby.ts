import type { Placement } from "@/lib/table";

import { parseLobbyTable } from "../../apiContract.ts";

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Where the camera stands to see the lobby, and what it looks at, with x from the first of its tables along the row. */
export type ArrivalView = { readonly position: Point; readonly target: Point };

export type ArrivalViews = Readonly<
  Record<"wide" | "narrow" | "short" | "upright", ArrivalView>
>;

/** A phone's are tilted so that two tables have room for a label. */
export const ARRIVAL_VIEWS: Readonly<
  Record<"oneRow" | "twoRows", ArrivalViews>
> = {
  oneRow: {
    wide: {
      position: { x: -24.5, y: 36.8, z: 35.1 },
      target: { x: 10, y: 4, z: -16.1 },
    },
    narrow: {
      position: { x: -30.9, y: 38.6, z: 33.9 },
      target: { x: 10.9, y: 4, z: -15.9 },
    },
    /** A phone on its side, where a label only fits over a table seen from in front. */
    short: {
      position: { x: 16, y: 24, z: 44 },
      target: { x: 24, y: 17.5, z: -23 },
    },
    upright: {
      position: { x: -72, y: 30, z: -24 },
      target: { x: 21, y: 20, z: -12.7 },
    },
  },
  twoRows: {
    wide: {
      position: { x: -63.3, y: 38.3, z: 55.8 },
      target: { x: 17.5, y: 4, z: 7.2 },
    },
    narrow: {
      position: { x: -52.1, y: 41.2, z: 65.6 },
      target: { x: 7.2, y: 4, z: 12.2 },
    },
    /** Down the walkway, or a label over one row covers the other. */
    short: {
      position: { x: -64, y: 26, z: -2 },
      target: { x: 25, y: 23, z: -2 },
    },
    upright: {
      position: { x: -145, y: 34, z: 0 },
      target: { x: -45, y: 38, z: 0 },
    },
  },
};

/** The first of a public lobby's tables along the row. */
export const FIRST_PLACE: Placement = { x: -26, z: -21, rotationY: Math.PI };

/**
 * Where each of a lobby's tables stands, by the end of its name. Everything
 * that belongs to a table reads its place from here, so a table moves or is
 * added by changing this alone. The two games go round one square from opposite
 * ends, so four tables of any kind fill it and three leave out a corner. Two
 * names share each corner, and they're never in one lobby while it has four
 * tables at most.
 */
export const TABLE_PLACES: Readonly<Record<string, Placement>> = {
  "roulette-1": FIRST_PLACE,
  "roulette-2": { x: -26, z: 21, rotationY: 0 },
  "roulette-3": { x: 26, z: 21, rotationY: 0 },
  "roulette-4": { x: 26, z: -21, rotationY: Math.PI },
  "blackjack-1": { x: 26, z: -21, rotationY: 0 },
  "blackjack-2": { x: 26, z: 21, rotationY: Math.PI },
  "blackjack-3": { x: -26, z: 21, rotationY: Math.PI },
  "blackjack-4": { x: -26, z: -21, rotationY: 0 },
};

/** Where a lobby's table stands, by its whole name, or undefined for one the lobby has no place for. */
export function tablePlace(name: string): Placement | undefined {
  const table = parseLobbyTable(name);
  return table === null
    ? undefined
    : TABLE_PLACES[`${table.game}-${table.number}`];
}

/** The line under the rail of the table you point at, in the accent, and how many times as tall as it's modelled. */
export const EDGE_LOOK = { color: "#dcb35c", stretch: 3 } as const;
