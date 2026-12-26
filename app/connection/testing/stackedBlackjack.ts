import type { Shuffle } from "@aceface/engine";
import { applyIntent, openTable } from "@aceface/engine/blackjack";
import type { TableRules } from "@aceface/engine/blackjack";

import { localBlackjack } from "@/connection/blackjack";

/** Blackjack for a `LocalTable`, with every shoe in the order `shuffle` gives it. */
export function stackedBlackjack(
  shuffle: Shuffle,
  rules?: Partial<TableRules>,
): ReturnType<typeof localBlackjack> {
  const local = localBlackjack(rules);
  return {
    ...local,
    game: {
      ...local.game,
      openTable: (tableRules, now) => openTable(tableRules, now, shuffle),
      applyIntent: (state, intent, now) =>
        applyIntent(state, intent, now, shuffle),
    },
  };
}
