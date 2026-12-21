// Starting values, tuned by eye on the replay page.

/** A dealt card sliding out of the shoe's mouth and lying down face down, just over the felt. */
export const DEAL_DRAW_MS = 140;
/** A drawn card pulled straight on down onto the open felt, slowing to a stop. */
export const DEAL_PULL_MS = 180;
/** A pulled card waiting on the felt while the dealer takes it to deal. */
export const DEAL_HOLD_MS = 60;
/** A dealt card rising off the felt as it sets off for its slot, still face down. */
export const DEAL_RISE_MS = 150;
/** A dealt card turning face up as it travels the rest of the way, until it's over its slot. The hole card travels without turning. */
export const DEAL_TURN_MS = 300;
/** A dealt card dropping onto its slot. */
export const DEAL_SETTLE_MS = 150;
/** A deal, shoe to slot. */
export const DEAL_MS =
  DEAL_DRAW_MS +
  DEAL_PULL_MS +
  DEAL_HOLD_MS +
  DEAL_RISE_MS +
  DEAL_TURN_MS +
  DEAL_SETTLE_MS;
/** Between two deals: a card leaves the shoe once the one before is off the felt and turning, so they go one at a time. */
export const DEAL_STAGGER_MS =
  DEAL_DRAW_MS + DEAL_PULL_MS + DEAL_HOLD_MS + DEAL_RISE_MS;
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
