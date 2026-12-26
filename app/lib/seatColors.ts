import type { SeatNumber } from "@aceface/engine/roulette";

/**
 * Each roulette seat's chips. Picked to stay apart from each other, the felt
 * and its red and black print, with every kind of color blindness too.
 */
export const SEAT_COLORS: Readonly<Record<SeatNumber, string>> = {
  1: "#00ffff",
  2: "#ff4d99",
  3: "#e6ff00",
  4: "#8066ff",
  5: "#ffccb3",
  6: "#999900",
  7: "#00b3b3",
  8: "#4d3366",
};
