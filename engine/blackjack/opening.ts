import type { Context, DraftRound } from "./draft.ts";

// How long a client takes to show a deal. The app's dealAllowance.test.ts
// holds these to what its timeline plays.
/** The last bet's chips going out. */
const BET_MS = 350;
/** The last round's cards leaving the felt, the first one and each after it. */
const CLEAR_MS = 500;
const CLEAR_STAGGER_MS = 40;
/** A card from the shoe to its slot, and the wait between two of them. */
const DEAL_MS = 725;
const DEAL_STAGGER_MS = 385;
/** The dealer checking the hole card. */
const PEEK_MS = 900;

function dealAllowanceMs(round: DraftRound, peeks: boolean): number {
  const { clearedCards, dealer, hands } = round;
  const dealtCards = hands.reduce(
    (count, hand) => count + hand.cards.length,
    dealer.length,
  );
  const clearMs =
    clearedCards === 0 ? 0 : CLEAR_MS + (clearedCards - 1) * CLEAR_STAGGER_MS;
  const dealMs = DEAL_MS + (dealtCards - 1) * DEAL_STAGGER_MS;
  return BET_MS + clearMs + dealMs + (peeks ? PEEK_MS : 0);
}

/**
 * When a window that opens now starts to count. The round's first window
 * waits for the deal to land, and so does any later one that comes before
 * then, such as the next hand's turn when a player leaves. `peeks` says the
 * dealer peeks between the deal and the window.
 */
export function windowStart(
  context: Context,
  round: DraftRound,
  { peeks }: { peeks: boolean },
): { opensAt: number; startsAt: number } {
  const opensAt = round.opensAt ?? context.now + dealAllowanceMs(round, peeks);
  round.opensAt = opensAt;
  return { opensAt, startsAt: Math.max(context.now, opensAt) };
}
