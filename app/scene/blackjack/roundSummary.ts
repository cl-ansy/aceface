import type { RoundSummary } from "@aceface/engine/blackjack";

/** Whether two views' last rounds are the same one. A view carries no round id, so the cards tell. */
export function isSameSummary(
  before: RoundSummary | null,
  after: RoundSummary | null,
): boolean {
  return JSON.stringify(before) === JSON.stringify(after);
}
