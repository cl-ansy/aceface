// Starting values, tuned by eye on the replay page.

/** Shoe to slot, through a lift above the felt. */
export const DEAL_MS = 450;
/** Between two deals, so cards land one at a time. */
export const DEAL_STAGGER_MS = 250;
/** Any card moving between slots. */
export const SLIDE_MS = 300;
/** A card's trip to the discard. */
export const COLLECT_MS = 500;
/** Between two cards leaving for the discard. */
export const COLLECT_STAGGER_MS = 40;
/** The pause on dealerPeeked. */
export const PEEK_HOLD_MS = 500;
/** Queued time from earlier updates before a flush. */
export const MAX_BACKLOG_MS = 2000;
