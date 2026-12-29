import type { Placement } from "@/lib/table";

import { parseLobbyTable } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Where the camera stands to see the lobby, and what it looks at, with x from the first of its tables along the row. */
export type ArrivalView = { readonly position: Point; readonly target: Point };

export type ArrivalViews = Readonly<
  Record<"wide" | "narrow" | "short" | "upright", ArrivalView>
>;

export const ARRIVAL_VIEWS: Readonly<
  Record<"oneRow" | "twoRows", ArrivalViews>
> = {
  oneRow: {
    wide: {
      position: { x: -36, y: 28, z: 36 },
      target: { x: 22, y: 17, z: -23 },
    },
    /** As `wide`, but tipped down, or a line of light in the ceiling is behind the wordmark. */
    narrow: {
      position: { x: -36, y: 28, z: 36 },
      target: { x: 22, y: 13.5, z: -23 },
    },
    /** A phone on its side, where a label only fits over a table seen from in front. */
    short: {
      position: { x: 16, y: 24, z: 40 },
      target: { x: 22, y: 15, z: -23 },
    },
    upright: {
      position: { x: -72, y: 34, z: -24 },
      target: { x: 21, y: 20, z: -12.7 },
    },
  },
  twoRows: {
    wide: {
      position: { x: -75.2, y: 52.3, z: 69.9 },
      target: { x: 2, y: 29.5, z: 13.9 },
    },
    narrow: {
      position: { x: -75.2, y: 52.3, z: 69.9 },
      target: { x: 7.5, y: 31.9, z: 7.9 },
    },
    /** Down the walkway, or a label over one row covers the other. */
    short: {
      position: { x: -45, y: 14, z: 0 },
      target: { x: 25, y: 12.8, z: 0 },
    },
    upright: {
      position: { x: -145, y: 56, z: 0 },
      target: { x: -45, y: 49.5, z: 0 },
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

/** How much of a light there is in the lobby and at a seat. It goes from one to the other as the camera does. */
export type Level = { readonly lobby: number; readonly seat: number };

/**
 * The hall round the tables, the plan on its floor, its light, and how brightly
 * the tables are drawn in it. Lengths are the scene's, ten to a metre. Colours
 * are what things are painted, or a light's own, and what's on screen is worked
 * out from the two.
 */
export type LobbyLook = {
  /** Four walls and a ceiling, which every camera has to stay inside. */
  readonly hall: {
    /** Its middle, in the lobby's axes. */
    readonly x: number;
    readonly z: number;
    /** Along x, along z and up. */
    readonly length: number;
    readonly width: number;
    readonly height: number;
  };
  /** What shows until the hall is drawn. */
  readonly background: string;
  readonly paint: {
    /** The two ends, across x, and the two sides, which differ so the corners show. */
    readonly wallEnd: string;
    readonly wallSide: string;
    readonly skirting: string;
    readonly ceiling: string;
    readonly floor: string;
    readonly bay: string;
    readonly walkway: string;
  };
  /** How high the line at the foot of the walls is. */
  readonly skirting: number;
  /** The rectangle each table stands in, turned with it. */
  readonly bay: { readonly width: number; readonly depth: number };
  /**
   * What joins the bays: a strip along the lobby's centre line, one from it to
   * each bay, and as much round each bay as the margin. With a margin of 10 its
   * gold is behind the wordmark where blackjack opens.
   */
  readonly walkway: { readonly width: number; readonly margin: number };
  /** The card back's crossed lines, on the walkway, and how much they show. */
  readonly lattice: {
    readonly color: string;
    readonly share: number;
    readonly pitch: number;
    readonly width: number;
  };
  /** Gold set into the floor along both edges of the walkway. Its gold, and how it turns with the view, are the card back's foil. */
  readonly trim: {
    readonly width: number;
    /** The dark joint either side of it. */
    readonly joint: number;
    readonly jointColor: string;
    /** What the gold is multiplied by. In a dim light it goes olive or brown without it. */
    readonly tint: string;
    /** How far along the floor the gold turns once. */
    readonly spread: number;
    /** How much of the gold's light is left between where it shines. */
    readonly dull: number;
    readonly light: Level;
    /** The brightest of it, and how much of a rainbow there is around that. */
    readonly glint: Level;
    readonly rainbow: number;
  };
  /** Lines of light in the ceiling, along x and evenly spaced. */
  readonly lines: { readonly count: number; readonly width: number };
  readonly light: {
    /** Under this much light every colour of light is white, so that shade stays black and only what's lit is warm. */
    readonly warmFrom: number;
    /** What reaches everything, and the shares of it that are left at the foot of a wall, in the corners, on the floor and on the ceiling. */
    readonly room: {
      readonly color: string;
      readonly level: Level;
      readonly foot: number;
      readonly corner: number;
      readonly floor: number;
      readonly ceiling: number;
    };
    /** Down the walls from the ceiling, and how far down there's a third of it left. */
    readonly wash: {
      readonly color: string;
      readonly level: Level;
      readonly reach: number;
    };
    /** The ceiling's lines themselves, and the share of it that lights the ceiling by them. */
    readonly lines: {
      readonly color: string;
      readonly level: Level;
      readonly glow: number;
    };
    /** From over each table onto its bay: whole within the one share of the bay's size, and gone at the other. */
    readonly pool: {
      readonly color: string;
      readonly level: Level;
      readonly whole: number;
      readonly gone: number;
    };
    /** What comes off the lit bays onto the hall, and how far from one there's half of it left. */
    readonly bounce: { readonly level: Level; readonly reach: number };
    /**
     * From along the trim over the walkway, how far there's a third of it left,
     * and the share of it the crossed lines take, which would be too bright in
     * all of it. Then the same outside, on the floor and on the bays.
     */
    readonly strip: {
      readonly color: string;
      readonly level: Level;
      readonly reach: number;
      readonly onLattice: number;
      readonly outside: Level;
      readonly outsideReach: number;
    };
  };
  /** How many times the game's own light each table is drawn at in the lobby. */
  readonly brightness: Readonly<Record<GameName | "stools", number>>;
  /** The line of light under the rail of the table you point at, and how many times as tall as it's modelled. */
  readonly edge: { readonly color: string; readonly stretch: number };
};

export const LOBBY_LOOK: LobbyLook = {
  hall: { x: 110, z: 0, length: 1420, width: 980, height: 130 },
  background: "#141312",
  paint: {
    wallEnd: "#f4f2ee",
    wallSide: "#ebe9e5",
    skirting: "#26262a",
    ceiling: "#e9e7e3",
    floor: "#d9d5cd",
    bay: "#e9e5dd",
    walkway: "#131313",
  },
  skirting: 2,
  bay: { width: 42, depth: 32 },
  walkway: { width: 10, margin: 12 },
  lattice: { color: "#e0b850", share: 0.34, pitch: 2.5, width: 0.18 },
  trim: {
    width: 1,
    joint: 0.22,
    jointColor: "#0c0b0c",
    tint: "#fff0c6",
    spread: 55,
    dull: 0.16,
    light: { lobby: 0.55, seat: 0.18 },
    glint: { lobby: 0.45, seat: 0.07 },
    rainbow: 0.15,
  },
  lines: { count: 3, width: 9 },
  light: {
    warmFrom: 0.5,
    room: {
      color: "#fff6ee",
      level: { lobby: 0.013, seat: 0.0018 },
      foot: 0.7,
      corner: 0.75,
      floor: 0.7,
      ceiling: 0.45,
    },
    wash: { color: "#fff0dc", level: { lobby: 0.42, seat: 0.008 }, reach: 36 },
    lines: { color: "#ffd6a6", level: { lobby: 1.1, seat: 0.1 }, glow: 0.1 },
    pool: {
      color: "#ffebd3",
      level: { lobby: 1.5, seat: 0.012 },
      whole: 0.3,
      gone: 1.5,
    },
    bounce: { level: { lobby: 0.018, seat: 0.001 }, reach: 50 },
    strip: {
      color: "#ffeccf",
      level: { lobby: 26, seat: 4.5 },
      reach: 1.3,
      onLattice: 0.1,
      outside: { lobby: 0.12, seat: 0.012 },
      outsideReach: 0.6,
    },
  },
  brightness: { blackjack: 8, stools: 4.2, roulette: 5.6 },
  edge: { color: "#fff3da", stretch: 3 },
};
