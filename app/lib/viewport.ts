/** The `bar` breakpoint in globals.css: from it up, the bottom bar's keys have their full width. */
export const BAR_BREAKPOINT_REM = 53.5;

export const PHONE_QUERY = `(width < ${BAR_BREAKPOINT_REM}rem)`;

/** Narrower than this, the closer start view cuts off too much of the table. */
export const LARGE_VIEWPORT_MIN_WIDTH_REM = 40;

/**
 * From this height up, a one-row bottom bar clears the top of your purse from
 * the closer start view. The bar is a fixed height, so on a shorter screen it
 * covers more of the view.
 */
export const LARGE_VIEWPORT_MIN_HEIGHT_REM = 48;

export const LARGE_VIEWPORT_QUERY = `(min-width: ${LARGE_VIEWPORT_MIN_WIDTH_REM}rem) and (min-height: ${LARGE_VIEWPORT_MIN_HEIGHT_REM}rem)`;
