import tunnel from "tunnel-rat";

/** What the 3D tree puts in the HUD. */
export const ui = tunnel();

/** What a game's page puts in the Canvas, which outlives it. */
export const scene = tunnel();
