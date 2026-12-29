/** Aceface-assets' `room.json`: the lamp over each table, in the table's axes, and how its light on the floor is stored. */
export const ROOM = {
  lamp: {
    color: "#fff0de",
    /** To the middle of the tubes along each side. */
    halfWidth: 20.8,
    halfDepth: 15.8,
    height: 49,
    /** What all four sides give at a seat, by Blender's measure. */
    watts: 34_000,
    /** How many times as bright as at a seat, where everything is baked. */
    level: { lobby: 2.1, seat: 1 },
  },
  /** What the floor light's map is multiplied by, since it's stored under 1. */
  floorLight: { gain: 1.25 },
} as const;

/** Past the floor there's nothing to light. */
export const ROOM_COLOR = "#000000";
