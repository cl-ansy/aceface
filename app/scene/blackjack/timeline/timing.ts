// Starting values, tuned by eye on the replay page.

/** A dealt card sliding out of the shoe's mouth and lying down face down, just over the felt. */
export const DEAL_DRAW_MS = 150;
/** A dealt card gliding over the felt to its slot, still face down. */
export const DEAL_GLIDE_MS = 300;
/** A dealt card turning face up on its slot. The hole card skips it. */
export const DEAL_TURN_MS = 300;
/** A face-up deal, shoe to slot. */
export const DEAL_MS = DEAL_DRAW_MS + DEAL_GLIDE_MS + DEAL_TURN_MS;
/** Between two deals, so cards land one at a time. */
export const DEAL_STAGGER_MS = 250;
/** Any card moving between slots. */
export const SLIDE_MS = 300;
/** A card's trip to the discard. */
export const COLLECT_MS = 500;
/** Between two cards leaving for the discard. */
export const COLLECT_STAGGER_MS = 40;
/** The hole card's half turn, face down to face up. */
export const FLIP_MS = 350;
/** The hole card rising off the felt before its turn. */
export const FLIP_LIFT_MS = 120;
/** The hole card settling back onto the felt after its turn. */
export const FLIP_SETTLE_MS = 150;
/** The pause on dealerPeeked. */
export const PEEK_HOLD_MS = 500;
/** Any chip move: out of the purse, back to it, or into the rack. */
export const CHIP_MS = 350;
/** A payout waits beside its bet before both go back to the purse. */
export const PAYOUT_HOLD_MS = 400;
/** Between two hands' settlements, in play order. */
export const SETTLE_STAGGER_MS = 300;
/** Queued time from earlier updates before a flush. */
export const MAX_BACKLOG_MS = 2000;
