/** One step per mouse wheel notch, which browsers report as about 100 pixels. */
const PIXELS_PER_STEP = 100;
// WheelEvent.deltaMode: pixels, lines or pages.
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;
const PIXELS_PER_LINE = PIXELS_PER_STEP / 3;

export type WheelSteps = {
  /** Up is positive. */
  readonly steps: number;
  /** What's left toward the next step, to carry into the next event. */
  readonly carry: number;
};

/**
 * Whole steps from a wheel event, carrying the rest, so a trackpad's stream
 * of small deltas steps as often as a wheel's notches do. Up is a negative
 * deltaY and a positive carry.
 */
export function wheelSteps(
  carry: number,
  deltaY: number,
  deltaMode: number,
): WheelSteps {
  const pixels =
    deltaMode === DOM_DELTA_PAGE
      ? Math.sign(deltaY) * PIXELS_PER_STEP
      : deltaMode === DOM_DELTA_LINE
        ? deltaY * PIXELS_PER_LINE
        : deltaY;
  // Turning the wheel the other way starts over, so leftover from one
  // direction doesn't swallow the first notch of the other.
  const turned = Math.sign(carry) === Math.sign(pixels);
  const total = (turned ? 0 : carry) - pixels;
  const steps = Math.trunc(total / PIXELS_PER_STEP);
  return { steps, carry: total - steps * PIXELS_PER_STEP };
}
