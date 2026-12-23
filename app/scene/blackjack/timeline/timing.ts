// Starting values, tuned by eye on the replay page.

/** A dealt card sliding out of the shoe's mouth and lying down face down, just over the felt. */
export const DEAL_DRAW_MS = 110;
/** A drawn card pulled straight on down onto the open felt, slowing to a stop. */
export const DEAL_PULL_MS = 155;
/** A dealt card rising off the felt as it sets off for its slot, still face down. */
export const DEAL_RISE_MS = 120;
/** A dealt card turning face up as it travels the rest of the way, until it's over its slot. The hole card travels without turning. */
export const DEAL_TURN_MS = 230;
/** A dealt card dropping onto its slot. */
export const DEAL_SETTLE_MS = 110;
/** A deal, shoe to slot. */
export const DEAL_MS =
  DEAL_DRAW_MS + DEAL_PULL_MS + DEAL_RISE_MS + DEAL_TURN_MS + DEAL_SETTLE_MS;
/** Between two deals: a card leaves the shoe once the one before is off the felt and turning, so they go one at a time. */
export const DEAL_STAGGER_MS = DEAL_DRAW_MS + DEAL_PULL_MS + DEAL_RISE_MS;
/** Any card moving between slots. */
export const SLIDE_MS = 300;
/** A card rising to turn over on its way to the discard. */
export const COLLECT_LIFT_MS = 120;
/** A collected card turning face down as it travels, until it's over the discard. */
export const COLLECT_TURN_MS = 280;
/** A collected card dropping onto the discard. */
export const COLLECT_SETTLE_MS = 100;
/** A card's trip to the discard. */
export const COLLECT_MS = COLLECT_LIFT_MS + COLLECT_TURN_MS + COLLECT_SETTLE_MS;
/** Between two cards leaving for the discard. */
export const COLLECT_STAGGER_MS = 40;
/** How long a finished round stays on the table once its results have landed. */
export const RESULTS_HOLD_MS = 6000;
/** The hole card sliding out from under the upcard before it turns over. */
export const REVEAL_PULL_MS = 140;
/** The hole card's half turn, face down to face up, from the felt onto the upcard. */
export const FLIP_MS = 420;
/** The dealer's two cards squaring up, turning sideways and sliding under the peeker's hood, and coming back. */
export const PEEK_SLIDE_MS = 380;
/** The two held there while the dealer looks. */
export const PEEK_HOLD_MS = 140;
/** Any chip move: out of the purse, back to it, or into the rack. */
export const CHIP_MS = 350;
/** A payout waits beside its bet before both go back to the purse. */
export const PAYOUT_HOLD_MS = 400;
/** Between two hands' settlements, in play order. */
export const SETTLE_STAGGER_MS = 300;
/**
 * Queued time from earlier updates before a flush: room for a four-seat deal
 * with an action on its heels, as the replay page's default step sends one.
 */
export const MAX_BACKLOG_MS = 3500;
/** A shuffle: the shoe's last cards sliding out onto the felt. */
export const SHUFFLE_EMPTY_MS = 450;
/** The discards setting off to join them, and their trip across the table. */
export const SHUFFLE_GATHER_DELAY_MS = 100;
export const SHUFFLE_GATHER_MS = 600;
/** The pile splitting in two. */
export const SHUFFLE_SPLIT_MS = 350;
/** The two piles' cards falling together into one. */
export const SHUFFLE_RIFFLE_MS = 950;
/** One card's fall from a pile's top to the middle. */
export const SHUFFLE_FALL_MS = 200;
/** The riffled pile's stray cards pushed in line. */
export const SHUFFLE_SQUARE_MS = 200;
/** The cut card sliding in. */
export const SHUFFLE_CUT_MS = 250;
/** The new shoe going back to where it stands. */
export const SHUFFLE_RETURN_MS = 500;
/** A shuffle in the middle of a round, which the round waits for. */
export const MID_ROUND_SHUFFLE_MS = 1200;
