import type { ClientEvent } from "@aceface/engine/blackjack";

import { CHIP_CAPACITY } from "@/scene/blackjack/pieces/chipStack";
import { pieceOf } from "@/scene/blackjack/pieces/layout";
import type { Piece, PieceKey } from "@/scene/blackjack/pieces/layout";
import { CARD_CAPACITY } from "@/scene/common/meshes/cards";
import { createInstancePool } from "@/scene/common/timeline/instancePool";
import type {
  InstancePool,
  PooledInstance,
} from "@/scene/common/timeline/instancePool";
import { hashSeed } from "@/scene/common/timeline/random";
import type { CueListener } from "@/scene/common/timeline/soundCues";

export type TablePool = InstancePool<PieceKey, Piece, ClientEvent>;
export type TableInstance = PooledInstance<PieceKey, Piece>;

/** The shoe's front card and the discards' top one sit square to the cards behind them, and a dealt card's jitter comes from its deal. */
function jitterSeed(key: PieceKey, event: ClientEvent | null): number | null {
  if (key === "shoe" || key === "discard") {
    return null;
  }
  return event?.type === "cardDealt" ? event.seq : hashSeed(key);
}

export function createTablePool(onCues?: CueListener): TablePool {
  return createInstancePool({
    capacity: { card: CARD_CAPACITY, chip: CHIP_CAPACITY },
    pieceOf,
    jitterSeed,
    onCues,
  });
}
