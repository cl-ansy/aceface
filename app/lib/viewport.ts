/**
 * Tailwind's default `sm` breakpoint, which globals.css doesn't override.
 * From it up, all of the bottom bar's controls fit its one row.
 */
export const SM_BREAKPOINT_REM = 40;

export const PHONE_QUERY = `(width < ${SM_BREAKPOINT_REM}rem)`;

/**
 * From this height up, a one-row bottom bar clears the top of your purse from
 * the closer start view. The bar is a fixed height, so on a shorter screen it
 * covers more of the view.
 */
export const LARGE_VIEWPORT_MIN_HEIGHT_REM = 48;

export const LARGE_VIEWPORT_QUERY = `(min-width: ${SM_BREAKPOINT_REM}rem) and (min-height: ${LARGE_VIEWPORT_MIN_HEIGHT_REM}rem)`;
