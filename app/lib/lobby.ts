import type { Placement } from "@/lib/table";

import { parseLobbyTable } from "../../apiContract.ts";
import type { GameName } from "../../apiContract.ts";

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Where the camera stands to see the lobby, and what it looks at. */
export type ArrivalView = { readonly position: Point; readonly target: Point };

export const ARRIVAL_VIEWS: Readonly<Record<"wide" | "upright", ArrivalView>> =
  {
    wide: {
      position: { x: -48, y: 24, z: 21 },
      target: { x: -5, y: 9, z: -23 },
    },
    upright: {
      position: { x: -88, y: 34, z: -23 },
      target: { x: -5, y: 14, z: -14 },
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

/** Everything about how the lobby looks. Colours are as they are on screen, before a seat dims them. */
export type LobbyLook = {
  readonly floor: {
    readonly color: string;
    /** How far from the camera it starts to fade into the horizon, and where it's gone. */
    readonly fadeStart: number;
    readonly fadeEnd: number;
  };
  /** What's behind the tables, from the horizon up. Heights are in degrees over it, and a lobby's camera sees about 16. */
  readonly backdrop: {
    readonly glow: string;
    readonly glowHeight: number;
    /** Which way it's strongest, in degrees from +x toward +z, and its share of that the other way. */
    readonly glowTurn: number;
    readonly glowBehind: number;
    readonly middle: string;
    readonly middleHeight: number;
    readonly top: string;
  };
  /** The round each table stands on. Its colour multiplies the floor's, so white is no round at all. */
  readonly round: {
    readonly color: string;
    readonly radius: number;
    /** How many times brighter the floor is by the table, up to 2, and how far out that's gone. */
    readonly light: number;
    readonly lightRadius: number;
  };
  /** How many times the game's own light each table is drawn at in the lobby. */
  readonly brightness: Readonly<Record<GameName | "stools", number>>;
  /** The header's wordmark, which stands straight on the backdrop. */
  readonly wordmark: "light" | "dark";
  /** The share of its light the floor and the backdrop keep at a seat. */
  readonly seatLight: number;
};

export const LOBBY_LOOKS = {
  dusk: {
    floor: { color: "#27324f", fadeStart: 20, fadeEnd: 260 },
    backdrop: {
      glow: "#f4ab78",
      glowHeight: 2.6,
      glowTurn: -35,
      glowBehind: 0.45,
      middle: "#6d6a94",
      middleHeight: 8,
      top: "#14294f",
    },
    round: { color: "#aeb0c2", radius: 19.5, light: 1.32, lightRadius: 40 },
    brightness: { blackjack: 8, stools: 3.5, roulette: 5 },
    wordmark: "light",
    seatLight: 0.3,
  },
  daylight: {
    floor: { color: "#dedad2", fadeStart: 20, fadeEnd: 260 },
    backdrop: {
      glow: "#fffaf0",
      glowHeight: 5,
      glowTurn: -35,
      glowBehind: 0.7,
      middle: "#ece6db",
      middleHeight: 10,
      top: "#cbc8c1",
    },
    round: { color: "#aebfbc", radius: 19.5, light: 1.04, lightRadius: 40 },
    brightness: { blackjack: 8, stools: 3.5, roulette: 5 },
    wordmark: "dark",
    seatLight: 0.16,
  },
  teal: {
    floor: { color: "#1a4a4c", fadeStart: 20, fadeEnd: 260 },
    backdrop: {
      glow: "#8fcdbd",
      glowHeight: 3.5,
      glowTurn: -35,
      glowBehind: 0.45,
      middle: "#2f7f7c",
      middleHeight: 9,
      top: "#0d3d43",
    },
    round: { color: "#9fb0b0", radius: 19.5, light: 1.28, lightRadius: 40 },
    brightness: { blackjack: 8, stools: 3.5, roulette: 5 },
    wordmark: "light",
    seatLight: 0.3,
  },
} satisfies Record<string, LobbyLook>;

export type LobbyLookName = keyof typeof LOBBY_LOOKS;
