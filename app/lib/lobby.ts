import type { Placement } from "@/lib/table";

import { parseLobbyTable } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Where the camera stands to see the lobby, and what it looks at. */
export type ArrivalView = { readonly position: Point; readonly target: Point };

export const ARRIVAL_VIEWS: Readonly<
  Record<"wide" | "short" | "upright", ArrivalView>
> = {
  wide: {
    position: { x: -52, y: 30, z: 26 },
    target: { x: -4, y: 12, z: -23 },
  },
  /** A phone on its side, where a label only fits over a table seen from in front. */
  short: {
    position: { x: -10, y: 24, z: 32 },
    target: { x: -4, y: 11, z: -23 },
  },
  upright: {
    position: { x: -88, y: 34, z: -23 },
    target: { x: -5, y: 13, z: -12 },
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

/**
 * The hall round the tables, the plan on its floor, and how brightly the
 * tables are drawn in it. Colours are as they are on screen, before a seat dims
 * them, and lengths are the scene's, ten to a metre.
 */
export type LobbyLook = {
  /** Four walls with no ceiling, which every camera has to stay inside. */
  readonly hall: {
    /** Its middle, in the lobby's axes. */
    readonly x: number;
    readonly z: number;
    /** Along x, along z and up. */
    readonly length: number;
    readonly width: number;
    readonly height: number;
  };
  readonly wall: {
    /** The two ends, across x, and the two sides, which differ so the corners show. */
    readonly end: string;
    readonly side: string;
    /** The upright seams between panels, and how far apart they are. */
    readonly seam: string;
    readonly seamWidth: number;
    readonly panel: number;
  };
  /** Over the walls: at the horizon, and from so many degrees up. */
  readonly sky: {
    readonly low: string;
    readonly high: string;
    readonly highAt: number;
  };
  readonly floor: string;
  /** The share of its light that's left where the floor and the walls meet, and how far from there it's back. */
  readonly corner: { readonly light: number; readonly reach: number };
  /** The rectangle each table stands in, turned with it, and the line round it. */
  readonly bay: {
    readonly width: number;
    readonly depth: number;
    readonly color: string;
    readonly line: string;
    readonly lineWidth: number;
    /** From the bay's edge in to the line's middle. */
    readonly lineInset: number;
  };
  /** What joins the bays: a strip along the lobby's centre line, one from it to each bay, and as much round each bay as the margin. */
  readonly walkway: {
    readonly color: string;
    readonly width: number;
    readonly margin: number;
  };
  /** How many times the game's own light each table is drawn at in the lobby. */
  readonly brightness: Readonly<Record<GameName | "stools", number>>;
  /** The line of light under the rail of the table you point at. */
  readonly edge: string;
  /** At a seat the hall is multiplied by the light, after its colours are deepened by the saturation, so the dark doesn't turn them grey. */
  readonly seat: { readonly light: string; readonly saturation: number };
};

const DAYLIGHT = {
  hall: { x: 160, z: 0, length: 900, width: 760, height: 95 },
  wall: {
    end: "#f5f2ea",
    side: "#e9e4d9",
    seam: "#d3ccbe",
    seamWidth: 1,
    panel: 60,
  },
  sky: { low: "#e9f1f4", high: "#b9d6e8", highAt: 14 },
  floor: "#dcd7cc",
  corner: { light: 0.9, reach: 50 },
  brightness: { blackjack: 8, stools: 3.5, roulette: 5 },
  edge: "#dcb35c",
  seat: { light: "#545250", saturation: 2.2 },
} as const;

export const LOBBY_LOOKS = {
  walkway: {
    ...DAYLIGHT,
    bay: {
      width: 42,
      depth: 32,
      color: "#ebe6dc",
      line: "#f6f2ea",
      lineWidth: 0.6,
      lineInset: 0.3,
    },
    walkway: { color: "#8fb1c6", width: 10, margin: 10 },
  },
  rugs: {
    ...DAYLIGHT,
    bay: {
      width: 42,
      depth: 32,
      color: "#a3c2d4",
      line: "#eef4f6",
      lineWidth: 0.6,
      lineInset: 2,
    },
    walkway: { color: "#c3d6df", width: 5, margin: 0 },
  },
} satisfies Record<string, LobbyLook>;

export type LobbyLookName = keyof typeof LOBBY_LOOKS;
