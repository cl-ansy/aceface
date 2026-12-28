import { applyIntent, openTable } from "@aceface/engine/blackjack";
import type { Hand, TableRules } from "@aceface/engine/blackjack";

import { localBlackjack } from "@/connection/blackjack";

/** Puts `top` first, then the rest of the cards in the order given. */
function stackedShuffle(top: Hand): (cards: Hand) => Hand {
  return (cards) => {
    const rest = [...cards];
    for (const card of top) {
      rest.splice(rest.indexOf(card), 1);
    }
    return [...top, ...rest];
  };
}

/** Blackjack for a `LocalTable`, with `shoeTop` first in every shoe. */
export function stackedBlackjack(
  shoeTop: Hand,
  rules?: Partial<TableRules>,
): ReturnType<typeof localBlackjack> {
  const local = localBlackjack(rules);
  const shuffle = stackedShuffle(shoeTop);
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
